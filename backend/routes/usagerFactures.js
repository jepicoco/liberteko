/**
 * Routes de gestion des factures pour les usagers
 * Permet aux usagers de consulter leurs factures et reglements
 */

const express = require('express');
const router = express.Router();
const { authUsager } = require('../middleware/usagerAuth');
const usagerFactureController = require('../controllers/usagerFactureController');

// Toutes les routes necessitent une authentification usager
router.use(authUsager);

/**
 * @route   GET /api/usager/factures
 * @desc    Liste des factures de l'usager connecte
 * @access  Private (usager)
 * @query   ?statut=emise|reglee|annulee&page=1&limit=20
 */
router.get('/', usagerFactureController.getAll);

/**
 * @route   GET /api/usager/factures/resume
 * @desc    Resume des factures (totaux, impayees)
 * @access  Private (usager)
 */
router.get('/resume', usagerFactureController.getResume);

/**
 * @route   GET /api/usager/factures/:id
 * @desc    Detail d'une facture
 * @access  Private (usager)
 */
router.get('/:id', usagerFactureController.getById);

/**
 * @route   GET /api/usager/factures/:id/pdf
 * @desc    Telecharger le PDF d'une facture
 * @access  Private (usager)
 */
router.get('/:id/pdf', usagerFactureController.getPdf);

/**
 * @route   GET /api/usager/reglements
 * @desc    Liste de tous les reglements de l'usager
 * @access  Private (usager)
 */
router.get('/tous/reglements', usagerFactureController.getReglements);

module.exports = router;
