/**
 * Migration: Gestion de stock
 *
 * Ajoute:
 * - Table mouvements_stock : journal des mouvements d'exemplaires (tous modules)
 * - Table inventaires_sessions : campagnes d'inventaire physique
 * - Table inventaires_scans : scans réalisés pendant une session
 *
 * Idempotente : chaque table n'est créée que si elle n'existe pas.
 */

const { sequelize } = require('../../backend/models');

const MOUVEMENT_TYPES = "'entree','sortie','reintegration','perte','retrouve','maintenance','retour_maintenance','changement_etat','deplacement','inventaire','correction','suppression'";
const STATUTS = "'disponible','emprunte','reserve','maintenance','perdu','archive','sorti'";
const ETATS = "'neuf','tres_bon','bon','acceptable','mauvais'";
const TYPES_ARTICLE = "'jeu','livre','film','disque'";

async function up() {
  const queryInterface = sequelize.getQueryInterface();
  const tables = await queryInterface.showAllTables();

  // 1. mouvements_stock
  if (!tables.includes('mouvements_stock')) {
    await queryInterface.sequelize.query(`
      CREATE TABLE mouvements_stock (
        id INT PRIMARY KEY AUTO_INCREMENT,
        type_article ENUM(${TYPES_ARTICLE}) NOT NULL,
        article_id INT NOT NULL COMMENT 'Identifiant de la notice',
        exemplaire_id INT NULL COMMENT 'Identifiant de l''exemplaire (null si supprimé)',
        code_barre VARCHAR(50) NULL COMMENT 'Snapshot du code-barre',
        type_mouvement ENUM(${MOUVEMENT_TYPES}) NOT NULL,
        quantite INT NOT NULL DEFAULT 1,
        statut_avant ENUM(${STATUTS}) NULL,
        statut_apres ENUM(${STATUTS}) NULL,
        etat_avant ENUM(${ETATS}) NULL,
        etat_apres ENUM(${ETATS}) NULL,
        emplacement_avant_id INT NULL,
        emplacement_apres_id INT NULL,
        valeur DECIMAL(10,2) NULL COMMENT 'Valeur de l''exemplaire au moment du mouvement',
        motif VARCHAR(255) NULL,
        commentaire TEXT NULL,
        source ENUM('manuel','exemplaire','desherbage','inventaire','import','emprunt','systeme') NOT NULL DEFAULT 'manuel',
        reference_type VARCHAR(50) NULL COMMENT 'lot_sortie, inventaire_session, lot_bdp, emprunt…',
        reference_id INT NULL,
        utilisateur_id INT NULL,
        structure_id INT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_mvt_article (type_article, article_id),
        INDEX idx_mvt_exemplaire (type_article, exemplaire_id),
        INDEX idx_mvt_type (type_mouvement),
        INDEX idx_mvt_date (created_at),
        INDEX idx_mvt_structure (structure_id),
        INDEX idx_mvt_reference (reference_type, reference_id),
        FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE SET NULL,
        FOREIGN KEY (structure_id) REFERENCES structures(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('Table mouvements_stock créée');
  } else {
    console.log('Table mouvements_stock existe déjà');
  }

  // 2. inventaires_sessions
  if (!tables.includes('inventaires_sessions')) {
    await queryInterface.sequelize.query(`
      CREATE TABLE inventaires_sessions (
        id INT PRIMARY KEY AUTO_INCREMENT,
        numero VARCHAR(30) NOT NULL UNIQUE COMMENT 'INV-YYYYMMDD-XXX',
        libelle VARCHAR(150) NULL,
        type_article ENUM(${TYPES_ARTICLE}) NOT NULL,
        emplacement_id INT NULL COMMENT 'Périmètre restreint à un emplacement',
        structure_id INT NULL,
        statut ENUM('en_cours','cloture','annule') NOT NULL DEFAULT 'en_cours',
        date_debut DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        date_cloture DATETIME NULL,
        nb_attendus INT NOT NULL DEFAULT 0,
        nb_trouves INT NOT NULL DEFAULT 0,
        nb_manquants INT NOT NULL DEFAULT 0,
        nb_inattendus INT NOT NULL DEFAULT 0,
        nb_inconnus INT NOT NULL DEFAULT 0,
        marquer_manquants_perdus BOOLEAN NOT NULL DEFAULT FALSE,
        notes TEXT NULL,
        cree_par INT NULL,
        cloture_par INT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_inv_statut (statut),
        INDEX idx_inv_type (type_article),
        INDEX idx_inv_structure (structure_id),
        FOREIGN KEY (cree_par) REFERENCES utilisateurs(id) ON DELETE SET NULL,
        FOREIGN KEY (cloture_par) REFERENCES utilisateurs(id) ON DELETE SET NULL,
        FOREIGN KEY (structure_id) REFERENCES structures(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('Table inventaires_sessions créée');
  } else {
    console.log('Table inventaires_sessions existe déjà');
  }

  // 3. inventaires_scans
  if (!tables.includes('inventaires_scans')) {
    await queryInterface.sequelize.query(`
      CREATE TABLE inventaires_scans (
        id INT PRIMARY KEY AUTO_INCREMENT,
        session_id INT NOT NULL,
        code_barre VARCHAR(50) NOT NULL,
        exemplaire_id INT NULL,
        article_id INT NULL,
        resultat ENUM('trouve','inattendu','inconnu','doublon') NOT NULL,
        statut_exemplaire ENUM(${STATUTS}) NULL,
        emplacement_id INT NULL,
        etat_constate ENUM(${ETATS}) NULL,
        commentaire VARCHAR(255) NULL,
        scanne_par INT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_scan_session (session_id),
        INDEX idx_scan_session_code (session_id, code_barre),
        INDEX idx_scan_session_resultat (session_id, resultat),
        INDEX idx_scan_exemplaire (exemplaire_id),
        FOREIGN KEY (session_id) REFERENCES inventaires_sessions(id) ON DELETE CASCADE,
        FOREIGN KEY (scanne_par) REFERENCES utilisateurs(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('Table inventaires_scans créée');
  } else {
    console.log('Table inventaires_scans existe déjà');
  }

  console.log('Migration addGestionStock terminée avec succès');
}

async function down() {
  const queryInterface = sequelize.getQueryInterface();
  const tables = await queryInterface.showAllTables();

  for (const table of ['inventaires_scans', 'inventaires_sessions', 'mouvements_stock']) {
    if (tables.includes(table)) {
      await queryInterface.dropTable(table);
      console.log(`Table ${table} supprimée`);
    }
  }
}

module.exports = { up, down };
