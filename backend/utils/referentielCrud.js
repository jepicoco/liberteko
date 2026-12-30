/**
 * Factory CRUD pour les tables de référence d'un module (genres, formats, labels,
 * emplacements, artistes, studios…).
 *
 * Génère les handlers create / update / remove / toggle avec :
 *  - messages français homogènes (accord en genre via l'option `genre`)
 *  - gestion des doublons (contrainte d'unicité → 400)
 *  - vérification d'usage avant suppression (compte dans les tables liées → 400)
 *  - erreurs serveur masquées en production (safeErrorMessage)
 *
 * Les handlers de lecture (listes filtrées, formats de réponse spécifiques) restent
 * dans les controllers de module car leur forme varie selon le frontend.
 *
 * @example
 *   const genreCrud = createReferentielCrud(GenreMusical, {
 *     label: 'Genre',
 *     usages: [{ model: DisqueGenre, field: 'genre_id', label: 'disque(s)' }]
 *   });
 *   module.exports.createGenre = genreCrud.create;
 */
const logger = require('./logger');
const { safeErrorMessage } = require('./httpError');

function createReferentielCrud(Model, options = {}) {
  const {
    label = Model.name,
    genre = 'm',
    notFoundMessage,
    deletedMessage,
    duplicateMessage,
    usages = [],
    serverErrorLabel = 'Server error'
  } = options;

  const lower = label.toLowerCase();
  const e = genre === 'f' ? 'e' : '';
  const un = genre === 'f' ? 'Une' : 'Un';
  const pronom = genre === 'f' ? 'la' : 'le';
  const msgNotFound = notFoundMessage || `${label} non trouvé${e}`;
  const msgDeleted = deletedMessage || `${label} supprimé${e} avec succès`;
  const msgDuplicate = duplicateMessage || `${un} ${lower} avec ce nom existe déjà`;

  const serverError = (res, action, error) => {
    logger.error(`${action} ${lower} error:`, error);
    res.status(500).json({ error: serverErrorLabel, message: safeErrorMessage(error) });
  };

  const isDuplicate = (error) => error && error.name === 'SequelizeUniqueConstraintError';
  const isFkViolation = (error) => error && error.name === 'SequelizeForeignKeyConstraintError';

  /**
   * Compte les enregistrements qui référencent l'élément dans les tables d'usage.
   * Retourne { total, details: [{ label, count }] }.
   */
  const countUsages = async (id) => {
    let total = 0;
    const details = [];
    for (const usage of usages) {
      if (!usage.model || typeof usage.model.count !== 'function') continue;
      const count = await usage.model.count({ where: { [usage.field]: id } });
      if (count > 0) {
        total += count;
        details.push({ label: usage.label || 'élément(s)', count });
      }
    }
    return { total, details };
  };

  const usageMessage = (details) => {
    const parts = details.map(d => `${d.count} ${d.label}`);
    const demonstratif = genre === 'f' ? 'Cette' : 'Ce';
    return `${demonstratif} ${lower} est utilisé${e} par ${parts.join(', ')}. Désactivez-${pronom} plutôt.`;
  };

  return {
    /** POST — crée un élément de référence */
    create: async (req, res) => {
      try {
        const item = await Model.create(req.body);
        res.status(201).json(item);
      } catch (error) {
        if (isDuplicate(error)) {
          return res.status(400).json({ error: msgDuplicate });
        }
        serverError(res, 'Create', error);
      }
    },

    /** PUT — met à jour un élément de référence */
    update: async (req, res) => {
      try {
        const item = await Model.findByPk(req.params.id);
        if (!item) {
          return res.status(404).json({ error: msgNotFound });
        }
        await item.update(req.body);
        res.json(item);
      } catch (error) {
        if (isDuplicate(error)) {
          return res.status(400).json({ error: msgDuplicate });
        }
        serverError(res, 'Update', error);
      }
    },

    /** DELETE — supprime si non utilisé, sinon 400 avec le détail des usages */
    remove: async (req, res) => {
      try {
        const item = await Model.findByPk(req.params.id);
        if (!item) {
          return res.status(404).json({ error: msgNotFound });
        }
        const { total, details } = await countUsages(req.params.id);
        if (total > 0) {
          return res.status(400).json({ error: usageMessage(details), usages: details });
        }
        await item.destroy();
        res.json({ message: msgDeleted });
      } catch (error) {
        if (isFkViolation(error)) {
          return res.status(400).json({
            error: `${genre === 'f' ? 'Cette' : 'Ce'} ${lower} est encore référencé${e}. Désactivez-${pronom} plutôt.`
          });
        }
        serverError(res, 'Delete', error);
      }
    },

    /** PATCH /toggle — inverse le drapeau actif */
    toggle: async (req, res) => {
      try {
        const item = await Model.findByPk(req.params.id);
        if (!item) {
          return res.status(404).json({ error: msgNotFound });
        }
        await item.update({ actif: !item.actif });
        res.json(item);
      } catch (error) {
        serverError(res, 'Toggle', error);
      }
    }
  };
}

module.exports = { createReferentielCrud };
