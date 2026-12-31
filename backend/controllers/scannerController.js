/**
 * Scanner Controller
 * Poste de prêt/retour : validation des limites, contrôle, mise en rayon
 *
 * Monté sur /api/scanner (voir routes/scanner.js)
 */

const scannerValidationService = require('../services/scannerValidationService');
const eventTriggerService = require('../services/eventTriggerService');
const exemplaireService = require('../services/exemplaireService');
const { Utilisateur, Reservation, Emprunt, Jeu, Livre, Film, Disque, Structure, ParametresFront, sequelize } = require('../models');
const { withTransaction } = require('../utils/transaction');
const { Op } = require('sequelize');
const logger = require('../utils/logger');
const { safeErrorMessage } = require('../utils/httpError');

/**
 * Calcule la date de retour par defaut (14 jours)
 */
function calculateReturnDate(days = 14) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().split('T')[0];
}

/**
 * POST /api/scanner/validate-loan
 */
const validateLoan = async (req, res) => {
  try {
    const { utilisateur_id, article_id, article_type, structure_id } = req.body;

    // Validation des parametres
    if (!utilisateur_id || !article_id || !article_type) {
      return res.status(400).json({
        error: 'Parametres manquants: utilisateur_id, article_id, article_type requis'
      });
    }

    // Utiliser la structure du contexte si non fournie
    const structureId = structure_id || req.structureId || 1;

    const result = await scannerValidationService.validateEmprunt({
      utilisateurId: utilisateur_id,
      articleId: article_id,
      articleType: article_type,
      structureId
    });

    res.json(result);
  } catch (error) {
    logger.error('[Scanner] Erreur validate-loan:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * GET /api/scanner/user-status/:utilisateurId
 */
const getUserStatus = async (req, res) => {
  try {
    const { utilisateurId } = req.params;
    const structureId = req.query.structure_id || req.structureId || 1;

    const status = await scannerValidationService.getUserStatus(
      parseInt(utilisateurId),
      parseInt(structureId)
    );

    res.json(status);
  } catch (error) {
    logger.error('[Scanner] Erreur user-status:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * GET /api/scanner/limits-summary/:utilisateurId
 */
const getLimitsSummary = async (req, res) => {
  try {
    const { utilisateurId } = req.params;
    const structureId = req.query.structure_id || req.structureId || 1;

    const summary = await scannerValidationService.getLimitsSummary(
      parseInt(utilisateurId),
      parseInt(structureId)
    );

    res.json(summary);
  } catch (error) {
    logger.error('[Scanner] Erreur limits-summary:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * GET /api/scanner/return-info/:articleType/:articleId
 */
const getReturnInfo = async (req, res) => {
  try {
    const { articleType, articleId } = req.params;
    const structureId = req.query.structure_id || req.structureId || 1;

    if (!['jeu', 'livre', 'film', 'disque'].includes(articleType)) {
      return res.status(400).json({ error: 'Type d\'article invalide' });
    }

    const exemplaireId = req.query.exemplaire_id ? parseInt(req.query.exemplaire_id) : null;
    const info = await scannerValidationService.getReturnInfo(
      articleType,
      parseInt(articleId),
      parseInt(structureId),
      exemplaireId
    );

    res.json(info);
  } catch (error) {
    logger.error('[Scanner] Erreur return-info:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * GET /api/scanner/user-summary/:utilisateurId
 */
const getUserSummary = async (req, res) => {
  try {
    const { utilisateurId } = req.params;
    const structureId = req.query.structure_id || req.structureId || 1;

    const summary = await scannerValidationService.getUserSummary(
      parseInt(utilisateurId),
      parseInt(structureId)
    );

    if (!summary) {
      return res.status(404).json({ error: 'Utilisateur introuvable' });
    }

    res.json(summary);
  } catch (error) {
    logger.error('[Scanner] Erreur user-summary:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * POST /api/scanner/send-reminder
 */
const sendReminder = async (req, res) => {
  try {
    const { utilisateur_id, type, structure_id } = req.body;

    if (!utilisateur_id || !type) {
      return res.status(400).json({
        error: 'Parametres manquants: utilisateur_id, type requis'
      });
    }

    const utilisateur = await Utilisateur.findByPk(utilisateur_id);
    if (!utilisateur) {
      return res.status(404).json({ error: 'Utilisateur introuvable' });
    }

    // Determiner le trigger a utiliser
    let triggerCode;
    if (type === 'cotisation') {
      triggerCode = 'COTISATION_RAPPEL';
    } else if (type === 'adhesion') {
      triggerCode = 'ADHESION_RAPPEL'; // A creer si necessaire
    } else {
      return res.status(400).json({ error: 'Type de rappel invalide' });
    }

    // Envoyer le rappel via event trigger
    try {
      await eventTriggerService.trigger(triggerCode, {
        utilisateur,
        structureId: structure_id || req.structureId
      });

      res.json({
        success: true,
        message: `Rappel ${type} envoye a ${utilisateur.email}`
      });
    } catch (triggerError) {
      logger.error('[Scanner] Erreur trigger rappel:', triggerError);
      res.json({
        success: false,
        message: `Impossible d'envoyer le rappel: ${triggerError.message}`
      });
    }
  } catch (error) {
    logger.error('[Scanner] Erreur send-reminder:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * POST /api/scanner/override-reservation
 */
const overrideReservation = async (req, res) => {
  try {
    const { reservation_id, notify_user } = req.body;

    if (!reservation_id) {
      return res.status(400).json({ error: 'reservation_id requis' });
    }

    const reservation = await Reservation.findByPk(reservation_id, {
      include: [{ model: Utilisateur, as: 'utilisateur' }]
    });

    if (!reservation) {
      return res.status(404).json({ error: 'Reservation introuvable' });
    }

    // Annuler la reservation
    reservation.statut = 'annulee';
    reservation.commentaire = (reservation.commentaire || '') +
      `\n[${new Date().toISOString()}] Annulee par outrepassement scanner`;
    await reservation.save();

    // Liberer l'exemplaire mis de cote s'il ne reste aucune reservation active sur la notice
    try {
      const typeBrut = reservation.getItemType();
      const type = typeBrut === 'cd' ? 'disque' : typeBrut;
      const itemId = reservation.getItemId();
      if (type && itemId) {
        const fk = type === 'disque' ? 'cd_id' : `${type}_id`;
        const restantes = await Reservation.count({ where: { [fk]: itemId, statut: { [Op.in]: ['en_attente', 'prete'] } } });
        if (restantes === 0) await exemplaireService.libererExemplaireReserve(type, itemId);
      }
    } catch (libError) {
      logger.warn('[Scanner] Exemplaire reserve non libere apres outrepassement:', libError.message);
    }

    // Notifier l'usager si demande
    if (notify_user && reservation.utilisateur) {
      try {
        await eventTriggerService.trigger('RESERVATION_ANNULEE', {
          reservation,
          utilisateur: reservation.utilisateur,
          raison: 'Article emprunte par un autre usager'
        });
      } catch (notifyError) {
        logger.error('[Scanner] Erreur notification annulation:', notifyError);
      }
    }

    res.json({
      success: true,
      message: 'Reservation annulee'
    });
  } catch (error) {
    logger.error('[Scanner] Erreur override-reservation:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * POST /api/scanner/create-emprunt-with-validation
 */
const createEmpruntWithValidation = async (req, res) => {
  try {
    const {
      utilisateur_id,
      article_id,
      article_type,
      exemplaire_id,
      structure_id,
      date_retour_prevue,
      override_warnings,
      cancel_reservation_id,
      send_cotisation_reminder,
      send_adhesion_reminder
    } = req.body;

    // 1. Valider l'emprunt
    const structureId = structure_id || req.structureId || 1;
    const validation = await scannerValidationService.validateEmprunt({
      utilisateurId: utilisateur_id,
      articleId: article_id,
      articleType: article_type,
      structureId,
      exemplaireId: exemplaire_id || null
    });

    // 2. Verifier si on peut continuer
    if (!validation.canProceed && !override_warnings) {
      return res.status(400).json({
        success: false,
        validation,
        message: 'Emprunt bloque par les validations'
      });
    }

    // 3. Gerer les actions annexes

    // Annuler la reservation si demande
    if (cancel_reservation_id) {
      const reservation = await Reservation.findByPk(cancel_reservation_id);
      if (reservation) {
        reservation.statut = 'annulee';
        reservation.commentaire = (reservation.commentaire || '') +
          `\n[${new Date().toISOString()}] Annulee par emprunt direct`;
        await reservation.save();
      }
    }

    // Envoyer les rappels si demandes
    if (send_cotisation_reminder && validation.utilisateur) {
      try {
        const utilisateur = await Utilisateur.findByPk(utilisateur_id);
        await eventTriggerService.trigger('COTISATION_RAPPEL', {
          utilisateur,
          structureId
        });
      } catch (e) {
        logger.error('[Scanner] Erreur rappel cotisation:', e);
      }
    }

    if (send_adhesion_reminder && validation.utilisateur) {
      try {
        const utilisateur = await Utilisateur.findByPk(utilisateur_id);
        await eventTriggerService.trigger('ADHESION_RAPPEL', {
          utilisateur,
          structureId
        });
      } catch (e) {
        logger.error('[Scanner] Erreur rappel adhesion:', e);
      }
    }

    // 4. Creer l'emprunt sur un exemplaire physique verrouille
    //    (exemplaire scanne, sinon premier disponible ; exemplaire reserve accepte si reserve pour cet usager)
    const foreignKey = `${article_type}_id`;
    const exemplaireFk = `exemplaire_${article_type}_id`;
    const statutsAcceptes = validation.reservation?.isCurrentUser ? ['reserve', 'disponible'] : ['disponible'];
    let emprunt;
    try {
      emprunt = await withTransaction(sequelize, async (transaction) => {
        const exemplaire = await exemplaireService.verrouillerExemplairePourEmprunt(article_type, article_id, {
          exemplaireId: exemplaire_id || null,
          statutsAcceptes,
          transaction
        });
        const cree = await Emprunt.create({
          utilisateur_id,
          [foreignKey]: article_id,
          [exemplaireFk]: exemplaire.id,
          date_emprunt: new Date(),
          date_retour_prevue: date_retour_prevue || calculateReturnDate(),
          statut: 'en_cours',
          structure_id: structureId
        }, { transaction });
        await exemplaireService.changerStatutExemplaire(exemplaire, 'emprunte', { transaction });
        return cree;
      });
    } catch (dispoError) {
      if (!dispoError.status || dispoError.status >= 500) throw dispoError;
      return res.status(dispoError.status).json({
        success: false,
        validation,
        message: dispoError.message,
        details: dispoError.details || null
      });
    }

    // 5. Si l'article etait reserve par cet usager, convertir la reservation
    if (validation.reservation?.isCurrentUser && validation.reservation?.reservationId) {
      const reservation = await Reservation.findByPk(validation.reservation.reservationId);
      if (reservation) {
        reservation.statut = 'empruntee';
        reservation.emprunt_id = emprunt.id;
        reservation.date_conversion = new Date();
        await reservation.save();
      }
    }

    // 6. Le statut de la notice est derive des exemplaires (hooks) : rien a faire ici

    res.json({
      success: true,
      emprunt: {
        id: emprunt.id,
        date_retour_prevue: emprunt.date_retour_prevue,
        exemplaire_id: emprunt[exemplaireFk] || null
      },
      validation,
      overridden: !validation.canProceed && override_warnings
    });

  } catch (error) {
    logger.error('[Scanner] Erreur create-emprunt:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * GET /api/scanner/articles-en-controle
 */
const getArticlesEnControle = async (req, res) => {
  try {
    const structureId = req.query.structure_id || req.structureId || 1;
    const articleType = req.query.type; // Optionnel: filtrer par type

    const typesToCheck = articleType ? [articleType] : ['jeu', 'livre', 'film', 'disque'];

    const articles = [];

    // Les articles en controle sont des exemplaires physiques (statut 'en_controle')
    for (const type of typesToCheck) {
      let modelsDuType;
      try {
        modelsDuType = exemplaireService.getModels(type);
      } catch (e) {
        continue;
      }
      const { def, Article, Exemplaire } = modelsDuType;

      const articleWhere = {};
      if (structureId && structureId !== 'all') {
        articleWhere.structure_id = structureId;
      }

      const exemplaires = await Exemplaire.findAll({
        where: { statut: 'en_controle' },
        include: [{
          model: Article,
          as: def.type,
          attributes: ['id', 'titre', 'code_barre', 'statut', 'image_url', 'structure_id'],
          where: articleWhere,
          required: true
        }],
        order: [['updated_at', 'DESC']],
        limit: 50
      });

      exemplaires.forEach(ex => {
        const article = ex[def.type];
        articles.push({
          id: article.id,
          type,
          titre: article.titre,
          code_barre: ex.code_barre || article.code_barre,
          etat: ex.etat,
          image_url: article.image_url,
          exemplaire_id: ex.id,
          numero_exemplaire: ex.numero_exemplaire
        });
      });
    }

    res.json({ articles, total: articles.length });
  } catch (error) {
    logger.error('[Scanner] Erreur articles-en-controle:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * POST /api/scanner/mise-en-rayon
 */
const miseEnRayon = async (req, res) => {
  try {
    const {
      article_type,
      article_id,
      exemplaire_id,
      nouvel_etat,
      notes,
      envoyer_en_reparation,
      structure_id
    } = req.body;

    if (!article_type || !article_id) {
      return res.status(400).json({
        error: 'Parametres manquants: article_type et article_id requis'
      });
    }

    const models = { jeu: Jeu, livre: Livre, film: Film, disque: Disque };
    const model = models[article_type];

    if (!model) {
      return res.status(400).json({ error: 'Type d\'article invalide' });
    }

    const article = await model.findByPk(article_id);
    if (!article) {
      return res.status(404).json({ error: 'Article introuvable' });
    }

    // Exemplaire physique en controle (precis si fourni, sinon premier en controle de la notice)
    let exemplaire = null;
    if (exemplaire_id) {
      exemplaire = await exemplaireService.getExemplaire(article_type, exemplaire_id, { articleId: article_id });
      if (!exemplaire) {
        return res.status(404).json({ error: 'Exemplaire introuvable pour cet article' });
      }
      if (exemplaire.statut !== 'en_controle') {
        return res.status(400).json({
          error: `L'exemplaire n°${exemplaire.numero_exemplaire} n'est pas en attente de controle (statut actuel: ${exemplaire.statut})`
        });
      }
    } else {
      exemplaire = await exemplaireService.trouverExemplaireParStatut(article_type, article_id, ['en_controle']);
    }

    // Notice historique sans exemplaire : on travaille sur la notice elle-meme
    const cible = exemplaire || article;
    if (!exemplaire && article.statut !== 'en_controle') {
      return res.status(400).json({
        error: `L'article n'est pas en attente de controle (statut actuel: ${article.statut})`
      });
    }

    const horodatage = new Date().toISOString();
    const repondre = (message, statut) => res.json({
      success: true,
      message,
      articleStatut: statut,
      article: {
        id: article.id,
        titre: article.titre,
        statut,
        etat: cible.etat
      },
      exemplaire: exemplaireService.serialiserExemplaire(exemplaire)
    });

    // Si envoi en reparation demande
    if (envoyer_en_reparation) {
      const changements = { statut: 'maintenance' };
      if (notes) changements.notes = (cible.notes || '') + `\n[${horodatage}] Controle: ${notes}`;
      if (nouvel_etat) changements.etat = nouvel_etat;
      await cible.update(changements);
      if (exemplaire) await exemplaireService.syncStatutNotice(article_type, article.id);

      return repondre('Article envoye en reparation', 'maintenance');
    }

    // Verifier s'il y a une reservation en attente
    const nextReservation = await Reservation.getNextInQueue(article_type, article_id);

    const changements = {};
    if (nouvel_etat) changements.etat = nouvel_etat;
    if (notes) changements.notes = (cible.notes || '') + `\n[${horodatage}] Controle: ${notes}`;

    // Determiner le nouveau statut
    if (nextReservation) {
      changements.statut = 'reserve';

      // Mettre a jour la reservation
      const structId = structure_id || req.structureId || 1;
      const params = await ParametresFront.getParametres();
      const moduleMap = { jeu: 'ludotheque', livre: 'bibliotheque', film: 'filmotheque', disque: 'discotheque' };
      const moduleName = moduleMap[article_type];
      const joursExpiration = params[`reservation_expiration_jours_${moduleName}`] || 15;

      const maintenant = new Date();
      nextReservation.statut = 'prete';
      nextReservation.date_notification = maintenant;
      nextReservation.date_expiration = new Date(maintenant.getTime() + joursExpiration * 24 * 60 * 60 * 1000);
      await nextReservation.save();

      // Notifier le reservataire
      try {
        await eventTriggerService.triggerReservationPrete(
          nextReservation,
          nextReservation.utilisateur,
          article
        );
      } catch (notifyError) {
        logger.error('[Scanner] Erreur notification reservation prete:', notifyError);
      }
    } else {
      changements.statut = 'disponible';
    }

    await cible.update(changements);
    if (exemplaire) await exemplaireService.syncStatutNotice(article_type, article.id);

    res.json({
      success: true,
      message: nextReservation
        ? 'Article mis de cote pour reservation'
        : 'Article remis en rayon',
      articleStatut: changements.statut,
      article: {
        id: article.id,
        titre: article.titre,
        statut: changements.statut,
        etat: cible.etat
      },
      exemplaire: exemplaireService.serialiserExemplaire(exemplaire),
      reservation: nextReservation ? {
        id: nextReservation.id,
        utilisateur_id: nextReservation.utilisateur_id,
        date_expiration: nextReservation.date_expiration
      } : null
    });
  } catch (error) {
    logger.error('[Scanner] Erreur mise-en-rayon:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * GET /api/scanner/article-info/:articleType/:articleId
 */
const getArticleInfo = async (req, res) => {
  try {
    const { articleType, articleId } = req.params;

    const models = { jeu: Jeu, livre: Livre, film: Film, disque: Disque };
    const model = models[articleType];

    if (!model) {
      return res.status(400).json({ error: 'Type d\'article invalide' });
    }

    const article = await model.findByPk(articleId);
    if (!article) {
      return res.status(404).json({ error: 'Article introuvable' });
    }

    // Verifier s'il y a une reservation
    const nextReservation = await Reservation.getNextInQueue(articleType, articleId);

    // Disponibilite par exemplaires + exemplaire precis si demande
    const disponibilite = await exemplaireService.resumeDisponibilite(articleType, articleId);
    const exemplaire = req.query.exemplaire_id
      ? await exemplaireService.getExemplaire(articleType, parseInt(req.query.exemplaire_id), { articleId })
      : null;

    res.json({
      article: {
        id: article.id,
        type: articleType,
        titre: article.titre,
        code_barre: exemplaire?.code_barre || article.code_barre,
        statut: exemplaire ? exemplaire.statut : article.statut,
        etat: exemplaire ? exemplaire.etat : article.etat,
        image_url: article.image_url,
        notes: exemplaire?.notes || article.notes,
        ...disponibilite
      },
      exemplaire: exemplaireService.serialiserExemplaire(exemplaire),
      hasReservation: !!nextReservation,
      reservation: nextReservation ? {
        id: nextReservation.id,
        utilisateur_id: nextReservation.utilisateur_id,
        utilisateur: nextReservation.utilisateur ? {
          id: nextReservation.utilisateur.id,
          nom: nextReservation.utilisateur.nom,
          prenom: nextReservation.utilisateur.prenom
        } : null
      } : null,
      enControle: exemplaire ? exemplaire.statut === 'en_controle' : (article.statut === 'en_controle' || disponibilite.nb_en_controle > 0)
    });
  } catch (error) {
    logger.error('[Scanner] Erreur article-info:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

/**
 * GET /api/scanner/structure-settings
 */
const getStructureSettings = async (req, res) => {
  try {
    const structureId = req.query.structure_id || req.structureId || 1;

    const structure = await Structure.findByPk(structureId, {
      attributes: [
        'id', 'nom',
        'cotisation_obligatoire',
        'adhesion_organisation_obligatoire',
        'controle_retour_obligatoire'
      ]
    });

    if (!structure) {
      return res.json({
        cotisation_obligatoire: true,
        adhesion_organisation_obligatoire: false,
        controle_retour_obligatoire: true
      });
    }

    res.json({
      id: structure.id,
      nom: structure.nom,
      cotisation_obligatoire: structure.cotisation_obligatoire ?? true,
      adhesion_organisation_obligatoire: structure.adhesion_organisation_obligatoire ?? false,
      controle_retour_obligatoire: structure.controle_retour_obligatoire ?? true
    });
  } catch (error) {
    logger.error('[Scanner] Erreur structure-settings:', error);
    res.status(500).json({ error: safeErrorMessage(error) });
  }
};

module.exports = {
  validateLoan,
  getUserStatus,
  getLimitsSummary,
  getReturnInfo,
  getUserSummary,
  sendReminder,
  overrideReservation,
  createEmpruntWithValidation,
  getArticlesEnControle,
  miseEnRayon,
  getArticleInfo,
  getStructureSettings
};
