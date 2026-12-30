/**
 * Rôles applicatifs : source unique de vérité.
 *
 * Utilisé par le middleware checkRole, le modèle Utilisateur (ENUM) et les
 * écrans de configuration des accès. Modifier ici pour ajouter un rôle.
 */
const ROLE_HIERARCHY = Object.freeze({
  usager: 0,
  benevole: 1,
  agent: 2,
  gestionnaire: 3,
  comptable: 4,
  administrateur: 5
});

/** Tous les rôles, du moins au plus privilégié */
const ROLES = Object.freeze(Object.keys(ROLE_HIERARCHY));

/** Rôles du personnel (accès à l'interface d'administration) */
const ROLES_STAFF = Object.freeze(ROLES.filter(role => role !== 'usager'));

module.exports = { ROLE_HIERARCHY, ROLES, ROLES_STAFF };
