const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const { isBenevole, isAgent } = require('../middleware/checkRole');
const prolongationController = require('../controllers/prolongationController');

// Middleware d'authentification admin pour toutes les routes
router.use(verifyToken, isBenevole());

// GET /api/prolongations - Liste des demandes de prolongation
router.get('/', prolongationController.getAll);

// GET /api/prolongations/stats - Statistiques des prolongations
router.get('/stats', prolongationController.getStats);

// GET /api/prolongations/:id - Details d'une prolongation
router.get('/:id', prolongationController.getById);

// POST /api/prolongations/:id/valider - Valider une demande
router.post('/:id/valider', isAgent(), prolongationController.valider);

// POST /api/prolongations/:id/refuser - Refuser une demande
router.post('/:id/refuser', isAgent(), prolongationController.refuser);

// DELETE /api/prolongations/:id - Supprimer une prolongation (admin uniquement)
router.delete('/:id', isAgent(), prolongationController.remove);

module.exports = router;
