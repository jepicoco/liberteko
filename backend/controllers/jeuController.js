const {
  Jeu, Emprunt, Utilisateur,
  Categorie, Theme, Mecanisme, Langue,
  Editeur, Auteur, Illustrateur,
  Gamme, EmplacementJeu,
  JeuCategorie, JeuTheme, JeuMecanisme, JeuLangue,
  JeuEditeur, JeuAuteur, JeuIllustrateur,
  JeuEan,
  sequelize
} = require('../models');
const { Op } = require('sequelize');
const eanLookupService = require('../services/eanLookupService');
const exemplaireService = require('../services/exemplaireService');
const logger = require('../utils/logger');
const { safeErrorMessage } = require('../utils/httpError');
const { clampLimit } = require('../utils/pagination');
const { withTransaction } = require('../utils/transaction');
const { syncManyToMany } = require('../utils/relationsSync');

// Configuration des includes pour les associations
const INCLUDE_REFS = [
  { model: Categorie, as: 'categoriesRef', through: { attributes: [] } },
  { model: Theme, as: 'themesRef', through: { attributes: [] } },
  { model: Mecanisme, as: 'mecanismesRef', through: { attributes: [] } },
  { model: Langue, as: 'languesRef', through: { attributes: [] } },
  { model: Editeur, as: 'editeursRef', through: { attributes: [] } },
  { model: Auteur, as: 'auteursRef', through: { attributes: [] } },
  { model: Illustrateur, as: 'illustrateursRef', through: { attributes: [] } },
  { model: Gamme, as: 'gammeRef' },
  { model: EmplacementJeu, as: 'emplacementRef' }
];

/**
 * Get all jeux with optional filters and search
 * GET /api/jeux?statut=disponible&categorie_id=1&search=monopoly&include_refs=true
 */
const getAllJeux = async (req, res) => {
  try {
    const {
      statut, categorie, categorie_id, theme_id, mecanisme_id,
      search, age_min, nb_joueurs, page = 1, limit = 50,
      include_refs = 'false'
    } = req.query;
    const offset = (page - 1) * limit;

    const where = {};

    // Filtrer par structure si contexte present
    if (req.structureId) {
      where.structure_id = req.structureId;
    }

    if (statut) {
      where.statut = statut;
    }

    // Support ancien filtre par nom (retrocompatibilité)
    if (categorie) {
      where.categories = { [Op.like]: `%${categorie}%` };
    }

    if (age_min) {
      where.age_min = { [Op.lte]: parseInt(age_min) };
    }

    if (nb_joueurs) {
      const nbJoueurs = parseInt(nb_joueurs);
      where.nb_joueurs_min = { [Op.lte]: nbJoueurs };
      where.nb_joueurs_max = { [Op.gte]: nbJoueurs };
    }

    if (search) {
      // Chercher aussi dans les EAN alternatifs (table jeu_eans)
      const jeuEanIds = await JeuEan.findAll({
        attributes: ['jeu_id'],
        where: { ean: { [Op.like]: `%${search}%` } }
      });
      const eanJeuIds = jeuEanIds.map(je => je.jeu_id);

      where[Op.or] = [
        { titre: { [Op.like]: `%${search}%` } },
        { editeur: { [Op.like]: `%${search}%` } },
        { auteur: { [Op.like]: `%${search}%` } },
        { code_barre: { [Op.like]: `%${search}%` } },
        { ean: { [Op.like]: `%${search}%` } },
        ...(eanJeuIds.length > 0 ? [{ id: { [Op.in]: eanJeuIds } }] : [])
      ];
    }

    // Configuration de la requête
    const queryOptions = {
      where,
      limit: clampLimit(limit),
      offset: parseInt(offset) || 0,
      order: [['titre', 'ASC']],
      distinct: true
    };

    // Inclure les références si demandé
    if (include_refs === 'true') {
      queryOptions.include = INCLUDE_REFS;
    }

    // Filtres par ID de référentiel (nécessite des sous-requêtes)
    if (categorie_id) {
      const jeuIds = await JeuCategorie.findAll({
        attributes: ['jeu_id'],
        where: { categorie_id: parseInt(categorie_id) }
      });
      where.id = { [Op.in]: jeuIds.map(j => j.jeu_id) };
    }

    if (theme_id) {
      const jeuIds = await JeuTheme.findAll({
        attributes: ['jeu_id'],
        where: { theme_id: parseInt(theme_id) }
      });
      if (where.id) {
        where.id[Op.in] = where.id[Op.in].filter(id =>
          jeuIds.map(j => j.jeu_id).includes(id)
        );
      } else {
        where.id = { [Op.in]: jeuIds.map(j => j.jeu_id) };
      }
    }

    if (mecanisme_id) {
      const jeuIds = await JeuMecanisme.findAll({
        attributes: ['jeu_id'],
        where: { mecanisme_id: parseInt(mecanisme_id) }
      });
      if (where.id) {
        where.id[Op.in] = where.id[Op.in].filter(id =>
          jeuIds.map(j => j.jeu_id).includes(id)
        );
      } else {
        where.id = { [Op.in]: jeuIds.map(j => j.jeu_id) };
      }
    }

    const { count, rows } = await Jeu.findAndCountAll(queryOptions);
    await exemplaireService.attacherCompteurs('jeu', rows);

    res.json({
      jeux: rows,
      pagination: {
        total: count,
        page: parseInt(page),
        limit: clampLimit(limit),
        totalPages: Math.ceil(count / clampLimit(limit))
      }
    });
  } catch (error) {
    logger.error('Get jeux error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Get jeu by ID with emprunts history and all references
 * GET /api/jeux/:id
 */
const getJeuById = async (req, res) => {
  try {
    const { id } = req.params;

    const jeu = await Jeu.findByPk(id, {
      include: [
        ...INCLUDE_REFS,
        {
          model: Emprunt,
          as: 'emprunts',
          include: [{
            model: Utilisateur,
            as: 'utilisateur'
          }],
          order: [['date_emprunt', 'DESC']],
          limit: 10
        },
        {
          model: JeuEan,
          as: 'eans',
          attributes: ['id', 'ean', 'principal', 'source']
        }
      ]
    });

    if (!jeu) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Jeu not found'
      });
    }

    await exemplaireService.attacherCompteurs('jeu', [jeu]);
    res.json({ jeu });
  } catch (error) {
    logger.error('Get jeu error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Synchronise les relations many-to-many pour un jeu
 */
// Relations many-to-many d'un jeu : clé du payload → table de jonction + colonne cible
const JEU_RELATIONS = [
  { key: 'categorie_ids', model: JeuCategorie, targetField: 'categorie_id' },
  { key: 'theme_ids', model: JeuTheme, targetField: 'theme_id' },
  { key: 'mecanisme_ids', model: JeuMecanisme, targetField: 'mecanisme_id' },
  { key: 'langue_ids', model: JeuLangue, targetField: 'langue_id' },
  { key: 'editeur_ids', model: JeuEditeur, targetField: 'editeur_id' },
  { key: 'auteur_ids', model: JeuAuteur, targetField: 'auteur_id' },
  { key: 'illustrateur_ids', model: JeuIllustrateur, targetField: 'illustrateur_id' }
];

/**
 * Synchronise les relations many-to-many d'un jeu.
 * Une clé absente du payload laisse la relation inchangée ; un tableau vide la vide.
 * @param {Object} jeu - instance Jeu
 * @param {Object} data - payload contenant les tableaux *_ids
 * @param {import('sequelize').Transaction} [transaction]
 */
async function syncJeuRelations(jeu, data, transaction) {
  for (const relation of JEU_RELATIONS) {
    if (data[relation.key] === undefined) continue;
    await syncManyToMany(relation.model, {
      ownerField: 'jeu_id',
      ownerId: jeu.id,
      targetField: relation.targetField,
      ids: data[relation.key],
      transaction
    });
  }
}

/**
 * Synchronise les EAN multiples pour un jeu
 * @param {number} jeuId - ID du jeu
 * @param {Array} eans - Liste des EAN [{ean, principal, id?}, ...]
 */
async function syncJeuEans(jeuId, eans, transaction) {
  if (!eans || !Array.isArray(eans)) return;

  // Recuperer les EAN existants pour ce jeu
  const existingEans = await JeuEan.findAll({ where: { jeu_id: jeuId }, transaction });
  const existingEanMap = new Map(existingEans.map(e => [e.ean, e]));

  // EAN a garder (presents dans la nouvelle liste)
  const newEanSet = new Set(eans.map(e => e.ean?.trim()).filter(Boolean));

  // Supprimer les EAN qui ne sont plus dans la liste
  for (const existing of existingEans) {
    if (!newEanSet.has(existing.ean)) {
      await existing.destroy({ transaction });
    }
  }

  // Ajouter ou mettre a jour les EAN
  for (const eanData of eans) {
    const eanValue = eanData.ean?.trim();
    if (!eanValue) continue;

    const existing = existingEanMap.get(eanValue);
    if (existing) {
      // Mettre a jour si le statut principal a change
      if (existing.principal !== eanData.principal) {
        existing.principal = eanData.principal;
        await existing.save({ transaction });
      }
    } else {
      // Creer le nouvel EAN (ignorer si deja utilise par un autre jeu)
      try {
        await JeuEan.create({
          jeu_id: jeuId,
          ean: eanValue,
          principal: eanData.principal || false,
          source: 'manuel'
        }, { transaction });
      } catch (error) {
        if (!error.message.includes('Duplicate') && !error.message.includes('UNIQUE')) {
          throw error;
        }
        // EAN deja utilise par un autre jeu - ignorer silencieusement
        logger.warn(`EAN ${eanValue} deja utilise par un autre jeu`);
      }
    }
  }
}

/**
 * Create new jeu
 * POST /api/jeux
 */
const createJeu = async (req, res) => {
  try {
    const {
      titre, editeur, auteur, annee_sortie, age_min,
      nb_joueurs_min, nb_joueurs_max, duree_partie,
      categorie, categories, themes, mecanismes, langues,
      description, regles_url, image_url,
      emplacement, emplacement_id, gamme_id,
      date_acquisition, prix_achat, prix_indicatif, notes,
      sous_titre, type_jeu, illustrateur, univers, dimensions, poids,
      gratuit, etat, proprietaire, cadeau, prive, protege, organise,
      personnalise, figurines_peintes, reference, referent, ean, id_externe,
      // Relations normalisées (tableaux d'IDs)
      categorie_ids, theme_ids, mecanisme_ids, langue_ids,
      editeur_ids, auteur_ids, illustrateur_ids,
      // EAN multiples
      eans
    } = req.body;

    // Validate required fields
    if (!titre) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'Titre is required'
      });
    }


    // Doublon de notice : meme EAN / ISBN deja catalogue → 409 (l'interface propose d'ajouter un exemplaire)
    const doublon = await exemplaireService.trouverNoticeParIdentifiant('jeu', req.body, { structureId: req.structureId });
    if (doublon && !req.body.forcer_doublon) {
      return res.status(409).json({
        error: 'Doublon',
        code: 'NOTICE_EXISTANTE',
        message: `Le jeu « ${doublon.titre} » existe déjà avec cet identifiant (${doublon.nb_exemplaires} exemplaire(s))`,
        type: 'jeu',
        article: doublon
      });
    }

    // Création + relations + exemplaires dans une même transaction (tout ou rien)
    let exemplairesCrees = [];
    const jeu = await withTransaction(sequelize, async (transaction) => {
      const nouveauJeu = await Jeu.create({
        titre,
        sous_titre,
        type_jeu,
        // Champs texte (rétrocompatibilité)
        editeur,
        auteur,
        illustrateur,
        // Champs multi-valeurs texte (rétrocompatibilité)
        categories: categorie || categories,
        themes,
        mecanismes,
        langues,
        // Infos de base
        annee_sortie,
        age_min,
        nb_joueurs_min,
        nb_joueurs_max,
        duree_partie,
        univers,
        // Physique
        dimensions,
        poids,
        // Prix
        prix_indicatif,
        prix_achat,
        gratuit,
        // Gestion
        description,
        regles_url,
        image_url,
        statut: 'disponible',
        etat,
        emplacement,
        emplacement_id,
        gamme_id,
        date_acquisition,
        proprietaire,
        cadeau,
        // Flags
        prive,
        protege,
        organise,
        personnalise,
        figurines_peintes,
        // Notes
        notes,
        reference,
        referent,
        // Identifiants externes
        ean,
        id_externe,
        // Structure proprietaire
        structure_id: req.structureId || null
      }, { transaction });

      // Synchroniser les relations many-to-many
      await syncJeuRelations(nouveauJeu, {
        categorie_ids, theme_ids, mecanisme_ids, langue_ids,
        editeur_ids, auteur_ids, illustrateur_ids
      }, transaction);

      // Synchroniser les EAN multiples
      if (eans && eans.length > 0) {
        await syncJeuEans(nouveauJeu.id, eans, transaction);
      }

      // Exemplaires physiques (1 par defaut, 0 autorise, ou liste detaillee)
      exemplairesCrees = await exemplaireService.creerExemplairesInitiaux('jeu', nouveauJeu, req.body, {
        userId: req.user?.id,
        structureId: req.structureId || null,
        transaction
      });

      return nouveauJeu;
    });

    // Recharger avec les associations
    const jeuComplet = await Jeu.findByPk(jeu.id, {
      include: [...INCLUDE_REFS, { model: JeuEan, as: 'eans', attributes: ['id', 'ean', 'principal', 'source'] }]
    });
    await exemplaireService.attacherCompteurs('jeu', [jeuComplet]);

    res.status(201).json({
      message: 'Jeu created successfully',
      jeu: jeuComplet,
      exemplaires: exemplairesCrees
    });
  } catch (error) {
    logger.error('Create jeu error:', error);

    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        error: 'Doublon',
        code: 'NOTICE_EXISTANTE',
        message: 'Un jeu avec le même EAN existe déjà dans cette structure'
      });
    }

    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({
        error: 'Validation error',
        message: error.errors.map(e => e.message).join(', ')
      });
    }

    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Update jeu
 * PUT /api/jeux/:id
 */
const updateJeu = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      titre, editeur, auteur, annee_sortie, age_min,
      nb_joueurs_min, nb_joueurs_max, duree_partie,
      categorie, categories, themes, mecanismes, langues,
      description, regles_url, image_url,
      emplacement, emplacement_id, gamme_id,
      date_acquisition, prix_achat, prix_indicatif, notes,
      sous_titre, type_jeu, illustrateur, univers, dimensions, poids,
      gratuit, etat, proprietaire, cadeau, prive, protege, organise,
      personnalise, figurines_peintes, reference, referent, ean, id_externe,
      // Relations normalisées
      categorie_ids, theme_ids, mecanisme_ids, langue_ids,
      editeur_ids, auteur_ids, illustrateur_ids,
      // EAN multiples
      eans
    } = req.body;

    const jeu = await Jeu.findByPk(id);

    if (!jeu) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Jeu not found'
      });
    }

    // Update scalar fields
    if (titre) jeu.titre = titre;
    if (sous_titre !== undefined) jeu.sous_titre = sous_titre;
    if (type_jeu !== undefined) jeu.type_jeu = type_jeu;
    if (editeur !== undefined) jeu.editeur = editeur;
    if (auteur !== undefined) jeu.auteur = auteur;
    if (illustrateur !== undefined) jeu.illustrateur = illustrateur;
    if (annee_sortie !== undefined) jeu.annee_sortie = annee_sortie;
    if (age_min !== undefined) jeu.age_min = age_min;
    if (nb_joueurs_min !== undefined) jeu.nb_joueurs_min = nb_joueurs_min;
    if (nb_joueurs_max !== undefined) jeu.nb_joueurs_max = nb_joueurs_max;
    if (duree_partie !== undefined) jeu.duree_partie = duree_partie;
    // Multi-valeurs texte (rétrocompatibilité)
    if (categorie !== undefined) jeu.categories = categorie;
    if (categories !== undefined) jeu.categories = categories;
    if (themes !== undefined) jeu.themes = themes;
    if (mecanismes !== undefined) jeu.mecanismes = mecanismes;
    if (langues !== undefined) jeu.langues = langues;
    if (univers !== undefined) jeu.univers = univers;
    // Physique
    if (dimensions !== undefined) jeu.dimensions = dimensions;
    if (poids !== undefined) jeu.poids = poids;
    // Prix
    if (prix_indicatif !== undefined) jeu.prix_indicatif = prix_indicatif;
    if (prix_achat !== undefined) jeu.prix_achat = prix_achat;
    if (gratuit !== undefined) jeu.gratuit = gratuit;
    // Gestion
    if (description !== undefined) jeu.description = description;
    if (regles_url !== undefined) jeu.regles_url = regles_url;
    if (image_url !== undefined) jeu.image_url = image_url;
    // Le statut de la notice est derive de ses exemplaires : ignore ici
    if (etat !== undefined) jeu.etat = etat;
    if (emplacement !== undefined) jeu.emplacement = emplacement;
    if (emplacement_id !== undefined) jeu.emplacement_id = emplacement_id;
    if (gamme_id !== undefined) jeu.gamme_id = gamme_id;
    if (date_acquisition !== undefined) jeu.date_acquisition = date_acquisition;
    if (proprietaire !== undefined) jeu.proprietaire = proprietaire;
    if (cadeau !== undefined) jeu.cadeau = cadeau;
    // Flags
    if (prive !== undefined) jeu.prive = prive;
    if (protege !== undefined) jeu.protege = protege;
    if (organise !== undefined) jeu.organise = organise;
    if (personnalise !== undefined) jeu.personnalise = personnalise;
    if (figurines_peintes !== undefined) jeu.figurines_peintes = figurines_peintes;
    // Notes
    if (notes !== undefined) jeu.notes = notes;
    if (reference !== undefined) jeu.reference = reference;
    if (referent !== undefined) jeu.referent = referent;
    // Identifiants
    if (ean !== undefined) jeu.ean = ean;
    if (id_externe !== undefined) jeu.id_externe = id_externe;

    // Sauvegarde + relations dans une même transaction (tout ou rien)
    await withTransaction(sequelize, async (transaction) => {
      await jeu.save({ transaction });

      // Synchroniser les relations many-to-many
      await syncJeuRelations(jeu, {
        categorie_ids, theme_ids, mecanisme_ids, langue_ids,
        editeur_ids, auteur_ids, illustrateur_ids
      }, transaction);

      // Synchroniser les EAN multiples
      if (eans !== undefined) {
        await syncJeuEans(jeu.id, eans, transaction);
      }
    });

    // Recharger avec les associations
    const jeuComplet = await Jeu.findByPk(jeu.id, {
      include: [...INCLUDE_REFS, { model: JeuEan, as: 'eans', attributes: ['id', 'ean', 'principal', 'source'] }]
    });

    res.json({
      message: 'Jeu updated successfully',
      jeu: jeuComplet
    });
  } catch (error) {
    logger.error('Update jeu error:', error);

    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({
        error: 'Validation error',
        message: error.errors.map(e => e.message).join(', ')
      });
    }

    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Delete jeu
 * DELETE /api/jeux/:id
 */
const deleteJeu = async (req, res) => {
  try {
    const { id } = req.params;

    const jeu = await Jeu.findByPk(id);

    if (!jeu) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Jeu not found'
      });
    }

    // Check if jeu has active emprunts
    const activeEmprunts = await Emprunt.count({
      where: {
        jeu_id: id,
        statut: { [Op.in]: ['en_cours', 'en_retard'] }
      }
    });

    if (activeEmprunts > 0) {
      return res.status(400).json({
        error: 'Cannot delete',
        message: 'Jeu is currently borrowed. Please wait for return.'
      });
    }

    await jeu.destroy();

    res.json({
      message: 'Jeu deleted successfully'
    });
  } catch (error) {
    logger.error('Delete jeu error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Get available categories (from normalized table)
 * GET /api/jeux/categories
 */
const getCategories = async (req, res) => {
  try {
    // Utiliser la table normalisée si elle contient des données
    const normalizedCategories = await Categorie.findAll({
      where: { actif: true },
      order: [['nom', 'ASC']]
    });

    if (normalizedCategories.length > 0) {
      return res.json({
        categories: normalizedCategories.map(c => c.nom),
        categoriesRef: normalizedCategories
      });
    }

    // Fallback: extraire depuis le champ texte (rétrocompatibilité)
    const jeux = await Jeu.findAll({
      attributes: ['categories'],
      where: { categories: { [Op.ne]: null } }
    });

    const categoriesSet = new Set();
    jeux.forEach(j => {
      if (j.categories) {
        j.categories.split(',').forEach(c => {
          const trimmed = c.trim();
          if (trimmed) categoriesSet.add(trimmed);
        });
      }
    });

    const categories = Array.from(categoriesSet).sort();

    res.json({
      categories,
      categoriesRef: categories.map((nom, idx) => ({ id: idx + 1, nom }))
    });
  } catch (error) {
    logger.error('Get categories error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Lookup game info from EAN barcode
 * POST /api/jeux/lookup-ean
 * Body: { ean: "3558380077992" } or { title: "Catan" }
 */
const lookupEAN = async (req, res) => {
  try {
    const { ean, title } = req.body;

    if (!ean && !title) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'EAN ou titre requis'
      });
    }

    let result;

    if (ean) {
      logger.info(`[API] Lookup EAN: ${ean}`);
      result = await eanLookupService.lookupEAN(ean);
    } else {
      logger.info(`[API] Lookup Title: ${title}`);
      result = await eanLookupService.lookupByTitle(title);
    }

    // Si pas de resultat, retourner un objet standard
    if (!result || !result.found) {
      return res.json({
        found: false,
        source: 'not_found',
        jeu: null,
        message: ean
          ? `Aucun jeu trouve pour le code EAN ${ean}`
          : `Aucun jeu trouve pour "${title}"`
      });
    }

    res.json(result);

  } catch (error) {
    logger.error('Lookup EAN error:', error);
    // Retourner un resultat non-trouve plutot qu'une erreur 500
    res.json({
      found: false,
      source: 'error',
      jeu: null,
      message: `Erreur de recherche: ${error.message}`
    });
  }
};

/**
 * Trouve un jeu par EAN (cherche dans jeu_eans et jeux.ean)
 * @param {string} ean - Code EAN a rechercher
 * @returns {Promise<Jeu|null>} Le jeu trouve ou null
 */
const findJeuByEan = async (ean) => {
  if (!ean) return null;

  // Chercher dans jeu_eans d'abord (EAN alternatifs)
  const jeuEan = await JeuEan.findOne({
    where: { ean: ean.trim() },
    include: [{
      model: Jeu,
      as: 'jeu',
      include: INCLUDE_REFS
    }]
  });

  if (jeuEan && jeuEan.jeu) {
    return jeuEan.jeu;
  }

  // Fallback: chercher dans jeux.ean (compatibilite)
  return await Jeu.findOne({
    where: { ean: ean.trim() },
    include: INCLUDE_REFS
  });
};

module.exports = {
  getAllJeux,
  getJeuById,
  createJeu,
  updateJeu,
  deleteJeu,
  getCategories,
  lookupEAN,
  findJeuByEan
};
