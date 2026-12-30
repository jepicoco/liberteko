/**
 * Limites Emprunt Controller
 * Paramétrage des limites d'emprunt par structure et par genre
 *
 * Monté sur /api/parametres/limites-emprunt (voir routes/limitesEmprunt.js)
 */

const {
  LimiteEmpruntGenre, ParametresFront, ParametresFrontStructure,
  Categorie, GenreLitteraire, GenreFilm, GenreMusical
} = require('../models');
const logger = require('../utils/logger');
const { safeErrorMessage } = require('../utils/httpError');

/**
 * Helper: Get or create ParametresFrontStructure for a given structure_id
 */
async function getOrCreateStructureParams(structureId) {
  if (!structureId) {
    return null;
  }

  let params = await ParametresFrontStructure.findOne({
    where: { structure_id: structureId }
  });

  if (!params) {
    params = await ParametresFrontStructure.create({
      structure_id: structureId
    });
  }

  return params;
}

// Mapping module -> modèle de genres
const GENRE_MODELS = {
  ludotheque: { model: Categorie, label: 'Catégories' },
  bibliotheque: { model: GenreLitteraire, label: 'Genres littéraires' },
  filmotheque: { model: GenreFilm, label: 'Genres de films' },
  discotheque: { model: GenreMusical, label: 'Genres musicaux' }
};

/**
 * GET /api/parametres/limites-emprunt
 */
const getLimites = async (req, res) => {
  try {
    const structureId = req.structureId || null;
    let params;

    if (structureId) {
      // Paramètres spécifiques à la structure
      params = await getOrCreateStructureParams(parseInt(structureId));
    } else {
      // Fallback sur les paramètres globaux
      params = await ParametresFront.getParametres();
    }

    // Extraire les paramètres de limites
    const modules = ['ludotheque', 'bibliotheque', 'filmotheque', 'discotheque'];
    const limitesGenerales = {};

    for (const mod of modules) {
      limitesGenerales[mod] = {
        limite: params[`limite_emprunt_${mod}`] || 5,
        limiteNouveaute: params[`limite_emprunt_nouveaute_${mod}`] || 1,
        bloquante: params[`limite_emprunt_bloquante_${mod}`] !== false,
        actif: params[`limite_emprunt_active_${mod}`] !== false
      };
    }

    // Récupérer les limites par genre pour cette structure
    const whereClause = structureId
      ? { structure_id: parseInt(structureId) }
      : { structure_id: null };
    const limitesGenre = await LimiteEmpruntGenre.findAll({
      where: whereClause,
      order: [['module', 'ASC'], ['genre_nom', 'ASC']]
    });

    res.json({
      limitesGenerales,
      limitesGenre,
      structureId: structureId ? parseInt(structureId) : null
    });
  } catch (error) {
    logger.error('Get limites emprunt error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * PUT /api/parametres/limites-emprunt
 */
const updateLimites = async (req, res) => {
  try {
    const { limitesGenerales } = req.body;
    const structureId = req.structureId || null;

    if (!limitesGenerales) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'limitesGenerales est requis'
      });
    }

    let params;
    if (structureId) {
      // Paramètres spécifiques à la structure
      params = await getOrCreateStructureParams(parseInt(structureId));
    } else {
      // Fallback sur les paramètres globaux
      params = await ParametresFront.getParametres();
    }

    const modules = ['ludotheque', 'bibliotheque', 'filmotheque', 'discotheque'];

    for (const mod of modules) {
      if (limitesGenerales[mod]) {
        if (limitesGenerales[mod].limite !== undefined) {
          params[`limite_emprunt_${mod}`] = limitesGenerales[mod].limite;
        }
        if (limitesGenerales[mod].limiteNouveaute !== undefined) {
          params[`limite_emprunt_nouveaute_${mod}`] = limitesGenerales[mod].limiteNouveaute;
        }
        if (limitesGenerales[mod].bloquante !== undefined) {
          params[`limite_emprunt_bloquante_${mod}`] = limitesGenerales[mod].bloquante;
        }
        if (limitesGenerales[mod].actif !== undefined) {
          params[`limite_emprunt_active_${mod}`] = limitesGenerales[mod].actif;
        }
      }
    }

    await params.save();

    res.json({
      message: 'Paramètres de limites mis à jour',
      limitesGenerales,
      structureId: structureId ? parseInt(structureId) : null
    });
  } catch (error) {
    logger.error('Update limites emprunt error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * GET /api/parametres/limites-emprunt/genres/:module
 */
const getLimitesGenres = async (req, res) => {
  try {
    const { module } = req.params;

    if (!GENRE_MODELS[module]) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'Module invalide'
      });
    }

    const limites = await LimiteEmpruntGenre.findAll({
      where: { module },
      order: [['genre_nom', 'ASC']]
    });

    res.json({ limites });
  } catch (error) {
    logger.error('Get limites genre error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * GET /api/parametres/limites-emprunt/genres-disponibles/:module
 */
const getGenresDisponibles = async (req, res) => {
  try {
    const { module } = req.params;
    const structureId = req.structureId || null;

    if (!GENRE_MODELS[module]) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'Module invalide'
      });
    }

    const GenreModel = GENRE_MODELS[module].model;

    // Récupérer tous les genres actifs
    const genres = await GenreModel.findAll({
      where: { actif: true },
      attributes: ['id', 'nom'],
      order: [['nom', 'ASC']]
    });

    // Récupérer les genres déjà configurés pour cette structure
    const whereClause = structureId
      ? { module, structure_id: parseInt(structureId) }
      : { module, structure_id: null };
    const limitesExistantes = await LimiteEmpruntGenre.findAll({
      where: whereClause,
      attributes: ['genre_id']
    });

    const genresConfigures = new Set(limitesExistantes.map(l => l.genre_id));

    // Filtrer pour ne garder que les genres non configurés
    const genresDisponibles = genres.filter(g => !genresConfigures.has(g.id));

    res.json({
      module,
      label: GENRE_MODELS[module].label,
      genres: genresDisponibles
    });
  } catch (error) {
    logger.error('Get genres disponibles error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * POST /api/parametres/limites-emprunt/genres
 */
const createLimiteGenre = async (req, res) => {
  try {
    const { module, genre_id, limite_max } = req.body;
    const structureId = req.structureId || null;

    if (!module || !genre_id || limite_max === undefined) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'module, genre_id et limite_max sont requis'
      });
    }

    if (!GENRE_MODELS[module]) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'Module invalide'
      });
    }

    // Vérifier que le genre existe
    const GenreModel = GENRE_MODELS[module].model;
    const genre = await GenreModel.findByPk(genre_id);

    if (!genre) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Genre introuvable'
      });
    }

    // Vérifier qu'il n'existe pas déjà pour cette structure
    const whereClause = structureId
      ? { module, genre_id, structure_id: parseInt(structureId) }
      : { module, genre_id, structure_id: null };
    const existante = await LimiteEmpruntGenre.findOne({
      where: whereClause
    });

    if (existante) {
      return res.status(400).json({
        error: 'Duplicate',
        message: 'Une limite existe déjà pour ce genre'
      });
    }

    // Créer la limite
    const limite = await LimiteEmpruntGenre.create({
      structure_id: structureId ? parseInt(structureId) : null,
      module,
      genre_id,
      genre_nom: genre.nom,
      limite_max,
      actif: true
    });

    res.status(201).json({
      message: 'Limite par genre créée',
      limite
    });
  } catch (error) {
    logger.error('Create limite genre error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * PUT /api/parametres/limites-emprunt/genres/:id
 */
const updateLimiteGenre = async (req, res) => {
  try {
    const { id } = req.params;
    const { limite_max, actif } = req.body;

    const limite = await LimiteEmpruntGenre.findByPk(id);

    if (!limite) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Limite introuvable'
      });
    }

    if (limite_max !== undefined) limite.limite_max = limite_max;
    if (actif !== undefined) limite.actif = actif;

    await limite.save();

    res.json({
      message: 'Limite par genre mise à jour',
      limite
    });
  } catch (error) {
    logger.error('Update limite genre error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * DELETE /api/parametres/limites-emprunt/genres/:id
 */
const deleteLimiteGenre = async (req, res) => {
  try {
    const { id } = req.params;

    const limite = await LimiteEmpruntGenre.findByPk(id);

    if (!limite) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Limite introuvable'
      });
    }

    await limite.destroy();

    res.json({
      message: 'Limite par genre supprimée'
    });
  } catch (error) {
    logger.error('Delete limite genre error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

module.exports = {
  getLimites,
  updateLimites,
  getLimitesGenres,
  getGenresDisponibles,
  createLimiteGenre,
  updateLimiteGenre,
  deleteLimiteGenre
};
