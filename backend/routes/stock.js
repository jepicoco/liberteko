/**
 * Routes Gestion de stock
 * Vue transverse sur les exemplaires de toutes les collections
 */

const express = require('express');
const router = express.Router();
const stockController = require('../controllers/stockController');
const { verifyToken } = require('../middleware/auth');
const { isAgent, isGestionnaire, checkDynamicModuleAccess } = require('../middleware/checkRole');
const { structureContext } = require('../middleware/structureContext');

router.use(verifyToken, structureContext());

// Transverse (filtré sur les modules autorisés de l'utilisateur)
router.get('/referentiels', isAgent(), stockController.getReferentiels);
router.get('/statistiques', isAgent(), stockController.getStatistiques);
router.get('/alertes', isAgent(), stockController.getAlertes);
router.get('/mouvements', isAgent(), stockController.getMouvements);
router.post('/mouvements', isGestionnaire(), checkDynamicModuleAccess('type_article'), stockController.createMouvement);
router.get('/by-barcode/:codeBarre', isAgent(), stockController.getByBarcode);

// Par module (:type = jeu | livre | film | disque)
router.get('/:type/exemplaires', isAgent(), checkDynamicModuleAccess('type'), stockController.getExemplaires);
router.patch('/:type/exemplaires', isGestionnaire(), checkDynamicModuleAccess('type'), stockController.updateExemplaires);
router.get('/:type/exemplaires/:id/historique', isAgent(), checkDynamicModuleAccess('type'), stockController.getHistorique);
router.post('/:type/articles/:articleId/entree', isGestionnaire(), checkDynamicModuleAccess('type'), stockController.entrerEnStock);
router.get('/:type/notices-sans-exemplaire', isAgent(), checkDynamicModuleAccess('type'), stockController.getNoticesSansExemplaire);

module.exports = router;
