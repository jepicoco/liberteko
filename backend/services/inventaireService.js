/**
 * Service d'inventaire physique
 *
 * Cycle de vie d'une session :
 *   creerSession → scanner (×n) → cloturer | annuler
 *
 * Périmètre « attendu » d'une session : exemplaires du module dont le statut
 * est en rayon (disponible, réservé) — et, si précisé, de l'emplacement choisi
 * et de la structure courante. Un exemplaire emprunté ou en maintenance scanné
 * est signalé comme « inattendu » : il est physiquement présent alors que le
 * système le croit ailleurs.
 */

const { Op } = require('sequelize');
const models = require('../models');
const stockService = require('./stockService');
const { EXEMPLAIRE_ETATS } = require('../constants/statuts');
const { createHttpError } = require('../utils/httpError');
const { clampLimit, buildPaginationMeta } = require('../utils/pagination');
const { withTransaction } = require('../utils/transaction');
const logger = require('../utils/logger');

const { sequelize, InventaireSession, InventaireScan } = models;

/** Statuts d'exemplaires censés être en rayon lors d'un inventaire */
const STATUTS_ATTENDUS = Object.freeze(['disponible', 'reserve', 'en_controle']);

const ARTICLE_ATTRIBUTES = ['id', 'titre', 'image_url', 'structure_id'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function includesPour(def, Article, Emplacement, structureId) {
  const article = { model: Article, as: def.type, attributes: ARTICLE_ATTRIBUTES, required: false };
  if (structureId) {
    article.where = { structure_id: structureId };
    article.required = true;
  }
  return [article, { model: Emplacement, as: 'emplacement', attributes: ['id', 'code', 'libelle'], required: false }];
}

/**
 * Clause where des exemplaires attendus pour une session.
 */
function wherePerimetre(session) {
  const where = { statut: { [Op.in]: [...STATUTS_ATTENDUS] } };
  if (session.emplacement_id) where.emplacement_id = session.emplacement_id;
  return where;
}

/**
 * Un exemplaire appartient-il au périmètre de la session ?
 */
function estAttendu(session, exemplaire, article) {
  if (!STATUTS_ATTENDUS.includes(exemplaire.statut)) return false;
  if (session.emplacement_id && exemplaire.emplacement_id !== session.emplacement_id) return false;
  if (session.structure_id && article && article.structure_id && article.structure_id !== session.structure_id) return false;
  return true;
}

async function chargerSession(sessionId, { transaction } = {}) {
  const session = await InventaireSession.findByPk(sessionId, transaction ? { transaction } : {});
  if (!session) throw createHttpError('Session d\'inventaire introuvable', 404);
  return session;
}

function verifierEnCours(session) {
  if (session.statut !== 'en_cours') {
    throw createHttpError(`La session ${session.numero} est ${session.statut === 'cloture' ? 'clôturée' : 'annulée'}`, 400);
  }
}

/**
 * Sous-requête SQL des identifiants d'exemplaires déjà trouvés dans la session.
 */
function sousRequeteTrouves(sessionId) {
  return sequelize.literal(`(SELECT exemplaire_id FROM ${InventaireScan.getTableName()} WHERE session_id = ${Number(sessionId)} AND resultat = 'trouve' AND exemplaire_id IS NOT NULL)`);
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

/**
 * Crée une session d'inventaire et calcule le nombre d'exemplaires attendus.
 */
async function creerSession(data = {}, userId = null) {
  const { def, Exemplaire, Article } = stockService.getModelsFor(data.type_article);

  const structureId = data.structure_id || null;
  const emplacementId = data.emplacement_id ? Number(data.emplacement_id) : null;

  const where = { statut: { [Op.in]: [...STATUTS_ATTENDUS] } };
  if (emplacementId) where.emplacement_id = emplacementId;
  const include = structureId
    ? [{ model: Article, as: def.type, attributes: [], where: { structure_id: structureId }, required: true }]
    : [];
  const nbAttendus = await Exemplaire.count({ where, include });

  const numero = await InventaireSession.genererNumero();
  const session = await InventaireSession.create({
    numero,
    libelle: data.libelle || null,
    type_article: def.type,
    emplacement_id: emplacementId,
    structure_id: structureId,
    statut: 'en_cours',
    date_debut: new Date(),
    nb_attendus: nbAttendus,
    marquer_manquants_perdus: Boolean(data.marquer_manquants_perdus),
    notes: data.notes || null,
    cree_par: userId
  });

  logger.info(`Inventaire ${numero} ouvert (${def.type}, ${nbAttendus} exemplaires attendus)`);
  return session;
}

/**
 * Liste paginée des sessions.
 */
async function listerSessions(filters = {}) {
  const where = {};
  if (filters.statut) where.statut = filters.statut;
  if (filters.type_article) {
    const def = stockService.getModelsFor(filters.type_article).def;
    where.type_article = def.type;
  }
  if (filters.structure_id) where.structure_id = filters.structure_id;

  const limit = clampLimit(filters.limit);
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const include = models.Utilisateur
    ? [{ model: models.Utilisateur, as: 'createur', attributes: ['id', 'nom', 'prenom'], required: false }]
    : [];

  const { count, rows } = await InventaireSession.findAndCountAll({
    where, include, limit, offset: (page - 1) * limit, order: [['date_debut', 'DESC']]
  });
  return { sessions: rows, pagination: buildPaginationMeta(count, { page, limit }) };
}

/**
 * Détail d'une session avec les derniers scans et le nombre de manquants courant.
 */
async function getDetail(sessionId) {
  const session = await InventaireSession.findByPk(sessionId, {
    include: models.Utilisateur ? [
      { model: models.Utilisateur, as: 'createur', attributes: ['id', 'nom', 'prenom'], required: false },
      { model: models.Utilisateur, as: 'clotureur', attributes: ['id', 'nom', 'prenom'], required: false }
    ] : []
  });
  if (!session) throw createHttpError('Session d\'inventaire introuvable', 404);

  const { def, Emplacement } = stockService.getModelsFor(session.type_article);
  let emplacement = null;
  if (session.emplacement_id && Emplacement) {
    emplacement = await Emplacement.findByPk(session.emplacement_id, { attributes: ['id', 'code', 'libelle'] });
  }

  let nbManquants = session.nb_manquants;
  if (session.statut === 'en_cours') {
    nbManquants = await compterManquants(session);
  }

  const derniersScans = await getScans(sessionId, { limit: 20 });

  return {
    session,
    emplacement,
    module: def.module,
    nb_manquants_courant: nbManquants,
    taux_avancement: session.tauxAvancement(),
    derniers_scans: derniersScans.scans
  };
}

async function compterManquants(session) {
  const { def, Exemplaire, Article } = stockService.getModelsFor(session.type_article);
  const where = { ...wherePerimetre(session), id: { [Op.notIn]: sousRequeteTrouves(session.id) } };
  const include = session.structure_id
    ? [{ model: Article, as: def.type, attributes: [], where: { structure_id: session.structure_id }, required: true }]
    : [];
  return Exemplaire.count({ where, include });
}

/**
 * Exemplaires attendus non encore scannés.
 */
async function getManquants(sessionId, { page = 1, limit = 50 } = {}) {
  const session = await chargerSession(sessionId);
  const { def, Exemplaire, Article, Emplacement } = stockService.getModelsFor(session.type_article);

  const where = { ...wherePerimetre(session), id: { [Op.notIn]: sousRequeteTrouves(session.id) } };
  const safeLimit = clampLimit(limit);
  const safePage = Math.max(1, parseInt(page, 10) || 1);

  const { count, rows } = await Exemplaire.findAndCountAll({
    where,
    include: includesPour(def, Article, Emplacement, session.structure_id),
    order: [[{ model: Article, as: def.type }, 'titre', 'ASC'], ['numero_exemplaire', 'ASC']],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit,
    distinct: true,
    subQuery: false
  });

  return { exemplaires: rows, pagination: buildPaginationMeta(count, { page: safePage, limit: safeLimit }) };
}

/**
 * Scans d'une session, enrichis du titre de la notice.
 */
async function getScans(sessionId, { resultat = null, page = 1, limit = 50 } = {}) {
  const session = await chargerSession(sessionId);
  const where = { session_id: session.id };
  if (resultat) where.resultat = resultat;

  const safeLimit = clampLimit(limit);
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const { count, rows } = await InventaireScan.findAndCountAll({
    where,
    include: models.Utilisateur ? [{ model: models.Utilisateur, as: 'scanneur', attributes: ['id', 'nom', 'prenom'], required: false }] : [],
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit
  });

  const { Article } = stockService.getModelsFor(session.type_article);
  const ids = [...new Set(rows.map(r => r.article_id).filter(Boolean))];
  const articles = ids.length
    ? await Article.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'titre', 'image_url'], raw: true })
    : [];
  const parId = Object.fromEntries(articles.map(a => [a.id, a]));

  const scans = rows.map(r => ({ ...r.get({ plain: true }), article: parId[r.article_id] || null }));
  return { scans, pagination: buildPaginationMeta(count, { page: safePage, limit: safeLimit }) };
}

// ---------------------------------------------------------------------------
// Scan
// ---------------------------------------------------------------------------

/**
 * Enregistre le scan d'un code-barre et le rapproche du périmètre.
 *
 * @returns {{ resultat, scan, exemplaire, article, message }}
 */
async function scanner(sessionId, codeBarre, { userId = null, etat_constate = null, commentaire = null } = {}) {
  const code = String(codeBarre || '').trim();
  if (!code) throw createHttpError('Code-barre requis', 400);
  if (etat_constate && !EXEMPLAIRE_ETATS.includes(etat_constate)) throw createHttpError(`État invalide: ${etat_constate}`, 400);

  return withTransaction(sequelize, async (transaction) => {
    const session = await chargerSession(sessionId, { transaction });
    verifierEnCours(session);

    const { def, Exemplaire, Article, Emplacement } = stockService.getModelsFor(session.type_article);
    const exemplaire = await Exemplaire.findOne({
      where: { code_barre: code },
      include: includesPour(def, Article, Emplacement, null),
      transaction
    });

    const base = {
      session_id: session.id,
      code_barre: code,
      scanne_par: userId,
      commentaire: commentaire || null,
      etat_constate: etat_constate || null
    };

    // Code inconnu de la collection
    if (!exemplaire) {
      const scan = await InventaireScan.create({ ...base, resultat: 'inconnu' }, { transaction });
      await session.increment('nb_inconnus', { transaction });
      return { resultat: 'inconnu', scan, exemplaire: null, article: null, message: 'Code-barre inconnu dans cette collection' };
    }

    const article = exemplaire[def.type] || null;

    // Déjà scanné dans cette session
    const dejaScanne = await InventaireScan.findOne({
      where: { session_id: session.id, exemplaire_id: exemplaire.id, resultat: { [Op.in]: ['trouve', 'inattendu'] } },
      transaction
    });
    if (dejaScanne) {
      const scan = await InventaireScan.create({
        ...base, resultat: 'doublon', exemplaire_id: exemplaire.id, article_id: exemplaire[def.fk],
        statut_exemplaire: exemplaire.statut, emplacement_id: exemplaire.emplacement_id
      }, { transaction });
      return { resultat: 'doublon', scan, exemplaire, article, message: 'Exemplaire déjà scanné' };
    }

    const attendu = estAttendu(session, exemplaire, article);
    const resultat = attendu ? 'trouve' : 'inattendu';
    const scan = await InventaireScan.create({
      ...base, resultat, exemplaire_id: exemplaire.id, article_id: exemplaire[def.fk],
      statut_exemplaire: exemplaire.statut, emplacement_id: exemplaire.emplacement_id
    }, { transaction });
    await session.increment(attendu ? 'nb_trouves' : 'nb_inattendus', { transaction });

    // État constaté différent : mise à jour + mouvement
    if (etat_constate && etat_constate !== exemplaire.etat) {
      const avant = stockService.snapshot(exemplaire);
      await exemplaire.update({ etat: etat_constate }, { transaction });
      await stockService.enregistrerDepuisExemplaire(def.type, exemplaire, {
        avant, apres: stockService.snapshot(exemplaire), article,
        typeMouvement: 'changement_etat', source: 'inventaire',
        referenceType: 'inventaire_session', referenceId: session.id,
        motif: `Inventaire ${session.numero}`, userId, structureId: session.structure_id, transaction
      });
    }

    let message = 'Exemplaire trouvé';
    if (!attendu) {
      if (!STATUTS_ATTENDUS.includes(exemplaire.statut)) message = `Exemplaire présent mais enregistré « ${exemplaire.statut} »`;
      else if (session.emplacement_id && exemplaire.emplacement_id !== session.emplacement_id) message = 'Exemplaire présent mais rattaché à un autre emplacement';
      else message = 'Exemplaire hors périmètre de la session';
    }

    return { resultat, scan, exemplaire, article, message };
  });
}

/**
 * Annule un scan (erreur de manipulation) et corrige les compteurs.
 */
async function supprimerScan(sessionId, scanId) {
  return withTransaction(sequelize, async (transaction) => {
    const session = await chargerSession(sessionId, { transaction });
    verifierEnCours(session);
    const scan = await InventaireScan.findOne({ where: { id: scanId, session_id: session.id }, transaction });
    if (!scan) throw createHttpError('Scan introuvable', 404);

    const compteur = { trouve: 'nb_trouves', inattendu: 'nb_inattendus', inconnu: 'nb_inconnus' }[scan.resultat];
    await scan.destroy({ transaction });
    if (compteur && session[compteur] > 0) await session.decrement(compteur, { transaction });
    return { supprime: true };
  });
}

// ---------------------------------------------------------------------------
// Clôture / annulation
// ---------------------------------------------------------------------------

/**
 * Clôture la session : fige le nombre de manquants et, sur demande, les passe en « perdu ».
 */
async function cloturer(sessionId, { userId = null, marquer_manquants_perdus = null, notes = null } = {}) {
  return withTransaction(sequelize, async (transaction) => {
    const session = await chargerSession(sessionId, { transaction });
    verifierEnCours(session);

    const marquer = marquer_manquants_perdus === null || marquer_manquants_perdus === undefined
      ? session.marquer_manquants_perdus
      : Boolean(marquer_manquants_perdus);

    const { def, Exemplaire, Article } = stockService.getModelsFor(session.type_article);
    const where = { ...wherePerimetre(session), id: { [Op.notIn]: sousRequeteTrouves(session.id) } };
    const include = [{ model: Article, as: def.type, attributes: ['id', 'titre', 'prix_indicatif', 'structure_id'], required: Boolean(session.structure_id) }];
    if (session.structure_id) include[0].where = { structure_id: session.structure_id };

    const manquants = await Exemplaire.findAll({ where, include, transaction });

    let perdus = 0;
    if (marquer) {
      for (const exemplaire of manquants) {
        const avant = stockService.snapshot(exemplaire);
        await exemplaire.update({ statut: 'perdu' }, { transaction });
        await stockService.enregistrerDepuisExemplaire(def.type, exemplaire, {
          avant, apres: stockService.snapshot(exemplaire), article: exemplaire[def.type],
          typeMouvement: 'perte', source: 'inventaire',
          referenceType: 'inventaire_session', referenceId: session.id,
          motif: `Manquant à l'inventaire ${session.numero}`,
          userId, structureId: session.structure_id, transaction
        });
        perdus++;
      }
    }

    await session.update({
      statut: 'cloture',
      date_cloture: new Date(),
      cloture_par: userId,
      nb_manquants: manquants.length,
      marquer_manquants_perdus: marquer,
      notes: notes !== null && notes !== undefined ? notes : session.notes
    }, { transaction });

    logger.info(`Inventaire ${session.numero} clôturé : ${session.nb_trouves} trouvés, ${manquants.length} manquants, ${perdus} passés en perdu`);
    return { session, nb_manquants: manquants.length, nb_perdus: perdus };
  });
}

/**
 * Annule une session en cours (les scans sont conservés pour consultation).
 */
async function annuler(sessionId, userId = null) {
  const session = await chargerSession(sessionId);
  verifierEnCours(session);
  await session.update({ statut: 'annule', date_cloture: new Date(), cloture_par: userId });
  return session;
}

module.exports = {
  STATUTS_ATTENDUS,
  estAttendu,
  creerSession,
  listerSessions,
  getDetail,
  getManquants,
  getScans,
  scanner,
  supprimerScan,
  cloturer,
  annuler
};
