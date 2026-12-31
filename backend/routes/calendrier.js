/**
 * Routes Calendrier
 * Gestion des vacances scolaires et jours fériés
 */

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const { isBenevole, isGestionnaire } = require('../middleware/checkRole');
const calendrierController = require('../controllers/calendrierController');

// Protection de toutes les routes
router.use(verifyToken, isBenevole());

// ==================== Vacances Scolaires (France uniquement) ====================

/**
 * GET /api/calendrier/vacances/zones
 * Liste les zones académiques françaises
 */
router.get('/vacances/zones', calendrierController.getZonesVacances);

/**
 * GET /api/calendrier/vacances
 * Récupère les vacances scolaires pour une zone et année
 * Query: zone (A, B, C), annee_scolaire (ex: 2024-2025)
 */
router.get('/vacances', calendrierController.getVacances);

/**
 * POST /api/calendrier/vacances/import
 * Importe les vacances scolaires comme fermetures exceptionnelles
 * Body: site_id (optionnel), zone, annee_scolaire
 */
router.post('/vacances/import', isGestionnaire(), calendrierController.importVacances);

// ==================== Jours Fériés ====================

/**
 * GET /api/calendrier/jours-feries/pays
 * Liste les pays supportés
 */
router.get('/jours-feries/pays', calendrierController.getPaysJoursFeries);

/**
 * GET /api/calendrier/jours-feries
 * Récupère les jours fériés pour un pays et une année
 * Query: pays (FR, CH, DE, BE), annee (ex: 2025)
 */
router.get('/jours-feries', calendrierController.getJoursFeries);

/**
 * POST /api/calendrier/jours-feries/import
 * Importe les jours fériés comme fermetures exceptionnelles
 * Body: site_id (optionnel), pays, annee
 */
router.post('/jours-feries/import', isGestionnaire(), calendrierController.importJoursFeries);

/**
 * GET /api/calendrier/jours-feries/verifier
 * Vérifie si une date est un jour férié
 * Query: date (YYYY-MM-DD), pays
 */
router.get('/jours-feries/verifier', calendrierController.verifierJourFerie);

// ==================== Paramètres Calendrier ====================

/**
 * GET /api/calendrier/parametres
 * Récupère les paramètres calendrier globaux ou pour un site
 * Query: site_id (optionnel)
 */
router.get('/parametres', calendrierController.getParametres);

/**
 * GET /api/calendrier/site/:siteId
 * Récupère les paramètres calendrier pour un site spécifique
 */
router.get('/site/:siteId', calendrierController.getParametresSite);

/**
 * PUT /api/calendrier/site/:siteId
 * Met à jour les paramètres calendrier pour un site spécifique
 */
router.put('/site/:siteId', isGestionnaire(), calendrierController.updateParametresSite);

/**
 * PUT /api/calendrier/parametres
 * Met à jour les paramètres calendrier
 * Body: site_id (optionnel), pays, zone_vacances, ouvert_jours_feries, ouvert_vacances
 */
router.put('/parametres', isGestionnaire(), calendrierController.updateParametres);

// ==================== Fermetures globales ====================

/**
 * GET /api/calendrier/fermetures
 * Récupère toutes les fermetures globales (site_id = null)
 * Query: annee, type
 */
router.get('/fermetures', calendrierController.getFermetures);

/**
 * POST /api/calendrier/fermetures
 * Ajoute une fermeture globale (tous les sites)
 * Body: date_debut, date_fin, motif, type, recurrent_annuel
 */
router.post('/fermetures', isGestionnaire(), calendrierController.createFermeture);

/**
 * DELETE /api/calendrier/fermetures/:id
 * Supprime une fermeture
 */
router.delete('/fermetures/:id', isGestionnaire(), calendrierController.deleteFermeture);

module.exports = router;
