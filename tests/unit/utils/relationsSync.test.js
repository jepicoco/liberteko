const { syncManyToMany, filterNumericIds } = require('../../../backend/utils/relationsSync');

describe('relationsSync', () => {
  describe('filterNumericIds', () => {
    it('retourne un tableau vide si l\'entrée n\'est pas un tableau', () => {
      expect(filterNumericIds(null)).toEqual([]);
      expect(filterNumericIds('1,2')).toEqual([]);
    });

    it('convertit les chaînes numériques et ignore le reste', () => {
      expect(filterNumericIds([1, '2', ' 3 ', 'abc', '', null, undefined, NaN])).toEqual([1, 2, 3]);
    });
  });

  describe('syncManyToMany', () => {
    let Junction;
    let transaction;

    beforeEach(() => {
      Junction = { destroy: jest.fn().mockResolvedValue(1), bulkCreate: jest.fn().mockResolvedValue([]) };
      transaction = { id: 't' };
    });

    it('supprime puis recrée les lignes dans la transaction', async () => {
      const count = await syncManyToMany(Junction, {
        ownerField: 'jeu_id', ownerId: 5, targetField: 'categorie_id', ids: [1, 2], transaction
      });

      expect(Junction.destroy).toHaveBeenCalledWith({ where: { jeu_id: 5 }, transaction });
      expect(Junction.bulkCreate).toHaveBeenCalledWith(
        [{ jeu_id: 5, categorie_id: 1 }, { jeu_id: 5, categorie_id: 2 }],
        { transaction }
      );
      expect(count).toBe(2);
    });

    it('ne recrée rien si la liste est vide ou absente', async () => {
      expect(await syncManyToMany(Junction, { ownerField: 'a', ownerId: 1, targetField: 'b', ids: [] })).toBe(0);
      expect(await syncManyToMany(Junction, { ownerField: 'a', ownerId: 1, targetField: 'b', ids: null })).toBe(0);
      expect(Junction.destroy).toHaveBeenCalledTimes(2);
      expect(Junction.bulkCreate).not.toHaveBeenCalled();
    });

    it('ignore les identifiants vides', async () => {
      const count = await syncManyToMany(Junction, { ownerField: 'a', ownerId: 1, targetField: 'b', ids: [1, '', null, undefined, 3] });
      expect(count).toBe(2);
      expect(Junction.bulkCreate.mock.calls[0][0]).toEqual([{ a: 1, b: 1 }, { a: 1, b: 3 }]);
    });

    it('fonctionne sans transaction', async () => {
      await syncManyToMany(Junction, { ownerField: 'a', ownerId: 1, targetField: 'b', ids: [9] });
      expect(Junction.destroy).toHaveBeenCalledWith({ where: { a: 1 } });
      expect(Junction.bulkCreate).toHaveBeenCalledWith([{ a: 1, b: 9 }], {});
    });

    it('utilise buildRecord pour les enregistrements personnalisés', async () => {
      await syncManyToMany(Junction, {
        ownerField: 'livre_id', ownerId: 2, targetField: 'auteur_id', ids: [{ id: 7, role: 'illustrateur' }],
        buildRecord: (item) => ({ livre_id: 2, auteur_id: item.id, role: item.role })
      });
      expect(Junction.bulkCreate.mock.calls[0][0]).toEqual([{ livre_id: 2, auteur_id: 7, role: 'illustrateur' }]);
    });
  });
});
