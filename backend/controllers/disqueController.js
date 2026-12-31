/**
 * Disque Controller
 * Handles all CRUD operations for music discs/vinyl
 */

const {
  Disque,
  Artiste,
  GenreMusical,
  FormatDisque,
  LabelDisque,
  EmplacementDisque,
  DisqueArtiste,
  DisqueGenre,
  Emprunt,
  sequelize
} = require('../models');
const { Op } = require('sequelize');
const exemplaireService = require('../services/exemplaireService');
const logger = require('../utils/logger');
const { safeErrorMessage } = require('../utils/httpError');
const { clampLimit } = require('../utils/pagination');
const { withTransaction } = require('../utils/transaction');
const { createReferentielCrud } = require('../utils/referentielCrud');

// Include configuration for queries
const getDisqueIncludes = () => [
  { model: FormatDisque, as: 'formatRef' },
  { model: LabelDisque, as: 'labelRef' },
  { model: EmplacementDisque, as: 'emplacementRef' },
  { model: Artiste, as: 'artistesRef', through: { attributes: ['role'] } },
  { model: GenreMusical, as: 'genresRef', through: { attributes: [] } }
];

/**
 * Get all disques with filters
 * GET /api/disques
 */
const getAllDisques = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search,
      genre_id,
      format_id,
      artiste_id,
      statut,
      annee
    } = req.query;

    const offset = (page - 1) * limit;
    const where = {};

    // Filtrer par structure si contexte present
    if (req.structureId) {
      where.structure_id = req.structureId;
    }

    if (search) {
      where[Op.or] = [
        { titre: { [Op.like]: `%${search}%` } },
        { titre_original: { [Op.like]: `%${search}%` } },
        { code_barre: { [Op.like]: `%${search}%` } },
        { ean: { [Op.like]: `%${search}%` } }
      ];
    }

    if (statut) where.statut = statut;
    if (annee) where.annee_sortie = annee;
    if (format_id) where.format_id = format_id;

    // Build includes
    const includes = getDisqueIncludes();

    // Filter by genre
    if (genre_id) {
      includes.find(i => i.as === 'genresRef').where = { id: genre_id };
      includes.find(i => i.as === 'genresRef').required = true;
    }

    // Filter by artiste
    if (artiste_id) {
      includes.find(i => i.as === 'artistesRef').where = { id: artiste_id };
      includes.find(i => i.as === 'artistesRef').required = true;
    }

    const { count, rows } = await Disque.findAndCountAll({
      where,
      include: includes,
      limit: clampLimit(limit),
      offset: parseInt(offset) || 0,
      order: [['titre', 'ASC']],
      distinct: true
    });

    await exemplaireService.attacherCompteurs('disque', rows);

    res.json({
      disques: rows,
      pagination: {
        total: count,
        page: parseInt(page),
        limit: clampLimit(limit),
        totalPages: Math.ceil(count / clampLimit(limit))
      }
    });
  } catch (error) {
    logger.error('Get all disques error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Get disque by ID
 * GET /api/disques/:id
 */
const getDisqueById = async (req, res) => {
  try {
    const disque = await Disque.findByPk(req.params.id, {
      include: getDisqueIncludes()
    });

    if (!disque) {
      return res.status(404).json({ error: 'Disque not found' });
    }

    await exemplaireService.attacherCompteurs('disque', [disque]);
    res.json(disque);
  } catch (error) {
    logger.error('Get disque by ID error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Create new disque
 * POST /api/disques
 */
const createDisque = async (req, res) => {
  try {
    const {
      titre,
      titre_original,
      annee_sortie,
      nb_pistes,
      duree_totale,
      ean,
      catalogue_number,
      image_url,
      description,
      format_id,
      label_id,
      emplacement_id,
      statut,
      etat,
      date_acquisition,
      prix_indicatif,
      prix_achat,
      notes,
      artistes,
      genres
    } = req.body;


    // Doublon de notice : meme EAN / ISBN deja catalogue → 409 (l'interface propose d'ajouter un exemplaire)
    const doublon = await exemplaireService.trouverNoticeParIdentifiant('disque', req.body, { structureId: req.structureId });
    if (doublon && !req.body.forcer_doublon) {
      return res.status(409).json({
        error: 'Doublon',
        code: 'NOTICE_EXISTANTE',
        message: `Le disque « ${doublon.titre} » existe déjà avec cet identifiant (${doublon.nb_exemplaires} exemplaire(s))`,
        type: 'disque',
        article: doublon
      });
    }

    // Création + artistes + genres + exemplaires dans une même transaction (tout ou rien)
    let exemplairesCrees = [];
    const disque = await withTransaction(sequelize, async (transaction) => {
      const nouveauDisque = await Disque.create({
        titre,
        titre_original,
        annee_sortie,
        nb_pistes,
        duree_totale,
        ean,
        catalogue_number,
        image_url,
        description,
        format_id: format_id || null,
        label_id: label_id || null,
        emplacement_id: emplacement_id || null,
        statut: 'disponible', // derive des exemplaires des leur creation
        etat: etat || 'bon',
        date_acquisition,
        prix_indicatif,
        prix_achat,
        notes,
        // Structure proprietaire
        structure_id: req.structureId || null
      }, { transaction });

      // Add artistes
      if (artistes && artistes.length > 0) {
        for (const art of artistes) {
          await DisqueArtiste.create({
            disque_id: nouveauDisque.id,
            artiste_id: art.id || art,
            role: art.role || 'principal'
          }, { transaction });
        }
      }

      // Add genres
      if (genres && genres.length > 0) {
        await nouveauDisque.setGenresRef(genres, { transaction });
      }

      // Exemplaires physiques (1 par defaut, 0 autorise, ou liste detaillee)
      exemplairesCrees = await exemplaireService.creerExemplairesInitiaux('disque', nouveauDisque, req.body, {
        userId: req.user?.id,
        structureId: req.structureId || null,
        transaction
      });

      return nouveauDisque;
    });

    // Fetch complete disque with associations
    const fullDisque = await Disque.findByPk(disque.id, {
      include: getDisqueIncludes()
    });
    await exemplaireService.attacherCompteurs('disque', [fullDisque]);
    if (fullDisque && typeof fullDisque.setDataValue === 'function') {
      fullDisque.setDataValue('exemplaires', exemplairesCrees);
    }

    res.status(201).json(fullDisque);
  } catch (error) {
    logger.error('Create disque error:', error);
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        error: 'Doublon',
        code: 'NOTICE_EXISTANTE',
        message: 'Un disque avec le même EAN existe déjà dans cette structure'
      });
    }
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Update disque
 * PUT /api/disques/:id
 */
const updateDisque = async (req, res) => {
  try {
    const disque = await Disque.findByPk(req.params.id);

    if (!disque) {
      return res.status(404).json({ error: 'Disque not found' });
    }

    const {
      titre,
      titre_original,
      annee_sortie,
      nb_pistes,
      duree_totale,
      ean,
      catalogue_number,
      image_url,
      description,
      format_id,
      label_id,
      emplacement_id,
      statut,
      etat,
      date_acquisition,
      prix_indicatif,
      prix_achat,
      notes,
      artistes,
      genres
    } = req.body;

    // Mise à jour + artistes + genres dans une même transaction (tout ou rien)
    await withTransaction(sequelize, async (transaction) => {
      // Update disque fields
      await disque.update({
        titre,
        titre_original,
        annee_sortie,
        nb_pistes,
        duree_totale,
        ean,
        catalogue_number,
        image_url,
        description,
        format_id: format_id || null,
        label_id: label_id || null,
        emplacement_id: emplacement_id || null,
        // statut : derive des exemplaires, ignore
        etat,
        date_acquisition,
        prix_indicatif,
        prix_achat,
        notes
      }, { transaction });

      // Update artistes
      if (artistes !== undefined) {
        await DisqueArtiste.destroy({ where: { disque_id: disque.id }, transaction });
        if (artistes && artistes.length > 0) {
          for (const art of artistes) {
            await DisqueArtiste.create({
              disque_id: disque.id,
              artiste_id: art.id || art,
              role: art.role || 'principal'
            }, { transaction });
          }
        }
      }

      // Update genres
      if (genres !== undefined) {
        await disque.setGenresRef(genres || [], { transaction });
      }
    });

    // Fetch updated disque
    const fullDisque = await Disque.findByPk(disque.id, {
      include: getDisqueIncludes()
    });

    res.json(fullDisque);
  } catch (error) {
    logger.error('Update disque error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Delete disque
 * DELETE /api/disques/:id
 */
const deleteDisque = async (req, res) => {
  try {
    const disque = await Disque.findByPk(req.params.id);

    if (!disque) {
      return res.status(404).json({ error: 'Disque not found' });
    }

    // Check for active loans
    const activeLoans = await Emprunt.count({
      where: {
        disque_id: disque.id,
        date_retour_effective: null
      }
    });

    if (activeLoans > 0) {
      return res.status(400).json({
        error: 'Cannot delete',
        message: 'Ce disque a des emprunts en cours'
      });
    }

    await disque.destroy();
    res.json({ message: 'Disque deleted successfully' });
  } catch (error) {
    logger.error('Delete disque error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

/**
 * Get statistics
 * GET /api/disques/stats
 */
const getStats = async (req, res) => {
  try {
    const totalDisques = await Disque.count();
    const disquesDisponibles = await Disque.count({ where: { statut: 'disponible' } });
    const disquesEmpruntes = await Disque.count({ where: { statut: 'emprunte' } });
    const totalArtistes = await Artiste.count({ where: { actif: true } });

    // Referentiels counts for admin
    const genresCount = await GenreMusical.count();
    const formatsCount = await FormatDisque.count();
    const artistesCount = await Artiste.count();
    const labelsCount = await LabelDisque.count();
    const emplacementsCount = await EmplacementDisque.count();

    res.json({
      totalDisques,
      disquesDisponibles,
      disquesEmpruntes,
      totalArtistes,
      // Referentiels counts
      genres: genresCount,
      formats: formatsCount,
      artistes: artistesCount,
      labels: labelsCount,
      emplacements: emplacementsCount
    });
  } catch (error) {
    logger.error('Get stats error:', error);
    res.status(500).json({
      error: 'Server error',
      message: safeErrorMessage(error)
    });
  }
};

// ============ RÉFÉRENTIELS ============

/**
 * Get genres musicaux
 */
const getGenres = async (req, res) => {
  try {
    const genres = await GenreMusical.findAll({
      where: { actif: true },
      order: [['nom', 'ASC']]
    });
    res.json({ genres });
  } catch (error) {
    logger.error('Get genres error:', error);
    res.status(500).json({ error: 'Server error', message: safeErrorMessage(error) });
  }
};

/**
 * Get formats disques
 */
const getFormats = async (req, res) => {
  try {
    const formats = await FormatDisque.findAll({
      where: { actif: true },
      order: [['nom', 'ASC']]
    });
    res.json({ formats });
  } catch (error) {
    logger.error('Get formats error:', error);
    res.status(500).json({ error: 'Server error', message: safeErrorMessage(error) });
  }
};

/**
 * Get labels
 */
const getLabels = async (req, res) => {
  try {
    const { search } = req.query;
    const where = { actif: true };

    if (search) {
      where.nom = { [Op.like]: `%${search}%` };
    }

    const labels = await LabelDisque.findAll({
      where,
      order: [['nom', 'ASC']],
      limit: 50
    });
    res.json({ labels });
  } catch (error) {
    logger.error('Get labels error:', error);
    res.status(500).json({ error: 'Server error', message: safeErrorMessage(error) });
  }
};

/**
 * Get emplacements disques
 */
const getEmplacements = async (req, res) => {
  try {
    const emplacements = await EmplacementDisque.findAll({
      where: { actif: true },
      order: [['libelle', 'ASC']]
    });
    res.json({ emplacements });
  } catch (error) {
    logger.error('Get emplacements error:', error);
    res.status(500).json({ error: 'Server error', message: safeErrorMessage(error) });
  }
};

/**
 * Get artistes
 */
const getArtistes = async (req, res) => {
  try {
    const { search } = req.query;
    const where = { actif: true };

    if (search) {
      where[Op.or] = [
        { nom: { [Op.like]: `%${search}%` } },
        { prenom: { [Op.like]: `%${search}%` } },
        { nom_scene: { [Op.like]: `%${search}%` } }
      ];
    }

    const artistes = await Artiste.findAll({
      where,
      order: [['nom', 'ASC']],
      limit: 100
    });
    res.json({ artistes });
  } catch (error) {
    logger.error('Get artistes error:', error);
    res.status(500).json({ error: 'Server error', message: safeErrorMessage(error) });
  }
};

// ============ CRUD RÉFÉRENTIELS (factory partagée) ============
// create / update / remove / toggle générés par createReferentielCrud :
// doublons → 400, usage avant suppression → 400, erreurs serveur masquées en production.

const genreCrud = createReferentielCrud(GenreMusical, {
  label: 'Genre',
  usages: [{ model: DisqueGenre, field: 'genre_id', label: 'disque(s)' }]
});
const formatCrud = createReferentielCrud(FormatDisque, {
  label: 'Format',
  usages: [{ model: Disque, field: 'format_id', label: 'disque(s)' }]
});
const emplacementCrud = createReferentielCrud(EmplacementDisque, {
  label: 'Emplacement',
  duplicateMessage: 'Un emplacement avec ce libellé existe déjà',
  usages: [{ model: Disque, field: 'emplacement_id', label: 'disque(s)' }]
});
const artisteCrud = createReferentielCrud(Artiste, {
  label: 'Artiste',
  usages: [{ model: DisqueArtiste, field: 'artiste_id', label: 'disque(s)' }]
});
const labelCrud = createReferentielCrud(LabelDisque, {
  label: 'Label',
  usages: [{ model: Disque, field: 'label_id', label: 'disque(s)' }]
});

module.exports = {
  getAllDisques,
  getDisqueById,
  createDisque,
  updateDisque,
  deleteDisque,
  getStats,
  // Genres
  getGenres,
  createGenre: genreCrud.create,
  updateGenre: genreCrud.update,
  deleteGenre: genreCrud.remove,
  toggleGenre: genreCrud.toggle,
  // Formats
  getFormats,
  createFormat: formatCrud.create,
  updateFormat: formatCrud.update,
  deleteFormat: formatCrud.remove,
  toggleFormat: formatCrud.toggle,
  // Emplacements
  getEmplacements,
  createEmplacement: emplacementCrud.create,
  updateEmplacement: emplacementCrud.update,
  deleteEmplacement: emplacementCrud.remove,
  toggleEmplacement: emplacementCrud.toggle,
  // Artistes
  getArtistes,
  createArtiste: artisteCrud.create,
  updateArtiste: artisteCrud.update,
  deleteArtiste: artisteCrud.remove,
  toggleArtiste: artisteCrud.toggle,
  // Labels
  getLabels,
  createLabel: labelCrud.create,
  updateLabel: labelCrud.update,
  deleteLabel: labelCrud.remove,
  toggleLabel: labelCrud.toggle
};
