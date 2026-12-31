/**
 * Helpers de gestion d'erreurs HTTP
 *
 * Objectifs:
 *  - Ne jamais exposer le message brut d'une exception technique en production
 *    (SQL, noms de tables, chemins...), tout en gardant le detail en developpement.
 *  - Centraliser le couple "log + reponse JSON" des blocs catch des controllers.
 *
 * Usage:
 *   const { sendError, safeErrorMessage } = require('../utils/httpError');
 *
 *   } catch (error) {
 *     return sendError(res, error, 'Erreur lors de la creation du genre');
 *   }
 *
 *   // ou, pour conserver un format de reponse existant:
 *   res.status(500).json({ error: 'Erreur serveur', message: safeErrorMessage(error) });
 */

const logger = require('./logger');

const DEFAULT_MESSAGE = 'Erreur serveur';

/**
 * Indique si l'application tourne en production
 */
function isProduction() {
  return process.env.NODE_ENV === 'production';
}

/**
 * Determine si le message d'une erreur peut etre montre au client.
 * Une erreur "operationnelle" (metier) est exposable, une erreur technique ne l'est pas.
 */
function isExposable(error) {
  if (!error) return false;
  if (error.expose === true || error.isOperational === true) return true;
  const status = error.status || error.statusCode;
  if (typeof status === 'number' && status < 500) return true;
  return false;
}

/**
 * Retourne un message d'erreur sur pour le client.
 * - En developpement: le message reel (debug facilite)
 * - En production: le message reel uniquement si l'erreur est operationnelle,
 *   sinon un message generique.
 *
 * @param {Error} error
 * @param {string} [fallback]
 * @returns {string}
 */
function safeErrorMessage(error, fallback = DEFAULT_MESSAGE) {
  if (!error) return fallback;
  const message = error.message || fallback;
  if (!isProduction()) return message;
  return isExposable(error) ? message : fallback;
}

/**
 * Mappe les erreurs Sequelize courantes vers un statut HTTP et un message metier.
 */
function mapSequelizeError(error) {
  switch (error && error.name) {
    case 'SequelizeValidationError':
      return {
        status: 400,
        error: 'Donnees invalides',
        details: (error.errors || []).map(e => ({ field: e.path, message: e.message }))
      };
    case 'SequelizeUniqueConstraintError':
      return {
        status: 409,
        error: 'Doublon',
        details: (error.errors || []).map(e => ({ field: e.path, message: e.message }))
      };
    case 'SequelizeForeignKeyConstraintError':
      return {
        status: 409,
        error: 'Element reference par d\'autres donnees, suppression impossible'
      };
    default:
      return null;
  }
}

/**
 * Log l'erreur et envoie une reponse JSON coherente.
 *
 * Format de reponse: { error: string, message?: string, details?: Array }
 *
 * @param {import('express').Response} res
 * @param {Error} error - exception interceptee
 * @param {string} [message] - message metier affiche au client (prioritaire sur le fallback)
 * @param {number} [status] - statut HTTP (defaut 500, ou celui porte par l'erreur)
 */
function sendError(res, error, message = DEFAULT_MESSAGE, status = null) {
  const mapped = mapSequelizeError(error);
  const finalStatus = status || (error && (error.status || error.statusCode)) || (mapped && mapped.status) || 500;

  if (finalStatus >= 500) {
    logger.error(message, {
      error: error && error.message,
      stack: error && error.stack,
      path: res.req && res.req.originalUrl,
      method: res.req && res.req.method
    });
  } else {
    logger.warn(message, { error: error && error.message, status: finalStatus });
  }

  const payload = { error: mapped ? mapped.error : message };
  if (mapped && mapped.details && mapped.details.length) payload.details = mapped.details;
  const detail = safeErrorMessage(error, null);
  if (detail && detail !== payload.error) payload.message = detail;

  return res.status(finalStatus).json(payload);
}

/**
 * Cree une erreur metier exposable (message montre au client).
 * @param {string} message
 * @param {number} [status=400]
 */
function createHttpError(message, status = 400, details = null) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  err.isOperational = true;
  if (details && typeof details === 'object') err.details = details;
  return err;
}

module.exports = {
  sendError,
  safeErrorMessage,
  createHttpError,
  mapSequelizeError,
  isProduction
};
