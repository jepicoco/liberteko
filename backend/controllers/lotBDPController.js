/**
 * Controller Lots BDP
 */

const lotBDPService = require('../services/lotBDPService');
const { sendError } = require('../utils/httpError');

exports.getLots = async (req, res) => {
  try {
    res.json(await lotBDPService.lister({ ...req.query, structure_id: req.structureId || null }));
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des lots BDP');
  }
};

exports.getStats = async (req, res) => {
  try {
    res.json(await lotBDPService.getStats(req.structureId || null));
  } catch (error) {
    sendError(res, error, 'Erreur lors du calcul des statistiques des lots BDP');
  }
};

exports.getLot = async (req, res) => {
  try {
    res.json(await lotBDPService.getDetail(req.params.id));
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement du lot BDP');
  }
};

exports.getExemplaires = async (req, res) => {
  try {
    res.json(await lotBDPService.getExemplaires(req.params.id, { statut: req.query.statut || null, page: req.query.page, limit: req.query.limit }));
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des exemplaires du lot');
  }
};

exports.createLot = async (req, res) => {
  try {
    const lot = await lotBDPService.creer(req.body, req.structureId || null);
    res.status(201).json({ message: `Lot ${lot.numero_lot} créé`, lot });
  } catch (error) {
    sendError(res, error, 'Erreur lors de la création du lot BDP');
  }
};

exports.updateLot = async (req, res) => {
  try {
    const lot = await lotBDPService.modifier(req.params.id, req.body);
    res.json({ message: 'Lot mis à jour', lot });
  } catch (error) {
    sendError(res, error, 'Erreur lors de la mise à jour du lot BDP');
  }
};

exports.addExemplaires = async (req, res) => {
  try {
    const result = await lotBDPService.ajouterExemplaires(req.params.id, req.body.exemplaire_ids);
    res.json({ message: `${result.ajoutes} exemplaire(s) rattaché(s)`, ...result });
  } catch (error) {
    sendError(res, error, 'Erreur lors du rattachement des exemplaires');
  }
};

exports.removeExemplaire = async (req, res) => {
  try {
    const result = await lotBDPService.retirerExemplaire(req.params.id, req.params.exemplaireId);
    res.json({ message: 'Exemplaire détaché du lot', ...result });
  } catch (error) {
    sendError(res, error, 'Erreur lors du détachement de l\'exemplaire');
  }
};

exports.retournerLot = async (req, res) => {
  try {
    const result = await lotBDPService.retourner(req.params.id, {
      userId: req.user && req.user.id,
      structureId: req.structureId || null,
      nb_exemplaires_retournes: req.body.nb_exemplaires_retournes,
      forcer: Boolean(req.body.forcer)
    });
    res.json({ message: `Lot ${result.lot.numero_lot} retourné (${result.nb_sortis} exemplaire(s) sorti(s))`, ...result });
  } catch (error) {
    if (error.status === 409 && error.details) {
      return res.status(409).json({ error: error.message, exemplaires_empruntes: error.details });
    }
    sendError(res, error, 'Erreur lors du retour du lot BDP');
  }
};
