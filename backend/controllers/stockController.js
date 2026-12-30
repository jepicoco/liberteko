/**
 * Controller Gestion de stock
 * Vue transverse sur les exemplaires, mouvements, statistiques et alertes.
 */

const stockService = require('../services/stockService');
const { sendError } = require('../utils/httpError');
const { getUserAllowedModules } = require('../middleware/checkRole');
const { ARTICLE_TYPE_CODES, ARTICLE_TYPES, MODULE_TO_TYPE } = require('../constants/modules');
const { EXEMPLAIRE_STATUTS, EXEMPLAIRE_ETATS, MOUVEMENT_TYPES } = require('../constants/statuts');

/**
 * Types d'articles accessibles à l'utilisateur (null = tous pour un admin).
 */
function typesAutorises(req) {
  const modules = getUserAllowedModules(req.user);
  if (modules === null) return [...ARTICLE_TYPE_CODES];
  return modules.map(m => MODULE_TO_TYPE[m]).filter(Boolean);
}

function contexte(req) {
  return { userId: req.user && req.user.id, structureId: req.structureId || null };
}

/** GET /api/stock/referentiels — constantes pour le frontend */
exports.getReferentiels = (req, res) => {
  res.json({
    types: typesAutorises(req).map(t => ({
      type: t, module: ARTICLE_TYPES[t].module, label: ARTICLE_TYPES[t].labelPluriel, pluriel: ARTICLE_TYPES[t].pluriel
    })),
    statuts: EXEMPLAIRE_STATUTS,
    etats: EXEMPLAIRE_ETATS,
    types_mouvement: MOUVEMENT_TYPES
  });
};

/** GET /api/stock/statistiques */
exports.getStatistiques = async (req, res) => {
  try {
    const types = typesAutorises(req);
    const data = await stockService.getStatistiques({ structureId: req.structureId || null, types });
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du calcul des statistiques de stock');
  }
};

/** GET /api/stock/alertes */
exports.getAlertes = async (req, res) => {
  try {
    const types = typesAutorises(req);
    const data = await stockService.getAlertes({
      structureId: req.structureId || null,
      types,
      limite: Math.min(parseInt(req.query.limite, 10) || 20, 100)
    });
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des alertes de stock');
  }
};

/** GET /api/stock/mouvements */
exports.getMouvements = async (req, res) => {
  try {
    const filters = { ...req.query, structure_id: req.structureId || req.query.structure_id || null };
    if (filters.type_mouvement && typeof filters.type_mouvement === 'string' && filters.type_mouvement.includes(',')) {
      filters.type_mouvement = filters.type_mouvement.split(',');
    }
    const types = typesAutorises(req);
    if (filters.type_article && !types.includes(stockService.getModelsFor(filters.type_article).def.type)) {
      return res.status(403).json({ error: 'Module non autorisé' });
    }
    const data = await stockService.listerMouvements(filters);
    if (!filters.type_article && types.length < ARTICLE_TYPE_CODES.length) {
      data.mouvements = data.mouvements.filter(m => types.includes(m.type_article));
    }
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des mouvements');
  }
};

/** POST /api/stock/mouvements — mouvement manuel (correction, commentaire…) */
exports.createMouvement = async (req, res) => {
  try {
    const { type_article, exemplaire_id, type_mouvement, motif, commentaire } = req.body;
    const { def, Exemplaire, Article } = stockService.getModelsFor(type_article);
    const exemplaire = await Exemplaire.findByPk(exemplaire_id, { include: [{ model: Article, as: def.type }] });
    if (!exemplaire) return res.status(404).json({ error: 'Exemplaire introuvable' });

    const snap = stockService.snapshot(exemplaire);
    const mouvement = await stockService.enregistrerDepuisExemplaire(def.type, exemplaire, {
      typeMouvement: type_mouvement || 'correction',
      avant: snap, apres: snap,
      motif, commentaire, source: 'manuel', ...contexte(req)
    });
    res.status(201).json({ message: 'Mouvement enregistré', mouvement });
  } catch (error) {
    sendError(res, error, 'Erreur lors de l\'enregistrement du mouvement');
  }
};

/** GET /api/stock/by-barcode/:codeBarre */
exports.getByBarcode = async (req, res) => {
  try {
    const result = await stockService.trouverParCodeBarre(req.params.codeBarre, req.query.type_article || null);
    if (!result) return res.status(404).json({ error: 'Aucun exemplaire ne porte ce code-barre' });
    if (!typesAutorises(req).includes(result.type_article)) return res.status(403).json({ error: 'Module non autorisé' });
    const historique = await stockService.getHistoriqueExemplaire(result.type_article, result.exemplaire.id);
    res.json({ ...result, historique });
  } catch (error) {
    sendError(res, error, 'Erreur lors de la recherche par code-barre');
  }
};

/** GET /api/stock/:type/exemplaires */
exports.getExemplaires = async (req, res) => {
  try {
    const data = await stockService.listerExemplaires(req.params.type, {
      ...req.query,
      structure_id: req.structureId || null
    });
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des exemplaires');
  }
};

/** GET /api/stock/:type/exemplaires/:id/historique */
exports.getHistorique = async (req, res) => {
  try {
    const mouvements = await stockService.getHistoriqueExemplaire(req.params.type, req.params.id);
    res.json({ mouvements });
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement de l\'historique');
  }
};

/** PATCH /api/stock/:type/exemplaires — modification en masse */
exports.updateExemplaires = async (req, res) => {
  try {
    const { ids, statut, etat, emplacement_id, notes, motif, commentaire } = req.body;
    const result = await stockService.modifierExemplaires(req.params.type, ids, { statut, etat, emplacement_id, notes }, {
      ...contexte(req), motif, commentaire, source: 'manuel'
    });
    res.json({ message: `${result.modifies} exemplaire(s) modifié(s)`, ...result });
  } catch (error) {
    sendError(res, error, 'Erreur lors de la modification des exemplaires');
  }
};

/** POST /api/stock/:type/articles/:articleId/entree — entrée en stock multiple */
exports.entrerEnStock = async (req, res) => {
  try {
    const result = await stockService.entrerEnStock(req.params.type, req.params.articleId, req.body, {
      ...contexte(req), motif: req.body.motif, source: 'manuel'
    });
    res.status(201).json({
      message: `${result.exemplaires.length} exemplaire(s) entré(s) en stock`,
      article: result.article,
      exemplaires: result.exemplaires
    });
  } catch (error) {
    sendError(res, error, 'Erreur lors de l\'entrée en stock');
  }
};

/** GET /api/stock/:type/notices-sans-exemplaire */
exports.getNoticesSansExemplaire = async (req, res) => {
  try {
    const data = await stockService.getNoticesSansExemplaire(req.params.type, {
      structureId: req.structureId || null,
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search || null
    });
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des notices sans exemplaire');
  }
};
