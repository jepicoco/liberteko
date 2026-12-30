jest.mock('../../../backend/utils/logger', () => ({
  error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn()
}));

const { createReferentielCrud } = require('../../../backend/utils/referentielCrud');

const mockRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('createReferentielCrud', () => {
  let Model;
  let Usage;
  let crud;
  let item;

  beforeEach(() => {
    item = { id: 1, nom: 'Rock', actif: true, update: jest.fn().mockResolvedValue(), destroy: jest.fn().mockResolvedValue() };
    Model = { name: 'GenreMusical', create: jest.fn(), findByPk: jest.fn() };
    Usage = { count: jest.fn().mockResolvedValue(0) };
    crud = createReferentielCrud(Model, { label: 'Genre', usages: [{ model: Usage, field: 'genre_id', label: 'disque(s)' }] });
  });

  describe('create', () => {
    it('crée et répond 201', async () => {
      Model.create.mockResolvedValue(item);
      const res = mockRes();
      await crud.create({ body: { nom: 'Rock' } }, res);
      expect(Model.create).toHaveBeenCalledWith({ nom: 'Rock' });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(item);
    });

    it('répond 400 en cas de doublon', async () => {
      Model.create.mockRejectedValue({ name: 'SequelizeUniqueConstraintError' });
      const res = mockRes();
      await crud.create({ body: {} }, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Un genre avec ce nom existe déjà' });
    });

    it('répond 500 sur une erreur inattendue', async () => {
      Model.create.mockRejectedValue(new Error('db down'));
      const res = mockRes();
      await crud.create({ body: {} }, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json.mock.calls[0][0].error).toBe('Server error');
    });
  });

  describe('update', () => {
    it('met à jour un élément existant', async () => {
      Model.findByPk.mockResolvedValue(item);
      const res = mockRes();
      await crud.update({ params: { id: 1 }, body: { nom: 'Pop' } }, res);
      expect(item.update).toHaveBeenCalledWith({ nom: 'Pop' });
      expect(res.json).toHaveBeenCalledWith(item);
    });

    it('répond 404 si introuvable', async () => {
      Model.findByPk.mockResolvedValue(null);
      const res = mockRes();
      await crud.update({ params: { id: 99 }, body: {} }, res);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Genre non trouvé' });
    });
  });

  describe('remove', () => {
    it('supprime un élément non utilisé', async () => {
      Model.findByPk.mockResolvedValue(item);
      const res = mockRes();
      await crud.remove({ params: { id: 1 } }, res);
      expect(Usage.count).toHaveBeenCalledWith({ where: { genre_id: 1 } });
      expect(item.destroy).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({ message: 'Genre supprimé avec succès' });
    });

    it('refuse la suppression d\'un élément utilisé', async () => {
      Model.findByPk.mockResolvedValue(item);
      Usage.count.mockResolvedValue(3);
      const res = mockRes();
      await crud.remove({ params: { id: 1 } }, res);
      expect(item.destroy).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      const payload = res.json.mock.calls[0][0];
      expect(payload.error).toContain('3 disque(s)');
      expect(payload.usages).toEqual([{ label: 'disque(s)', count: 3 }]);
    });

    it('traduit une violation de clé étrangère en 400', async () => {
      Model.findByPk.mockResolvedValue(item);
      item.destroy.mockRejectedValue({ name: 'SequelizeForeignKeyConstraintError' });
      const res = mockRes();
      await crud.remove({ params: { id: 1 } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('accorde les messages au féminin', async () => {
      const crudF = createReferentielCrud(Model, { label: 'Catégorie', genre: 'f' });
      Model.findByPk.mockResolvedValue(null);
      const res = mockRes();
      await crudF.remove({ params: { id: 1 } }, res);
      expect(res.json).toHaveBeenCalledWith({ error: 'Catégorie non trouvée' });
    });
  });

  describe('toggle', () => {
    it('inverse le drapeau actif', async () => {
      Model.findByPk.mockResolvedValue(item);
      const res = mockRes();
      await crud.toggle({ params: { id: 1 } }, res);
      expect(item.update).toHaveBeenCalledWith({ actif: false });
      expect(res.json).toHaveBeenCalledWith(item);
    });

    it('répond 404 si introuvable', async () => {
      Model.findByPk.mockResolvedValue(null);
      const res = mockRes();
      await crud.toggle({ params: { id: 1 } }, res);
      expect(res.status).toHaveBeenCalledWith(404);
    });
  });
});
