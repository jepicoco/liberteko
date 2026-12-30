/**
 * Helpers de synchronisation des tables de jonction (relations many-to-many).
 *
 * Remplacement complet : on supprime les lignes existantes du propriétaire puis on
 * recrée celles correspondant à la liste d'identifiants fournie. À appeler dans la
 * transaction de l'opération englobante pour éviter un état intermédiaire incohérent.
 */

/**
 * Ne conserve que les identifiants numériques valides d'un tableau quelconque.
 * @param {Array} ids
 * @returns {number[]}
 */
function filterNumericIds(ids) {
  if (!Array.isArray(ids)) return [];
  return ids
    .map(id => (typeof id === 'string' && id.trim() !== '' ? Number(id) : id))
    .filter(id => typeof id === 'number' && !Number.isNaN(id));
}

/**
 * Synchronise une table de jonction pour un propriétaire donné.
 *
 * @param {import('sequelize').ModelStatic} JunctionModel - modèle de la table de jonction
 * @param {Object} params
 * @param {string} params.ownerField   - colonne du propriétaire (ex: 'jeu_id')
 * @param {number} params.ownerId      - identifiant du propriétaire
 * @param {string} params.targetField  - colonne cible (ex: 'categorie_id')
 * @param {Array}  params.ids          - identifiants cibles à conserver (null/vide = tout retirer)
 * @param {import('sequelize').Transaction} [params.transaction]
 * @param {(id: any) => Object} [params.buildRecord] - fabrique un enregistrement personnalisé
 * @returns {Promise<number>} nombre de lignes recréées
 */
async function syncManyToMany(JunctionModel, { ownerField, ownerId, targetField, ids, transaction, buildRecord }) {
  const options = transaction ? { transaction } : {};

  await JunctionModel.destroy({ where: { [ownerField]: ownerId }, ...options });

  const list = Array.isArray(ids)
    ? ids.filter(id => id !== null && id !== undefined && id !== '')
    : [];
  if (list.length === 0) return 0;

  const records = list.map(id => (
    buildRecord ? buildRecord(id) : { [ownerField]: ownerId, [targetField]: id }
  ));
  await JunctionModel.bulkCreate(records, options);
  return records.length;
}

module.exports = { syncManyToMany, filterNumericIds };
