const express = require('express');
const router = express.Router();
const eventTriggersController = require('../controllers/eventTriggersController');
const { verifyToken } = require('../middleware/auth');
const { isGestionnaire, isAdmin } = require('../middleware/checkRole');

// Toutes les routes nécessitent une authentification
router.use(verifyToken, isGestionnaire());

// Routes CRUD
router.get('/', eventTriggersController.getAll);
router.get('/stats', eventTriggersController.getStats);
router.get('/templates', eventTriggersController.getAvailableTemplates);
router.get('/code/:code', eventTriggersController.getByCode);
router.get('/:id', eventTriggersController.getById);
router.post('/', isAdmin(), eventTriggersController.create);
router.put('/:id', isAdmin(), eventTriggersController.update);
router.delete('/:id', isAdmin(), eventTriggersController.delete);

// Routes d'action
router.post('/:id/toggle-email', eventTriggersController.toggleEmail);
router.post('/:id/toggle-sms', eventTriggersController.toggleSMS);

module.exports = router;
