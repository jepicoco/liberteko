/**
 * Model InventaireSession
 *
 * Campagne d'inventaire physique d'une collection (ou d'un emplacement).
 * Au démarrage, les exemplaires « attendus » sont ceux en stock pour le
 * périmètre choisi ; les scans successifs sont enregistrés dans
 * InventaireScan et les compteurs de la session sont mis à jour.
 */

const { DataTypes } = require('sequelize');
const { INVENTAIRE_STATUTS } = require('../constants/statuts');

module.exports = (sequelize) => {
  const InventaireSession = sequelize.define('InventaireSession', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    numero: {
      type: DataTypes.STRING(30),
      allowNull: false,
      unique: true,
      comment: 'Numéro lisible INV-YYYYMMDD-XXX'
    },
    libelle: {
      type: DataTypes.STRING(150),
      allowNull: true
    },
    type_article: {
      type: DataTypes.ENUM('jeu', 'livre', 'film', 'disque'),
      allowNull: false
    },
    emplacement_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Restreint l\'inventaire à un emplacement (null = toute la collection)'
    },
    structure_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    statut: {
      type: DataTypes.ENUM(...INVENTAIRE_STATUTS),
      allowNull: false,
      defaultValue: 'en_cours'
    },
    date_debut: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW
    },
    date_cloture: {
      type: DataTypes.DATE,
      allowNull: true
    },
    nb_attendus: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    nb_trouves: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    nb_manquants: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    nb_inattendus: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Exemplaires scannés hors périmètre (autre emplacement, statut hors stock…)'
    },
    nb_inconnus: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Codes-barres scannés ne correspondant à aucun exemplaire'
    },
    marquer_manquants_perdus: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: 'À la clôture, passer les manquants en statut perdu'
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    cree_par: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    cloture_par: {
      type: DataTypes.INTEGER,
      allowNull: true
    }
  }, {
    tableName: 'inventaires_sessions',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      { fields: ['statut'] },
      { fields: ['type_article'] },
      { fields: ['structure_id'] }
    ]
  });

  InventaireSession.prototype.estEnCours = function() {
    return this.statut === 'en_cours';
  };

  InventaireSession.prototype.tauxAvancement = function() {
    if (!this.nb_attendus) return 0;
    return Math.min(100, Math.round((this.nb_trouves / this.nb_attendus) * 100));
  };

  /**
   * Génère le prochain numéro INV-YYYYMMDD-XXX
   */
  InventaireSession.genererNumero = async function(date = new Date()) {
    const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
    const prefix = `INV-${ymd}-`;
    const dernier = await this.findOne({
      where: sequelize.where(sequelize.fn('LEFT', sequelize.col('numero'), prefix.length), prefix),
      order: [['numero', 'DESC']],
      attributes: ['numero']
    });
    const suffixe = dernier ? parseInt(dernier.numero.slice(prefix.length), 10) + 1 : 1;
    return `${prefix}${String(suffixe).padStart(3, '0')}`;
  };

  return InventaireSession;
};
