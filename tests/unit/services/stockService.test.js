/**
 * Tests unitaires - stockService
 */
jest.mock('../../../backend/utils/logger', () => ({
  error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn()
}));

const mockModel = () => ({
  findAll: jest.fn(), findOne: jest.fn(), findByPk: jest.fn(), findAndCountAll: jest.fn(),
  count: jest.fn(), create: jest.fn(), update: jest.fn(), destroy: jest.fn(),
  getNextNumeroExemplaire: jest.fn(), getTableName: jest.fn(), name: 'Model'
});

jest.mock('../../../backend/models', () => {
  const make = (name, table) => ({ ...mockModel(), name, getTableName: () => table });
  return {
    sequelize: { transaction: jest.fn(), fn: jest.fn(), col: jest.fn(), literal: jest.fn(), where: jest.fn() },
    MouvementStock: make('MouvementStock', 'mouvements_stock'),
    LotBDP: { findOverdue: jest.fn(), findUpcomingReturns: jest.fn() },
    Utilisateur: make('Utilisateur', 'utilisateurs'),
    Jeu: make('Jeu', 'jeux'), ExemplaireJeu: make('ExemplaireJeu', 'exemplaires_jeux'), EmplacementJeu: make('EmplacementJeu', 'emplacements_jeux'),
    Livre: make('Livre', 'livres'), ExemplaireLivre: make('ExemplaireLivre', 'exemplaires_livres'), EmplacementLivre: make('EmplacementLivre', 'emplacements_livres'),
    Film: make('Film', 'films'), ExemplaireFilm: make('ExemplaireFilm', 'exemplaires_films'), EmplacementFilm: make('EmplacementFilm', 'emplacements_films'),
    Disque: make('Disque', 'disques'), ExemplaireDisque: make('ExemplaireDisque', 'exemplaires_disques'), EmplacementDisque: make('EmplacementDisque', 'emplacements_disques')
  };
});

const models = require('../../../backend/models');
const stockService = require('../../../backend/services/stockService');

const makeTransaction = () => ({ commit: jest.fn().mockResolvedValue(), rollback: jest.fn().mockResolvedValue() });

const makeExemplaire = (data) => ({
  id: 1, jeu_id: 10, code_barre: 'CB1', statut: 'disponible', etat: 'bon', emplacement_id: 5, prix_achat: '12.50', numero_exemplaire: 1,
  ...data,
  get() { const { get, update, destroy, ...rest } = this; return rest; },
  update: jest.fn(async function (changes) { Object.assign(this, changes); return this; }),
  destroy: jest.fn()
});

describe('stockService', () => {
  let transaction;

  beforeEach(() => {
    transaction = makeTransaction();
    models.sequelize.transaction.mockResolvedValue(transaction);
    models.sequelize.literal.mockImplementation((v) => v);
    models.MouvementStock.create.mockImplementation(async (data) => ({ id: 99, ...data }));
  });

  describe('getModelsFor', () => {
    it('résout jeu / jeux / ludotheque', () => {
      expect(stockService.getModelsFor('jeu').Exemplaire).toBe(models.ExemplaireJeu);
      expect(stockService.getModelsFor('livres').Article).toBe(models.Livre);
      expect(stockService.getModelsFor('discotheque').Emplacement).toBe(models.EmplacementDisque);
    });

    it('rejette un type inconnu avec une erreur 400', () => {
      expect(() => stockService.getModelsFor('bd')).toThrow(expect.objectContaining({ status: 400 }));
    });
  });

  describe('snapshot / valeurExemplaire', () => {
    it('photographie les champs utiles', () => {
      expect(stockService.snapshot(makeExemplaire({}))).toEqual({ statut: 'disponible', etat: 'bon', emplacement_id: 5, code_barre: 'CB1', prix_achat: '12.50' });
      expect(stockService.snapshot(null)).toEqual({});
    });

    it('retient le prix d\'achat puis le prix indicatif', () => {
      expect(stockService.valeurExemplaire({ prix_achat: '9.90' }, { prix_indicatif: '20' })).toBe(9.9);
      expect(stockService.valeurExemplaire({ prix_achat: null }, { prix_indicatif: '20' })).toBe(20);
      expect(stockService.valeurExemplaire({ prix_achat: null }, null)).toBeNull();
    });
  });

  describe('deduireTypeMouvement', () => {
    it.each([
      [{ statut: 'disponible' }, { statut: 'perdu' }, 'perte'],
      [{ statut: 'perdu' }, { statut: 'disponible' }, 'retrouve'],
      [{ statut: 'disponible' }, { statut: 'maintenance' }, 'maintenance'],
      [{ statut: 'maintenance' }, { statut: 'disponible' }, 'retour_maintenance'],
      [{ statut: 'disponible' }, { statut: 'sorti' }, 'sortie'],
      [{ statut: 'sorti' }, { statut: 'disponible' }, 'reintegration'],
      [{ statut: 'disponible' }, { statut: 'reserve' }, 'correction'],
      [{ statut: 'bon', emplacement_id: 1 }, { statut: 'bon', emplacement_id: 2 }, 'deplacement'],
      [{ statut: 'disponible', etat: 'bon' }, { statut: 'disponible', etat: 'mauvais' }, 'changement_etat'],
      [{ statut: 'disponible' }, { statut: 'disponible' }, 'correction']
    ])('%o → %o = %s', (avant, apres, attendu) => {
      expect(stockService.deduireTypeMouvement(avant, apres)).toBe(attendu);
    });
  });

  describe('enregistrerMouvement', () => {
    it('refuse un type de mouvement inconnu', async () => {
      await expect(stockService.enregistrerMouvement({ type_article: 'jeu', type_mouvement: 'vol' })).rejects.toMatchObject({ status: 400 });
    });

    it('normalise le type d\'article et applique les défauts', async () => {
      await stockService.enregistrerMouvement({ type_article: 'livres', article_id: 3, type_mouvement: 'entree' }, { transaction });
      expect(models.MouvementStock.create).toHaveBeenCalledWith(
        expect.objectContaining({ type_article: 'livre', quantite: 1, source: 'manuel' }),
        { transaction }
      );
    });
  });

  describe('enregistrerDepuisExemplaire', () => {
    it('construit le mouvement à partir de l\'avant / après', async () => {
      const ex = makeExemplaire({ statut: 'maintenance', emplacement_id: 7 });
      await stockService.enregistrerDepuisExemplaire('jeu', ex, {
        avant: { statut: 'disponible', etat: 'bon', emplacement_id: 5, code_barre: 'CB1' },
        userId: 42, source: 'manuel', motif: 'Boîte abîmée', article: { structure_id: 2, prix_indicatif: '30' }
      });
      expect(models.MouvementStock.create).toHaveBeenCalledWith(expect.objectContaining({
        type_article: 'jeu', article_id: 10, exemplaire_id: 1, code_barre: 'CB1',
        type_mouvement: 'maintenance', statut_avant: 'disponible', statut_apres: 'maintenance',
        emplacement_avant_id: 5, emplacement_apres_id: 7, valeur: 12.5, motif: 'Boîte abîmée',
        utilisateur_id: 42, structure_id: 2
      }), {});
    });

    it('met exemplaire_id à null pour une suppression', async () => {
      const ex = makeExemplaire({});
      await stockService.enregistrerDepuisExemplaire('jeu', ex, { typeMouvement: 'suppression', avant: stockService.snapshot(ex), apres: {}, exemplaireSupprime: true });
      expect(models.MouvementStock.create.mock.calls[0][0]).toMatchObject({ exemplaire_id: null, type_mouvement: 'suppression', statut_avant: 'disponible', statut_apres: null });
    });
  });

  describe('tracer', () => {
    it('ne propage jamais les erreurs', async () => {
      models.MouvementStock.create.mockRejectedValue(new Error('db'));
      await expect(stockService.tracer('jeu', makeExemplaire({}), {})).resolves.toBeNull();
    });
  });

  describe('modifierExemplaires', () => {
    it('valide les paramètres', async () => {
      await expect(stockService.modifierExemplaires('jeu', [], { statut: 'perdu' })).rejects.toMatchObject({ status: 400 });
      await expect(stockService.modifierExemplaires('jeu', [1], { statut: 'inconnu' })).rejects.toMatchObject({ status: 400 });
      await expect(stockService.modifierExemplaires('jeu', [1], { statut: 'emprunte' })).rejects.toMatchObject({ status: 400 });
      await expect(stockService.modifierExemplaires('jeu', [1], { etat: 'pourri' })).rejects.toMatchObject({ status: 400 });
      await expect(stockService.modifierExemplaires('jeu', [1], {})).rejects.toMatchObject({ status: 400 });
    });

    it('met à jour, trace les mouvements et ignore les exemplaires empruntés', async () => {
      const dispo = makeExemplaire({ id: 1, statut: 'disponible' });
      const emprunte = makeExemplaire({ id: 2, statut: 'emprunte' });
      models.ExemplaireJeu.findAll.mockResolvedValue([dispo, emprunte]);

      const result = await stockService.modifierExemplaires('jeu', [1, 2, 3], { statut: 'maintenance' }, { userId: 7, motif: 'Réparation' });

      expect(result.modifies).toBe(1);
      expect(result.ignores).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: 3 }),
        expect.objectContaining({ id: 2, raison: expect.stringContaining('emprunté') })
      ]));
      expect(dispo.update).toHaveBeenCalledWith({ statut: 'maintenance' }, { transaction });
      expect(emprunte.update).not.toHaveBeenCalled();
      expect(models.MouvementStock.create).toHaveBeenCalledTimes(1);
      expect(models.MouvementStock.create.mock.calls[0][0]).toMatchObject({ type_mouvement: 'maintenance', motif: 'Réparation', utilisateur_id: 7 });
      expect(transaction.commit).toHaveBeenCalled();
    });

    it('autorise le passage en perdu d\'un exemplaire emprunté', async () => {
      const emprunte = makeExemplaire({ id: 2, statut: 'emprunte' });
      models.ExemplaireJeu.findAll.mockResolvedValue([emprunte]);
      const result = await stockService.modifierExemplaires('jeu', [2], { statut: 'perdu' });
      expect(result.modifies).toBe(1);
      expect(models.MouvementStock.create.mock.calls[0][0].type_mouvement).toBe('perte');
    });

    it('ne trace pas de mouvement si rien ne change', async () => {
      const ex = makeExemplaire({ notes: 'a' });
      models.ExemplaireJeu.findAll.mockResolvedValue([ex]);
      await stockService.modifierExemplaires('jeu', [1], { notes: 'b' });
      expect(models.MouvementStock.create).not.toHaveBeenCalled();
    });

    it('rollback en cas d\'erreur', async () => {
      models.ExemplaireJeu.findAll.mockRejectedValue(new Error('boom'));
      await expect(stockService.modifierExemplaires('jeu', [1], { statut: 'perdu' })).rejects.toThrow('boom');
      expect(transaction.rollback).toHaveBeenCalled();
    });
  });

  describe('entrerEnStock', () => {
    beforeEach(() => {
      models.Livre.findByPk.mockResolvedValue({ id: 3, titre: 'Astérix', structure_id: 1, prix_indicatif: '10' });
      models.ExemplaireLivre.getNextNumeroExemplaire.mockResolvedValue(4);
      models.ExemplaireLivre.create.mockImplementation(async (data) => makeExemplaire({ id: Math.random(), ...data }));
    });

    it('crée N exemplaires numérotés avec les codes-barres fournis', async () => {
      const result = await stockService.entrerEnStock('livre', 3, { quantite: 3, codes_barres: ['A', 'B'], etat: 'neuf', prix_achat: '8' }, { userId: 1 });
      expect(result.exemplaires).toHaveLength(3);
      const appels = models.ExemplaireLivre.create.mock.calls.map(c => c[0]);
      expect(appels.map(a => a.numero_exemplaire)).toEqual([4, 5, 6]);
      // Sans code fourni, un code interne est genere : prefixe module + id notice (6) + numero (2)
      expect(appels.map(a => a.code_barre)).toEqual(['A', 'B', 'LIV00000306']);
      expect(appels[0]).toMatchObject({ livre_id: 3, etat: 'neuf', statut: 'disponible', prix_achat: '8' });
      expect(models.MouvementStock.create).toHaveBeenCalledTimes(3);
      expect(models.MouvementStock.create.mock.calls[0][0]).toMatchObject({ type_mouvement: 'entree', type_article: 'livre', valeur: 8 });
      expect(transaction.commit).toHaveBeenCalled();
    });

    it('refuse plus de codes que d\'exemplaires', async () => {
      await expect(stockService.entrerEnStock('livre', 3, { quantite: 1, codes_barres: ['A', 'B'] })).rejects.toMatchObject({ status: 400 });
    });

    it('404 si la notice est introuvable', async () => {
      models.Livre.findByPk.mockResolvedValue(null);
      await expect(stockService.entrerEnStock('livre', 99, { quantite: 1 })).rejects.toMatchObject({ status: 404 });
      expect(transaction.rollback).toHaveBeenCalled();
    });

    it('403 si la notice appartient à une autre structure', async () => {
      await expect(stockService.entrerEnStock('livre', 3, { quantite: 1 }, { structureId: 2 })).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('listerMouvements', () => {
    it('applique filtres, pagination et enrichit les notices', async () => {
      models.MouvementStock.findAndCountAll.mockResolvedValue({
        count: 1,
        rows: [{ get: () => ({ id: 1, type_article: 'jeu', article_id: 10, type_mouvement: 'entree' }) }]
      });
      models.Jeu.findAll.mockResolvedValue([{ id: 10, titre: 'Catan', image_url: null }]);

      const result = await stockService.listerMouvements({ type_article: 'jeux', type_mouvement: ['entree', 'sortie'], date_debut: '2026-01-01', date_fin: '2026-01-31', page: 2, limit: 10 });

      const args = models.MouvementStock.findAndCountAll.mock.calls[0][0];
      expect(args.where.type_article).toBe('jeu');
      expect(args.limit).toBe(10);
      expect(args.offset).toBe(10);
      expect(args.where.created_at).toBeDefined();
      expect(result.mouvements[0].article).toEqual({ id: 10, titre: 'Catan', image_url: null });
      expect(result.pagination).toEqual({ total: 1, page: 2, limit: 10, totalPages: 1 });
    });
  });

  describe('trouverParCodeBarre', () => {
    it('parcourt les modules jusqu\'à trouver l\'exemplaire', async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(null);
      models.ExemplaireLivre.findOne.mockResolvedValue({ id: 8 });
      const result = await stockService.trouverParCodeBarre('X1');
      expect(result).toEqual({ type_article: 'livre', exemplaire: { id: 8 } });
      expect(models.ExemplaireFilm.findOne).not.toHaveBeenCalled();
    });

    it('retourne null si aucun module ne connaît le code', async () => {
      [models.ExemplaireJeu, models.ExemplaireLivre, models.ExemplaireFilm, models.ExemplaireDisque].forEach(m => m.findOne.mockResolvedValue(null));
      expect(await stockService.trouverParCodeBarre('ZZ')).toBeNull();
    });
  });

  describe('getStatistiques', () => {
    it('consolide les totaux des modules demandés', async () => {
      models.ExemplaireJeu.findAll
        .mockResolvedValueOnce([{ statut: 'disponible', nb: '3' }, { statut: 'perdu', nb: '1' }])
        .mockResolvedValueOnce([{ etat: 'bon', nb: '3' }]);
      models.ExemplaireJeu.findOne.mockResolvedValue({ valeur: '45.00', nb: '3', nb_sans_valeur: '0' });
      models.Jeu.count.mockResolvedValueOnce(5).mockResolvedValueOnce(2);
      models.ExemplaireJeu.count.mockResolvedValue(1);

      const result = await stockService.getStatistiques({ types: ['jeu'] });

      expect(result.modules[0]).toMatchObject({
        type_article: 'jeu', total_exemplaires: 4, en_stock: 3, hors_stock: 1,
        valeur_fonds: 45, nb_notices: 5, notices_sans_exemplaire: 2, sans_code_barre: 1
      });
      expect(result.totaux).toMatchObject({ en_stock: 3, perdus: 1, disponibles: 3, valeur_fonds: 45 });
    });
  });
});
