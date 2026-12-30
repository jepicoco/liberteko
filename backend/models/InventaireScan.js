/**
 * Model InventaireScan
 *
 * Un scan (ou une saisie manuelle) de code-barre pendant une session
 * d'inventaire, avec le résultat de son rapprochement :
 *  - trouve     : exemplaire attendu, présent
 *  - inattendu  : exemplaire connu mais hors périmètre (autre emplacement,
 *                 statut sorti/perdu/emprunté…)
 *  - inconnu    : aucun exemplaire ne porte ce code-barre
 *  - doublon    : code déjà scanné dans cette session
 */

const { DataTypes } = require('sequelize');
const { INVENTAIRE_SCAN_RESULTATS, EXEMPLAIRE_STATUTS, EXEMPLAIRE_ETATS } = require('../constants/statuts');

module.exports = (sequelize) => {
  const InventaireScan = sequelize.define('InventaireScan', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    session_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'inventaires_sessions', key: 'id' }
    },
    code_barre: {
      type: DataTypes.STRING(50),
      allowNull: false
    },
    exemplaire_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    article_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    resultat: {
      type: DataTypes.ENUM(...INVENTAIRE_SCAN_RESULTATS),
      allowNull: false
    },
    statut_exemplaire: {
      type: DataTypes.ENUM(...EXEMPLAIRE_STATUTS),
      allowNull: true,
      comment: 'Statut de l\'exemplaire au moment du scan'
    },
    emplacement_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Emplacement enregistré de l\'exemplaire au moment du scan'
    },
    etat_constate: {
      type: DataTypes.ENUM(...EXEMPLAIRE_ETATS),
      allowNull: true,
      comment: 'État physique constaté lors du scan (optionnel)'
    },
    commentaire: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    scanne_par: {
      type: DataTypes.INTEGER,
      allowNull: true
    }
  }, {
    tableName: 'inventaires_scans',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: false,
    indexes: [
      { fields: ['session_id'] },
      { fields: ['session_id', 'code_barre'] },
      { fields: ['session_id', 'resultat'] },
      { fields: ['exemplaire_id'] }
    ]
  });

  return InventaireScan;
};
