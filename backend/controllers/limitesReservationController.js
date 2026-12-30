/**
 * Limites Reservation Controller
 * Paramétrage des limites de réservation par structure et par genre
 *
 * Monté sur /api/parametres/limites-reservation (voir routes/limitesReservation.js)
 */

const {
  LimiteReservationGenre, ParametresFront, ParametresFrontStructure,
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

// Mapping module -> modele de genres
const GENRE_MODELS = {
  ludotheque: { model: Categorie, label: 'Categories' },
  bibliotheque: { model: GenreLitteraire, label: 'Genres litteraires' },
  filmotheque: { model: GenreFilm, label: 'Genres de films' },
  discotheque: { model: GenreMusical, label: 'Genres musicaux' }
};

/**
 * GET /api/parametres/limites-reservation
 */
const getLimites = async (req, res) => {
  try {
    const structureId = req.structureId || null;
    let params;

    if (structureId) {
      // Parametres specifiques a la structure
      params = await getOrCreateStructureParams(parseInt(structureId));
    } else {
      // Fallback sur les parametres globaux
      params = await ParametresFront.getParametres();
    }

    // Extraire les parametres de limites
    const modules = ['ludotheque', 'bibliotheque', 'filmotheque', 'discotheque'];
    const limitesGenerales = {};

    for (const mod of modules) {
      limitesGenerales[mod] = {
        limite: params[`limite_reservation_${mod}`] || 2,
        limiteNouveaute: params[`limite_reservation_nouveaute_${mod}`] || 0,
        joursExpiration: params[`reservation_expiration_jours_${mod}`] || 15,
        actif: params[`reservation_active_${mod}`] !== false
      };
    }

    // Module reservations global (from global params)
    const globalParams = await ParametresFront.getParametres();
    const moduleReservationsActif = globalParams.module_reservations !== false;

    // Recuperer les limites par genre pour cette structure
    const genreWhereClause = structureId
      ? { structure_id: parseInt(structureId) }
      : { structure_id: null };
    const limitesGenre = await LimiteReservationGenre.findAll({
      where: genreWhereClause,
      order: [['module', 'ASC'], ['genre_nom', 'ASC']]
    });

    res.json({
      moduleReservationsActif,
      limitesGenerales,
      limitesGenre,
      structureId: structureId ? parseInt(structureId) : null
    });
  } catch (error) {
    logger.error('Get limites reservation error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * PUT /api/parametres/limites-reservation
 */
const updateLimites = async (req, res) => {
  try {
    const { limitesGenerales, moduleReservationsActif } = req.body;
    const structureId = req.structureId || null;

    let params;
    if (structureId) {
      // Parametres specifiques a la structure
      params = await getOrCreateStructureParams(parseInt(structureId));
    } else {
      // Fallback sur les parametres globaux
      params = await ParametresFront.getParametres();
    }

    const modules = ['ludotheque', 'bibliotheque', 'filmotheque', 'discotheque'];

    // Module reservations global (only update global params, not structure params)
    if (moduleReservationsActif !== undefined && !structureId) {
      params.module_reservations = moduleReservationsActif;
    }

    // Limites par module
    if (limitesGenerales) {
      for (const mod of modules) {
        if (limitesGenerales[mod]) {
          if (limitesGenerales[mod].limite !== undefined) {
            params[`limite_reservation_${mod}`] = limitesGenerales[mod].limite;
          }
          if (limitesGenerales[mod].limiteNouveaute !== undefined) {
            params[`limite_reservation_nouveaute_${mod}`] = limitesGenerales[mod].limiteNouveaute;
          }
          if (limitesGenerales[mod].joursExpiration !== undefined) {
            params[`reservation_expiration_jours_${mod}`] = limitesGenerales[mod].joursExpiration;
          }
          if (limitesGenerales[mod].actif !== undefined) {
            params[`reservation_active_${mod}`] = limitesGenerales[mod].actif;
          }
        }
      }
    }

    await params.save();

    // Get global moduleReservationsActif for response
    const globalParams = structureId ? await ParametresFront.getParametres() : params;

    res.json({
      message: 'Parametres de limites de reservation mis a jour',
      limitesGenerales,
      moduleReservationsActif: globalParams.module_reservations,
      structureId: structureId ? parseInt(structureId) : null
    });
  } catch (error) {
    logger.error('Update limites reservation error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * GET /api/parametres/limites-reservation/genres/:module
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

    const limites = await LimiteReservationGenre.findAll({
      where: { module },
      order: [['genre_nom', 'ASC']]
    });

    res.json({ limites });
  } catch (error) {
    logger.error('Get limites genre reservation error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * GET /api/parametres/limites-reservation/genres-disponibles/:module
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

    // Recuperer tous les genres actifs
    const genres = await GenreModel.findAll({
      where: { actif: true },
      attributes: ['id', 'nom'],
      order: [['nom', 'ASC']]
    });

    // Recuperer les genres deja configures pour cette structure
    const whereClause = structureId
      ? { module, structure_id: parseInt(structureId) }
      : { module, structure_id: null };
    const limitesExistantes = await LimiteReservationGenre.findAll({
      where: whereClause,
      attributes: ['genre_id']
    });

    const genresConfigures = new Set(limitesExistantes.map(l => l.genre_id));

    // Filtrer pour ne garder que les genres non configures
    const genresDisponibles = genres.filter(g => !genresConfigures.has(g.id));

    res.json({
      module,
      label: GENRE_MODELS[module].label,
      genres: genresDisponibles
    });
  } catch (error) {
    logger.error('Get genres disponibles reservation error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * POST /api/parametres/limites-reservation/genres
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

    // Verifier que le genre existe
    const GenreModel = GENRE_MODELS[module].model;
    const genre = await GenreModel.findByPk(genre_id);

    if (!genre) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Genre introuvable'
      });
    }

    // Verifier qu'il n'existe pas deja pour cette structure
    const whereClause = structureId
      ? { module, genre_id, structure_id: parseInt(structureId) }
      : { module, genre_id, structure_id: null };
    const existante = await LimiteReservationGenre.findOne({
      where: whereClause
    });

    if (existante) {
      return res.status(400).json({
        error: 'Duplicate',
        message: 'Une limite existe deja pour ce genre'
      });
    }

    // Creer la limite
    const limite = await LimiteReservationGenre.create({
      structure_id: structureId ? parseInt(structureId) : null,
      module,
      genre_id,
      genre_nom: genre.nom,
      limite_max,
      actif: true
    });

    res.status(201).json({
      message: 'Limite par genre creee',
      limite
    });
  } catch (error) {
    logger.error('Create limite genre reservation error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * PUT /api/parametres/limites-reservation/genres/:id
 */
const updateLimiteGenre = async (req, res) => {
  try {
    const { id } = req.params;
    const { limite_max, actif } = req.body;

    const limite = await LimiteReservationGenre.findByPk(id);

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
      message: 'Limite par genre mise a jour',
      limite
    });
  } catch (error) {
    logger.error('Update limite genre reservation error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * DELETE /api/parametres/limites-reservation/genres/:id
 */
const deleteLimiteGenre = async (req, res) => {
  try {
    const { id } = req.params;

    const limite = await LimiteReservationGenre.findByPk(id);

    if (!limite) {
      return res.status(404).json({
        error: 'Not found',
        message: 'Limite introuvable'
      });
    }

    await limite.destroy();

    res.json({
      message: 'Limite par genre supprimee'
    });
  } catch (error) {
    logger.error('Delete limite genre reservation error:', error);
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
