/**
 * Routes Inventaire physique
 */

const express = require('express');
const router = express.Router();
const inventaireController = require('../controllers/inventaireController');
const { verifyToken } = require('../middleware/auth');
const { isBenevole, isAgent, isGestionnaire, checkDynamicModuleAccess } = require('../middleware/checkRole');
const { structureContext } = require('../middleware/structureContext');

router.use(verifyToken, structureContext());

router.get('/', isBenevole(), inventaireController.getSessions);
router.post('/', isGestionnaire(), checkDynamicModuleAccess('type_article'), inventaireController.createSession);
router.get('/:id', isBenevole(), inventaireController.getSession);
router.get('/:id/scans', isBenevole(), inventaireController.getScans);
router.get('/:id/manquants', isBenevole(), inventaireController.getManquants);
router.post('/:id/scan', isBenevole(), inventaireController.scan);
router.delete('/:id/scans/:scanId', isAgent(), inventaireController.deleteScan);
router.post('/:id/cloturer', isGestionnaire(), inventaireController.cloturer);
router.post('/:id/annuler', isGestionnaire(), inventaireController.annuler);

module.exports = router;
