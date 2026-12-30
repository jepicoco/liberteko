/**
 * Tests unitaires - lotBDPService
 */
jest.mock('../../../backend/utils/logger', () => ({
  error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn()
}));

jest.mock('../../../backend/models', () => {
  const make = (name, table) => ({
    name, getTableName: () => table,
    findAll: jest.fn(), findOne: jest.fn(), findByPk: jest.fn(), findAndCountAll: jest.fn(),
    count: jest.fn(), create: jest.fn(), update: jest.fn(), destroy: jest.fn()
  });
  return {
    sequelize: { transaction: jest.fn(), fn: jest.fn(), col: jest.fn(), literal: jest.fn(), where: jest.fn() },
    MouvementStock: make('MouvementStock', 'mouvements_stock'),
    LotBDP: { ...make('LotBDP', 'lots_bdp'), getStats: jest.fn(), findOverdue: jest.fn(), findUpcomingReturns: jest.fn() },
    Utilisateur: make('Utilisateur', 'utilisateurs'),
    Jeu: make('Jeu', 'jeux'), ExemplaireJeu: make('ExemplaireJeu', 'exemplaires_jeux'), EmplacementJeu: make('EmplacementJeu', 'emplacements_jeux'),
    Livre: make('Livre', 'livres'), ExemplaireLivre: make('ExemplaireLivre', 'exemplaires_livres'), EmplacementLivre: make('EmplacementLivre', 'emplacements_livres'),
    Film: make('Film', 'films'), ExemplaireFilm: make('ExemplaireFilm', 'exemplaires_films'), EmplacementFilm: make('EmplacementFilm', 'emplacements_films'),
    Disque: make('Disque', 'disques'), ExemplaireDisque: make('ExemplaireDisque', 'exemplaires_disques'), EmplacementDisque: make('EmplacementDisque', 'emplacements_disques')
  };
});

const models = require('../../../backend/models');
const lotBDPService = require('../../../backend/services/lotBDPService');

const makeTransaction = () => ({ commit: jest.fn().mockResolvedValue(), rollback: jest.fn().mockResolvedValue() });

const makeLot = (data = {}) => ({
  id: 3, numero_lot: 'BDP-2026-01', retourne: false, date_retour_prevue: '2026-12-01', nb_exemplaires: 2, structure_id: 1,
  ...data,
  get() { const { get, update, isOverdue, getDaysUntilReturn, updateExemplaireCount, ...rest } = this; return rest; },
  update: jest.fn(async function (changes) { Object.assign(this, changes); return this; }),
  isOverdue: () => false,
  getDaysUntilReturn: () => 10,
  updateExemplaireCount: jest.fn()
});

const makeExemplaire = (data = {}) => ({
  id: 1, livre_id: 10, code_barre: 'L1', statut: 'disponible', etat: 'bon', emplacement_id: null, prix_achat: null,
  livre: { id: 10, titre: 'Tintin', prix_indicatif: '12', structure_id: 1 },
  ...data,
  get() { const { get, update, ...rest } = this; return rest; },
  update: jest.fn(async function (changes) { Object.assign(this, changes); return this; })
});

describe('lotBDPService', () => {
  let transaction;

  beforeEach(() => {
    transaction = makeTransaction();
    models.sequelize.transaction.mockResolvedValue(transaction);
    models.MouvementStock.create.mockImplementation(async (d) => ({ id: 1, ...d }));
  });

  describe('creer', () => {
    it('exige un numéro et refuse les doublons', async () => {
      await expect(lotBDPService.creer({})).rejects.toMatchObject({ status: 400 });
      models.LotBDP.findOne.mockResolvedValue({ id: 1 });
      await expect(lotBDPService.creer({ numero_lot: 'X' })).rejects.toMatchObject({ status: 409 });
    });

    it('crée le lot avec la structure courante', async () => {
      models.LotBDP.findOne.mockResolvedValue(null);
      models.LotBDP.create.mockImplementation(async (d) => makeLot({ id: 9, ...d }));
      const lot = await lotBDPService.creer({ numero_lot: ' BDP-7 ', date_reception: '2026-01-05' }, 4);
      expect(models.LotBDP.create).toHaveBeenCalledWith(expect.objectContaining({ numero_lot: 'BDP-7', structure_id: 4 }));
      expect(lot).toMatchObject({ id: 9, isOverdue: false, daysUntilReturn: 10 });
    });
  });

  describe('retourner', () => {
    it('sort les exemplaires du stock et trace les mouvements', async () => {
      const lot = makeLot();
      models.LotBDP.findByPk.mockResolvedValue(lot);
      const exemplaires = [makeExemplaire({ id: 1 }), makeExemplaire({ id: 2, statut: 'sorti' })];
      models.ExemplaireLivre.findAll.mockResolvedValue(exemplaires);

      const result = await lotBDPService.retourner(3, { userId: 5 });

      expect(result.nb_sortis).toBe(1);
      expect(exemplaires[0].update).toHaveBeenCalledWith({ statut: 'sorti' }, { transaction });
      expect(exemplaires[1].update).not.toHaveBeenCalled();
      expect(models.MouvementStock.create).toHaveBeenCalledTimes(1);
      expect(models.MouvementStock.create.mock.calls[0][0]).toMatchObject({ type_mouvement: 'sortie', reference_type: 'lot_bdp', reference_id: 3, source: 'systeme', valeur: 12 });
      expect(lot.update).toHaveBeenCalledWith(expect.objectContaining({ retourne: true, nb_exemplaires_retournes: 1 }), { transaction });
      expect(transaction.commit).toHaveBeenCalled();
    });

    it('bloque avec 409 si des exemplaires sont empruntés', async () => {
      models.LotBDP.findByPk.mockResolvedValue(makeLot());
      models.ExemplaireLivre.findAll.mockResolvedValue([makeExemplaire({ id: 1, statut: 'emprunte' })]);
      await expect(lotBDPService.retourner(3, {})).rejects.toMatchObject({ status: 409, details: [expect.objectContaining({ id: 1 })] });
      expect(transaction.rollback).toHaveBeenCalled();
    });

    it('avec forcer, retourne le lot en laissant les empruntés en stock', async () => {
      const lot = makeLot();
      models.LotBDP.findByPk.mockResolvedValue(lot);
      const emprunte = makeExemplaire({ id: 1, statut: 'emprunte' });
      models.ExemplaireLivre.findAll.mockResolvedValue([emprunte, makeExemplaire({ id: 2 })]);
      const result = await lotBDPService.retourner(3, { forcer: true });
      expect(result.nb_sortis).toBe(1);
      expect(result.exemplaires_empruntes).toHaveLength(1);
      expect(emprunte.update).not.toHaveBeenCalled();
    });

    it('refuse un lot déjà retourné', async () => {
      models.LotBDP.findByPk.mockResolvedValue(makeLot({ retourne: true }));
      await expect(lotBDPService.retourner(3, {})).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('ajouterExemplaires / retirerExemplaire', () => {
    it('rattache des exemplaires et recompte', async () => {
      const lot = makeLot();
      models.LotBDP.findByPk.mockResolvedValue(lot);
      models.ExemplaireLivre.update.mockResolvedValue([2]);
      const result = await lotBDPService.ajouterExemplaires(3, ['4', 5, 'x']);
      expect(models.ExemplaireLivre.update).toHaveBeenCalledWith({ lot_bdp_id: 3 }, expect.anything());
      expect(result.ajoutes).toBe(2);
      expect(lot.updateExemplaireCount).toHaveBeenCalled();
    });

    it('404 si l\'exemplaire n\'est pas dans le lot', async () => {
      models.LotBDP.findByPk.mockResolvedValue(makeLot());
      models.ExemplaireLivre.update.mockResolvedValue([0]);
      await expect(lotBDPService.retirerExemplaire(3, 99)).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('lister', () => {
    it('filtre les lots en retard', async () => {
      models.LotBDP.findAndCountAll.mockResolvedValue({ count: 1, rows: [makeLot()] });
      const result = await lotBDPService.lister({ status: 'retard', page: 1, limit: 10 });
      const where = models.LotBDP.findAndCountAll.mock.calls[0][0].where;
      expect(where.retourne).toBe(false);
      expect(where.date_retour_prevue).toBeDefined();
      expect(result.lots[0]).toMatchObject({ numero_lot: 'BDP-2026-01', isOverdue: false });
    });
  });
});
