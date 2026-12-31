const express = require('express');
const router = express.Router();
const tarifCotisationController = require('../controllers/tarifCotisationController');
const { verifyToken } = require('../middleware/auth');
const { isBenevole, isGestionnaire } = require('../middleware/checkRole');

// Toutes les routes nécessitent une authentification
router.use(verifyToken, isBenevole());

// Routes pour les tarifs de cotisation
router.get('/', tarifCotisationController.getAllTarifs);
router.get('/:id', tarifCotisationController.getTarifById);
router.post('/', isGestionnaire(), tarifCotisationController.createTarif);
router.put('/:id', isGestionnaire(), tarifCotisationController.updateTarif);
router.delete('/:id', isGestionnaire(), tarifCotisationController.deleteTarif);

// Routes spéciales
router.post('/:id/calculer', tarifCotisationController.calculerMontant);
router.patch('/:id/toggle-actif', isGestionnaire(), tarifCotisationController.toggleActif);

module.exports = router;
