/**
 * Model MouvementStock
 *
 * Journal des mouvements de stock des exemplaires, tous modules confondus
 * (jeux, livres, films, disques). Chaque ligne trace un événement : entrée,
 * sortie (désherbage), perte, mise en maintenance, déplacement, constat
 * d'inventaire, etc. Les valeurs « avant / après » permettent de reconstituer
 * l'historique d'un exemplaire même après sa suppression (snapshot code_barre).
 */

const { DataTypes } = require('sequelize');
const { MOUVEMENT_TYPES, EXEMPLAIRE_STATUTS, EXEMPLAIRE_ETATS } = require('../constants/statuts');

const SOURCES = ['manuel', 'exemplaire', 'desherbage', 'inventaire', 'import', 'emprunt', 'systeme'];

module.exports = (sequelize) => {
  const MouvementStock = sequelize.define('MouvementStock', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    type_article: {
      type: DataTypes.ENUM('jeu', 'livre', 'film', 'disque'),
      allowNull: false
    },
    article_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: 'Identifiant de la notice (jeux.id, livres.id…)'
    },
    exemplaire_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Identifiant de l\'exemplaire concerné (null si supprimé ou mouvement de notice)'
    },
    code_barre: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Snapshot du code-barre au moment du mouvement'
    },
    type_mouvement: {
      type: DataTypes.ENUM(...MOUVEMENT_TYPES),
      allowNull: false
    },
    quantite: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1
    },
    statut_avant: {
      type: DataTypes.ENUM(...EXEMPLAIRE_STATUTS),
      allowNull: true
    },
    statut_apres: {
      type: DataTypes.ENUM(...EXEMPLAIRE_STATUTS),
      allowNull: true
    },
    etat_avant: {
      type: DataTypes.ENUM(...EXEMPLAIRE_ETATS),
      allowNull: true
    },
    etat_apres: {
      type: DataTypes.ENUM(...EXEMPLAIRE_ETATS),
      allowNull: true
    },
    emplacement_avant_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    emplacement_apres_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    valeur: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
      comment: 'Valeur de l\'exemplaire au moment du mouvement (prix d\'achat ou indicatif)'
    },
    motif: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    commentaire: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    source: {
      type: DataTypes.ENUM(...SOURCES),
      allowNull: false,
      defaultValue: 'manuel',
      comment: 'Origine fonctionnelle du mouvement'
    },
    reference_type: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Type de l\'objet lié (lot_sortie, inventaire_session, lot_bdp, emprunt…)'
    },
    reference_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    utilisateur_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Agent ayant déclenché le mouvement'
    },
    structure_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    }
  }, {
    tableName: 'mouvements_stock',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: false,
    indexes: [
      { fields: ['type_article', 'article_id'] },
      { fields: ['type_article', 'exemplaire_id'] },
      { fields: ['type_mouvement'] },
      { fields: ['created_at'] },
      { fields: ['structure_id'] },
      { fields: ['reference_type', 'reference_id'] }
    ]
  });

  MouvementStock.SOURCES = SOURCES;

  return MouvementStock;
};
