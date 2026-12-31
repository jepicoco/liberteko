/**
 * Controller pour la gestion des exemplaires multiples
 * Gere les CRUD pour exemplaires_jeux, exemplaires_livres, exemplaires_films, exemplaires_disques
 */

const {
  ExemplaireJeu,
  ExemplaireLivre,
  ExemplaireFilm,
  ExemplaireDisque,
  Jeu,
  Livre,
  Film,
  Disque,
  EmplacementJeu,
  EmplacementLivre,
  EmplacementFilm,
  EmplacementDisque,
  JeuEan,
  sequelize
} = require('../models');
const { Op } = require('sequelize');
const logger = require('../utils/logger');
const { safeErrorMessage } = require('../utils/httpError');
const stockService = require('../services/stockService');
const exemplaireService = require('../services/exemplaireService');
const { EXEMPLAIRE_STATUTS } = require('../constants/statuts');

/**
 * Refuse l'acces a un exemplaire dont la notice appartient a une autre structure
 * (administrateur global exempte, pas de contexte = pas de cloisonnement).
 */
async function verifierStructureExemplaire(req, module, exemplaire) {
  if (!req.structureId || req.user?.role === 'administrateur') return null;
  const article = await ARTICLE_MODELS[module].findByPk(exemplaire[FK_FIELDS[module]], { attributes: ['id', 'structure_id'] });
  if (article?.structure_id && article.structure_id !== req.structureId) {
    return { status: 403, body: { error: 'Acces refuse', message: 'Cet exemplaire appartient a une autre structure' } };
  }
  return null;
}

// Mapping module -> model
const EXEMPLAIRE_MODELS = {
  jeu: ExemplaireJeu,
  livre: ExemplaireLivre,
  film: ExemplaireFilm,
  disque: ExemplaireDisque
};

const ARTICLE_MODELS = {
  jeu: Jeu,
  livre: Livre,
  film: Film,
  disque: Disque
};

const EMPLACEMENT_MODELS = {
  jeu: EmplacementJeu,
  livre: EmplacementLivre,
  film: EmplacementFilm,
  disque: EmplacementDisque
};

const FK_FIELDS = {
  jeu: 'jeu_id',
  livre: 'livre_id',
  film: 'film_id',
  disque: 'disque_id'
};

/**
 * Helper pour obtenir le modele d'exemplaire selon le module
 */
function getExemplaireModel(module) {
  const model = EXEMPLAIRE_MODELS[module];
  if (!model) {
    throw new Error(`Module inconnu: ${module}. Valeurs acceptees: jeu, livre, film, disque`);
  }
  return model;
}

/**
 * Lister les exemplaires d'un article
 * GET /api/:module/:articleId/exemplaires
 */
exports.getExemplaires = async (req, res) => {
  try {
    const { module, articleId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);
    const EmplacementModel = EMPLACEMENT_MODELS[module];
    const fkField = FK_FIELDS[module];

    const exemplaires = await ExemplaireModel.findAll({
      where: { [fkField]: articleId },
      include: [
        { model: EmplacementModel, as: 'emplacement' }
      ],
      order: [['numero_exemplaire', 'ASC']]
    });

    res.json(exemplaires);
  } catch (error) {
    logger.error('Erreur getExemplaires:', error);
    res.status(500).json({
      error: 'Erreur lors de la recuperation des exemplaires',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Obtenir un exemplaire par ID
 * GET /api/exemplaires/:module/:exemplaireId
 */
exports.getExemplaireById = async (req, res) => {
  try {
    const { module, exemplaireId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);
    const ArticleModel = ARTICLE_MODELS[module];
    const EmplacementModel = EMPLACEMENT_MODELS[module];

    const exemplaire = await ExemplaireModel.findByPk(exemplaireId, {
      include: [
        { model: ArticleModel, as: module },
        { model: EmplacementModel, as: 'emplacement' }
      ]
    });

    if (!exemplaire) {
      return res.status(404).json({ error: 'Exemplaire non trouve' });
    }

    res.json(exemplaire);
  } catch (error) {
    logger.error('Erreur getExemplaireById:', error);
    res.status(500).json({
      error: 'Erreur lors de la recuperation de l\'exemplaire',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Trouver un exemplaire par code-barre
 * GET /api/exemplaires/by-barcode/:codeBarre
 */
exports.getExemplaireByBarcode = async (req, res) => {
  try {
    const { codeBarre } = req.params;

    // Chercher dans tous les modeles d'exemplaires
    for (const [module, ExemplaireModel] of Object.entries(EXEMPLAIRE_MODELS)) {
      const ArticleModel = ARTICLE_MODELS[module];
      const EmplacementModel = EMPLACEMENT_MODELS[module];

      const exemplaire = await ExemplaireModel.findOne({
        where: { code_barre: codeBarre },
        include: [
          { model: ArticleModel, as: module },
          { model: EmplacementModel, as: 'emplacement' }
        ]
      });

      if (exemplaire) {
        return res.json({
          module,
          exemplaire,
          article: exemplaire[module]
        });
      }
    }

    res.status(404).json({ error: 'Aucun exemplaire trouve avec ce code-barre' });
  } catch (error) {
    logger.error('Erreur getExemplaireByBarcode:', error);
    res.status(500).json({
      error: 'Erreur lors de la recherche par code-barre',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Creer un nouvel exemplaire
 * POST /api/:module/:articleId/exemplaires
 */
exports.createExemplaire = async (req, res) => {
  try {
    const { module, articleId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);
    const ArticleModel = ARTICLE_MODELS[module];
    const fkField = FK_FIELDS[module];

    // Verifier que l'article existe
    const article = await ArticleModel.findByPk(articleId);
    if (!article) {
      return res.status(404).json({ error: 'Article non trouve' });
    }

    // Obtenir le prochain numero d'exemplaire
    const nextNumero = await ExemplaireModel.getNextNumeroExemplaire(articleId);

    // Creer l'exemplaire
    const exemplaireData = {
      [fkField]: articleId,
      numero_exemplaire: nextNumero,
      code_barre: req.body.code_barre || null,
      etat: req.body.etat || 'bon',
      notes: req.body.notes || null,
      emplacement_id: req.body.emplacement_id || null,
      prix_achat: req.body.prix_achat || null,
      date_acquisition: req.body.date_acquisition || null,
      statut: req.body.statut || 'disponible'
    };

    const exemplaire = await ExemplaireModel.create(exemplaireData);

    await stockService.tracer(module, exemplaire, {
      typeMouvement: 'entree',
      avant: {},
      apres: stockService.snapshot(exemplaire),
      article,
      userId: req.user?.id,
      structureId: req.structureId || null,
      source: 'exemplaire',
      motif: req.body.motif || 'Création d\'exemplaire'
    });

    res.status(201).json({
      message: 'Exemplaire cree avec succes',
      exemplaire
    });
  } catch (error) {
    logger.error('Erreur createExemplaire:', error);

    // Gerer l'erreur de code-barre unique
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({
        error: 'Code-barre deja utilise',
        message: 'Ce code-barre est deja assigne a un autre exemplaire'
      });
    }

    res.status(500).json({
      error: 'Erreur lors de la creation de l\'exemplaire',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Modifier un exemplaire
 * PUT /api/exemplaires/:module/:exemplaireId
 */
exports.updateExemplaire = async (req, res) => {
  try {
    const { module, exemplaireId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);

    const exemplaire = await ExemplaireModel.findByPk(exemplaireId);
    if (!exemplaire) {
      return res.status(404).json({ error: 'Exemplaire non trouve' });
    }
    const refus = await verifierStructureExemplaire(req, module, exemplaire);
    if (refus) return res.status(refus.status).json(refus.body);

    // Champs modifiables
    const updateData = {};
    if (req.body.code_barre !== undefined) updateData.code_barre = req.body.code_barre;
    if (req.body.etat !== undefined) updateData.etat = req.body.etat;
    if (req.body.notes !== undefined) updateData.notes = req.body.notes;
    if (req.body.emplacement_id !== undefined) updateData.emplacement_id = req.body.emplacement_id;
    if (req.body.prix_achat !== undefined) updateData.prix_achat = req.body.prix_achat;
    if (req.body.date_acquisition !== undefined) updateData.date_acquisition = req.body.date_acquisition;
    // Statut : les statuts de circulation (emprunte, reserve) sont pilotes par les prets et reservations
    if (req.body.statut !== undefined && req.body.statut !== '' && req.body.statut !== exemplaire.statut) {
      const nouveau = req.body.statut;
      if (!EXEMPLAIRE_STATUTS.includes(nouveau)) {
        return res.status(400).json({ error: 'Statut invalide', message: `Statut inconnu : ${nouveau}` });
      }
      if (['emprunte', 'reserve'].includes(nouveau)) {
        return res.status(400).json({ error: 'Statut gere par la circulation', message: 'Les statuts « emprunté » et « réservé » sont pilotés par les prêts et les réservations' });
      }
      if (['emprunte', 'reserve'].includes(exemplaire.statut) && nouveau !== 'perdu') {
        return res.status(400).json({ error: 'Exemplaire en circulation', message: 'Enregistrez d\'abord le retour (ou annulez la réservation) avant de changer le statut' });
      }
      updateData.statut = nouveau;
    }

    const avant = stockService.snapshot(exemplaire);
    await exemplaire.update(updateData);
    const apres = stockService.snapshot(exemplaire);

    if (['statut', 'etat', 'emplacement_id'].some(k => avant[k] !== apres[k])) {
      await stockService.tracer(module, exemplaire, {
        avant,
        apres,
        userId: req.user?.id,
        structureId: req.structureId || null,
        source: 'exemplaire',
        motif: req.body.motif || null,
        commentaire: req.body.commentaire || null
      });
    }

    res.json({
      message: 'Exemplaire mis a jour',
      exemplaire
    });
  } catch (error) {
    logger.error('Erreur updateExemplaire:', error);

    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({
        error: 'Code-barre deja utilise',
        message: 'Ce code-barre est deja assigne a un autre exemplaire'
      });
    }

    res.status(500).json({
      error: 'Erreur lors de la mise a jour de l\'exemplaire',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Supprimer un exemplaire
 * DELETE /api/exemplaires/:module/:exemplaireId
 */
exports.deleteExemplaire = async (req, res) => {
  try {
    const { module, exemplaireId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);

    const exemplaire = await ExemplaireModel.findByPk(exemplaireId);
    if (!exemplaire) {
      return res.status(404).json({ error: 'Exemplaire non trouve' });
    }

    // Verifier que l'exemplaire n'est pas emprunte
    if (exemplaire.statut === 'emprunte') {
      return res.status(400).json({
        error: 'Impossible de supprimer un exemplaire emprunte',
        message: 'Veuillez d\'abord enregistrer le retour de l\'emprunt'
      });
    }

    const snapshotAvant = stockService.snapshot(exemplaire);
    await exemplaire.destroy();

    await stockService.tracer(module, exemplaire, {
      typeMouvement: 'suppression',
      avant: snapshotAvant,
      apres: {},
      exemplaireSupprime: true,
      userId: req.user?.id,
      structureId: req.structureId || null,
      source: 'exemplaire',
      motif: req.body?.motif || 'Suppression de la fiche exemplaire'
    });

    res.json({ message: 'Exemplaire supprime avec succes' });
  } catch (error) {
    logger.error('Erreur deleteExemplaire:', error);
    res.status(500).json({
      error: 'Erreur lors de la suppression de l\'exemplaire',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Assigner un code-barre a un exemplaire
 * POST /api/exemplaires/assign-barcode
 * Body: { module, exemplaireId, codeBarre }
 */
exports.assignBarcode = async (req, res) => {
  try {
    const { module, exemplaireId, codeBarre } = req.body;

    if (!module || !exemplaireId || !codeBarre) {
      return res.status(400).json({
        error: 'Parametres manquants',
        message: 'module, exemplaireId et codeBarre sont requis'
      });
    }

    const ExemplaireModel = getExemplaireModel(module);
    const ArticleModel = ARTICLE_MODELS[module];

    const exemplaire = await ExemplaireModel.findByPk(exemplaireId, {
      include: [{ model: ArticleModel, as: module }]
    });

    if (!exemplaire) {
      return res.status(404).json({ error: 'Exemplaire non trouve' });
    }

    // Verifier que l'exemplaire n'a pas deja un code-barre
    if (exemplaire.code_barre) {
      return res.status(400).json({
        error: 'Exemplaire deja identifie',
        message: `Cet exemplaire a deja le code-barre: ${exemplaire.code_barre}`
      });
    }

    // Verifier que le code-barre n'est pas deja utilise
    for (const [mod, Model] of Object.entries(EXEMPLAIRE_MODELS)) {
      const existing = await Model.findOne({ where: { code_barre: codeBarre } });
      if (existing) {
        return res.status(400).json({
          error: 'Code-barre deja utilise',
          message: `Ce code-barre est deja assigne a un exemplaire de ${mod}`
        });
      }
    }

    // Assigner le code-barre
    await exemplaire.update({ code_barre: codeBarre });

    res.json({
      message: 'Code-barre assigne avec succes',
      exemplaire,
      article: exemplaire[module]
    });
  } catch (error) {
    logger.error('Erreur assignBarcode:', error);
    res.status(500).json({
      error: 'Erreur lors de l\'assignation du code-barre',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Lister les exemplaires disponibles d'un article
 * GET /api/:module/:articleId/exemplaires/disponibles
 */
exports.getExemplairesDisponibles = async (req, res) => {
  try {
    const { module, articleId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);
    const EmplacementModel = EMPLACEMENT_MODELS[module];
    const fkField = FK_FIELDS[module];

    const exemplaires = await ExemplaireModel.findAll({
      where: {
        [fkField]: articleId,
        statut: 'disponible'
      },
      include: [
        { model: EmplacementModel, as: 'emplacement' }
      ],
      order: [['numero_exemplaire', 'ASC']]
    });

    res.json(exemplaires);
  } catch (error) {
    logger.error('Erreur getExemplairesDisponibles:', error);
    res.status(500).json({
      error: 'Erreur lors de la recuperation des exemplaires disponibles',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Lister les exemplaires sans code-barre d'un article
 * GET /api/:module/:articleId/exemplaires/sans-code-barre
 */
exports.getExemplairesSansCodeBarre = async (req, res) => {
  try {
    const { module, articleId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);
    const EmplacementModel = EMPLACEMENT_MODELS[module];
    const fkField = FK_FIELDS[module];

    const exemplaires = await ExemplaireModel.findAll({
      where: {
        [fkField]: articleId,
        code_barre: { [Op.is]: null }
      },
      include: [
        { model: EmplacementModel, as: 'emplacement' }
      ],
      order: [['numero_exemplaire', 'ASC']]
    });

    res.json(exemplaires);
  } catch (error) {
    logger.error('Erreur getExemplairesSansCodeBarre:', error);
    res.status(500).json({
      error: 'Erreur lors de la recuperation des exemplaires sans code-barre',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Rechercher un article par EAN et retourner ses exemplaires sans code-barre
 * GET /api/exemplaires/search-by-ean/:ean
 * Pour le workflow d'attribution de code-barre: scan EAN -> selection exemplaire
 */
exports.searchByEAN = async (req, res) => {
  try {
    const { ean } = req.params;

    // Code-barres de notice, EAN (jeux, films, disques, EAN alternatifs) ou ISBN (livres)
    const hit = await exemplaireService.trouverNoticeParCode(ean);
    if (!hit) {
      return res.json({
        found: false,
        message: 'Aucun article trouve avec cet EAN'
      });
    }

    const { def, article } = hit;
    const exemplaires = await EXEMPLAIRE_MODELS[def.type].findAll({
      where: { [def.fk]: article.id },
      include: [{ model: EMPLACEMENT_MODELS[def.type], as: 'emplacement' }],
      order: [['numero_exemplaire', 'ASC']]
    });

    const articleData = typeof article.get === 'function' ? article.get({ plain: true }) : article;
    Object.assign(articleData, await exemplaireService.resumeDisponibilite(def.type, article.id));

    res.json({
      found: true,
      module: def.type,
      article: articleData,
      exemplaires,
      exemplaires_sans_code_barre: exemplaires.filter(e => !e.code_barre)
    });
  } catch (error) {
    logger.error('Erreur searchByEAN:', error);
    res.status(500).json({
      error: 'Erreur lors de la recherche par EAN',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Obtenir les statistiques d'exemplaires pour un article
 * GET /api/:module/:articleId/exemplaires/stats
 */
// Mapping module -> nom de table exemplaires
const EXEMPLAIRE_TABLE_NAMES = {
  jeu: 'exemplaires_jeux',
  livre: 'exemplaires_livres',
  film: 'exemplaires_films',
  disque: 'exemplaires_disques'
};

exports.getExemplairesStats = async (req, res) => {
  try {
    const { module, articleId } = req.params;
    const ExemplaireModel = getExemplaireModel(module);
    const fkField = FK_FIELDS[module];
    const tableName = EXEMPLAIRE_TABLE_NAMES[module];

    const [stats] = await sequelize.query(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN statut = 'disponible' THEN 1 ELSE 0 END) as disponibles,
        SUM(CASE WHEN statut = 'emprunte' THEN 1 ELSE 0 END) as empruntes,
        SUM(CASE WHEN statut = 'reserve' THEN 1 ELSE 0 END) as reserves,
        SUM(CASE WHEN statut = 'maintenance' THEN 1 ELSE 0 END) as maintenance,
        SUM(CASE WHEN statut = 'perdu' THEN 1 ELSE 0 END) as perdus,
        SUM(CASE WHEN statut = 'archive' THEN 1 ELSE 0 END) as archives,
        SUM(CASE WHEN code_barre IS NULL THEN 1 ELSE 0 END) as sans_code_barre
      FROM ${tableName}
      WHERE ${fkField} = :articleId
    `, {
      replacements: { articleId },
      type: sequelize.QueryTypes.SELECT
    });

    res.json(stats);
  } catch (error) {
    logger.error('Erreur getExemplairesStats:', error);
    res.status(500).json({
      error: 'Erreur lors de la recuperation des statistiques',
      message: safeErrorMessage(error)
    });
  }
};
