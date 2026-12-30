/**
 * Associations du module Gestion de stock
 * MouvementStock, InventaireSession, InventaireScan
 *
 * Les liens vers les exemplaires sont polymorphes (type_article + exemplaire_id)
 * et résolus par les services ; seules les relations « fixes » sont déclarées ici.
 */

function setupStockAssociations(models) {
  const {
    MouvementStock,
    InventaireSession,
    InventaireScan,
    Utilisateur,
    Structure
  } = models;

  if (MouvementStock) {
    if (Utilisateur) {
      MouvementStock.belongsTo(Utilisateur, { foreignKey: 'utilisateur_id', as: 'utilisateur' });
    }
    if (Structure) {
      MouvementStock.belongsTo(Structure, { foreignKey: 'structure_id', as: 'structure' });
    }
  }

  if (InventaireSession) {
    if (InventaireScan) {
      InventaireSession.hasMany(InventaireScan, { foreignKey: 'session_id', as: 'scans', onDelete: 'CASCADE' });
      InventaireScan.belongsTo(InventaireSession, { foreignKey: 'session_id', as: 'session' });
    }
    if (Utilisateur) {
      InventaireSession.belongsTo(Utilisateur, { foreignKey: 'cree_par', as: 'createur' });
      InventaireSession.belongsTo(Utilisateur, { foreignKey: 'cloture_par', as: 'clotureur' });
    }
    if (Structure) {
      InventaireSession.belongsTo(Structure, { foreignKey: 'structure_id', as: 'structure' });
    }
  }

  if (InventaireScan && Utilisateur) {
    InventaireScan.belongsTo(Utilisateur, { foreignKey: 'scanne_par', as: 'scanneur' });
  }
}

module.exports = setupStockAssociations;
