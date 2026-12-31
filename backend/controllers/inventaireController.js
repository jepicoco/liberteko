/**
 * Controller Inventaire physique
 */

const inventaireService = require('../services/inventaireService');
const { sendError } = require('../utils/httpError');

function userId(req) {
  return req.user && req.user.id;
}

/** GET /api/inventaires */
exports.getSessions = async (req, res) => {
  try {
    const data = await inventaireService.listerSessions({ ...req.query, structure_id: req.structureId || (req.user?.role === 'administrateur' ? req.query.structure_id : null) || null });
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des inventaires');
  }
};

/** POST /api/inventaires */
exports.createSession = async (req, res) => {
  try {
    const session = await inventaireService.creerSession({ ...req.body, structure_id: req.structureId || (req.user?.role === 'administrateur' ? req.body.structure_id : null) || null }, userId(req));
    res.status(201).json({ message: `Inventaire ${session.numero} ouvert`, session });
  } catch (error) {
    sendError(res, error, 'Erreur lors de la création de l\'inventaire');
  }
};

/** GET /api/inventaires/:id */
exports.getSession = async (req, res) => {
  try {
    const data = await inventaireService.getDetail(req.params.id);
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement de l\'inventaire');
  }
};

/** GET /api/inventaires/:id/scans */
exports.getScans = async (req, res) => {
  try {
    const data = await inventaireService.getScans(req.params.id, {
      resultat: req.query.resultat || null, page: req.query.page, limit: req.query.limit
    });
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des scans');
  }
};

/** GET /api/inventaires/:id/manquants */
exports.getManquants = async (req, res) => {
  try {
    const data = await inventaireService.getManquants(req.params.id, { page: req.query.page, limit: req.query.limit });
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Erreur lors du chargement des manquants');
  }
};

/** POST /api/inventaires/:id/scan */
exports.scan = async (req, res) => {
  try {
    const { code_barre, etat_constate, commentaire } = req.body;
    const result = await inventaireService.scanner(req.params.id, code_barre, { userId: userId(req), etat_constate, commentaire });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Erreur lors de l\'enregistrement du scan');
  }
};

/** DELETE /api/inventaires/:id/scans/:scanId */
exports.deleteScan = async (req, res) => {
  try {
    await inventaireService.supprimerScan(req.params.id, req.params.scanId);
    res.json({ message: 'Scan annulé' });
  } catch (error) {
    sendError(res, error, 'Erreur lors de l\'annulation du scan');
  }
};

/** POST /api/inventaires/:id/cloturer */
exports.cloturer = async (req, res) => {
  try {
    const result = await inventaireService.cloturer(req.params.id, {
      userId: userId(req),
      marquer_manquants_perdus: req.body.marquer_manquants_perdus,
      notes: req.body.notes
    });
    res.json({
      message: `Inventaire clôturé : ${result.nb_manquants} manquant(s)${result.nb_perdus ? `, ${result.nb_perdus} passé(s) en perdu` : ''}`,
      ...result
    });
  } catch (error) {
    sendError(res, error, 'Erreur lors de la clôture de l\'inventaire');
  }
};

/** POST /api/inventaires/:id/annuler */
exports.annuler = async (req, res) => {
  try {
    const session = await inventaireService.annuler(req.params.id, userId(req));
    res.json({ message: `Inventaire ${session.numero} annulé`, session });
  } catch (error) {
    sendError(res, error, 'Erreur lors de l\'annulation de l\'inventaire');
  }
};
