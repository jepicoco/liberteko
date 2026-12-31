/**
 * Hooks Sequelize : synchronisation du statut des notices depuis leurs exemplaires.
 *
 * Depuis la V0.9.1, le statut d'une notice (Jeu, Livre, Film, Disque) est derive
 * de ses exemplaires (voir constants/statuts.js → NOTICE_STATUT_PRIORITE).
 * Chaque creation, modification ou suppression d'exemplaire recalcule le statut
 * de la notice parente, dans la meme transaction lorsque l'appelant en fournit une.
 *
 * Passer `{ skipNoticeSync: true }` dans les options d'une operation pour desactiver
 * ponctuellement la synchronisation (migrations, traitements de masse qui resynchronisent
 * eux-memes en fin de lot).
 */

const { ARTICLE_TYPES } = require('../../constants/modules');
const logger = require('../../utils/logger');

function attachNoticeSyncHooks(exemplaireModels) {
  for (const [type, Model] of Object.entries(exemplaireModels)) {
    const def = ARTICLE_TYPES[type];
    if (!def || !Model || typeof Model.addHook !== 'function') continue;

    const sync = async (instance, options = {}) => {
      if (options.skipNoticeSync) return;
      const articleId = instance[def.fk] || (typeof instance.previous === 'function' ? instance.previous(def.fk) : null);
      if (!articleId) return;
      try {
        // Chargement paresseux : le service depend de models/index.js
        const { syncStatutNotice } = require('../../services/exemplaireService');
        await syncStatutNotice(type, articleId, { transaction: options.transaction });
      } catch (error) {
        logger.error(`Synchronisation du statut de la notice ${type} #${articleId} impossible`, { error: error.message });
      }
    };

    Model.addHook('afterCreate', 'noticeStatutSync', sync);
    Model.addHook('afterUpdate', 'noticeStatutSync', sync);
    Model.addHook('afterDestroy', 'noticeStatutSync', sync);
    Model.addHook('afterBulkUpdate', 'noticeStatutSync', async (options = {}) => {
      if (options.skipNoticeSync) return;
      const articleId = options.where && options.where[def.fk];
      if (typeof articleId !== 'number' && typeof articleId !== 'string') return;
      await sync({ [def.fk]: articleId }, options);
    });
  }
}

module.exports = { attachNoticeSyncHooks };
