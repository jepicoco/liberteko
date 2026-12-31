/**
 * Tests unitaires - factureService (numérotation)
 */
jest.mock('../../../backend/services/caisseService', () => ({}));
jest.mock('../../../backend/models', () => ({
  Facture: {}, LigneFacture: {}, ReglementFacture: {}, Utilisateur: {}, Cotisation: {},
  ModePaiement: {}, MouvementCaisse: {}, CompteBancaire: {},
  sequelize: { query: jest.fn(), QueryTypes: { SELECT: 'SELECT' } }
}));

const { sequelize } = require('../../../backend/models');
const FactureService = require('../../../backend/services/factureService');

describe('FactureService.genererNumero', () => {
  const annee = new Date().getFullYear();

  beforeEach(() => {
    sequelize.query
      .mockResolvedValueOnce([{ affectedRows: 1 }])      // INSERT ... ON DUPLICATE KEY UPDATE
      .mockResolvedValueOnce([{ sequence: 1 }]);          // SELECT LAST_INSERT_ID()
  });

  it("crée le compteur de l'année à la volée et renvoie le premier numéro", async () => {
    const numero = await FactureService.genererNumero('facture');

    expect(numero).toBe(`FAC-${annee}-000001`);
    const [sql, options] = sequelize.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO compteurs_factures/);
    expect(sql).toMatch(/ON DUPLICATE KEY UPDATE dernier_numero = LAST_INSERT_ID\(dernier_numero \+ 1\)/);
    expect(options.replacements).toEqual(['facture', annee]);
    expect(sequelize.query.mock.calls[1][0]).toMatch(/LAST_INSERT_ID\(\)/);
  });

  it('incrémente le compteur existant et complète sur 6 chiffres', async () => {
    sequelize.query.mockReset();
    sequelize.query
      .mockResolvedValueOnce([{ affectedRows: 2 }])
      .mockResolvedValueOnce([{ sequence: '42' }]);

    expect(await FactureService.genererNumero('facture')).toBe(`FAC-${annee}-000042`);
  });

  it('utilise le préfixe du type de document et transmet la transaction', async () => {
    const transaction = { id: 'tx' };
    const numero = await FactureService.genererNumero('avoir', transaction);

    expect(numero).toBe(`AVO-${annee}-000001`);
    expect(sequelize.query.mock.calls[0][1]).toMatchObject({ replacements: ['avoir', annee], transaction });
    expect(sequelize.query.mock.calls[1][1]).toMatchObject({ transaction });
  });

  it("retombe sur 1 si LAST_INSERT_ID n'est pas lisible", async () => {
    sequelize.query.mockReset();
    sequelize.query
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([]);

    expect(await FactureService.genererNumero('proforma')).toBe(`PRO-${annee}-000001`);
  });
});
