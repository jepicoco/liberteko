/**
 * Routes de gestion des emprunts pour les usagers
 * Inclut l'historique et les demandes de prolongation
 */

const express = require('express');
const router = express.Router();
const { authUsager } = require('../middleware/usagerAuth');
const usagerEmpruntController = require('../controllers/usagerEmpruntController');

// Toutes les routes necessitent une authentification usager
router.use(authUsager);

/**
 * @route   GET /api/usager/emprunts
 * @desc    Liste des emprunts de l'usager connecte
 * @access  Private (usager)
 * @query   ?statut=en_cours|retourne|en_retard&page=1&limit=20
 */
router.get('/', usagerEmpruntController.getAll);

/**
 * @route   GET /api/usager/emprunts/en-cours
 * @desc    Liste des emprunts en cours uniquement
 * @access  Private (usager)
 */
router.get('/en-cours', usagerEmpruntController.getEnCours);

/**
 * @route   GET /api/usager/emprunts/historique
 * @desc    Historique des emprunts retournes
 * @access  Private (usager)
 */
router.get('/historique', usagerEmpruntController.getHistorique);

/**
 * @route   POST /api/usager/emprunts/:id/prolonger
 * @desc    Demander une prolongation d'emprunt
 * @access  Private (usager)
 */
router.post('/:id/prolonger', usagerEmpruntController.prolonger);

/**
 * @route   GET /api/usager/emprunts/:id
 * @desc    Details d'un emprunt specifique
 * @access  Private (usager)
 */
router.get('/:id', usagerEmpruntController.getById);

module.exports = router;
