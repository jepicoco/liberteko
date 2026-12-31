const jwt = require('jsonwebtoken');
const { Utilisateur } = require('../models');
const { safeErrorMessage } = require('../utils/httpError');
const { ROLES_STAFF } = require('../constants/roles');

/**
 * Middleware to verify JWT token
 * Extracts token from Authorization header and verifies it
 * Adds user data to req.user
 */
const verifyToken = async (req, res, next) => {
  try {
    // Get token from Authorization header only (Bearer token)
    // SECURITY: Query parameter tokens are disabled to prevent exposure in logs/history
    const authHeader = req.headers.authorization;

    let token = null;

    if (authHeader) {
      // Check if token format is "Bearer <token>"
      const parts = authHeader.split(' ');
      if (parts.length === 2 && parts[0] === 'Bearer') {
        token = parts[1];
      }
    }

    if (!token) {
      return res.status(401).json({
        error: 'Access denied',
        message: 'No token provided'
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Un jeton emis pour le portail usager n'ouvre pas l'API d'administration
    if (decoded.scope && decoded.scope !== 'staff') {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Ce jeton ne donne pas acces a l\'administration'
      });
    }

    // Get user from database
    const user = await Utilisateur.findByPk(decoded.id);

    if (!user) {
      return res.status(401).json({
        error: 'Invalid token',
        message: 'User not found'
      });
    }

    // Seul le personnel accede a l'API d'administration, et seulement avec un compte actif
    if (!ROLES_STAFF.includes(user.role)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Acces reserve au personnel'
      });
    }
    if (user.statut && user.statut !== 'actif') {
      return res.status(403).json({
        error: 'Account inactive',
        message: `Votre compte est ${user.statut}. Contactez l'administration.`
      });
    }

    // Attach user to request
    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        error: 'Invalid token',
        message: error.message
      });
    }

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: 'Token expired',
        message: 'Please login again'
      });
    }

    return res.status(500).json({
      error: 'Authentication error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Middleware to check if user account is active
 * Must be used after verifyToken
 */
const verifyActiveStatus = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'User not authenticated'
    });
  }

  if (req.user.statut !== 'actif') {
    return res.status(403).json({
      error: 'Account inactive',
      message: `Your account is ${req.user.statut}. Please contact administration.`
    });
  }

  next();
};

/**
 * Optional authentication middleware
 * Adds user to req if token is valid, but doesn't block request if token is missing
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return next();
    }

    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer') {
      const token = parts[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await Utilisateur.findByPk(decoded.id);

      if (user) {
        req.user = user;
      }
    }

    next();
  } catch (error) {
    // Ignore errors in optional auth
    next();
  }
};

// Import role checking middleware
const { checkRole, checkMinRole, isAdmin, isGestionnaire, isBenevole } = require('./checkRole');

module.exports = {
  verifyToken,
  verifyActiveStatus,
  optionalAuth,
  checkRole,
  checkMinRole,
  isAdmin,
  isGestionnaire,
  isBenevole
};
