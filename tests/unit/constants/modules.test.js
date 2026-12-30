const { MODULES, ARTICLE_TYPES, ARTICLE_TYPE_CODES, MODULE_TO_TYPE, PLURIEL_TO_TYPE, resolveArticleType } = require('../../../backend/constants/modules');
const statuts = require('../../../backend/constants/statuts');
const { ROLE_HIERARCHY, ROLES } = require('../../../backend/constants/roles');

describe('constants/modules', () => {
  it('expose les quatre modules de collection', () => {
    expect(MODULES).toEqual(['ludotheque', 'bibliotheque', 'filmotheque', 'discotheque']);
    expect(ARTICLE_TYPE_CODES).toEqual(['jeu', 'livre', 'film', 'disque']);
  });

  it('garde les correspondances cohérentes', () => {
    ARTICLE_TYPE_CODES.forEach(type => {
      const def = ARTICLE_TYPES[type];
      expect(def.type).toBe(type);
      expect(MODULE_TO_TYPE[def.module]).toBe(type);
      expect(PLURIEL_TO_TYPE[def.pluriel]).toBe(type);
      expect(def.fk).toBe(`${type}_id`);
      expect(def.models.exemplaire).toMatch(/^Exemplaire/);
    });
  });

  it('résout un type quelle que soit la nomenclature', () => {
    expect(resolveArticleType('jeu').type).toBe('jeu');
    expect(resolveArticleType('Jeux').type).toBe('jeu');
    expect(resolveArticleType('ludotheque').type).toBe('jeu');
    expect(resolveArticleType('discotheque').reservationFk).toBe('cd_id');
    expect(resolveArticleType('inconnu')).toBeNull();
    expect(resolveArticleType(null)).toBeNull();
  });

  it('est immuable', () => {
    expect(Object.isFrozen(ARTICLE_TYPES)).toBe(true);
    expect(() => { 'use strict'; MODULES.push('x'); }).toThrow();
  });
});

describe('constants/statuts', () => {
  it('partitionne les statuts en stock / hors stock', () => {
    const union = [...statuts.EXEMPLAIRE_STATUTS_EN_STOCK, ...statuts.EXEMPLAIRE_STATUTS_HORS_STOCK].sort();
    expect(union).toEqual([...statuts.EXEMPLAIRE_STATUTS].sort());
  });

  it('liste les types de mouvements et statuts d\'inventaire', () => {
    expect(statuts.MOUVEMENT_TYPES).toContain('entree');
    expect(statuts.MOUVEMENT_TYPES).toContain('inventaire');
    expect(statuts.INVENTAIRE_STATUTS).toEqual(['en_cours', 'cloture', 'annule']);
    expect(statuts.INVENTAIRE_SCAN_RESULTATS).toEqual(['trouve', 'inattendu', 'inconnu', 'doublon']);
  });
});

describe('constants/roles', () => {
  it('ordonne la hiérarchie des rôles', () => {
    expect(ROLE_HIERARCHY.usager).toBeLessThan(ROLE_HIERARCHY.benevole);
    expect(ROLE_HIERARCHY.gestionnaire).toBeLessThan(ROLE_HIERARCHY.administrateur);
    expect(ROLES).toContain('administrateur');
  });
});
