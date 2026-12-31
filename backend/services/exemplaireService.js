/**
 * Service exemplaires : pont entre les notices (Jeu, Livre, Film, Disque)
 * et leurs exemplaires physiques (Exemplaire*).
 *
 * Modele cible : 1 notice (EAN / ISBN + informations generales) ↔ N exemplaires
 * (code-barres, etat, emplacement, prix, provenance, statut).
 *
 * Responsabilites :
 *  - derivation et synchronisation du statut de la notice depuis ses exemplaires
 *  - compteurs (total / disponibles) attaches aux listes de notices
 *  - creation des exemplaires initiaux a la creation d'une notice (ou import)
 *  - detection des doublons de notice par EAN / ISBN
 *  - resolution et verrouillage d'un exemplaire pour la circulation
 *    (emprunt, retour, reservation, controle, mise en rayon)
 *  - resolution d'un code scanne vers un exemplaire ou une notice
 *
 * Toutes les fonctions acceptent une `transaction` optionnelle et ne commitent jamais
 * elles-memes : l'appelant maitrise la transaction.
 */

const { Op, Transaction, Sequelize } = require('sequelize');
const models = require('../models');
const { ARTICLE_TYPES, ARTICLE_TYPE_CODES, resolveArticleType } = require('../constants/modules');
const {
  EXEMPLAIRE_STATUTS,
  EXEMPLAIRE_ETATS,
  NOTICE_STATUT_PRIORITE,
  NOTICE_STATUT_SANS_EXEMPLAIRE
} = require('../constants/statuts');
const { createHttpError } = require('../utils/httpError');
const logger = require('../utils/logger');

const MAX_EXEMPLAIRES_CREATION = 100;

const STATUT_LABELS = {
  disponible: 'disponible', emprunte: 'emprunté', reserve: 'réservé', en_controle: 'en contrôle',
  maintenance: 'en maintenance', perdu: 'perdu', archive: 'archivé', sorti: 'sorti du fonds'
};

// ---------------------------------------------------------------------------
// Resolution des modeles
// ---------------------------------------------------------------------------

/**
 * @param {string} typeValue - 'jeu' | 'jeux' | 'ludotheque' …
 * @returns {{ def: Object, Article: Object, Exemplaire: Object }}
 */
function getModels(typeValue) {
  const def = resolveArticleType(typeValue);
  if (!def) throw createHttpError(`Type d'article invalide: ${typeValue}`, 400);
  return {
    def,
    Article: models[def.models.article],
    Exemplaire: models[def.models.exemplaire]
  };
}

function lockOption(transaction, lock) {
  return transaction && lock ? Transaction.LOCK.UPDATE : undefined;
}

function libelleStatut(statut) {
  return STATUT_LABELS[statut] || statut;
}

// ---------------------------------------------------------------------------
// Statut de notice derive des exemplaires
// ---------------------------------------------------------------------------

/**
 * Derive le statut d'une notice a partir des statuts de ses exemplaires.
 * @param {string[]} statuts
 * @returns {string}
 */
function deriverStatutNotice(statuts) {
  if (!Array.isArray(statuts) || statuts.length === 0) return NOTICE_STATUT_SANS_EXEMPLAIRE;
  const presents = new Set(statuts);
  for (const statut of NOTICE_STATUT_PRIORITE) {
    if (presents.has(statut)) return statut;
  }
  return NOTICE_STATUT_SANS_EXEMPLAIRE;
}

/**
 * Recalcule et enregistre le statut d'une notice depuis ses exemplaires.
 * @returns {Promise<string>} le statut derive
 */
async function syncStatutNotice(typeValue, articleId, { transaction } = {}) {
  const { def, Article, Exemplaire } = getModels(typeValue);
  const rows = await Exemplaire.findAll({
    where: { [def.fk]: articleId },
    attributes: ['statut'],
    raw: true,
    transaction
  });
  const statut = deriverStatutNotice((rows || []).map(r => r.statut));
  await Article.update(
    { statut },
    { where: { id: articleId, statut: { [Op.ne]: statut } }, transaction, hooks: false }
  );
  return statut;
}

// ---------------------------------------------------------------------------
// Compteurs
// ---------------------------------------------------------------------------

/**
 * Compte les exemplaires (total, disponibles, empruntes, reserves…) pour un lot de notices.
 * @returns {Promise<Map<number, Object>>} articleId → compteurs
 */
async function compterExemplaires(typeValue, articleIds, { transaction } = {}) {
  const { def, Exemplaire } = getModels(typeValue);
  const ids = [...new Set((articleIds || []).map(Number).filter(Number.isFinite))];
  const result = new Map();
  if (ids.length === 0) return result;

  const sum = (statut) => [Sequelize.fn('SUM', Sequelize.literal(`statut = '${statut}'`)), `nb_${statut}`];
  const rows = await Exemplaire.findAll({
    where: { [def.fk]: { [Op.in]: ids } },
    attributes: [
      def.fk,
      [Sequelize.fn('COUNT', Sequelize.col('id')), 'nb_exemplaires'],
      sum('disponible'), sum('emprunte'), sum('reserve'), sum('en_controle'), sum('maintenance')
    ],
    group: [def.fk],
    raw: true,
    transaction
  });

  for (const row of rows) {
    result.set(Number(row[def.fk]), {
      nb_exemplaires: Number(row.nb_exemplaires) || 0,
      nb_disponibles: Number(row.nb_disponible) || 0,
      nb_empruntes: Number(row.nb_emprunte) || 0,
      nb_reserves: Number(row.nb_reserve) || 0,
      nb_en_controle: Number(row.nb_en_controle) || 0,
      nb_maintenance: Number(row.nb_maintenance) || 0
    });
  }
  return result;
}

const COMPTEURS_VIDES = Object.freeze({
  nb_exemplaires: 0, nb_disponibles: 0, nb_empruntes: 0, nb_reserves: 0, nb_en_controle: 0, nb_maintenance: 0
});

/**
 * Attache `nb_exemplaires`, `nb_disponibles`, … a chaque notice (instance Sequelize ou objet brut).
 * @returns {Promise<Array>} les memes objets, enrichis
 */
async function attacherCompteurs(typeValue, articles, { transaction } = {}) {
  if (!Array.isArray(articles) || articles.length === 0) return articles;
  const compteurs = await compterExemplaires(typeValue, articles.map(a => a.id), { transaction });
  for (const article of articles) {
    const valeurs = compteurs.get(Number(article.id)) || COMPTEURS_VIDES;
    for (const [cle, valeur] of Object.entries(valeurs)) {
      if (typeof article.setDataValue === 'function') article.setDataValue(cle, valeur);
      else article[cle] = valeur;
    }
  }
  return articles;
}

/**
 * Resume de disponibilite d'une notice.
 */
async function resumeDisponibilite(typeValue, articleId, { transaction } = {}) {
  const compteurs = await compterExemplaires(typeValue, [articleId], { transaction });
  return { ...(compteurs.get(Number(articleId)) || COMPTEURS_VIDES) };
}

// ---------------------------------------------------------------------------
// Creation des exemplaires initiaux
// ---------------------------------------------------------------------------

function nettoyerCode(code) {
  if (code === null || code === undefined) return null;
  const s = String(code).trim();
  return s.length ? s : null;
}

function nettoyerPrix(prix) {
  if (prix === null || prix === undefined || prix === '') return null;
  const n = parseFloat(prix);
  return Number.isFinite(n) ? n : null;
}

/**
 * Normalise la demande de creation d'exemplaires envoyee avec une notice.
 *
 * Formats acceptes :
 *  - `exemplaires: [{ code_barre, etat, emplacement_id, prix_achat, date_acquisition, provenance_id, notes }]`
 *  - `nb_exemplaires` (defaut 1, 0 autorise) + `codes_barres: []` + champs par defaut
 *    (`etat`, `emplacement_id`, `prix_achat` ou `valeur_achat`, `date_acquisition`, `provenance_id`)
 *
 * @returns {Object[]} liste de specifications d'exemplaires (eventuellement vide)
 */
function normaliserDemandeExemplaires(payload = {}) {
  const defauts = {
    etat: EXEMPLAIRE_ETATS.includes(payload.etat) ? payload.etat : 'bon',
    emplacement_id: payload.emplacement_id || null,
    prix_achat: nettoyerPrix(payload.prix_achat ?? payload.valeur_achat),
    date_acquisition: payload.date_acquisition || null,
    provenance_id: payload.provenance_id || null,
    notes: null
  };

  if (Array.isArray(payload.exemplaires)) {
    if (payload.exemplaires.length > MAX_EXEMPLAIRES_CREATION) {
      throw createHttpError(`Au plus ${MAX_EXEMPLAIRES_CREATION} exemplaires par creation`, 400);
    }
    return payload.exemplaires.map((ex) => ({
      code_barre: nettoyerCode(ex.code_barre),
      etat: EXEMPLAIRE_ETATS.includes(ex.etat) ? ex.etat : defauts.etat,
      emplacement_id: ex.emplacement_id || defauts.emplacement_id,
      prix_achat: ex.prix_achat !== undefined ? nettoyerPrix(ex.prix_achat) : defauts.prix_achat,
      date_acquisition: ex.date_acquisition || defauts.date_acquisition,
      provenance_id: ex.provenance_id || defauts.provenance_id,
      notes: ex.notes || null
    }));
  }

  let nb = 1;
  if (payload.nb_exemplaires !== undefined && payload.nb_exemplaires !== null && payload.nb_exemplaires !== '') {
    nb = parseInt(payload.nb_exemplaires, 10);
    if (!Number.isFinite(nb) || nb < 0) nb = 1;
  }
  if (nb > MAX_EXEMPLAIRES_CREATION) {
    throw createHttpError(`Au plus ${MAX_EXEMPLAIRES_CREATION} exemplaires par creation`, 400);
  }

  let codes = Array.isArray(payload.codes_barres) ? payload.codes_barres : [];
  if (typeof payload.codes_barres === 'string') codes = payload.codes_barres.split(/[\n,;]+/);
  codes = codes.map(nettoyerCode).filter(Boolean);
  if (codes.length > nb) nb = codes.length;
  if (payload.code_barre_exemplaire && codes.length === 0) codes = [nettoyerCode(payload.code_barre_exemplaire)];

  const liste = [];
  for (let i = 0; i < nb; i++) {
    liste.push({ ...defauts, code_barre: codes[i] || null });
  }
  return liste;
}

/**
 * Genere un code-barres interne unique pour un exemplaire : prefixe du type (JEU, LIV, FIL, DIS),
 * identifiant de la notice sur 6 chiffres, numero d'exemplaire sur 2 chiffres (ex. JEU00012301).
 * Verifie l'unicite dans la table des exemplaires et parmi les codes de notices historiques.
 *
 * @param {string} typeValue
 * @param {Object} article - { id }
 * @param {number} numero - numero d'exemplaire
 * @param {Object} [options] - { transaction }
 * @returns {Promise<string>}
 */
async function genererCodeExemplaire(typeValue, article, numero, options = {}) {
  const { def, Exemplaire, Article } = getModels(typeValue);
  const { transaction } = options;
  const prefixe = def.type.toUpperCase().slice(0, 3);
  const base = `${prefixe}${String(article.id).padStart(6, '0')}`;
  let n = Number(numero) || 1;
  for (let essai = 0; essai < 100; essai++, n++) {
    const code = `${base}${String(n).padStart(2, '0')}`;
    const [dansExemplaires, dansNotices] = await Promise.all([
      Exemplaire.findOne({ where: { code_barre: code }, attributes: ['id'], transaction }),
      Article.findOne({ where: { code_barre: code }, attributes: ['id'], transaction })
    ]);
    if (!dansExemplaires && !dansNotices) return code;
  }
  return `${base}${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Cree les exemplaires initiaux d'une notice (creation manuelle, import, lot).
 * Chaque exemplaire genere un mouvement de stock 'entree'.
 *
 * @param {string} typeValue
 * @param {Object} article - instance ou objet { id, titre, image_url, prix_indicatif }
 * @param {Object} payload - voir normaliserDemandeExemplaires
 * @param {Object} ctx - { userId, structureId, transaction, source, motif }
 * @returns {Promise<Object[]>} exemplaires crees
 */
async function creerExemplairesInitiaux(typeValue, article, payload = {}, ctx = {}) {
  const { def, Exemplaire } = getModels(typeValue);
  const specs = normaliserDemandeExemplaires(payload);
  const { transaction } = ctx;
  if (specs.length === 0) {
    // Notice creee sans exemplaire : son statut derive devient 'indisponible'
    await syncStatutNotice(def.type, article.id, { transaction });
    return [];
  }

  let numero = await Exemplaire.getNextNumeroExemplaire(article.id);
  const crees = [];

  // Chargement paresseux pour eviter une dependance circulaire au chargement
  const stockService = require('./stockService');

  for (const spec of specs) {
    const numeroCourant = numero++;
    const codeBarre = spec.code_barre || await genererCodeExemplaire(def.type, article, numeroCourant, { transaction });
    const exemplaire = await Exemplaire.create({
      [def.fk]: article.id,
      numero_exemplaire: numeroCourant,
      code_barre: codeBarre,
      etat: spec.etat,
      notes: spec.notes,
      emplacement_id: spec.emplacement_id,
      prix_achat: spec.prix_achat,
      date_acquisition: spec.date_acquisition,
      provenance_id: spec.provenance_id,
      statut: 'disponible'
    }, { transaction });

    try {
      await stockService.enregistrerDepuisExemplaire(def.type, exemplaire, {
        typeMouvement: 'entree',
        avant: {},
        apres: stockService.snapshot(exemplaire),
        article,
        userId: ctx.userId,
        structureId: ctx.structureId || article.structure_id || null,
        source: ctx.source || 'manuel',
        motif: ctx.motif || 'Création de la notice',
        transaction
      });
    } catch (err) {
      logger.warn(`Mouvement de stock non enregistre pour l'exemplaire ${exemplaire.id}: ${err.message}`);
    }
    crees.push(exemplaire);
  }
  return crees;
}

/**
 * Cree un exemplaire n°1 pour une notice historique qui n'en a aucun
 * (donnees anterieures a la migration). Copie les champs physiques de la notice.
 */
async function creerExemplaireHerite(typeValue, article, { transaction } = {}) {
  const { def, Exemplaire } = getModels(typeValue);
  const statutInitial = EXEMPLAIRE_STATUTS.includes(article.statut) ? article.statut : 'disponible';
  logger.warn(`Notice ${def.type} #${article.id} sans exemplaire : creation automatique de l'exemplaire n°1`);
  return Exemplaire.create({
    [def.fk]: article.id,
    numero_exemplaire: 1,
    code_barre: null,
    etat: EXEMPLAIRE_ETATS.includes(article.etat) ? article.etat : 'bon',
    emplacement_id: article.emplacement_id || null,
    prix_achat: article.prix_achat ?? null,
    date_acquisition: article.date_acquisition || null,
    statut: statutInitial === 'disponible' ? 'disponible' : statutInitial
  }, { transaction });
}

// ---------------------------------------------------------------------------
// Doublons de notice (EAN / ISBN)
// ---------------------------------------------------------------------------

function normaliserIdentifiant(valeur) {
  if (valeur === null || valeur === undefined) return null;
  const s = String(valeur).replace(/[^0-9Xx]/g, '').toUpperCase();
  return s.length >= 8 ? s : null;
}

function variantesIdentifiant(valeur) {
  const brut = valeur === null || valeur === undefined ? null : String(valeur).trim();
  const norm = normaliserIdentifiant(valeur);
  return [...new Set([brut, norm].filter(Boolean))];
}

/**
 * Recherche une notice existante portant le meme EAN / ISBN.
 * Jeux et disques : recherche limitee a la structure courante si fournie ;
 * livres et films : recherche globale (contrainte d'unicite en base).
 *
 * @param {string} typeValue
 * @param {Object} identifiants - { ean, isbn, code_ean, eans: [] }
 * @param {Object} options - { structureId, transaction, excludeId }
 * @returns {Promise<Object|null>} notice enrichie des compteurs, ou null
 */
async function trouverNoticeParIdentifiant(typeValue, identifiants = {}, { structureId = null, transaction, excludeId = null } = {}) {
  const { def, Article } = getModels(typeValue);
  const valeurs = new Set();
  for (const v of [identifiants.ean, identifiants.isbn, identifiants.code_ean, ...(identifiants.eans || [])]) {
    const val = typeof v === 'object' && v !== null ? v.ean : v;
    for (const variante of variantesIdentifiant(val)) valeurs.add(variante);
  }
  if (valeurs.size === 0) return null;
  const liste = [...valeurs];

  const where = {};
  if (excludeId) where.id = { [Op.ne]: excludeId };
  const scopeStructure = ['jeu', 'disque'].includes(def.type) && structureId;
  if (scopeStructure) where.structure_id = structureId;

  if (def.type === 'livre') {
    where[Op.or] = [{ isbn: { [Op.in]: liste } }, { code_barre: { [Op.in]: liste } }];
  } else {
    where.ean = { [Op.in]: liste };
  }

  const attributes = ['id', 'titre', 'image_url', 'structure_id', 'statut'];
  let article = await Article.findOne({ where, attributes, transaction });

  if (!article && def.type === 'jeu' && models.JeuEan) {
    const jeuEan = await models.JeuEan.findOne({
      where: { ean: { [Op.in]: liste } },
      include: [{
        model: Article,
        as: 'jeu',
        attributes,
        required: true,
        where: {
          ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
          ...(scopeStructure ? { structure_id: structureId } : {})
        }
      }],
      transaction
    });
    if (jeuEan && jeuEan.jeu) article = jeuEan.jeu;
  }

  if (!article) return null;
  const compteurs = await resumeDisponibilite(def.type, article.id, { transaction });
  return {
    id: article.id,
    titre: article.titre,
    image_url: article.image_url,
    structure_id: article.structure_id,
    statut: article.statut,
    type: def.type,
    ...compteurs
  };
}

// ---------------------------------------------------------------------------
// Circulation : emprunt, retour, reservation
// ---------------------------------------------------------------------------

/**
 * Premier exemplaire d'une notice dans l'un des statuts donnes.
 */
async function trouverExemplaireParStatut(typeValue, articleId, statuts, { transaction, lock = false } = {}) {
  const { def, Exemplaire } = getModels(typeValue);
  const liste = Array.isArray(statuts) ? statuts : [statuts];
  return Exemplaire.findOne({
    where: { [def.fk]: articleId, statut: { [Op.in]: liste } },
    order: [['numero_exemplaire', 'ASC'], ['id', 'ASC']],
    transaction,
    lock: lockOption(transaction, lock)
  });
}

/**
 * Charge un exemplaire par identifiant en verifiant qu'il appartient a la notice.
 */
async function getExemplaire(typeValue, exemplaireId, { articleId = null, transaction, lock = false } = {}) {
  const { def, Exemplaire } = getModels(typeValue);
  const where = { id: exemplaireId };
  if (articleId) where[def.fk] = articleId;
  return Exemplaire.findOne({ where, transaction, lock: lockOption(transaction, lock) });
}

/**
 * Resout et verrouille l'exemplaire qui va etre emprunte.
 *
 * - `exemplaireId` ou `codeBarre` fourni : cet exemplaire precis (doit etre dans `statutsAcceptes`)
 * - sinon : premier exemplaire dans `statutsAcceptes` (ordre : disponible d'abord)
 * - notice historique sans aucun exemplaire : creation automatique de l'exemplaire n°1
 *
 * @param {string} typeValue
 * @param {Object|number} articleOuId - instance de notice (recommande) ou id
 * @param {Object} options - { exemplaireId, codeBarre, statutsAcceptes, transaction }
 * @returns {Promise<Object>} exemplaire verrouille
 * @throws erreur HTTP 400/404 si aucun exemplaire ne convient
 */
async function verrouillerExemplairePourEmprunt(typeValue, articleOuId, options = {}) {
  const { def, Exemplaire, Article } = getModels(typeValue);
  const { exemplaireId = null, codeBarre = null, transaction } = options;
  const statutsAcceptes = options.statutsAcceptes || ['disponible'];
  const articleId = typeof articleOuId === 'object' && articleOuId !== null ? articleOuId.id : articleOuId;
  const lock = lockOption(transaction, true);

  if (exemplaireId || codeBarre) {
    const where = { [def.fk]: articleId };
    if (exemplaireId) where.id = exemplaireId;
    else where.code_barre = codeBarre;
    const exemplaire = await Exemplaire.findOne({ where, transaction, lock });
    if (!exemplaire) throw createHttpError('Exemplaire introuvable pour cet article', 404);
    if (!statutsAcceptes.includes(exemplaire.statut)) {
      throw createHttpError(
        `L'exemplaire n°${exemplaire.numero_exemplaire} est ${libelleStatut(exemplaire.statut)}`,
        400,
        { exemplaire_id: exemplaire.id, statut: exemplaire.statut }
      );
    }
    return exemplaire;
  }

  // Priorite aux exemplaires disponibles, puis aux autres statuts acceptes dans l'ordre donne
  for (const statut of statutsAcceptes) {
    const exemplaire = await Exemplaire.findOne({
      where: { [def.fk]: articleId, statut },
      order: [['numero_exemplaire', 'ASC'], ['id', 'ASC']],
      transaction,
      lock
    });
    if (exemplaire) return exemplaire;
  }

  const total = await Exemplaire.count({ where: { [def.fk]: articleId }, transaction });
  if (total === 0) {
    const article = typeof articleOuId === 'object' && articleOuId !== null
      ? articleOuId
      : await Article.findByPk(articleId, { transaction });
    if (!article) throw createHttpError('Article introuvable', 404);
    const herite = await creerExemplaireHerite(def.type, article, { transaction });
    if (!statutsAcceptes.includes(herite.statut)) {
      throw createHttpError(`L'article est ${libelleStatut(herite.statut)}`, 400, { statut: herite.statut });
    }
    return herite;
  }

  const compteurs = await resumeDisponibilite(def.type, articleId, { transaction });
  throw createHttpError(
    `Aucun exemplaire disponible pour cet article (${compteurs.nb_exemplaires} exemplaire(s) : ` +
    `${compteurs.nb_empruntes} emprunté(s), ${compteurs.nb_reserves} réservé(s), ` +
    `${compteurs.nb_en_controle} en contrôle, ${compteurs.nb_maintenance} en maintenance)`,
    400,
    compteurs
  );
}

/**
 * Change le statut d'un exemplaire (les hooks resynchronisent la notice).
 */
async function changerStatutExemplaire(exemplaire, statut, { transaction } = {}) {
  if (!EXEMPLAIRE_STATUTS.includes(statut)) throw createHttpError(`Statut d'exemplaire invalide: ${statut}`, 400);
  if (exemplaire.statut === statut) return exemplaire;
  await exemplaire.update({ statut }, { transaction });
  return exemplaire;
}

/**
 * Retrouve l'exemplaire lie a un emprunt : via la cle `exemplaire_*_id`, sinon
 * (emprunts anterieurs a la migration) le premier exemplaire emprunte de la notice.
 * @returns {Promise<Object|null>}
 */
async function resoudreExemplaireEmprunt(typeValue, emprunt, { transaction, lock = false } = {}) {
  const { def, Exemplaire } = getModels(typeValue);
  const exemplaireId = emprunt[def.empruntExemplaireFk];
  if (exemplaireId) {
    const exemplaire = await Exemplaire.findByPk(exemplaireId, { transaction, lock: lockOption(transaction, lock) });
    if (exemplaire) return exemplaire;
  }
  const articleId = emprunt[def.fk];
  if (!articleId) return null;
  return trouverExemplaireParStatut(def.type, articleId, ['emprunte'], { transaction, lock });
}

/**
 * Met de cote un exemplaire disponible pour une reservation (statut 'reserve').
 * @returns {Promise<Object|null>} l'exemplaire reserve, ou null s'il n'y en avait aucun de disponible
 */
async function reserverExemplaireDisponible(typeValue, articleId, { transaction } = {}) {
  const exemplaire = await trouverExemplaireParStatut(typeValue, articleId, ['disponible'], { transaction, lock: true });
  if (!exemplaire) return null;
  await changerStatutExemplaire(exemplaire, 'reserve', { transaction });
  return exemplaire;
}

/**
 * Libere un exemplaire mis de cote (statut 'reserve' → 'disponible').
 * @returns {Promise<Object|null>}
 */
async function libererExemplaireReserve(typeValue, articleId, { transaction } = {}) {
  const exemplaire = await trouverExemplaireParStatut(typeValue, articleId, ['reserve'], { transaction, lock: true });
  if (!exemplaire) return null;
  await changerStatutExemplaire(exemplaire, 'disponible', { transaction });
  return exemplaire;
}

// ---------------------------------------------------------------------------
// Resolution d'un code scanne
// ---------------------------------------------------------------------------

/**
 * Cherche un exemplaire par code-barres dans toutes les collections.
 * @returns {Promise<{ def, exemplaire, article }|null>}
 */
async function trouverParCodeBarre(code, { transaction } = {}) {
  const propre = nettoyerCode(code);
  if (!propre) return null;
  for (const type of ARTICLE_TYPE_CODES) {
    const { def, Article, Exemplaire } = getModels(type);
    const exemplaire = await Exemplaire.findOne({
      where: { code_barre: propre },
      include: [{ model: Article, as: def.type }],
      transaction
    });
    if (exemplaire && exemplaire[def.type]) {
      return { def, exemplaire, article: exemplaire[def.type] };
    }
  }
  return null;
}

/**
 * Cherche une notice par code-barres interne, EAN ou ISBN dans toutes les collections.
 * @returns {Promise<{ def, article }|null>}
 */
async function trouverNoticeParCode(code, { transaction } = {}) {
  const variantes = variantesIdentifiant(code);
  const brut = nettoyerCode(code);
  if (brut && !variantes.includes(brut)) variantes.unshift(brut);
  if (variantes.length === 0) return null;

  for (const type of ARTICLE_TYPE_CODES) {
    const { def, Article } = getModels(type);
    const or = [{ code_barre: { [Op.in]: variantes } }];
    if (def.type === 'livre') or.push({ isbn: { [Op.in]: variantes } });
    else or.push({ ean: { [Op.in]: variantes } });

    const article = await Article.findOne({ where: { [Op.or]: or }, transaction });
    if (article) return { def, article };

    if (def.type === 'jeu' && models.JeuEan) {
      const jeuEan = await models.JeuEan.findOne({
        where: { ean: { [Op.in]: variantes } },
        include: [{ model: Article, as: 'jeu', required: true }],
        transaction
      });
      if (jeuEan && jeuEan.jeu) return { def, article: jeuEan.jeu };
    }
  }
  return null;
}

/**
 * Serialise un exemplaire pour les reponses API (scanner, emprunts).
 */
function serialiserExemplaire(exemplaire) {
  if (!exemplaire) return null;
  const data = typeof exemplaire.get === 'function' ? exemplaire.get({ plain: true }) : exemplaire;
  return {
    id: data.id,
    numero_exemplaire: data.numero_exemplaire,
    code_barre: data.code_barre,
    statut: data.statut,
    etat: data.etat,
    emplacement_id: data.emplacement_id,
    notes: data.notes || null
  };
}

module.exports = {
  genererCodeExemplaire,
  MAX_EXEMPLAIRES_CREATION,
  getModels,
  libelleStatut,
  deriverStatutNotice,
  syncStatutNotice,
  compterExemplaires,
  attacherCompteurs,
  resumeDisponibilite,
  normaliserDemandeExemplaires,
  creerExemplairesInitiaux,
  creerExemplaireHerite,
  normaliserIdentifiant,
  trouverNoticeParIdentifiant,
  trouverExemplaireParStatut,
  getExemplaire,
  verrouillerExemplairePourEmprunt,
  changerStatutExemplaire,
  resoudreExemplaireEmprunt,
  reserverExemplaireDisponible,
  libererExemplaireReserve,
  trouverParCodeBarre,
  trouverNoticeParCode,
  serialiserExemplaire
};
