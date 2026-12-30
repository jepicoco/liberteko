jest.mock('../../../backend/utils/logger', () => ({
  error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn()
}));

const logger = require('../../../backend/utils/logger');
const { withTransaction } = require('../../../backend/utils/transaction');

const makeSequelize = (transaction) => ({ transaction: jest.fn().mockResolvedValue(transaction) });
const makeTransaction = () => ({ commit: jest.fn().mockResolvedValue(), rollback: jest.fn().mockResolvedValue(), finished: undefined });

describe('withTransaction', () => {
  it('commit et renvoie le résultat du traitement', async () => {
    const t = makeTransaction();
    const sequelize = makeSequelize(t);
    const work = jest.fn().mockResolvedValue({ id: 1 });

    const result = await withTransaction(sequelize, work);

    expect(work).toHaveBeenCalledWith(t);
    expect(t.commit).toHaveBeenCalledTimes(1);
    expect(t.rollback).not.toHaveBeenCalled();
    expect(result).toEqual({ id: 1 });
  });

  it('rollback et relance l\'erreur si le traitement échoue', async () => {
    const t = makeTransaction();
    const sequelize = makeSequelize(t);
    const error = new Error('échec');

    await expect(withTransaction(sequelize, async () => { throw error; })).rejects.toBe(error);
    expect(t.rollback).toHaveBeenCalledTimes(1);
    expect(t.commit).not.toHaveBeenCalled();
  });

  it('ne tente pas de rollback une transaction déjà terminée', async () => {
    const t = makeTransaction();
    t.finished = 'commit';
    const sequelize = makeSequelize(t);

    await expect(withTransaction(sequelize, async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(t.rollback).not.toHaveBeenCalled();
  });

  it('logue un rollback impossible sans masquer l\'erreur d\'origine', async () => {
    const t = makeTransaction();
    t.rollback.mockRejectedValue(new Error('rollback KO'));
    const sequelize = makeSequelize(t);

    await expect(withTransaction(sequelize, async () => { throw new Error('origine'); })).rejects.toThrow('origine');
    expect(logger.warn).toHaveBeenCalled();
  });

  it('transmet les options à sequelize.transaction', async () => {
    const t = makeTransaction();
    const sequelize = makeSequelize(t);
    const options = { isolationLevel: 'SERIALIZABLE' };

    await withTransaction(sequelize, async () => 1, options);

    expect(sequelize.transaction).toHaveBeenCalledWith(options);
  });

  it('appelle sequelize.transaction sans argument par défaut', async () => {
    const t = makeTransaction();
    const sequelize = makeSequelize(t);
    await withTransaction(sequelize, async () => 1);
    expect(sequelize.transaction).toHaveBeenCalledWith();
  });
});
