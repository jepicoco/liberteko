/**
 * Routes Lots BDP (Bibliothèque Départementale de Prêt)
 */

const express = require('express');
const router = express.Router();
const lotBDPController = require('../controllers/lotBDPController');
const { verifyToken } = require('../middleware/auth');
const { isAgent, isGestionnaire, checkModuleAccess } = require('../middleware/checkRole');
const { structureContext } = require('../middleware/structureContext');

router.use(verifyToken, structureContext(), checkModuleAccess('bibliotheque'));

router.get('/', isAgent(), lotBDPController.getLots);
router.get('/stats', isAgent(), lotBDPController.getStats);
router.post('/', isGestionnaire(), lotBDPController.createLot);
router.get('/:id', isAgent(), lotBDPController.getLot);
router.put('/:id', isGestionnaire(), lotBDPController.updateLot);
router.get('/:id/exemplaires', isAgent(), lotBDPController.getExemplaires);
router.post('/:id/exemplaires', isGestionnaire(), lotBDPController.addExemplaires);
router.delete('/:id/exemplaires/:exemplaireId', isGestionnaire(), lotBDPController.removeExemplaire);
router.post('/:id/retour', isGestionnaire(), lotBDPController.retournerLot);

module.exports = router;
