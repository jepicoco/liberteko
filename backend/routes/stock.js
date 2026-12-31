/**
 * Routes Gestion de stock
 * Vue transverse sur les exemplaires de toutes les collections
 */

const express = require('express');
const router = express.Router();
const stockController = require('../controllers/stockController');
const { verifyToken } = require('../middleware/auth');
const { isBenevole, isAgent, isGestionnaire, checkDynamicModuleAccess } = require('../middleware/checkRole');
const { structureContext } = require('../middleware/structureContext');

router.use(verifyToken, structureContext());

// Transverse (filtré sur les modules autorisés de l'utilisateur)
router.get('/referentiels', isBenevole(), stockController.getReferentiels);
router.get('/statistiques', isBenevole(), stockController.getStatistiques);
router.get('/alertes', isBenevole(), stockController.getAlertes);
router.get('/mouvements', isBenevole(), stockController.getMouvements);
router.post('/mouvements', isGestionnaire(), checkDynamicModuleAccess('type_article'), stockController.createMouvement);
router.get('/by-barcode/:codeBarre', isBenevole(), stockController.getByBarcode);

// Par module (:type = jeu | livre | film | disque)
router.get('/:type/exemplaires', isBenevole(), checkDynamicModuleAccess('type'), stockController.getExemplaires);
router.patch('/:type/exemplaires', isGestionnaire(), checkDynamicModuleAccess('type'), stockController.updateExemplaires);
router.get('/:type/exemplaires/:id/historique', isBenevole(), checkDynamicModuleAccess('type'), stockController.getHistorique);
router.post('/:type/articles/:articleId/entree', isAgent(), checkDynamicModuleAccess('type'), stockController.entrerEnStock);
router.get('/:type/notices-sans-exemplaire', isBenevole(), checkDynamicModuleAccess('type'), stockController.getNoticesSansExemplaire);

module.exports = router;
