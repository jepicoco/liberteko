/**
 * Helpers de pagination pour les listes paginées de l'API.
 *
 * Borne la taille de page demandée par le client (évite `?limit=100000`) et
 * construit l'objet `pagination` renvoyé dans les réponses.
 */
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/**
 * Convertit la valeur `limit` reçue en entier borné.
 * @param {*} value - valeur brute (query string)
 * @param {Object} [options]
 * @param {number} [options.defaultLimit=50]
 * @param {number} [options.maxLimit=200]
 * @returns {number}
 */
function clampLimit(value, { defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT } = {}) {
  const parsed = parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return defaultLimit;
  return Math.min(parsed, maxLimit);
}

/**
 * Extrait page / limit / offset d'une query string.
 * `offset` explicite prime sur `page` ; sinon offset = (page - 1) * limit.
 * @param {Object} [query={}]
 * @param {Object} [options] - voir clampLimit
 * @returns {{ page: number, limit: number, offset: number }}
 */
function parsePagination(query = {}, options = {}) {
  const limit = clampLimit(query.limit, options);
  let page = parseInt(query.page, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  let offset = parseInt(query.offset, 10);
  if (!Number.isFinite(offset) || offset < 0) {
    offset = (page - 1) * limit;
  } else {
    page = Math.floor(offset / limit) + 1;
  }
  return { page, limit, offset };
}

/**
 * Construit les métadonnées de pagination d'une réponse.
 * @param {number} total - nombre total d'éléments
 * @param {{ page: number, limit: number }} pagination
 * @returns {{ total: number, page: number, limit: number, totalPages: number }}
 */
function buildPaginationMeta(total, { page, limit }) {
  return { total, page, limit, totalPages: Math.ceil(total / limit) };
}

module.exports = { clampLimit, parsePagination, buildPaginationMeta, DEFAULT_LIMIT, MAX_LIMIT };
