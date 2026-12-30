/**
 * Tests unitaires - inventaireService
 */
jest.mock('../../../backend/utils/logger', () => ({
  error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn()
}));

jest.mock('../../../backend/models', () => {
  const make = (name, table) => ({
    name, getTableName: () => table,
    findAll: jest.fn(), findOne: jest.fn(), findByPk: jest.fn(), findAndCountAll: jest.fn(),
    count: jest.fn(), create: jest.fn(), update: jest.fn(), destroy: jest.fn(), genererNumero: jest.fn()
  });
  return {
    sequelize: { transaction: jest.fn(), fn: jest.fn(), col: jest.fn(), literal: jest.fn(), where: jest.fn() },
    MouvementStock: make('MouvementStock', 'mouvements_stock'),
    InventaireSession: make('InventaireSession', 'inventaires_sessions'),
    InventaireScan: make('InventaireScan', 'inventaires_scans'),
    Utilisateur: make('Utilisateur', 'utilisateurs'),
    Jeu: make('Jeu', 'jeux'), ExemplaireJeu: make('ExemplaireJeu', 'exemplaires_jeux'), EmplacementJeu: make('EmplacementJeu', 'emplacements_jeux'),
    Livre: make('Livre', 'livres'), ExemplaireLivre: make('ExemplaireLivre', 'exemplaires_livres'), EmplacementLivre: make('EmplacementLivre', 'emplacements_livres'),
    Film: make('Film', 'films'), ExemplaireFilm: make('ExemplaireFilm', 'exemplaires_films'), EmplacementFilm: make('EmplacementFilm', 'emplacements_films'),
    Disque: make('Disque', 'disques'), ExemplaireDisque: make('ExemplaireDisque', 'exemplaires_disques'), EmplacementDisque: make('EmplacementDisque', 'emplacements_disques')
  };
});

const models = require('../../../backend/models');
const inventaireService = require('../../../backend/services/inventaireService');

const makeTransaction = () => ({ commit: jest.fn().mockResolvedValue(), rollback: jest.fn().mockResolvedValue() });

const makeSession = (data = {}) => ({
  id: 5, numero: 'INV-20261230-001', type_article: 'jeu', emplacement_id: null, structure_id: null, statut: 'en_cours',
  nb_attendus: 10, nb_trouves: 0, nb_inattendus: 0, nb_inconnus: 0, nb_manquants: 0, marquer_manquants_perdus: false, notes: null,
  ...data,
  increment: jest.fn(async function (field) { this[field]++; return this; }),
  decrement: jest.fn(async function (field) { this[field]--; return this; }),
  update: jest.fn(async function (changes) { Object.assign(this, changes); return this; }),
  tauxAvancement() { return this.nb_attendus ? Math.round(this.nb_trouves / this.nb_attendus * 100) : 0; }
});

const makeExemplaire = (data = {}) => ({
  id: 1, jeu_id: 10, code_barre: 'CB1', statut: 'disponible', etat: 'bon', emplacement_id: 3, prix_achat: null, numero_exemplaire: 1,
  jeu: { id: 10, titre: 'Catan', structure_id: 1 },
  ...data,
  get() { const { get, update, ...rest } = this; return rest; },
  update: jest.fn(async function (changes) { Object.assign(this, changes); return this; })
});

describe('inventaireService', () => {
  let transaction;

  beforeEach(() => {
    transaction = makeTransaction();
    models.sequelize.transaction.mockResolvedValue(transaction);
    models.sequelize.literal.mockImplementation((v) => v);
    models.MouvementStock.create.mockImplementation(async (d) => ({ id: 1, ...d }));
    models.InventaireScan.create.mockImplementation(async (d) => ({ id: 77, ...d }));
    models.InventaireScan.findOne.mockResolvedValue(null);
  });

  describe('estAttendu', () => {
    const session = { emplacement_id: 3, structure_id: 1 };
    it('accepte un exemplaire disponible au bon emplacement et de la bonne structure', () => {
      expect(inventaireService.estAttendu(session, makeExemplaire(), { structure_id: 1 })).toBe(true);
    });
    it('refuse un statut hors rayon, un autre emplacement ou une autre structure', () => {
      expect(inventaireService.estAttendu(session, makeExemplaire({ statut: 'emprunte' }), { structure_id: 1 })).toBe(false);
      expect(inventaireService.estAttendu(session, makeExemplaire({ emplacement_id: 9 }), { structure_id: 1 })).toBe(false);
      expect(inventaireService.estAttendu(session, makeExemplaire(), { structure_id: 2 })).toBe(false);
    });
    it('ignore l\'emplacement si la session couvre toute la collection', () => {
      expect(inventaireService.estAttendu({ emplacement_id: null }, makeExemplaire({ emplacement_id: 9 }), null)).toBe(true);
    });
  });

  describe('creerSession', () => {
    it('compte les attendus et crée la session numérotée', async () => {
      models.ExemplaireJeu.count.mockResolvedValue(42);
      models.InventaireSession.genererNumero.mockResolvedValue('INV-20261230-003');
      models.InventaireSession.create.mockImplementation(async (d) => ({ id: 9, ...d }));

      const session = await inventaireService.creerSession({ type_article: 'ludotheque', emplacement_id: '3', libelle: 'Rayon A', marquer_manquants_perdus: 'oui' }, 7);

      const countArgs = models.ExemplaireJeu.count.mock.calls[0][0];
      expect(countArgs.where.emplacement_id).toBe(3);
      expect(session).toMatchObject({ numero: 'INV-20261230-003', type_article: 'jeu', nb_attendus: 42, emplacement_id: 3, cree_par: 7, marquer_manquants_perdus: true, statut: 'en_cours' });
    });

    it('rejette un type invalide', async () => {
      await expect(inventaireService.creerSession({ type_article: 'bd' })).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('scanner', () => {
    let session;
    beforeEach(() => {
      session = makeSession();
      models.InventaireSession.findByPk.mockResolvedValue(session);
    });

    it('exige un code-barre', async () => {
      await expect(inventaireService.scanner(5, '  ')).rejects.toMatchObject({ status: 400 });
    });

    it('refuse une session clôturée', async () => {
      session.statut = 'cloture';
      models.ExemplaireJeu.findOne.mockResolvedValue(null);
      await expect(inventaireService.scanner(5, 'CB1')).rejects.toMatchObject({ status: 400 });
      expect(transaction.rollback).toHaveBeenCalled();
    });

    it('enregistre un code inconnu', async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(null);
      const result = await inventaireService.scanner(5, 'ZZZ', { userId: 3 });
      expect(result.resultat).toBe('inconnu');
      expect(models.InventaireScan.create).toHaveBeenCalledWith(expect.objectContaining({ resultat: 'inconnu', code_barre: 'ZZZ', scanne_par: 3 }), { transaction });
      expect(session.increment).toHaveBeenCalledWith('nb_inconnus', { transaction });
    });

    it('détecte un doublon sans incrémenter les compteurs', async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(makeExemplaire());
      models.InventaireScan.findOne.mockResolvedValue({ id: 1 });
      const result = await inventaireService.scanner(5, 'CB1');
      expect(result.resultat).toBe('doublon');
      expect(session.increment).not.toHaveBeenCalled();
    });

    it('marque trouvé un exemplaire du périmètre', async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(makeExemplaire());
      const result = await inventaireService.scanner(5, 'CB1');
      expect(result.resultat).toBe('trouve');
      expect(session.increment).toHaveBeenCalledWith('nb_trouves', { transaction });
      expect(models.InventaireScan.create.mock.calls[0][0]).toMatchObject({ exemplaire_id: 1, article_id: 10, statut_exemplaire: 'disponible', emplacement_id: 3 });
    });

    it('marque inattendu un exemplaire emprunté et explique pourquoi', async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(makeExemplaire({ statut: 'emprunte' }));
      const result = await inventaireService.scanner(5, 'CB1');
      expect(result.resultat).toBe('inattendu');
      expect(result.message).toContain('emprunte');
      expect(session.increment).toHaveBeenCalledWith('nb_inattendus', { transaction });
    });

    it('marque inattendu un exemplaire d\'un autre emplacement', async () => {
      session.emplacement_id = 8;
      models.ExemplaireJeu.findOne.mockResolvedValue(makeExemplaire({ emplacement_id: 3 }));
      const result = await inventaireService.scanner(5, 'CB1');
      expect(result.resultat).toBe('inattendu');
      expect(result.message).toContain('autre emplacement');
    });

    it('met à jour l\'état constaté et trace un mouvement', async () => {
      const ex = makeExemplaire({ etat: 'bon' });
      models.ExemplaireJeu.findOne.mockResolvedValue(ex);
      await inventaireService.scanner(5, 'CB1', { etat_constate: 'mauvais', userId: 2 });
      expect(ex.update).toHaveBeenCalledWith({ etat: 'mauvais' }, { transaction });
      expect(models.MouvementStock.create).toHaveBeenCalledWith(expect.objectContaining({
        type_mouvement: 'changement_etat', etat_avant: 'bon', etat_apres: 'mauvais', source: 'inventaire', reference_type: 'inventaire_session', reference_id: 5
      }), { transaction });
    });

    it('refuse un état constaté invalide', async () => {
      await expect(inventaireService.scanner(5, 'CB1', { etat_constate: 'cassé' })).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('supprimerScan', () => {
    it('supprime le scan et décrémente le compteur associé', async () => {
      const session = makeSession({ nb_trouves: 2 });
      models.InventaireSession.findByPk.mockResolvedValue(session);
      const scan = { id: 7, resultat: 'trouve', destroy: jest.fn() };
      models.InventaireScan.findOne.mockResolvedValue(scan);
      await inventaireService.supprimerScan(5, 7);
      expect(scan.destroy).toHaveBeenCalled();
      expect(session.decrement).toHaveBeenCalledWith('nb_trouves', { transaction });
    });

    it('404 si le scan n\'existe pas', async () => {
      models.InventaireSession.findByPk.mockResolvedValue(makeSession());
      models.InventaireScan.findOne.mockResolvedValue(null);
      await expect(inventaireService.supprimerScan(5, 1)).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('cloturer', () => {
    it('fige les manquants et les passe en perdu sur demande', async () => {
      const session = makeSession({ nb_trouves: 8 });
      models.InventaireSession.findByPk.mockResolvedValue(session);
      const manquants = [makeExemplaire({ id: 1 }), makeExemplaire({ id: 2, code_barre: 'CB2' })];
      models.ExemplaireJeu.findAll.mockResolvedValue(manquants);

      const result = await inventaireService.cloturer(5, { userId: 4, marquer_manquants_perdus: true, notes: 'RAS' });

      expect(result.nb_manquants).toBe(2);
      expect(result.nb_perdus).toBe(2);
      manquants.forEach(m => expect(m.update).toHaveBeenCalledWith({ statut: 'perdu' }, { transaction }));
      expect(models.MouvementStock.create).toHaveBeenCalledTimes(2);
      expect(models.MouvementStock.create.mock.calls[0][0]).toMatchObject({ type_mouvement: 'perte', source: 'inventaire', reference_id: 5, utilisateur_id: 4 });
      expect(session.update).toHaveBeenCalledWith(expect.objectContaining({ statut: 'cloture', cloture_par: 4, nb_manquants: 2, marquer_manquants_perdus: true, notes: 'RAS' }), { transaction });
      expect(transaction.commit).toHaveBeenCalled();
    });

    it('conserve le choix de la session si non précisé', async () => {
      const session = makeSession({ marquer_manquants_perdus: false });
      models.InventaireSession.findByPk.mockResolvedValue(session);
      models.ExemplaireJeu.findAll.mockResolvedValue([makeExemplaire()]);
      const result = await inventaireService.cloturer(5, { userId: 4 });
      expect(result.nb_perdus).toBe(0);
      expect(models.MouvementStock.create).not.toHaveBeenCalled();
    });

    it('refuse de clôturer deux fois', async () => {
      models.InventaireSession.findByPk.mockResolvedValue(makeSession({ statut: 'cloture' }));
      await expect(inventaireService.cloturer(5, {})).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('annuler', () => {
    it('passe la session en annulé', async () => {
      const session = makeSession();
      models.InventaireSession.findByPk.mockResolvedValue(session);
      await inventaireService.annuler(5, 9);
      expect(session.update).toHaveBeenCalledWith(expect.objectContaining({ statut: 'annule', cloture_par: 9 }));
    });

    it('404 si la session est introuvable', async () => {
      models.InventaireSession.findByPk.mockResolvedValue(null);
      await expect(inventaireService.annuler(123)).rejects.toMatchObject({ status: 404 });
    });
  });
});
