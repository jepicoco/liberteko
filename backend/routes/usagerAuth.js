/**
 * Routes d'authentification pour les usagers (adherents)
 * Separees de l'authentification admin
 */

const express = require('express');
const router = express.Router();
const { authUsager } = require('../middleware/usagerAuth');
const { loginLimiter, resetPasswordLimiter } = require('../middleware/rateLimiter');
const usagerAuthController = require('../controllers/usagerAuthController');

/**
 * @route   POST /api/usager/auth/login
 * @desc    Connexion d'un usager (email ou code_barre)
 * @access  Public
 */
router.post('/login', loginLimiter, usagerAuthController.login);

/**
 * @route   POST /api/usager/auth/forgot-password
 * @desc    Demande de reinitialisation de mot de passe (par email ou code-barres)
 * @access  Public
 */
router.post('/forgot-password', resetPasswordLimiter, usagerAuthController.forgotPassword);

/**
 * @route   POST /api/usager/auth/reset-password
 * @desc    Reinitialisation du mot de passe avec token
 * @access  Public
 */
router.post('/reset-password', resetPasswordLimiter, usagerAuthController.resetPassword);

/**
 * @route   POST /api/usager/auth/create-password
 * @desc    Creation initiale du mot de passe (premier acces)
 * @access  Public
 */
router.post('/create-password', resetPasswordLimiter, usagerAuthController.createPassword);

/**
 * @route   GET /api/usager/auth/me
 * @desc    Recuperer les infos de l'usager connecte
 * @access  Private (usager)
 */
router.get('/me', authUsager, usagerAuthController.getMe);

/**
 * @route   PUT /api/usager/auth/password
 * @desc    Changer son mot de passe (connecte)
 * @access  Private (usager)
 */
router.put('/password', authUsager, usagerAuthController.changePassword);

/**
 * @route   GET /api/usager/auth/verify-token/:token
 * @desc    Verifier si un token de reset est valide
 * @access  Public
 */
router.get('/verify-token/:token', usagerAuthController.verifyResetToken);

module.exports = router;
