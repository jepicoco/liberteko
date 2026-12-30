/**
 * Service des lots BDP (Bibliothèque Départementale de Prêt)
 *
 * Les lots BDP sont des ensembles de livres prêtés temporairement à la
 * structure. Leurs exemplaires sont intégrés au stock (statut disponible,
 * lot_bdp_id renseigné) puis sortent du stock lors du retour à la BDP.
 */

const { Op } = require('sequelize');
const models = require('../models');
const stockService = require('./stockService');
const { createHttpError } = require('../utils/httpError');
const { clampLimit, buildPaginationMeta } = require('../utils/pagination');
const { withTransaction } = require('../utils/transaction');
const logger = require('../utils/logger');

const { sequelize, LotBDP, ExemplaireLivre, Livre, EmplacementLivre } = models;

function serialiser(lot) {
  const plain = typeof lot.get === 'function' ? lot.get({ plain: true }) : lot;
  return {
    ...plain,
    isOverdue: typeof lot.isOverdue === 'function' ? lot.isOverdue() : false,
    daysUntilReturn: typeof lot.getDaysUntilReturn === 'function' ? lot.getDaysUntilReturn() : null
  };
}

async function charger(lotId, options = {}) {
  const lot = await LotBDP.findByPk(lotId, options);
  if (!lot) throw createHttpError('Lot BDP introuvable', 404);
  return lot;
}

/**
 * Liste paginée des lots.
 * @param {Object} filters - { status: 'enCours'|'retourne'|'retard', search, structure_id, page, limit }
 */
async function lister(filters = {}) {
  const where = {};
  if (filters.structure_id) where.structure_id = filters.structure_id;
  if (filters.status === 'enCours') where.retourne = false;
  else if (filters.status === 'retourne') where.retourne = true;
  else if (filters.status === 'retard') {
    where.retourne = false;
    where.date_retour_prevue = { [Op.lt]: new Date() };
  }
  if (filters.search) where.numero_lot = { [Op.like]: `%${String(filters.search).trim()}%` };

  const limit = clampLimit(filters.limit, { defaultLimit: 20 });
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const { count, rows } = await LotBDP.findAndCountAll({
    where,
    order: [['retourne', 'ASC'], ['date_retour_prevue', 'ASC'], ['id', 'DESC']],
    limit,
    offset: (page - 1) * limit
  });
  return { lots: rows.map(serialiser), pagination: buildPaginationMeta(count, { page, limit }) };
}

/**
 * Détail d'un lot avec la répartition de ses exemplaires par statut.
 */
async function getDetail(lotId) {
  const lot = await charger(lotId);
  const repartition = await ExemplaireLivre.findAll({
    where: { lot_bdp_id: lot.id },
    attributes: ['statut', [sequelize.fn('COUNT', sequelize.col('id')), 'nb']],
    group: ['statut'],
    raw: true
  });
  const parStatut = Object.fromEntries(repartition.map(r => [r.statut, Number(r.nb)]));
  return { lot: serialiser(lot), par_statut: parStatut, nb_exemplaires_reels: Object.values(parStatut).reduce((a, b) => a + b, 0) };
}

/**
 * Exemplaires d'un lot, paginés, avec notice et emplacement.
 */
async function getExemplaires(lotId, { statut = null, page = 1, limit = 50 } = {}) {
  const lot = await charger(lotId);
  const where = { lot_bdp_id: lot.id };
  if (statut) where.statut = statut;
  const safeLimit = clampLimit(limit);
  const safePage = Math.max(1, parseInt(page, 10) || 1);

  const { count, rows } = await ExemplaireLivre.findAndCountAll({
    where,
    include: [
      { model: Livre, as: 'livre', attributes: ['id', 'titre', 'image_url', 'isbn'] },
      { model: EmplacementLivre, as: 'emplacement', attributes: ['id', 'code', 'libelle'], required: false }
    ],
    order: [[{ model: Livre, as: 'livre' }, 'titre', 'ASC'], ['numero_exemplaire', 'ASC']],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit,
    distinct: true
  });
  return { exemplaires: rows, pagination: buildPaginationMeta(count, { page: safePage, limit: safeLimit }) };
}

/**
 * Création manuelle d'un lot (hors import ISO).
 */
async function creer(data = {}, structureId = null) {
  if (!data.numero_lot || !String(data.numero_lot).trim()) throw createHttpError('Le numéro de lot est requis', 400);
  const existant = await LotBDP.findOne({ where: { numero_lot: String(data.numero_lot).trim() } });
  if (existant) throw createHttpError('Un lot porte déjà ce numéro', 409);

  const lot = await LotBDP.create({
    numero_lot: String(data.numero_lot).trim(),
    date_reception: data.date_reception || null,
    date_retour_prevue: data.date_retour_prevue || null,
    notes: data.notes || null,
    structure_id: data.structure_id || structureId || null
  });
  return serialiser(lot);
}

/**
 * Mise à jour des informations d'un lot (dates, notes).
 */
async function modifier(lotId, data = {}) {
  const lot = await charger(lotId);
  const updates = {};
  if (data.numero_lot !== undefined && String(data.numero_lot).trim() !== lot.numero_lot) {
    const doublon = await LotBDP.findOne({ where: { numero_lot: String(data.numero_lot).trim(), id: { [Op.ne]: lot.id } } });
    if (doublon) throw createHttpError('Un lot porte déjà ce numéro', 409);
    updates.numero_lot = String(data.numero_lot).trim();
  }
  ['date_reception', 'date_retour_prevue', 'notes'].forEach(k => {
    if (data[k] !== undefined) updates[k] = data[k] === '' ? null : data[k];
  });
  await lot.update(updates);
  return serialiser(lot);
}

/**
 * Rattache des exemplaires existants (ids) au lot.
 */
async function ajouterExemplaires(lotId, exemplaireIds = []) {
  const lot = await charger(lotId);
  if (lot.retourne) throw createHttpError('Lot déjà retourné', 400);
  const ids = (Array.isArray(exemplaireIds) ? exemplaireIds : [exemplaireIds]).map(Number).filter(Number.isInteger);
  if (!ids.length) throw createHttpError('Aucun exemplaire fourni', 400);
  const [nb] = await ExemplaireLivre.update({ lot_bdp_id: lot.id }, { where: { id: { [Op.in]: ids } } });
  await lot.updateExemplaireCount();
  return { ajoutes: nb, lot: serialiser(lot) };
}

/**
 * Détache un exemplaire du lot.
 */
async function retirerExemplaire(lotId, exemplaireId) {
  const lot = await charger(lotId);
  const [nb] = await ExemplaireLivre.update({ lot_bdp_id: null }, { where: { id: exemplaireId, lot_bdp_id: lot.id } });
  if (!nb) throw createHttpError('Exemplaire absent de ce lot', 404);
  await lot.updateExemplaireCount();
  return { lot: serialiser(lot) };
}

/**
 * Retour du lot à la BDP : les exemplaires non empruntés sortent du stock
 * (statut 'sorti', mouvement 'sortie'). Les exemplaires encore empruntés sont
 * signalés et restent en stock jusqu'à leur retour.
 *
 * @returns {{ lot, nb_sortis, exemplaires_empruntes: Array }}
 */
async function retourner(lotId, { userId = null, structureId = null, nb_exemplaires_retournes = null, forcer = false } = {}) {
  return withTransaction(sequelize, async (transaction) => {
    const lot = await charger(lotId, { transaction });
    if (lot.retourne) throw createHttpError('Lot déjà retourné', 400);

    const exemplaires = await ExemplaireLivre.findAll({
      where: { lot_bdp_id: lot.id },
      include: [{ model: Livre, as: 'livre', attributes: ['id', 'titre', 'prix_indicatif', 'structure_id'] }],
      transaction
    });

    const empruntes = exemplaires.filter(e => e.statut === 'emprunte');
    if (empruntes.length && !forcer) {
      const err = createHttpError(`${empruntes.length} exemplaire(s) de ce lot sont encore empruntés`, 409);
      err.details = empruntes.map(e => ({ id: e.id, code_barre: e.code_barre, titre: e.livre && e.livre.titre }));
      throw err;
    }

    let sortis = 0;
    for (const exemplaire of exemplaires) {
      if (exemplaire.statut === 'emprunte' || exemplaire.statut === 'sorti') continue;
      const avant = stockService.snapshot(exemplaire);
      await exemplaire.update({ statut: 'sorti' }, { transaction });
      await stockService.enregistrerDepuisExemplaire('livre', exemplaire, {
        avant, apres: stockService.snapshot(exemplaire), article: exemplaire.livre,
        typeMouvement: 'sortie', source: 'systeme',
        referenceType: 'lot_bdp', referenceId: lot.id,
        motif: `Retour du lot BDP ${lot.numero_lot}`,
        userId, structureId: structureId || lot.structure_id, transaction
      });
      sortis++;
    }

    await lot.update({
      retourne: true,
      date_retour_effectif: new Date(),
      nb_exemplaires_retournes: nb_exemplaires_retournes !== null && nb_exemplaires_retournes !== undefined
        ? Number(nb_exemplaires_retournes)
        : sortis
    }, { transaction });

    logger.info(`Lot BDP ${lot.numero_lot} retourné : ${sortis} exemplaires sortis, ${empruntes.length} encore empruntés`);
    return {
      lot: serialiser(lot),
      nb_sortis: sortis,
      exemplaires_empruntes: empruntes.map(e => ({ id: e.id, code_barre: e.code_barre, titre: e.livre && e.livre.titre }))
    };
  });
}

/**
 * Statistiques et alertes des lots.
 */
async function getStats(structureId = null) {
  const [stats, enRetard, aRetourner] = await Promise.all([
    LotBDP.getStats(structureId),
    LotBDP.findOverdue(structureId),
    LotBDP.findUpcomingReturns(30, structureId)
  ]);
  return { stats, en_retard: enRetard.map(serialiser), a_retourner: aRetourner.map(serialiser) };
}

module.exports = { lister, getDetail, getExemplaires, creer, modifier, ajouterExemplaires, retirerExemplaire, retourner, getStats, serialiser };
