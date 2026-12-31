/**
 * Tests unitaires - exemplaireService
 * Pont notices (Jeu, Livre, Film, Disque) <-> exemplaires physiques
 */
const { Op } = require('sequelize');

jest.mock('../../../backend/utils/logger', () => ({
  error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn()
}));

jest.mock('../../../backend/services/stockService', () => ({
  enregistrerDepuisExemplaire: jest.fn(),
  snapshot: jest.fn()
}));

const mockModel = (name) => ({
  name,
  findAll: jest.fn(), findOne: jest.fn(), findByPk: jest.fn(), count: jest.fn(),
  create: jest.fn(), update: jest.fn(), getNextNumeroExemplaire: jest.fn()
});

jest.mock('../../../backend/models', () => ({
  sequelize: { transaction: jest.fn() },
  Jeu: mockModel('Jeu'), ExemplaireJeu: mockModel('ExemplaireJeu'),
  Livre: mockModel('Livre'), ExemplaireLivre: mockModel('ExemplaireLivre'),
  Film: mockModel('Film'), ExemplaireFilm: mockModel('ExemplaireFilm'),
  Disque: mockModel('Disque'), ExemplaireDisque: mockModel('ExemplaireDisque')
}));

const models = require('../../../backend/models');
const stockService = require('../../../backend/services/stockService');
const service = require('../../../backend/services/exemplaireService');

const makeExemplaire = (data = {}) => ({
  id: 1, jeu_id: 10, numero_exemplaire: 1, code_barre: 'JEU00000001', statut: 'disponible', etat: 'bon',
  emplacement_id: null, notes: null,
  ...data,
  update: jest.fn(async function (changes) { Object.assign(this, changes); return this; }),
  get() { const { update, get, ...rest } = this; return rest; }
});

describe('exemplaireService', () => {
  const transaction = { id: 'tx' };

  beforeEach(() => {
    stockService.snapshot.mockImplementation(ex => ({ statut: ex.statut, etat: ex.etat }));
    stockService.enregistrerDepuisExemplaire.mockResolvedValue({ id: 1 });
  });

  describe('getModels', () => {
    it('résout le type depuis le singulier, le pluriel ou le module', () => {
      expect(service.getModels('jeu').Exemplaire).toBe(models.ExemplaireJeu);
      expect(service.getModels('livres').Article).toBe(models.Livre);
      expect(service.getModels('discotheque').def.type).toBe('disque');
    });

    it('rejette un type inconnu (400)', () => {
      expect(() => service.getModels('bd')).toThrow(expect.objectContaining({ status: 400 }));
    });
  });

  describe('deriverStatutNotice', () => {
    it("renvoie 'indisponible' sans exemplaire", () => {
      expect(service.deriverStatutNotice([])).toBe('indisponible');
      expect(service.deriverStatutNotice(null)).toBe('indisponible');
    });

    it('applique la priorité disponible > reserve > en_controle > emprunte > maintenance > perdu > sorti > archive', () => {
      expect(service.deriverStatutNotice(['emprunte', 'disponible'])).toBe('disponible');
      expect(service.deriverStatutNotice(['emprunte', 'reserve'])).toBe('reserve');
      expect(service.deriverStatutNotice(['emprunte', 'en_controle'])).toBe('en_controle');
      expect(service.deriverStatutNotice(['maintenance', 'emprunte'])).toBe('emprunte');
      expect(service.deriverStatutNotice(['perdu', 'sorti'])).toBe('perdu');
      expect(service.deriverStatutNotice(['archive', 'sorti'])).toBe('sorti');
      expect(service.deriverStatutNotice(['archive'])).toBe('archive');
    });

    it("renvoie 'indisponible' si aucun statut connu", () => {
      expect(service.deriverStatutNotice(['inconnu'])).toBe('indisponible');
    });
  });

  describe('syncStatutNotice', () => {
    it('recalcule et enregistre le statut dérivé sans déclencher les hooks de la notice', async () => {
      models.ExemplaireJeu.findAll.mockResolvedValue([{ statut: 'emprunte' }, { statut: 'emprunte' }]);
      models.Jeu.update.mockResolvedValue([1]);

      const statut = await service.syncStatutNotice('jeu', 10, { transaction });

      expect(statut).toBe('emprunte');
      expect(models.ExemplaireJeu.findAll).toHaveBeenCalledWith(expect.objectContaining({
        where: { jeu_id: 10 }, attributes: ['statut'], raw: true, transaction
      }));
      expect(models.Jeu.update).toHaveBeenCalledWith(
        { statut: 'emprunte' },
        expect.objectContaining({ where: expect.objectContaining({ id: 10 }), transaction, hooks: false })
      );
    });

    it("passe la notice en 'indisponible' quand le dernier exemplaire disparaît", async () => {
      models.ExemplaireLivre.findAll.mockResolvedValue([]);
      models.Livre.update.mockResolvedValue([1]);
      expect(await service.syncStatutNotice('livre', 3)).toBe('indisponible');
      expect(models.Livre.update).toHaveBeenCalledWith({ statut: 'indisponible' }, expect.anything());
    });
  });

  describe('compterExemplaires / attacherCompteurs / resumeDisponibilite', () => {
    it('agrège les compteurs par notice', async () => {
      models.ExemplaireLivre.findAll.mockResolvedValue([
        { livre_id: 1, nb_exemplaires: '3', nb_disponible: '2', nb_emprunte: '1', nb_reserve: '0', nb_en_controle: '0', nb_maintenance: '0' }
      ]);

      const map = await service.compterExemplaires('livre', [1, 2, 1]);

      expect(map.get(1)).toEqual({ nb_exemplaires: 3, nb_disponibles: 2, nb_empruntes: 1, nb_reserves: 0, nb_en_controle: 0, nb_maintenance: 0 });
      expect(map.has(2)).toBe(false);
      const call = models.ExemplaireLivre.findAll.mock.calls[0][0];
      expect(call.where.livre_id[Op.in]).toEqual([1, 2]);
      expect(call.group).toEqual(['livre_id']);
    });

    it("n'interroge pas la base sans identifiant", async () => {
      const map = await service.compterExemplaires('jeu', []);
      expect(map.size).toBe(0);
      expect(models.ExemplaireJeu.findAll).not.toHaveBeenCalled();
    });

    it('attache les compteurs aux objets bruts et aux instances (setDataValue)', async () => {
      models.ExemplaireJeu.findAll.mockResolvedValue([
        { jeu_id: 1, nb_exemplaires: '2', nb_disponible: '1', nb_emprunte: '1', nb_reserve: '0', nb_en_controle: '0', nb_maintenance: '0' }
      ]);
      const brut = { id: 1 };
      const instance = { id: 2, setDataValue: jest.fn() };

      const result = await service.attacherCompteurs('jeu', [brut, instance]);

      expect(result).toHaveLength(2);
      expect(brut.nb_exemplaires).toBe(2);
      expect(brut.nb_disponibles).toBe(1);
      expect(instance.setDataValue).toHaveBeenCalledWith('nb_exemplaires', 0);
      expect(instance.setDataValue).toHaveBeenCalledWith('nb_disponibles', 0);
    });

    it('renvoie la liste telle quelle si elle est vide', async () => {
      expect(await service.attacherCompteurs('jeu', [])).toEqual([]);
    });

    it('résume la disponibilité (compteurs vides si aucun exemplaire)', async () => {
      models.ExemplaireFilm.findAll.mockResolvedValue([]);
      expect(await service.resumeDisponibilite('film', 7)).toEqual({
        nb_exemplaires: 0, nb_disponibles: 0, nb_empruntes: 0, nb_reserves: 0, nb_en_controle: 0, nb_maintenance: 0
      });
    });
  });

  describe('normaliserDemandeExemplaires', () => {
    it('crée un exemplaire par défaut avec état bon', () => {
      const specs = service.normaliserDemandeExemplaires({});
      expect(specs).toHaveLength(1);
      expect(specs[0]).toMatchObject({ code_barre: null, etat: 'bon', prix_achat: null, provenance_id: null });
    });

    it('accepte 0 exemplaire (notice seule)', () => {
      expect(service.normaliserDemandeExemplaires({ nb_exemplaires: 0 })).toEqual([]);
      expect(service.normaliserDemandeExemplaires({ nb_exemplaires: '0' })).toEqual([]);
    });

    it('porte le nombre au nombre de codes-barres fournis (liste ou chaîne)', () => {
      const specs = service.normaliserDemandeExemplaires({ nb_exemplaires: 2, codes_barres: 'A ; B\nC', etat: 'neuf', valeur_achat: '12,5' });
      expect(specs.map(s => s.code_barre)).toEqual(['A', 'B', 'C']);
      expect(specs.every(s => s.etat === 'neuf')).toBe(true);
      expect(specs[0].prix_achat).toBe(12);
    });

    it('utilise code_barre_exemplaire comme code unique et prix_achat prioritaire', () => {
      const specs = service.normaliserDemandeExemplaires({ code_barre_exemplaire: 'X1', prix_achat: '9.90', valeur_achat: '1' });
      expect(specs).toEqual([expect.objectContaining({ code_barre: 'X1', prix_achat: 9.9 })]);
    });

    it('accepte une liste détaillée `exemplaires` avec héritage des valeurs par défaut', () => {
      const specs = service.normaliserDemandeExemplaires({
        etat: 'tres_bon', emplacement_id: 4,
        exemplaires: [{ code_barre: ' C1 ', notes: 'boîte abîmée' }, { etat: 'mauvais', emplacement_id: 9, prix_achat: '3' }]
      });
      expect(specs[0]).toMatchObject({ code_barre: 'C1', etat: 'tres_bon', emplacement_id: 4, notes: 'boîte abîmée' });
      expect(specs[1]).toMatchObject({ code_barre: null, etat: 'mauvais', emplacement_id: 9, prix_achat: 3 });
    });

    it('refuse plus de 100 exemplaires (400)', () => {
      expect(() => service.normaliserDemandeExemplaires({ nb_exemplaires: 101 })).toThrow(expect.objectContaining({ status: 400 }));
      expect(() => service.normaliserDemandeExemplaires({ exemplaires: new Array(101).fill({}) })).toThrow(expect.objectContaining({ status: 400 }));
    });

    it('ignore un état invalide (retombe sur bon) et un nombre négatif (retombe sur 1)', () => {
      const specs = service.normaliserDemandeExemplaires({ nb_exemplaires: -3, etat: 'cassé' });
      expect(specs).toHaveLength(1);
      expect(specs[0].etat).toBe('bon');
    });
  });

  describe('creerExemplairesInitiaux', () => {
    it('crée les exemplaires numérotés à la suite et trace une entrée en stock', async () => {
      models.ExemplaireJeu.getNextNumeroExemplaire.mockResolvedValue(3);
      models.ExemplaireJeu.create.mockImplementation(async (data) => makeExemplaire({ id: data.numero_exemplaire * 10, ...data }));
      const article = { id: 10, titre: 'Catan', structure_id: 2 };

      const crees = await service.creerExemplairesInitiaux('jeu', article, { nb_exemplaires: 2, codes_barres: ['CB-A'] }, {
        transaction, userId: 5, source: 'manuel'
      });

      expect(crees).toHaveLength(2);
      expect(models.ExemplaireJeu.create).toHaveBeenNthCalledWith(1, expect.objectContaining({
        jeu_id: 10, numero_exemplaire: 3, code_barre: 'CB-A', statut: 'disponible'
      }), { transaction });
      expect(models.ExemplaireJeu.create).toHaveBeenNthCalledWith(2, expect.objectContaining({
        jeu_id: 10, numero_exemplaire: 4, code_barre: 'JEU00001004'
      }), { transaction });
      expect(stockService.enregistrerDepuisExemplaire).toHaveBeenCalledTimes(2);
      expect(stockService.enregistrerDepuisExemplaire).toHaveBeenCalledWith('jeu', expect.anything(), expect.objectContaining({
        typeMouvement: 'entree', userId: 5, structureId: 2, source: 'manuel', transaction
      }));
    });

    it('ne crée rien pour nb_exemplaires = 0 et passe la notice en indisponible', async () => {
      models.ExemplaireLivre.findAll.mockResolvedValue([]);
      models.Livre.update.mockResolvedValue([1]);

      const crees = await service.creerExemplairesInitiaux('livre', { id: 1 }, { nb_exemplaires: 0 }, { transaction });
      expect(crees).toEqual([]);
      expect(models.ExemplaireLivre.create).not.toHaveBeenCalled();
      expect(models.ExemplaireLivre.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { livre_id: 1 } }));
      expect(models.Livre.update).toHaveBeenCalledWith({ statut: 'indisponible' }, expect.objectContaining({ transaction }));
    });

    it("n'échoue pas si la trace de stock échoue", async () => {
      models.ExemplaireDisque.getNextNumeroExemplaire.mockResolvedValue(1);
      models.ExemplaireDisque.create.mockResolvedValue(makeExemplaire({ id: 7 }));
      stockService.enregistrerDepuisExemplaire.mockRejectedValue(new Error('journal KO'));

      const crees = await service.creerExemplairesInitiaux('disque', { id: 1 }, {});
      expect(crees).toHaveLength(1);
    });
  });

  describe('trouverNoticeParIdentifiant', () => {
    it('renvoie null sans identifiant', async () => {
      expect(await service.trouverNoticeParIdentifiant('jeu', {})).toBeNull();
      expect(await service.trouverNoticeParIdentifiant('jeu', { ean: '', isbn: null })).toBeNull();
      expect(models.Jeu.findOne).not.toHaveBeenCalled();
    });

    it('cherche un jeu par EAN dans la structure courante et renvoie les compteurs', async () => {
      models.Jeu.findOne.mockResolvedValue({ id: 10, titre: 'Catan', image_url: null, structure_id: 2, statut: 'disponible' });
      models.ExemplaireJeu.findAll.mockResolvedValue([
        { jeu_id: 10, nb_exemplaires: '2', nb_disponible: '1', nb_emprunte: '1', nb_reserve: '0', nb_en_controle: '0', nb_maintenance: '0' }
      ]);

      const doublon = await service.trouverNoticeParIdentifiant('jeu', { ean: '3558380012345' }, { structureId: 2 });

      expect(doublon).toMatchObject({ id: 10, titre: 'Catan', type: 'jeu', nb_exemplaires: 2, nb_disponibles: 1 });
      const where = models.Jeu.findOne.mock.calls[0][0].where;
      expect(where.structure_id).toBe(2);
      expect(where.ean[Op.in]).toContain('3558380012345');
    });

    it('cherche un livre par ISBN ou code-barre, sans filtre de structure, en excluant la notice éditée', async () => {
      models.Livre.findOne.mockResolvedValue(null);

      const result = await service.trouverNoticeParIdentifiant('livre', { isbn: '978-2-07-058469-7' }, { structureId: 2, excludeId: 4 });

      expect(result).toBeNull();
      const where = models.Livre.findOne.mock.calls[0][0].where;
      expect(where.structure_id).toBeUndefined();
      expect(where.id[Op.ne]).toBe(4);
      expect(where[Op.or]).toHaveLength(2);
      expect(where[Op.or][0].isbn[Op.in]).toEqual(expect.arrayContaining(['978-2-07-058469-7', '9782070584697']));
    });
  });

  describe('verrouillerExemplairePourEmprunt', () => {
    it("retourne l'exemplaire précis demandé s'il est disponible", async () => {
      const ex = makeExemplaire({ id: 5 });
      models.ExemplaireJeu.findOne.mockResolvedValue(ex);

      const result = await service.verrouillerExemplairePourEmprunt('jeu', { id: 10 }, { exemplaireId: 5, transaction });

      expect(result).toBe(ex);
      expect(models.ExemplaireJeu.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { jeu_id: 10, id: 5 }, transaction }));
    });

    it("refuse un exemplaire précis qui n'est pas disponible (400 + détails)", async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(makeExemplaire({ id: 5, statut: 'emprunte', numero_exemplaire: 2 }));

      await expect(service.verrouillerExemplairePourEmprunt('jeu', 10, { codeBarre: 'JEU00000005' }))
        .rejects.toMatchObject({ status: 400, details: { exemplaire_id: 5, statut: 'emprunte' } });
    });

    it('renvoie 404 si le code-barre ne correspond pas à cet article', async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(null);
      await expect(service.verrouillerExemplairePourEmprunt('jeu', 10, { exemplaireId: 99 }))
        .rejects.toMatchObject({ status: 404 });
    });

    it('prend le premier exemplaire disponible sinon', async () => {
      const ex = makeExemplaire({ id: 2, numero_exemplaire: 2 });
      models.ExemplaireLivre.findOne.mockResolvedValue(ex);

      const result = await service.verrouillerExemplairePourEmprunt('livre', { id: 3 });

      expect(result).toBe(ex);
      expect(models.ExemplaireLivre.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { livre_id: 3, statut: 'disponible' } }));
    });

    it("crée automatiquement l'exemplaire n°1 d'une notice historique sans exemplaire", async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(null);
      models.ExemplaireJeu.count.mockResolvedValue(0);
      models.ExemplaireJeu.create.mockImplementation(async (data) => makeExemplaire({ id: 77, ...data }));

      const result = await service.verrouillerExemplairePourEmprunt('jeu', { id: 10, statut: 'disponible', etat: 'tres_bon', prix_achat: 20 });

      expect(result.id).toBe(77);
      expect(models.ExemplaireJeu.create).toHaveBeenCalledWith(expect.objectContaining({
        jeu_id: 10, numero_exemplaire: 1, etat: 'tres_bon', prix_achat: 20, statut: 'disponible'
      }), expect.anything());
    });

    it('explique pourquoi aucun exemplaire ne convient quand ils sont tous pris', async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(null);
      models.ExemplaireJeu.count.mockResolvedValue(2);
      models.ExemplaireJeu.findAll.mockResolvedValue([
        { jeu_id: 10, nb_exemplaires: '2', nb_disponible: '0', nb_emprunte: '1', nb_reserve: '1', nb_en_controle: '0', nb_maintenance: '0' }
      ]);

      await expect(service.verrouillerExemplairePourEmprunt('jeu', 10))
        .rejects.toMatchObject({ status: 400, message: expect.stringContaining('Aucun exemplaire disponible'), details: expect.objectContaining({ nb_empruntes: 1, nb_reserves: 1 }) });
    });

    it("accepte d'autres statuts (ex. reserve) quand l'appelant les autorise", async () => {
      models.ExemplaireJeu.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeExemplaire({ id: 4, statut: 'reserve' }));

      const result = await service.verrouillerExemplairePourEmprunt('jeu', 10, { statutsAcceptes: ['disponible', 'reserve'] });

      expect(result.id).toBe(4);
      expect(models.ExemplaireJeu.findOne).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: { jeu_id: 10, statut: 'reserve' } }));
    });
  });

  describe('changerStatutExemplaire', () => {
    it('met à jour le statut (les hooks resynchronisent la notice)', async () => {
      const ex = makeExemplaire();
      await service.changerStatutExemplaire(ex, 'emprunte', { transaction });
      expect(ex.update).toHaveBeenCalledWith({ statut: 'emprunte' }, { transaction });
      expect(ex.statut).toBe('emprunte');
    });

    it('ne fait rien si le statut est inchangé', async () => {
      const ex = makeExemplaire({ statut: 'reserve' });
      await service.changerStatutExemplaire(ex, 'reserve');
      expect(ex.update).not.toHaveBeenCalled();
    });

    it('refuse un statut inconnu (400)', async () => {
      await expect(service.changerStatutExemplaire(makeExemplaire(), 'volé')).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('resoudreExemplaireEmprunt', () => {
    it("charge l'exemplaire lié à l'emprunt via exemplaire_*_id", async () => {
      const ex = makeExemplaire({ id: 8 });
      models.ExemplaireJeu.findByPk.mockResolvedValue(ex);
      const result = await service.resoudreExemplaireEmprunt('jeu', { jeu_id: 10, exemplaire_jeu_id: 8 }, { transaction, lock: true });
      expect(result).toBe(ex);
      expect(models.ExemplaireJeu.findByPk).toHaveBeenCalledWith(8, expect.objectContaining({ transaction }));
    });

    it("retombe sur le premier exemplaire emprunté de la notice (emprunts antérieurs à la migration)", async () => {
      const ex = makeExemplaire({ id: 9, statut: 'emprunte' });
      models.ExemplaireDisque.findOne.mockResolvedValue(ex);
      const result = await service.resoudreExemplaireEmprunt('disque', { disque_id: 3, exemplaire_disque_id: null });
      expect(result).toBe(ex);
      const where = models.ExemplaireDisque.findOne.mock.calls[0][0].where;
      expect(where.disque_id).toBe(3);
      expect(where.statut[Op.in]).toEqual(['emprunte']);
    });

    it("renvoie null si l'emprunt ne référence pas la notice", async () => {
      expect(await service.resoudreExemplaireEmprunt('film', { film_id: null })).toBeNull();
    });
  });

  describe('reserverExemplaireDisponible / libererExemplaireReserve', () => {
    it('met de côté un exemplaire disponible', async () => {
      const ex = makeExemplaire({ id: 2 });
      models.ExemplaireLivre.findOne.mockResolvedValue(ex);
      const result = await service.reserverExemplaireDisponible('livre', 3, { transaction });
      expect(result).toBe(ex);
      expect(ex.update).toHaveBeenCalledWith({ statut: 'reserve' }, { transaction });
    });

    it("renvoie null s'il n'y a aucun exemplaire disponible", async () => {
      models.ExemplaireLivre.findOne.mockResolvedValue(null);
      expect(await service.reserverExemplaireDisponible('livre', 3)).toBeNull();
    });

    it('libère un exemplaire réservé', async () => {
      const ex = makeExemplaire({ id: 2, statut: 'reserve' });
      models.ExemplaireFilm.findOne.mockResolvedValue(ex);
      await service.libererExemplaireReserve('film', 3);
      expect(ex.update).toHaveBeenCalledWith({ statut: 'disponible' }, { transaction: undefined });
    });
  });

  describe('résolution d\'un code scanné', () => {
    it("trouve l'exemplaire et sa notice dans n'importe quelle collection", async () => {
      models.ExemplaireJeu.findOne.mockResolvedValue(null);
      models.ExemplaireLivre.findOne.mockResolvedValue({ id: 4, code_barre: 'LIV00000004', livre: { id: 2, titre: 'Dune' } });

      const result = await service.trouverParCodeBarre(' LIV00000004 ');

      expect(result.def.type).toBe('livre');
      expect(result.article.titre).toBe('Dune');
      expect(result.exemplaire.id).toBe(4);
    });

    it('renvoie null pour un code vide ou inconnu', async () => {
      expect(await service.trouverParCodeBarre('')).toBeNull();
      ['ExemplaireJeu', 'ExemplaireLivre', 'ExemplaireFilm', 'ExemplaireDisque'].forEach(m => models[m].findOne.mockResolvedValue(null));
      expect(await service.trouverParCodeBarre('INCONNU')).toBeNull();
    });

    it('trouve une notice par EAN / ISBN / code-barre interne', async () => {
      models.Jeu.findOne.mockResolvedValue(null);
      models.Livre.findOne.mockResolvedValue({ id: 2, titre: 'Dune' });

      const result = await service.trouverNoticeParCode('978-2-266-23320-2');

      expect(result.def.type).toBe('livre');
      const where = models.Livre.findOne.mock.calls[0][0].where;
      expect(where[Op.or][1].isbn[Op.in]).toEqual(expect.arrayContaining(['978-2-266-23320-2', '9782266233202']));
    });

    it('renvoie null si aucune notice ne correspond', async () => {
      ['Jeu', 'Livre', 'Film', 'Disque'].forEach(m => models[m].findOne.mockResolvedValue(null));
      expect(await service.trouverNoticeParCode('00000000')).toBeNull();
    });
  });

  describe('serialiserExemplaire', () => {
    it('renvoie null sans exemplaire', () => {
      expect(service.serialiserExemplaire(null)).toBeNull();
    });

    it('expose les champs utiles depuis une instance ou un objet brut', () => {
      const ex = makeExemplaire({ id: 3, numero_exemplaire: 2, etat: 'neuf', notes: '' });
      expect(service.serialiserExemplaire(ex)).toEqual({
        id: 3, numero_exemplaire: 2, code_barre: 'JEU00000001', statut: 'disponible', etat: 'neuf', emplacement_id: null, notes: null
      });
      expect(service.serialiserExemplaire({ id: 1, statut: 'reserve' })).toMatchObject({ id: 1, statut: 'reserve', notes: null });
    });
  });
});
