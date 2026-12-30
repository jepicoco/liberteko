jest.mock('../../../backend/utils/logger', () => ({
  error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn()
}));

const logger = require('../../../backend/utils/logger');
const { sendError, safeErrorMessage, createHttpError, mapSequelizeError, isProduction } = require('../../../backend/utils/httpError');

const mockRes = () => {
  const res = { req: { originalUrl: '/api/test', method: 'GET' } };
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('httpError', () => {
  const originalEnv = process.env.NODE_ENV;
  afterEach(() => { process.env.NODE_ENV = originalEnv; });

  describe('isProduction', () => {
    it('reflète NODE_ENV', () => {
      process.env.NODE_ENV = 'production';
      expect(isProduction()).toBe(true);
      process.env.NODE_ENV = 'test';
      expect(isProduction()).toBe(false);
    });
  });

  describe('safeErrorMessage', () => {
    it('retourne le fallback sans erreur', () => {
      expect(safeErrorMessage(null)).toBe('Erreur serveur');
      expect(safeErrorMessage(undefined, 'Oups')).toBe('Oups');
    });

    it('expose le message réel hors production', () => {
      process.env.NODE_ENV = 'development';
      expect(safeErrorMessage(new Error('Table jeux inconnue'))).toBe('Table jeux inconnue');
    });

    it('masque une erreur technique en production', () => {
      process.env.NODE_ENV = 'production';
      expect(safeErrorMessage(new Error('ER_NO_SUCH_TABLE'))).toBe('Erreur serveur');
      expect(safeErrorMessage(new Error('ER_NO_SUCH_TABLE'), 'Impossible')).toBe('Impossible');
    });

    it('expose une erreur opérationnelle en production', () => {
      process.env.NODE_ENV = 'production';
      expect(safeErrorMessage(createHttpError('Stock insuffisant'))).toBe('Stock insuffisant');
      const err = new Error('Non trouvé');
      err.statusCode = 404;
      expect(safeErrorMessage(err)).toBe('Non trouvé');
    });
  });

  describe('mapSequelizeError', () => {
    it('mappe les erreurs de validation en 400', () => {
      const mapped = mapSequelizeError({ name: 'SequelizeValidationError', errors: [{ path: 'nom', message: 'requis' }] });
      expect(mapped.status).toBe(400);
      expect(mapped.details).toEqual([{ field: 'nom', message: 'requis' }]);
    });

    it('mappe les doublons en 409', () => {
      expect(mapParsed('SequelizeUniqueConstraintError').status).toBe(409);
    });

    it('mappe les contraintes FK en 409', () => {
      expect(mapParsed('SequelizeForeignKeyConstraintError').status).toBe(409);
    });

    it('retourne null pour une erreur quelconque', () => {
      expect(mapSequelizeError(new Error('x'))).toBeNull();
      expect(mapSequelizeError(null)).toBeNull();
    });

    function mapParsed(name) { return mapSequelizeError({ name, errors: [] }); }
  });

  describe('createHttpError', () => {
    it('crée une erreur exposable avec statut', () => {
      const err = createHttpError('Interdit', 403);
      expect(err).toBeInstanceOf(Error);
      expect(err.status).toBe(403);
      expect(err.expose).toBe(true);
      expect(err.isOperational).toBe(true);
    });

    it('utilise 400 par défaut', () => {
      expect(createHttpError('Invalide').status).toBe(400);
    });
  });

  describe('sendError', () => {
    it('répond 500 et logue en erreur pour une exception technique', () => {
      process.env.NODE_ENV = 'production';
      const res = mockRes();
      sendError(res, new Error('boom'), 'Erreur lors de la création');
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Erreur lors de la création' });
      expect(logger.error).toHaveBeenCalled();
    });

    it('ajoute le détail hors production', () => {
      process.env.NODE_ENV = 'development';
      const res = mockRes();
      sendError(res, new Error('boom'), 'Erreur');
      expect(res.json).toHaveBeenCalledWith({ error: 'Erreur', message: 'boom' });
    });

    it('utilise le statut porté par l\'erreur et logue en warn', () => {
      const res = mockRes();
      sendError(res, createHttpError('Introuvable', 404), 'Erreur');
      expect(res.status).toHaveBeenCalledWith(404);
      expect(logger.warn).toHaveBeenCalled();
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('mappe une erreur Sequelize de doublon en 409 avec détails', () => {
      const res = mockRes();
      sendError(res, { name: 'SequelizeUniqueConstraintError', message: 'dup', errors: [{ path: 'code_barre', message: 'doit être unique' }] }, 'Erreur');
      expect(res.status).toHaveBeenCalledWith(409);
      const payload = res.json.mock.calls[0][0];
      expect(payload.error).toBe('Doublon');
      expect(payload.details).toHaveLength(1);
    });

    it('respecte un statut explicite', () => {
      const res = mockRes();
      sendError(res, new Error('x'), 'Conflit', 422);
      expect(res.status).toHaveBeenCalledWith(422);
    });
  });
});
