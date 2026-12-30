/**
 * Routes pour la gestion des limites de reservation
 *
 * GET    /api/parametres/limites-reservation            - Liste tous les parametres de limites
 * PUT    /api/parametres/limites-reservation            - Met a jour les parametres generaux
 * GET    /api/parametres/limites-reservation/genres/:module - Liste les limites par genre pour un module
 * POST   /api/parametres/limites-reservation/genres     - Creer une limite par genre
 * PUT    /api/parametres/limites-reservation/genres/:id - Modifier une limite par genre
 * DELETE /api/parametres/limites-reservation/genres/:id - Supprimer une limite par genre
 * GET    /api/parametres/limites-reservation/genres-disponibles/:module - Liste les genres disponibles
 */

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const { checkRole } = require('../middleware/checkRole');
const { structureContext } = require('../middleware/structureContext');
const limitesReservationController = require('../controllers/limitesReservationController');

/**
 * GET /api/parametres/limites-reservation
 * Recupere tous les parametres de limites (generaux + par genre)
 * Si X-Structure-Id est fourni, utilise les parametres de la structure
 */
router.get('/', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesReservationController.getLimites);

/**
 * PUT /api/parametres/limites-reservation
 * Met a jour les parametres generaux de limites
 * Si X-Structure-Id est fourni, met a jour les parametres de la structure
 */
router.put('/', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesReservationController.updateLimites);

/**
 * GET /api/parametres/limites-reservation/genres/:module
 * Liste les limites par genre pour un module specifique
 */
router.get('/genres/:module', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesReservationController.getLimitesGenres);

/**
 * GET /api/parametres/limites-reservation/genres-disponibles/:module
 * Liste les genres disponibles pour un module (pour ajout de nouvelles limites)
 */
router.get('/genres-disponibles/:module', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesReservationController.getGenresDisponibles);

/**
 * POST /api/parametres/limites-reservation/genres
 * Creer une nouvelle limite par genre
 */
router.post('/genres', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesReservationController.createLimiteGenre);

/**
 * PUT /api/parametres/limites-reservation/genres/:id
 * Modifier une limite par genre
 */
router.put('/genres/:id', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesReservationController.updateLimiteGenre);

/**
 * DELETE /api/parametres/limites-reservation/genres/:id
 * Supprimer une limite par genre
 */
router.delete('/genres/:id', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesReservationController.deleteLimiteGenre);

module.exports = router;
