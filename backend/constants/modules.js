/**
 * Modules de collection et correspondances entre les différentes nomenclatures
 * utilisées dans l'application (code module, type d'article, table, clé étrangère…).
 */

/** Codes des modules de collection (Structure.modules_actifs, checkRole) */
const MODULES = Object.freeze(['ludotheque', 'bibliotheque', 'filmotheque', 'discotheque']);

/**
 * Registre des types d'articles, indexé par type singulier ('jeu', 'livre', 'film', 'disque').
 * - module : code module
 * - pluriel : segment d'URL / nom de table principale
 * - fk : clé étrangère vers l'article dans les tables liées (exemplaires, emprunts…)
 * - reservationFk : clé étrangère utilisée par la table reservations
 * - models : noms des modèles Sequelize associés
 */
const ARTICLE_TYPES = Object.freeze({
  jeu: {
    type: 'jeu', module: 'ludotheque', pluriel: 'jeux', label: 'Jeu', labelPluriel: 'Jeux',
    fk: 'jeu_id', reservationFk: 'jeu_id', empruntExemplaireFk: 'exemplaire_jeu_id',
    models: { article: 'Jeu', exemplaire: 'ExemplaireJeu', emplacement: 'EmplacementJeu' }
  },
  livre: {
    type: 'livre', module: 'bibliotheque', pluriel: 'livres', label: 'Livre', labelPluriel: 'Livres',
    fk: 'livre_id', reservationFk: 'livre_id', empruntExemplaireFk: 'exemplaire_livre_id',
    models: { article: 'Livre', exemplaire: 'ExemplaireLivre', emplacement: 'EmplacementLivre' }
  },
  film: {
    type: 'film', module: 'filmotheque', pluriel: 'films', label: 'Film', labelPluriel: 'Films',
    fk: 'film_id', reservationFk: 'film_id', empruntExemplaireFk: 'exemplaire_film_id',
    models: { article: 'Film', exemplaire: 'ExemplaireFilm', emplacement: 'EmplacementFilm' }
  },
  disque: {
    type: 'disque', module: 'discotheque', pluriel: 'disques', label: 'Disque', labelPluriel: 'Disques',
    fk: 'disque_id', reservationFk: 'cd_id', empruntExemplaireFk: 'exemplaire_disque_id',
    models: { article: 'Disque', exemplaire: 'ExemplaireDisque', emplacement: 'EmplacementDisque' }
  }
});

/** Liste des types singuliers */
const ARTICLE_TYPE_CODES = Object.freeze(Object.keys(ARTICLE_TYPES));

/** code module → type singulier */
const MODULE_TO_TYPE = Object.freeze(Object.fromEntries(ARTICLE_TYPE_CODES.map(t => [ARTICLE_TYPES[t].module, t])));

/** pluriel → type singulier */
const PLURIEL_TO_TYPE = Object.freeze(Object.fromEntries(ARTICLE_TYPE_CODES.map(t => [ARTICLE_TYPES[t].pluriel, t])));

/**
 * Résout un identifiant de type quelle que soit la nomenclature ('jeu', 'jeux', 'ludotheque').
 * @param {string} value
 * @returns {Object|null} entrée de ARTICLE_TYPES ou null
 */
function resolveArticleType(value) {
  if (!value) return null;
  const key = String(value).toLowerCase();
  const type = ARTICLE_TYPES[key] ? key : (MODULE_TO_TYPE[key] || PLURIEL_TO_TYPE[key]);
  return type ? ARTICLE_TYPES[type] : null;
}

module.exports = { MODULES, ARTICLE_TYPES, ARTICLE_TYPE_CODES, MODULE_TO_TYPE, PLURIEL_TO_TYPE, resolveArticleType };
