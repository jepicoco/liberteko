/**
 * Service de gestion de stock
 *
 * Vue transverse sur les exemplaires des quatre collections (jeux, livres,
 * films, disques) :
 *  - listing filtré et paginé des exemplaires
 *  - statistiques (répartition par statut / état, valeur du fonds, notices
 *    sans exemplaire)
 *  - alertes (maintenance, pertes, lots BDP en retard, codes-barres manquants)
 *  - modifications en masse (statut, état, emplacement) avec traçabilité
 *  - entrées en stock multiples
 *  - journal des mouvements (enregistrement, consultation, historique)
 *
 * Toute modification d'exemplaire passant par ce service génère un
 * MouvementStock. Les autres points d'entrée (exemplaireController,
 * désherbage, inventaire) appellent `tracer()` pour alimenter le journal.
 */

const { Op } = require('sequelize');
const models = require('../models');
const { ARTICLE_TYPES, ARTICLE_TYPE_CODES, resolveArticleType } = require('../constants/modules');
const {
  EXEMPLAIRE_STATUTS,
  EXEMPLAIRE_STATUTS_EN_STOCK,
  EXEMPLAIRE_STATUTS_HORS_STOCK,
  EXEMPLAIRE_ETATS,
  MOUVEMENT_TYPES
} = require('../constants/statuts');
const { createHttpError } = require('../utils/httpError');
const { clampLimit, buildPaginationMeta } = require('../utils/pagination');
const { withTransaction } = require('../utils/transaction');
const logger = require('../utils/logger');

const { sequelize, MouvementStock, LotBDP } = models;

const ARTICLE_ATTRIBUTES = ['id', 'titre', 'image_url', 'structure_id', 'prix_indicatif'];
const EMPLACEMENT_ATTRIBUTES = ['id', 'code', 'libelle'];

// ---------------------------------------------------------------------------
// Résolution des modèles
// ---------------------------------------------------------------------------

/**
 * Résout la définition d'un type d'article et ses modèles Sequelize.
 * @param {string} typeValue - 'jeu' | 'jeux' | 'ludotheque' …
 * @returns {{ def: Object, Exemplaire, Article, Emplacement }}
 */
function getModelsFor(typeValue) {
  const def = resolveArticleType(typeValue);
  if (!def) {
    throw createHttpError(`Type d'article invalide: ${typeValue}`, 400);
  }
  return {
    def,
    Exemplaire: models[def.models.exemplaire],
    Article: models[def.models.article],
    Emplacement: models[def.models.emplacement]
  };
}

/**
 * Include « article » d'un exemplaire, avec filtre structure optionnel.
 */
function articleInclude(def, Article, structureId, { required = false } = {}) {
  const include = { model: Article, as: def.type, attributes: ARTICLE_ATTRIBUTES, required };
  if (structureId) {
    include.where = { structure_id: structureId };
    include.required = true;
  }
  return include;
}

function emplacementInclude(Emplacement) {
  return { model: Emplacement, as: 'emplacement', attributes: EMPLACEMENT_ATTRIBUTES, required: false };
}

// ---------------------------------------------------------------------------
// Mouvements
// ---------------------------------------------------------------------------

/**
 * Photographie les champs d'un exemplaire utiles au journal.
 */
function snapshot(exemplaire) {
  if (!exemplaire) return {};
  const data = typeof exemplaire.get === 'function' ? exemplaire.get({ plain: true }) : exemplaire;
  return {
    statut: data.statut ?? null,
    etat: data.etat ?? null,
    emplacement_id: data.emplacement_id ?? null,
    code_barre: data.code_barre ?? null,
    prix_achat: data.prix_achat ?? null
  };
}

/**
 * Déduit le type de mouvement à partir d'un avant / après.
 * Le changement de statut prime, puis l'emplacement, puis l'état.
 */
function deduireTypeMouvement(avant = {}, apres = {}) {
  if (avant.statut !== apres.statut && apres.statut) {
    const a = avant.statut;
    const b = apres.statut;
    if (b === 'perdu') return 'perte';
    if (a === 'perdu') return 'retrouve';
    if (b === 'maintenance') return 'maintenance';
    if (a === 'maintenance' && EXEMPLAIRE_STATUTS_EN_STOCK.includes(b)) return 'retour_maintenance';
    if (EXEMPLAIRE_STATUTS_HORS_STOCK.includes(b)) return 'sortie';
    if (EXEMPLAIRE_STATUTS_HORS_STOCK.includes(a) && EXEMPLAIRE_STATUTS_EN_STOCK.includes(b)) return 'reintegration';
    return 'correction';
  }
  if (avant.emplacement_id !== apres.emplacement_id) return 'deplacement';
  if (avant.etat !== apres.etat) return 'changement_etat';
  return 'correction';
}

/**
 * Valeur retenue pour un exemplaire : prix d'achat, sinon prix indicatif de la notice.
 */
function valeurExemplaire(exemplaire, article) {
  const prix = exemplaire && exemplaire.prix_achat;
  if (prix !== null && prix !== undefined && prix !== '') return Number(prix);
  const indicatif = article && article.prix_indicatif;
  if (indicatif !== null && indicatif !== undefined && indicatif !== '') return Number(indicatif);
  return null;
}

/**
 * Enregistre un mouvement de stock (lève une erreur en cas d'échec).
 *
 * @param {Object} data - champs de MouvementStock
 * @param {Object} [options] - { transaction }
 */
async function enregistrerMouvement(data, options = {}) {
  if (!MOUVEMENT_TYPES.includes(data.type_mouvement)) {
    throw createHttpError(`Type de mouvement invalide: ${data.type_mouvement}`, 400);
  }
  const def = resolveArticleType(data.type_article);
  if (!def) {
    throw createHttpError(`Type d'article invalide: ${data.type_article}`, 400);
  }
  return MouvementStock.create({
    ...data,
    type_article: def.type,
    quantite: data.quantite || 1,
    source: data.source || 'manuel'
  }, options.transaction ? { transaction: options.transaction } : {});
}

/**
 * Construit et enregistre un mouvement à partir d'un exemplaire et d'un avant/après.
 *
 * @param {string} typeArticle
 * @param {Object} exemplaire - instance (état après modification, ou avant suppression)
 * @param {Object} ctx - { typeMouvement?, avant?, apres?, userId, structureId, source, motif, commentaire, referenceType, referenceId, article, transaction }
 */
async function enregistrerDepuisExemplaire(typeArticle, exemplaire, ctx = {}) {
  const def = resolveArticleType(typeArticle);
  if (!def) throw createHttpError(`Type d'article invalide: ${typeArticle}`, 400);
  const avant = ctx.avant || {};
  const apres = ctx.apres || snapshot(exemplaire);
  const article = ctx.article || (exemplaire && exemplaire[def.type]) || null;

  return enregistrerMouvement({
    type_article: def.type,
    article_id: exemplaire[def.fk],
    exemplaire_id: ctx.exemplaireSupprime ? null : exemplaire.id,
    code_barre: apres.code_barre ?? avant.code_barre ?? null,
    type_mouvement: ctx.typeMouvement || deduireTypeMouvement(avant, apres),
    statut_avant: avant.statut ?? null,
    statut_apres: apres.statut ?? null,
    etat_avant: avant.etat ?? null,
    etat_apres: apres.etat ?? null,
    emplacement_avant_id: avant.emplacement_id ?? null,
    emplacement_apres_id: apres.emplacement_id ?? null,
    valeur: valeurExemplaire(exemplaire, article),
    motif: ctx.motif || null,
    commentaire: ctx.commentaire || null,
    source: ctx.source || 'manuel',
    reference_type: ctx.referenceType || null,
    reference_id: ctx.referenceId || null,
    utilisateur_id: ctx.userId || null,
    structure_id: ctx.structureId || (article && article.structure_id) || null
  }, { transaction: ctx.transaction });
}

/**
 * Variante tolérante pour les hooks : ne bloque jamais l'opération principale.
 */
async function tracer(typeArticle, exemplaire, ctx = {}) {
  try {
    return await enregistrerDepuisExemplaire(typeArticle, exemplaire, ctx);
  } catch (error) {
    logger.error('Impossible de tracer le mouvement de stock', { error: error.message, typeArticle, exemplaireId: exemplaire && exemplaire.id });
    return null;
  }
}

/**
 * Attache les titres des notices à une liste de mouvements (requête par type).
 */
async function enrichirMouvements(mouvements) {
  const rows = mouvements.map(m => (typeof m.get === 'function' ? m.get({ plain: true }) : m));
  const idsParType = {};
  rows.forEach(r => {
    if (!idsParType[r.type_article]) idsParType[r.type_article] = new Set();
    idsParType[r.type_article].add(r.article_id);
  });

  const titres = {};
  await Promise.all(Object.entries(idsParType).map(async ([type, ids]) => {
    const { Article } = getModelsFor(type);
    const articles = await Article.findAll({
      where: { id: { [Op.in]: [...ids] } },
      attributes: ['id', 'titre', 'image_url'],
      raw: true
    });
    titres[type] = Object.fromEntries(articles.map(a => [a.id, a]));
  }));

  return rows.map(r => ({
    ...r,
    article: (titres[r.type_article] && titres[r.type_article][r.article_id]) || null
  }));
}

/**
 * Journal des mouvements, filtré et paginé.
 */
async function listerMouvements(filters = {}) {
  const where = {};
  if (filters.type_article) where.type_article = resolveArticleType(filters.type_article)?.type || filters.type_article;
  if (filters.article_id) where.article_id = filters.article_id;
  if (filters.exemplaire_id) where.exemplaire_id = filters.exemplaire_id;
  if (filters.type_mouvement) {
    where.type_mouvement = Array.isArray(filters.type_mouvement) ? { [Op.in]: filters.type_mouvement } : filters.type_mouvement;
  }
  if (filters.source) where.source = filters.source;
  if (filters.utilisateur_id) where.utilisateur_id = filters.utilisateur_id;
  if (filters.structure_id) where.structure_id = filters.structure_id;
  if (filters.code_barre) where.code_barre = filters.code_barre;
  if (filters.reference_type) where.reference_type = filters.reference_type;
  if (filters.reference_id) where.reference_id = filters.reference_id;
  if (filters.date_debut || filters.date_fin) {
    where.created_at = {};
    if (filters.date_debut) where.created_at[Op.gte] = new Date(filters.date_debut);
    if (filters.date_fin) {
      const fin = new Date(filters.date_fin);
      fin.setHours(23, 59, 59, 999);
      where.created_at[Op.lte] = fin;
    }
  }

  const limit = clampLimit(filters.limit);
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const offset = (page - 1) * limit;

  const include = [];
  if (models.Utilisateur) {
    include.push({ model: models.Utilisateur, as: 'utilisateur', attributes: ['id', 'nom', 'prenom'], required: false });
  }

  const { count, rows } = await MouvementStock.findAndCountAll({
    where, include, limit, offset, order: [['created_at', 'DESC'], ['id', 'DESC']]
  });

  return {
    mouvements: await enrichirMouvements(rows),
    pagination: buildPaginationMeta(count, { page, limit })
  };
}

/**
 * Historique complet d'un exemplaire.
 */
async function getHistoriqueExemplaire(typeArticle, exemplaireId) {
  const { def } = getModelsFor(typeArticle);
  const rows = await MouvementStock.findAll({
    where: { type_article: def.type, exemplaire_id: exemplaireId },
    include: models.Utilisateur ? [{ model: models.Utilisateur, as: 'utilisateur', attributes: ['id', 'nom', 'prenom'], required: false }] : [],
    order: [['created_at', 'DESC'], ['id', 'DESC']]
  });
  return enrichirMouvements(rows);
}

// ---------------------------------------------------------------------------
// Listing des exemplaires
// ---------------------------------------------------------------------------

/**
 * Liste paginée des exemplaires d'un module avec filtres.
 *
 * @param {string} typeArticle
 * @param {Object} filters - statut (string|array), etat, emplacement_id, article_id,
 *   provenance_id, search (code-barre exact ou titre), sans_code_barre, sans_emplacement,
 *   structure_id, page, limit, sort ('titre'|'numero'|'date_acquisition'|'statut'), order
 */
async function listerExemplaires(typeArticle, filters = {}) {
  const { def, Exemplaire, Article, Emplacement } = getModelsFor(typeArticle);
  const where = {};

  if (filters.statut) {
    const statuts = (Array.isArray(filters.statut) ? filters.statut : String(filters.statut).split(','))
      .map(s => s.trim()).filter(s => EXEMPLAIRE_STATUTS.includes(s));
    if (statuts.length) where.statut = { [Op.in]: statuts };
  } else if (filters.en_stock === true || filters.en_stock === 'true') {
    where.statut = { [Op.in]: [...EXEMPLAIRE_STATUTS_EN_STOCK] };
  } else if (filters.hors_stock === true || filters.hors_stock === 'true') {
    where.statut = { [Op.in]: [...EXEMPLAIRE_STATUTS_HORS_STOCK] };
  }
  if (filters.etat && EXEMPLAIRE_ETATS.includes(filters.etat)) where.etat = filters.etat;
  if (filters.emplacement_id) where.emplacement_id = filters.emplacement_id;
  if (filters.article_id) where[def.fk] = filters.article_id;
  if (filters.provenance_id) where.provenance_id = filters.provenance_id;
  if (filters.sans_code_barre === true || filters.sans_code_barre === 'true') {
    where.code_barre = { [Op.or]: [null, ''] };
  }
  if (filters.sans_emplacement === true || filters.sans_emplacement === 'true') {
    where.emplacement_id = null;
  }
  if (filters.lot_bdp_id && def.type === 'livre') where.lot_bdp_id = filters.lot_bdp_id;

  const article = articleInclude(def, Article, filters.structure_id);
  if (filters.search) {
    const terme = String(filters.search).trim();
    where[Op.or] = [
      { code_barre: terme },
      { [`$${def.type}.titre$`]: { [Op.like]: `%${terme}%` } }
    ];
    article.required = true;
  }

  const limit = clampLimit(filters.limit);
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const offset = (page - 1) * limit;

  const sortMap = {
    titre: [{ model: Article, as: def.type }, 'titre'],
    numero: ['numero_exemplaire'],
    date_acquisition: ['date_acquisition'],
    statut: ['statut'],
    etat: ['etat'],
    code_barre: ['code_barre'],
    created_at: ['created_at']
  };
  const sortKey = sortMap[filters.sort] ? filters.sort : 'titre';
  const direction = String(filters.order || 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
  const order = sortKey === 'titre'
    ? [[...sortMap.titre, direction], ['numero_exemplaire', 'ASC']]
    : [[...sortMap[sortKey], direction], [{ model: Article, as: def.type }, 'titre', 'ASC']];

  const { count, rows } = await Exemplaire.findAndCountAll({
    where,
    include: [article, emplacementInclude(Emplacement)],
    limit,
    offset,
    order,
    distinct: true,
    subQuery: false
  });

  return {
    type_article: def.type,
    exemplaires: rows,
    pagination: buildPaginationMeta(count, { page, limit })
  };
}

// ---------------------------------------------------------------------------
// Statistiques et alertes
// ---------------------------------------------------------------------------

async function statistiquesModule(def, structureId) {
  const Exemplaire = models[def.models.exemplaire];
  const Article = models[def.models.article];
  const include = structureId ? [articleInclude(def, Article, structureId)] : [];
  const includeAttrsVides = include.map(i => ({ ...i, attributes: [] }));

  const [parStatut, parEtat, valeur, nbNotices, sansExemplaire, sansCodeBarre] = await Promise.all([
    Exemplaire.findAll({
      attributes: ['statut', [sequelize.fn('COUNT', sequelize.col(`${Exemplaire.name}.id`)), 'nb']],
      include: includeAttrsVides,
      group: ['statut'],
      raw: true
    }),
    Exemplaire.findAll({
      attributes: ['etat', [sequelize.fn('COUNT', sequelize.col(`${Exemplaire.name}.id`)), 'nb']],
      include: includeAttrsVides,
      where: { statut: { [Op.in]: [...EXEMPLAIRE_STATUTS_EN_STOCK] } },
      group: ['etat'],
      raw: true
    }),
    Exemplaire.findOne({
      attributes: [
        [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.fn('COALESCE', sequelize.col(`${Exemplaire.name}.prix_achat`), sequelize.col(`${def.type}.prix_indicatif`), 0)), 0), 'valeur'],
        [sequelize.fn('COUNT', sequelize.col(`${Exemplaire.name}.id`)), 'nb'],
        [sequelize.fn('SUM', sequelize.literal(`CASE WHEN ${Exemplaire.name}.prix_achat IS NULL AND ${def.type}.prix_indicatif IS NULL THEN 1 ELSE 0 END`)), 'nb_sans_valeur']
      ],
      include: [{ ...articleInclude(def, Article, structureId), attributes: [], required: true }],
      where: { statut: { [Op.in]: [...EXEMPLAIRE_STATUTS_EN_STOCK] } },
      raw: true
    }),
    Article.count({ where: structureId ? { structure_id: structureId } : {} }),
    Article.count({
      where: {
        ...(structureId ? { structure_id: structureId } : {}),
        id: { [Op.notIn]: sequelize.literal(`(SELECT ${def.fk} FROM ${Exemplaire.getTableName()})`) }
      }
    }),
    Exemplaire.count({
      where: { code_barre: { [Op.or]: [null, ''] }, statut: { [Op.in]: [...EXEMPLAIRE_STATUTS_EN_STOCK] } },
      include: includeAttrsVides
    })
  ]);

  const statuts = Object.fromEntries(EXEMPLAIRE_STATUTS.map(s => [s, 0]));
  parStatut.forEach(r => { statuts[r.statut] = Number(r.nb); });
  const etats = Object.fromEntries(EXEMPLAIRE_ETATS.map(e => [e, 0]));
  parEtat.forEach(r => { if (r.etat) etats[r.etat] = Number(r.nb); });

  const total = Object.values(statuts).reduce((a, b) => a + b, 0);
  const enStock = EXEMPLAIRE_STATUTS_EN_STOCK.reduce((a, s) => a + statuts[s], 0);

  return {
    type_article: def.type,
    module: def.module,
    label: def.labelPluriel,
    total_exemplaires: total,
    en_stock: enStock,
    hors_stock: total - enStock,
    par_statut: statuts,
    par_etat: etats,
    valeur_fonds: Number(valeur?.valeur || 0),
    nb_sans_valeur: Number(valeur?.nb_sans_valeur || 0),
    nb_notices: nbNotices,
    notices_sans_exemplaire: sansExemplaire,
    sans_code_barre: sansCodeBarre
  };
}

/**
 * Statistiques de stock, par module et consolidées.
 * @param {Object} options - { structureId, types: ['jeu', …] }
 */
async function getStatistiques({ structureId = null, types = ARTICLE_TYPE_CODES } = {}) {
  const defs = types.map(t => resolveArticleType(t)).filter(Boolean);
  const modules = await Promise.all(defs.map(def => statistiquesModule(def, structureId)));

  const totaux = modules.reduce((acc, m) => ({
    total_exemplaires: acc.total_exemplaires + m.total_exemplaires,
    en_stock: acc.en_stock + m.en_stock,
    hors_stock: acc.hors_stock + m.hors_stock,
    valeur_fonds: acc.valeur_fonds + m.valeur_fonds,
    nb_notices: acc.nb_notices + m.nb_notices,
    notices_sans_exemplaire: acc.notices_sans_exemplaire + m.notices_sans_exemplaire,
    sans_code_barre: acc.sans_code_barre + m.sans_code_barre,
    maintenance: acc.maintenance + m.par_statut.maintenance,
    perdus: acc.perdus + m.par_statut.perdu,
    empruntes: acc.empruntes + m.par_statut.emprunte,
    disponibles: acc.disponibles + m.par_statut.disponible
  }), {
    total_exemplaires: 0, en_stock: 0, hors_stock: 0, valeur_fonds: 0, nb_notices: 0,
    notices_sans_exemplaire: 0, sans_code_barre: 0, maintenance: 0, perdus: 0, empruntes: 0, disponibles: 0
  });

  return { modules, totaux };
}

/**
 * Alertes de stock : exemplaires en maintenance, perdus récents, lots BDP en retard
 * ou à retourner prochainement, notices sans exemplaire, codes-barres manquants.
 */
async function getAlertes({ structureId = null, types = ARTICLE_TYPE_CODES, limite = 20, joursBDP = 30 } = {}) {
  const defs = types.map(t => resolveArticleType(t)).filter(Boolean);

  const parModule = await Promise.all(defs.map(async (def) => {
    const Exemplaire = models[def.models.exemplaire];
    const Article = models[def.models.article];
    const Emplacement = models[def.models.emplacement];
    const include = [articleInclude(def, Article, structureId), emplacementInclude(Emplacement)];

    const [maintenance, perdus, nbMaintenance, nbPerdus] = await Promise.all([
      Exemplaire.findAll({ where: { statut: 'maintenance' }, include, order: [['updated_at', 'ASC']], limit: limite }),
      Exemplaire.findAll({ where: { statut: 'perdu' }, include, order: [['updated_at', 'DESC']], limit: limite }),
      Exemplaire.count({ where: { statut: 'maintenance' }, include: structureId ? [{ ...articleInclude(def, Article, structureId), attributes: [] }] : [] }),
      Exemplaire.count({ where: { statut: 'perdu' }, include: structureId ? [{ ...articleInclude(def, Article, structureId), attributes: [] }] : [] })
    ]);

    return { type_article: def.type, label: def.labelPluriel, maintenance, perdus, nb_maintenance: nbMaintenance, nb_perdus: nbPerdus };
  }));

  let lotsBDP = { en_retard: [], a_retourner: [] };
  if (LotBDP) {
    const [enRetard, aRetourner] = await Promise.all([
      LotBDP.findOverdue(structureId),
      LotBDP.findUpcomingReturns(joursBDP, structureId)
    ]);
    lotsBDP = { en_retard: enRetard, a_retourner: aRetourner };
  }

  return {
    modules: parModule,
    lots_bdp: lotsBDP,
    totaux: {
      maintenance: parModule.reduce((a, m) => a + m.nb_maintenance, 0),
      perdus: parModule.reduce((a, m) => a + m.nb_perdus, 0),
      lots_bdp_retard: lotsBDP.en_retard.length,
      lots_bdp_a_retourner: lotsBDP.a_retourner.length
    }
  };
}

/**
 * Notices (articles) ne possédant aucun exemplaire.
 */
async function getNoticesSansExemplaire(typeArticle, { structureId = null, page = 1, limit = 50, search = null } = {}) {
  const { def, Exemplaire, Article } = getModelsFor(typeArticle);
  const where = {
    id: { [Op.notIn]: sequelize.literal(`(SELECT ${def.fk} FROM ${Exemplaire.getTableName()})`) }
  };
  if (structureId) where.structure_id = structureId;
  if (search) where.titre = { [Op.like]: `%${String(search).trim()}%` };

  const safeLimit = clampLimit(limit);
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const { count, rows } = await Article.findAndCountAll({
    where,
    attributes: ARTICLE_ATTRIBUTES.concat(['created_at']),
    order: [['titre', 'ASC']],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit
  });

  return { type_article: def.type, articles: rows, pagination: buildPaginationMeta(count, { page: safePage, limit: safeLimit }) };
}

// ---------------------------------------------------------------------------
// Modifications
// ---------------------------------------------------------------------------

/**
 * Modification en masse d'exemplaires (statut, état, emplacement, notes).
 * Les exemplaires empruntés ne peuvent pas changer de statut (sauf vers 'perdu').
 *
 * @param {string} typeArticle
 * @param {number[]} ids
 * @param {Object} changes - { statut?, etat?, emplacement_id?, notes? }
 * @param {Object} ctx - { userId, structureId, motif, commentaire, source }
 * @returns {{ modifies: number, ignores: Array<{id, raison}> }}
 */
async function modifierExemplaires(typeArticle, ids, changes = {}, ctx = {}) {
  const { def, Exemplaire, Article } = getModelsFor(typeArticle);
  const liste = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(Number.isInteger);
  if (!liste.length) throw createHttpError('Aucun exemplaire sélectionné', 400);

  const updates = {};
  if (changes.statut !== undefined) {
    if (!EXEMPLAIRE_STATUTS.includes(changes.statut)) throw createHttpError(`Statut invalide: ${changes.statut}`, 400);
    if (changes.statut === 'emprunte') throw createHttpError('Le statut « emprunté » est géré par les emprunts', 400);
    updates.statut = changes.statut;
  }
  if (changes.etat !== undefined) {
    if (!EXEMPLAIRE_ETATS.includes(changes.etat)) throw createHttpError(`État invalide: ${changes.etat}`, 400);
    updates.etat = changes.etat;
  }
  if (changes.emplacement_id !== undefined) {
    updates.emplacement_id = changes.emplacement_id === '' || changes.emplacement_id === null ? null : Number(changes.emplacement_id);
  }
  if (changes.notes !== undefined) updates.notes = changes.notes;
  if (!Object.keys(updates).length) throw createHttpError('Aucune modification demandée', 400);

  return withTransaction(sequelize, async (transaction) => {
    const exemplaires = await Exemplaire.findAll({
      where: { id: { [Op.in]: liste } },
      include: [{ model: Article, as: def.type, attributes: ARTICLE_ATTRIBUTES }],
      transaction
    });

    const trouves = new Set(exemplaires.map(e => e.id));
    const ignores = liste.filter(id => !trouves.has(id)).map(id => ({ id, raison: 'Exemplaire introuvable' }));
    let modifies = 0;

    for (const exemplaire of exemplaires) {
      if (updates.statut && exemplaire.statut === 'emprunte' && updates.statut !== 'perdu') {
        ignores.push({ id: exemplaire.id, raison: 'Exemplaire emprunté : enregistrez d\'abord le retour' });
        continue;
      }
      if (ctx.structureId && exemplaire[def.type] && exemplaire[def.type].structure_id && exemplaire[def.type].structure_id !== ctx.structureId) {
        ignores.push({ id: exemplaire.id, raison: 'Exemplaire d\'une autre structure' });
        continue;
      }

      const avant = snapshot(exemplaire);
      await exemplaire.update(updates, { transaction });
      const apres = snapshot(exemplaire);

      const aChange = ['statut', 'etat', 'emplacement_id'].some(k => avant[k] !== apres[k]);
      if (aChange) {
        await enregistrerDepuisExemplaire(def.type, exemplaire, {
          avant, apres,
          userId: ctx.userId,
          structureId: ctx.structureId,
          source: ctx.source || 'manuel',
          motif: ctx.motif,
          commentaire: ctx.commentaire,
          referenceType: ctx.referenceType,
          referenceId: ctx.referenceId,
          transaction
        });
      }
      modifies++;
    }

    return { modifies, ignores };
  });
}

/**
 * Entrée en stock : crée `quantite` exemplaires pour une notice, avec mouvement 'entree'.
 *
 * @param {string} typeArticle
 * @param {number} articleId
 * @param {Object} data - { quantite, etat, emplacement_id, prix_achat, date_acquisition, provenance_id, codes_barres: [] , notes }
 * @param {Object} ctx - { userId, structureId, motif, source }
 */
async function entrerEnStock(typeArticle, articleId, data = {}, ctx = {}) {
  const { def, Exemplaire, Article } = getModelsFor(typeArticle);
  const quantite = Math.max(1, Math.min(100, parseInt(data.quantite, 10) || 1));
  const codes = Array.isArray(data.codes_barres) ? data.codes_barres.map(c => (c ? String(c).trim() : null)) : [];
  if (codes.length > quantite) throw createHttpError('Plus de codes-barres que d\'exemplaires à créer', 400);
  if (data.etat && !EXEMPLAIRE_ETATS.includes(data.etat)) throw createHttpError(`État invalide: ${data.etat}`, 400);

  return withTransaction(sequelize, async (transaction) => {
    const article = await Article.findByPk(articleId, { attributes: ARTICLE_ATTRIBUTES, transaction });
    if (!article) throw createHttpError('Notice introuvable', 404);
    if (ctx.structureId && article.structure_id && article.structure_id !== ctx.structureId) {
      throw createHttpError('Notice d\'une autre structure', 403);
    }

    let numero = await Exemplaire.getNextNumeroExemplaire(articleId);
    const crees = [];
    const exemplaireService = require('./exemplaireService');
    for (let i = 0; i < quantite; i++) {
      const numeroCourant = numero++;
      const codeBarre = codes[i] || await exemplaireService.genererCodeExemplaire(def.type, article, numeroCourant, { transaction });
      const exemplaire = await Exemplaire.create({
        [def.fk]: articleId,
        numero_exemplaire: numeroCourant,
        code_barre: codeBarre,
        etat: data.etat || 'bon',
        notes: data.notes || null,
        emplacement_id: data.emplacement_id || null,
        prix_achat: data.prix_achat === '' ? null : (data.prix_achat ?? null),
        date_acquisition: data.date_acquisition || null,
        provenance_id: data.provenance_id || null,
        statut: 'disponible'
      }, { transaction });

      await enregistrerDepuisExemplaire(def.type, exemplaire, {
        typeMouvement: 'entree',
        avant: {},
        apres: snapshot(exemplaire),
        article,
        userId: ctx.userId,
        structureId: ctx.structureId,
        source: ctx.source || 'manuel',
        motif: ctx.motif || data.motif || 'Entrée en stock',
        transaction
      });
      crees.push(exemplaire);
    }
    return { article, exemplaires: crees };
  });
}

/**
 * Recherche un exemplaire par code-barre dans tous les modules (ou un seul).
 */
async function trouverParCodeBarre(codeBarre, typeArticle = null) {
  const defs = typeArticle ? [resolveArticleType(typeArticle)].filter(Boolean) : ARTICLE_TYPE_CODES.map(t => ARTICLE_TYPES[t]);
  for (const def of defs) {
    const Exemplaire = models[def.models.exemplaire];
    const Article = models[def.models.article];
    const Emplacement = models[def.models.emplacement];
    const exemplaire = await Exemplaire.findOne({
      where: { code_barre: codeBarre },
      include: [{ model: Article, as: def.type, attributes: ARTICLE_ATTRIBUTES }, emplacementInclude(Emplacement)]
    });
    if (exemplaire) return { type_article: def.type, exemplaire };
  }
  return null;
}

module.exports = {
  getModelsFor,
  snapshot,
  deduireTypeMouvement,
  valeurExemplaire,
  enregistrerMouvement,
  enregistrerDepuisExemplaire,
  tracer,
  listerMouvements,
  getHistoriqueExemplaire,
  listerExemplaires,
  getStatistiques,
  getAlertes,
  getNoticesSansExemplaire,
  modifierExemplaires,
  entrerEnStock,
  trouverParCodeBarre
};
