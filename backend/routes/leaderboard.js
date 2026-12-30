const express = require('express');
const router = express.Router();
const leaderboardController = require('../controllers/leaderboardController');

/**
 * GET /api/leaderboard
 * Recuperer le top des scores
 * Query params:
 * - limit: nombre de scores (default 10, max 100)
 * - period: 'all', 'today', 'week', 'month' (default 'all')
 */
router.get('/', leaderboardController.getScores);

/**
 * POST /api/leaderboard
 * Enregistrer un nouveau score
 * Body: { pseudo, score, temps_secondes, vies_restantes, niveau_vitesse, friandises_attrapees }
 */
router.post('/', leaderboardController.submitScore);

/**
 * GET /api/leaderboard/stats
 * Statistiques globales du jeu
 */
router.get('/stats', leaderboardController.getStats);

module.exports = router;
