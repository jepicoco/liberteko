const { clampLimit, parsePagination, buildPaginationMeta, DEFAULT_LIMIT, MAX_LIMIT } = require('../../../backend/utils/pagination');

describe('pagination', () => {
  describe('clampLimit', () => {
    it('retourne la valeur par défaut pour une entrée invalide', () => {
      expect(clampLimit(undefined)).toBe(DEFAULT_LIMIT);
      expect(clampLimit('abc')).toBe(DEFAULT_LIMIT);
      expect(clampLimit(0)).toBe(DEFAULT_LIMIT);
      expect(clampLimit(-5)).toBe(DEFAULT_LIMIT);
    });

    it('borne au maximum', () => {
      expect(clampLimit(100000)).toBe(MAX_LIMIT);
      expect(clampLimit('25')).toBe(25);
    });

    it('accepte des bornes personnalisées', () => {
      expect(clampLimit(undefined, { defaultLimit: 10 })).toBe(10);
      expect(clampLimit(500, { maxLimit: 1000 })).toBe(500);
    });
  });

  describe('parsePagination', () => {
    it('calcule l\'offset depuis la page', () => {
      expect(parsePagination({ page: '3', limit: '20' })).toEqual({ page: 3, limit: 20, offset: 40 });
    });

    it('utilise la page 1 par défaut', () => {
      expect(parsePagination({})).toEqual({ page: 1, limit: DEFAULT_LIMIT, offset: 0 });
      expect(parsePagination({ page: '-2' }).page).toBe(1);
    });

    it('fait primer un offset explicite et recalcule la page', () => {
      expect(parsePagination({ offset: '100', limit: '50' })).toEqual({ page: 3, limit: 50, offset: 100 });
    });
  });

  describe('buildPaginationMeta', () => {
    it('calcule le nombre de pages', () => {
      expect(buildPaginationMeta(101, { page: 2, limit: 50 })).toEqual({ total: 101, page: 2, limit: 50, totalPages: 3 });
      expect(buildPaginationMeta(0, { page: 1, limit: 50 }).totalPages).toBe(0);
    });
  });
});
