const express = require('express');
const router = express.Router();
const themesSiteController = require('../controllers/themesSiteController');
const {
  groupeFrontendContext,
  filterByGroupeStructures,
  buildStructureWhereClause
} = require('../middleware/groupeFrontendContext');
const publicController = require('../controllers/publicController');

/**
 * @route   GET /api/public/config
 * @desc    Get public site configuration (name, colors, modules, contact, etc.)
 * @access  Public
 */
router.get('/config', publicController.getConfig);

/**
 * @route   GET /api/public/parametres
 * @desc    Alias for /config - Get public site configuration
 * @access  Public
 */
router.get('/parametres', publicController.getParametres);

/**
 * @route   GET /api/public/catalogue
 * @desc    Get unified catalog from all active modules
 * @access  Public
 * @query   ?type=jeux|livres|films|disques&search=&categorie=&page=1&limit=20&nouveautes=true
 */
router.get('/catalogue', publicController.getCatalogue);

/**
 * @route   GET /api/public/catalogue/:type/:id
 * @desc    Get single item details
 * @access  Public
 */
router.get('/catalogue/:type/:id', publicController.getCatalogueItem);

/**
 * @route   GET /api/public/sites
 * @desc    Get all active sites with opening hours
 * @access  Public
 */
router.get('/sites', publicController.getSites);

/**
 * @route   GET /api/public/stats
 * @desc    Get public statistics (counts)
 * @access  Public
 */
router.get('/stats', publicController.getStats);

/**
 * @route   GET /api/public/filtres/:type
 * @desc    Get available filters for a catalog type
 * @access  Public
 */
router.get('/filtres/:type', publicController.getFiltres);

/**
 * @route   GET /api/public/recherche-intelligente
 * @desc    Recherche par thematiques (recherche naturelle)
 * @access  Public
 * @query   q=requete&type=jeu|livre|film|disque&limit=20&offset=0
 */
router.get('/recherche-intelligente', publicController.rechercheIntelligente);

/**
 * @route   GET /api/public/recherche-intelligente/check
 * @desc    Verifie si la recherche intelligente est disponible
 * @access  Public
 */
router.get('/recherche-intelligente/check', publicController.checkRechercheIntelligente);

// ============================================
// Routes pour les themes publics
// ============================================

/**
 * @route   GET /api/public/theme
 * @desc    Get current active theme CSS
 * @access  Public
 */
router.get('/theme', themesSiteController.getPublicTheme);

/**
 * @route   GET /api/public/themes
 * @desc    List available themes for public selection (if enabled)
 * @access  Public
 */
router.get('/themes', themesSiteController.getPublicThemes);

/**
 * @route   GET /api/public/themes/:code/css
 * @desc    Get CSS for a specific theme
 * @access  Public
 */
router.get('/themes/:code/css', themesSiteController.getPublicThemeCSS);

/**
 * @route   GET /api/public/random-items
 * @desc    Get random items from active modules (for mini-game)
 * @access  Public
 * @query   count=20 (number of items to return)
 */
router.get('/random-items', publicController.getRandomItems);

// ============================================
// Routes Multi-Structures (V0.9)
// ============================================

/**
 * @route   GET /api/public/groupe
 * @desc    Get current frontend group info (resolved by domain or default)
 * @access  Public
 */
router.get('/groupe', groupeFrontendContext, publicController.getGroupe);

/**
 * @route   GET /api/public/structures
 * @desc    List all active structures (for public selection)
 * @access  Public
 */
router.get('/structures', publicController.getStructures);

/**
 * @route   GET /api/public/structures/:code
 * @desc    Get a specific structure by code
 * @access  Public
 */
router.get('/structures/:code', publicController.getStructureByCode);

/**
 * @route   GET /api/public/groupes-frontend
 * @desc    List all frontend groups (for portal selection)
 * @access  Public
 */
router.get('/groupes-frontend', publicController.getGroupesFrontend);

/**
 * @route   GET /api/public/g/:slug/config
 * @desc    Get config for a specific frontend group (by slug)
 * @access  Public
 */
router.get('/g/:slug/config', publicController.getGroupeConfig);

/**
 * @route   GET /api/public/g/:slug/catalogue
 * @desc    Get catalog filtered by frontend group structures
 * @access  Public
 * @query   Same as /catalogue + structure_id to filter within group
 */
router.get('/g/:slug/catalogue', groupeFrontendContext, filterByGroupeStructures, publicController.getGroupeCatalogue);

/**
 * @route   GET /api/public/g/:slug/stats
 * @desc    Get stats for a specific frontend group
 * @access  Public
 */
router.get('/g/:slug/stats', groupeFrontendContext, publicController.getGroupeStats);

module.exports = router;
