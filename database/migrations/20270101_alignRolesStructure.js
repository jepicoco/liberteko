/**
 * Migration : aligne l'ENUM utilisateur_structures.role_structure sur les roles applicatifs
 * (ajout du role 'agent', manquant depuis 20241218_addStructures).
 */
const { sequelize } = require('../../backend/models');

const ROLES = "'usager','benevole','agent','gestionnaire','comptable','administrateur'";

async function up() {
  const [cols] = await sequelize.query("SHOW COLUMNS FROM utilisateur_structures LIKE 'role_structure'");
  if (!cols.length) {
    console.log('   utilisateur_structures.role_structure absente : rien a faire');
    return;
  }
  if (String(cols[0].Type).includes("'agent'")) {
    console.log("   role 'agent' deja present");
    return;
  }
  await sequelize.query(`ALTER TABLE utilisateur_structures MODIFY role_structure ENUM(${ROLES}) NULL COMMENT 'Role specifique pour cette structure (null = role global)'`);
  console.log("   role 'agent' ajoute a utilisateur_structures.role_structure");
}

async function down() {
  await sequelize.query("UPDATE utilisateur_structures SET role_structure = 'benevole' WHERE role_structure = 'agent'");
  await sequelize.query("ALTER TABLE utilisateur_structures MODIFY role_structure ENUM('usager','benevole','gestionnaire','comptable','administrateur') NULL");
}

module.exports = { up, down };
