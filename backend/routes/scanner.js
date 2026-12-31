/**
 * Routes Scanner
 *
 * Endpoints pour la validation des emprunts et le statut usager
 */

const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const { isBenevole, isAgent } = require('../middleware/checkRole');
const { structureContext } = require('../middleware/structureContext');
const scannerController = require('../controllers/scannerController');

// Toutes les routes scanner necessitent une authentification
// Scanner : personnel uniquement (benevole minimum), contexte de structure si fourni
router.use(verifyToken, structureContext(), isBenevole());

/**
 * POST /api/scanner/validate-loan
 *
 * Valide un emprunt avant creation
 * Retourne les blocages, avertissements et informations
 */
router.post('/validate-loan', scannerController.validateLoan);

/**
 * GET /api/scanner/user-status/:utilisateurId
 *
 * Recupere le statut complet d'un utilisateur pour le scanner
 * (cotisation, adhesion, limites, reservations)
 */
router.get('/user-status/:utilisateurId', scannerController.getUserStatus);

/**
 * GET /api/scanner/limits-summary/:utilisateurId
 *
 * Recupere le resume des limites d'emprunt pour un utilisateur
 */
router.get('/limits-summary/:utilisateurId', scannerController.getLimitsSummary);

/**
 * GET /api/scanner/return-info/:articleType/:articleId
 *
 * Recupere les informations completes pour un retour
 * (emprunteur, emprunt, autres emprunts, reservations, etc.)
 */
router.get('/return-info/:articleType/:articleId', scannerController.getReturnInfo);

/**
 * GET /api/scanner/user-summary/:utilisateurId
 *
 * Recupere un resume compact d'un utilisateur pour la liste de session
 */
router.get('/user-summary/:utilisateurId', scannerController.getUserSummary);

/**
 * POST /api/scanner/send-reminder
 *
 * Envoie un rappel par email (cotisation ou adhesion)
 */
router.post('/send-reminder', scannerController.sendReminder);

/**
 * POST /api/scanner/override-reservation
 *
 * Outrepasse une reservation et l'annule pour permettre l'emprunt
 */
router.post('/override-reservation', isAgent(), scannerController.overrideReservation);

/**
 * POST /api/scanner/create-emprunt-with-validation
 *
 * Cree un emprunt apres validation, avec gestion des outrepassements
 */
router.post('/create-emprunt-with-validation', scannerController.createEmpruntWithValidation);

/**
 * GET /api/scanner/articles-en-controle
 *
 * Recupere la liste des articles en attente de controle
 */
router.get('/articles-en-controle', scannerController.getArticlesEnControle);

/**
 * POST /api/scanner/mise-en-rayon
 *
 * Valide le controle d'un article et le remet en rayon
 * Gere les reservations en attente
 *
 * Body:
 * - article_type: 'jeu' | 'livre' | 'film' | 'disque'
 * - article_id: ID de l'article
 * - nouvel_etat: (optionnel) nouveau etat physique
 * - notes: (optionnel) notes de controle
 * - envoyer_en_reparation: (optionnel) si true, envoyer en maintenance au lieu de disponible
 */
router.post('/mise-en-rayon', scannerController.miseEnRayon);

/**
 * GET /api/scanner/article-info/:articleType/:articleId
 *
 * Recupere les informations d'un article (pour le scan en mode controle)
 */
router.get('/article-info/:articleType/:articleId', scannerController.getArticleInfo);

/**
 * GET /api/scanner/structure-settings
 *
 * Recupere les parametres de la structure pour le scanner
 */
router.get('/structure-settings', scannerController.getStructureSettings);

module.exports = router;
