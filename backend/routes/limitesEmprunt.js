/**
 * Routes pour la gestion des limites d'emprunt
 *
 * GET    /api/parametres/limites-emprunt            - Liste tous les paramètres de limites
 * GET    /api/parametres/limites-emprunt/genres/:module - Liste les limites par genre pour un module
 * POST   /api/parametres/limites-emprunt/genres     - Créer une limite par genre
 * PUT    /api/parametres/limites-emprunt/genres/:id - Modifier une limite par genre
 * DELETE /api/parametres/limites-emprunt/genres/:id - Supprimer une limite par genre
 * GET    /api/parametres/limites-emprunt/genres-disponibles/:module - Liste les genres disponibles
 */

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const { checkRole } = require('../middleware/checkRole');
const { structureContext } = require('../middleware/structureContext');
const limitesEmpruntController = require('../controllers/limitesEmpruntController');

/**
 * GET /api/parametres/limites-emprunt
 * Récupère tous les paramètres de limites (généraux + par genre)
 * Si X-Structure-Id est fourni, utilise les paramètres de la structure
 */
router.get('/', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesEmpruntController.getLimites);

/**
 * PUT /api/parametres/limites-emprunt
 * Met à jour les paramètres généraux de limites
 * Si X-Structure-Id est fourni, met à jour les paramètres de la structure
 */
router.put('/', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesEmpruntController.updateLimites);

/**
 * GET /api/parametres/limites-emprunt/genres/:module
 * Liste les limites par genre pour un module spécifique
 */
router.get('/genres/:module', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesEmpruntController.getLimitesGenres);

/**
 * GET /api/parametres/limites-emprunt/genres-disponibles/:module
 * Liste les genres disponibles pour un module (pour ajout de nouvelles limites)
 */
router.get('/genres-disponibles/:module', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesEmpruntController.getGenresDisponibles);

/**
 * POST /api/parametres/limites-emprunt/genres
 * Créer une nouvelle limite par genre
 */
router.post('/genres', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesEmpruntController.createLimiteGenre);

/**
 * PUT /api/parametres/limites-emprunt/genres/:id
 * Modifier une limite par genre
 */
router.put('/genres/:id', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesEmpruntController.updateLimiteGenre);

/**
 * DELETE /api/parametres/limites-emprunt/genres/:id
 * Supprimer une limite par genre
 */
router.delete('/genres/:id', verifyToken, checkRole(['administrateur', 'gestionnaire']), structureContext(), limitesEmpruntController.deleteLimiteGenre);

module.exports = router;
