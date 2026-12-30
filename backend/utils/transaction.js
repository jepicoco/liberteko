/**
 * Exécute un traitement dans une transaction Sequelize.
 *
 * Ouvre la transaction, exécute `work(transaction)`, commit si tout se passe bien,
 * rollback sinon puis relance l'erreur d'origine. Le résultat de `work` est renvoyé.
 *
 * @example
 *   const jeu = await withTransaction(sequelize, async (transaction) => {
 *     const nouveau = await Jeu.create(data, { transaction });
 *     await syncJeuRelations(nouveau, data, transaction);
 *     return nouveau;
 *   });
 *
 * @param {import('sequelize').Sequelize} sequelize
 * @param {(t: import('sequelize').Transaction) => Promise<any>} work
 * @param {Object} [options] - options passées à sequelize.transaction (isolationLevel…)
 */
const logger = require('./logger');

async function withTransaction(sequelize, work, options) {
  const transaction = options
    ? await sequelize.transaction(options)
    : await sequelize.transaction();

  try {
    const result = await work(transaction);
    await transaction.commit();
    return result;
  } catch (error) {
    if (!transaction.finished) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        logger.warn('Rollback de transaction impossible:', rollbackError);
      }
    }
    throw error;
  }
}

module.exports = { withTransaction };
