/**
 * Migration: Synchronisation notices / exemplaires (V0.9.1)
 *
 * Le statut d'une notice (jeu, livre, film, disque) devient DERIVE de ses exemplaires.
 * Cette migration remet les donnees existantes en coherence :
 *
 * 1. Ajoute le statut 'en_controle' a l'ENUM des tables d'exemplaires (et du journal de stock)
 * 2. Cree un exemplaire n°1 pour chaque notice qui n'en a aucun (reprise des champs physiques)
 * 3. Rattache les emprunts en cours a un exemplaire (exemplaire_*_id) et passe celui-ci en 'emprunte'
 * 4. Garantit un exemplaire 'reserve' pour chaque notice ayant une reservation 'prete'
 * 5. Recalcule le statut de toutes les notices a partir de leurs exemplaires
 * 6. Ajoute un index unique sur l'EAN des jeux et des disques (par structure) s'il n'y a pas de doublon
 *
 * Idempotente : chaque etape verifie l'etat courant avant d'agir.
 */

const { sequelize } = require('../../backend/models');

const EX_STATUTS = "'disponible','emprunte','reserve','en_controle','maintenance','perdu','archive','sorti'";

const TYPES = [
  { type: 'jeu', table: 'jeux', exTable: 'exemplaires_jeux', fk: 'jeu_id', exEmpruntFk: 'exemplaire_jeu_id', reservationFk: 'jeu_id' },
  { type: 'livre', table: 'livres', exTable: 'exemplaires_livres', fk: 'livre_id', exEmpruntFk: 'exemplaire_livre_id', reservationFk: 'livre_id' },
  { type: 'film', table: 'films', exTable: 'exemplaires_films', fk: 'film_id', exEmpruntFk: 'exemplaire_film_id', reservationFk: 'film_id' },
  { type: 'disque', table: 'disques', exTable: 'exemplaires_disques', fk: 'disque_id', exEmpruntFk: 'exemplaire_disque_id', reservationFk: 'cd_id' }
];

async function tableExists(name) {
  const tables = await sequelize.getQueryInterface().showAllTables();
  return tables.includes(name);
}

async function columnExists(table, column) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE '${column}'`);
  return rows.length > 0;
}

async function columnType(table, column) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE '${column}'`);
  return rows.length ? String(rows[0].Type) : null;
}

async function indexExists(table, index) {
  const [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = '${index}'`);
  return rows.length > 0;
}

async function ajouterEnControle(table, column, nullable) {
  const type = await columnType(table, column);
  if (!type || type.includes('en_controle')) return false;
  const nullSpec = nullable ? 'NULL' : "NOT NULL DEFAULT 'disponible'";
  await sequelize.query(`ALTER TABLE \`${table}\` MODIFY COLUMN \`${column}\` ENUM(${EX_STATUTS}) ${nullSpec}`);
  return true;
}

/**
 * Etape 2 : un exemplaire n°1 pour chaque notice sans exemplaire.
 * Les colonnes physiques de la notice sont reprises lorsqu'elles existent.
 */
async function creerExemplairesManquants(t) {
  const has = async (col) => columnExists(t.table, col);
  const selectEtat = (await has('etat')) ? "COALESCE(a.etat, 'bon')" : "'bon'";
  const selectEmplacement = (await has('emplacement_id')) ? 'a.emplacement_id' : 'NULL';
  const prixCol = (await has('prix_achat')) ? 'a.prix_achat' : ((await has('valeur_achat')) ? 'a.valeur_achat' : 'NULL');
  const selectDate = (await has('date_acquisition')) ? 'a.date_acquisition' : 'NULL';
  const selectCode = (await has('code_barre'))
    ? `CASE WHEN a.code_barre IS NOT NULL AND a.code_barre <> ''
             AND NOT EXISTS (SELECT 1 FROM \`${t.exTable}\` x WHERE x.code_barre = a.code_barre)
        THEN a.code_barre ELSE NULL END`
    : 'NULL';
  const selectStatut = (await has('statut'))
    ? `CASE a.statut
         WHEN 'emprunte' THEN 'emprunte'
         WHEN 'reserve' THEN 'reserve'
         WHEN 'en_controle' THEN 'en_controle'
         WHEN 'maintenance' THEN 'maintenance'
         WHEN 'en_reparation' THEN 'maintenance'
         WHEN 'indisponible' THEN 'maintenance'
         WHEN 'perdu' THEN 'perdu'
         WHEN 'archive' THEN 'archive'
         WHEN 'sorti' THEN 'sorti'
         ELSE 'disponible' END`
    : "'disponible'";

  const [avant] = await sequelize.query(`SELECT COUNT(*) AS n FROM \`${t.exTable}\``);
  await sequelize.query(`
    INSERT INTO \`${t.exTable}\` (\`${t.fk}\`, code_barre, etat, emplacement_id, prix_achat, date_acquisition, statut, numero_exemplaire, created_at, updated_at)
    SELECT a.id, ${selectCode}, ${selectEtat}, ${selectEmplacement}, ${prixCol}, ${selectDate}, ${selectStatut}, 1, NOW(), NOW()
    FROM \`${t.table}\` a
    WHERE NOT EXISTS (SELECT 1 FROM \`${t.exTable}\` e WHERE e.\`${t.fk}\` = a.id)
  `);
  const [apres] = await sequelize.query(`SELECT COUNT(*) AS n FROM \`${t.exTable}\``);
  return Number(apres[0].n) - Number(avant[0].n);
}

/**
 * Etape 3 : rattacher les emprunts actifs a un exemplaire.
 */
async function rattacherEmprunts(t) {
  if (!(await tableExists('emprunts'))) return { lies: 0, corriges: 0 };
  if (!(await columnExists('emprunts', t.fk)) || !(await columnExists('emprunts', t.exEmpruntFk))) return { lies: 0, corriges: 0 };

  const [emprunts] = await sequelize.query(`
    SELECT id, \`${t.fk}\` AS article_id FROM emprunts
    WHERE statut IN ('en_cours','en_retard') AND \`${t.fk}\` IS NOT NULL AND \`${t.exEmpruntFk}\` IS NULL
    ORDER BY id
  `);

  let lies = 0;
  for (const emprunt of emprunts) {
    // Exemplaire deja marque 'emprunte' mais non rattache a un autre emprunt actif en priorite,
    // sinon un exemplaire en stock, jamais un exemplaire sorti/perdu/archive.
    const [candidats] = await sequelize.query(`
      SELECT x.id FROM \`${t.exTable}\` x
      WHERE x.\`${t.fk}\` = :articleId
        AND x.statut NOT IN ('sorti','archive','perdu')
        AND NOT EXISTS (
          SELECT 1 FROM emprunts e2
          WHERE e2.\`${t.exEmpruntFk}\` = x.id AND e2.statut IN ('en_cours','en_retard')
        )
      ORDER BY FIELD(x.statut, 'emprunte', 'disponible', 'en_controle', 'reserve', 'maintenance'), x.numero_exemplaire
      LIMIT 1
    `, { replacements: { articleId: emprunt.article_id } });
    if (!candidats.length) continue;

    await sequelize.query(`UPDATE emprunts SET \`${t.exEmpruntFk}\` = :exId WHERE id = :id`, {
      replacements: { exId: candidats[0].id, id: emprunt.id }
    });
    await sequelize.query(`UPDATE \`${t.exTable}\` SET statut = 'emprunte' WHERE id = :exId`, {
      replacements: { exId: candidats[0].id }
    });
    lies++;
  }

  // Exemplaires 'emprunte' sans aucun emprunt actif rattache : incoherence heritee -> disponible
  const [res] = await sequelize.query(`
    UPDATE \`${t.exTable}\` x
    SET x.statut = 'disponible'
    WHERE x.statut = 'emprunte'
      AND NOT EXISTS (
        SELECT 1 FROM emprunts e WHERE e.\`${t.exEmpruntFk}\` = x.id AND e.statut IN ('en_cours','en_retard')
      )
  `);
  return { lies, corriges: res && typeof res.affectedRows === 'number' ? res.affectedRows : 0 };
}

/**
 * Etape 4 : un exemplaire 'reserve' pour chaque notice ayant une reservation prete.
 */
async function reserverExemplaires(t) {
  if (!(await tableExists('reservations')) || !(await columnExists('reservations', t.reservationFk))) return 0;
  const [notices] = await sequelize.query(`
    SELECT DISTINCT \`${t.reservationFk}\` AS article_id FROM reservations
    WHERE statut = 'prete' AND \`${t.reservationFk}\` IS NOT NULL
  `);
  let n = 0;
  for (const row of notices) {
    const [deja] = await sequelize.query(
      `SELECT id FROM \`${t.exTable}\` WHERE \`${t.fk}\` = :a AND statut = 'reserve' LIMIT 1`,
      { replacements: { a: row.article_id } }
    );
    if (deja.length) continue;
    const [dispo] = await sequelize.query(
      `SELECT id FROM \`${t.exTable}\` WHERE \`${t.fk}\` = :a AND statut = 'disponible' ORDER BY numero_exemplaire LIMIT 1`,
      { replacements: { a: row.article_id } }
    );
    if (!dispo.length) continue;
    await sequelize.query(`UPDATE \`${t.exTable}\` SET statut = 'reserve' WHERE id = :id`, { replacements: { id: dispo[0].id } });
    n++;
  }
  return n;
}

/**
 * Etape 5 : statut de la notice derive des exemplaires (meme priorite que exemplaireService).
 */
async function recalculerStatutsNotices(t) {
  await sequelize.query(`
    UPDATE \`${t.table}\` a
    LEFT JOIN (
      SELECT \`${t.fk}\` AS article_id,
        COUNT(*) AS n,
        SUM(statut = 'disponible') AS d,
        SUM(statut = 'reserve') AS r,
        SUM(statut = 'en_controle') AS c,
        SUM(statut = 'emprunte') AS e,
        SUM(statut = 'maintenance') AS m,
        SUM(statut = 'perdu') AS p,
        SUM(statut = 'sorti') AS s
      FROM \`${t.exTable}\`
      GROUP BY \`${t.fk}\`
    ) x ON x.article_id = a.id
    SET a.statut = CASE
      WHEN x.n IS NULL OR x.n = 0 THEN 'indisponible'
      WHEN x.d > 0 THEN 'disponible'
      WHEN x.r > 0 THEN 'reserve'
      WHEN x.c > 0 THEN 'en_controle'
      WHEN x.e > 0 THEN 'emprunte'
      WHEN x.m > 0 THEN 'maintenance'
      WHEN x.p > 0 THEN 'perdu'
      WHEN x.s > 0 THEN 'sorti'
      ELSE 'archive'
    END
  `);
}

/**
 * Etape 6 : unicite de l'EAN (par structure) pour les jeux et les disques.
 */
async function ajouterIndexEan(table, index) {
  if (!(await tableExists(table)) || !(await columnExists(table, 'ean'))) return 'absent';
  if (await indexExists(table, index)) return 'deja present';
  const parStructure = await columnExists(table, 'structure_id');
  const groupe = parStructure ? 'structure_id, ean' : 'ean';
  // Les EAN vides deviennent NULL (sinon l'index unique les considere en doublon)
  await sequelize.query(`UPDATE \`${table}\` SET ean = NULL WHERE ean = ''`);
  const [dups] = await sequelize.query(`
    SELECT ${groupe}, COUNT(*) AS n FROM \`${table}\`
    WHERE ean IS NOT NULL AND ean <> ''
    GROUP BY ${groupe} HAVING n > 1
  `);
  if (dups.length) {
    console.warn(`   ${table}: ${dups.length} EAN en doublon, index unique non cree (a dedoublonner manuellement) :`,
      dups.slice(0, 10).map(d => d.ean).join(', '));
    return 'doublons';
  }
  await sequelize.query(`ALTER TABLE \`${table}\` ADD UNIQUE INDEX \`${index}\` (${groupe})`);
  return 'cree';
}

async function up() {
  console.log('Synchronisation notices / exemplaires...');

  // 1. ENUM statut
  for (const t of TYPES) {
    if (await tableExists(t.exTable)) {
      if (await ajouterEnControle(t.exTable, 'statut', false)) console.log(`   ${t.exTable}: statut 'en_controle' ajoute.`);
    }
  }
  if (await tableExists('mouvements_stock')) {
    if (await ajouterEnControle('mouvements_stock', 'statut_avant', true)) console.log("   mouvements_stock.statut_avant: 'en_controle' ajoute.");
    if (await ajouterEnControle('mouvements_stock', 'statut_apres', true)) console.log("   mouvements_stock.statut_apres: 'en_controle' ajoute.");
  }

  for (const t of TYPES) {
    if (!(await tableExists(t.table)) || !(await tableExists(t.exTable))) continue;
    console.log(`-- ${t.table}`);

    const crees = await creerExemplairesManquants(t);
    console.log(`   ${crees} exemplaire(s) cree(s) pour les notices sans exemplaire.`);

    const { lies, corriges } = await rattacherEmprunts(t);
    console.log(`   ${lies} emprunt(s) rattache(s) a un exemplaire, ${corriges} exemplaire(s) 'emprunte' sans emprunt remis disponible.`);

    const reserves = await reserverExemplaires(t);
    if (reserves) console.log(`   ${reserves} exemplaire(s) passe(s) en 'reserve' pour des reservations pretes.`);

    await recalculerStatutsNotices(t);
    console.log('   Statuts des notices recalcules.');
  }

  console.log(`   jeux.ean unique: ${await ajouterIndexEan('jeux', 'uq_jeux_structure_ean')}`);
  console.log(`   disques.ean unique: ${await ajouterIndexEan('disques', 'uq_disques_structure_ean')}`);

  console.log('Synchronisation terminee.');
}

async function down() {
  for (const { table, index } of [{ table: 'jeux', index: 'uq_jeux_structure_ean' }, { table: 'disques', index: 'uq_disques_structure_ean' }]) {
    if ((await tableExists(table)) && (await indexExists(table, index))) {
      await sequelize.query(`ALTER TABLE \`${table}\` DROP INDEX \`${index}\``);
    }
  }
  // Les exemplaires crees et les rattachements d'emprunts sont conserves : ce sont des donnees metier.
}

module.exports = { up, down };
