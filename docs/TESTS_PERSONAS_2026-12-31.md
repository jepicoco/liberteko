# Campagne de tests par personas – 31 décembre 2026

Version testée : 0.9.1 (commit `30062c7`, modèle notice / exemplaires) puis
corrections livrées en 0.9.2.

## Méthode

Quatorze agents ont parcouru le code, les routes, les modèles et les pages
d'administration en jouant chacun un rôle : comptable de l'association
(export EBP), directrice de l'association, directrice de la ludothèque
(trois sites et un site mobile, jeux et livres), directrice de la
bibliothèque (un site, livres, jeux, musique, films), gestionnaire de la
ludothèque, bénévole ludothèque, bénévole bibliothèque, élu de la communauté
de communes (statistiques agrégées avec comparatif N-1 / N-2), agent de
facturation ludothèque, agent de facturation associatif, usager seul, usager
en famille, testeur QA et analyste sécurité.

Aucune base de données n'était disponible : les scénarios ont été vérifiés
sur le code (routes, contrôleurs, services, modèles, pages) et par les tests
unitaires. Chaque constat a été revérifié avant correction ; les constats non
confirmés ont été écartés. Les corrections sont couvertes par la suite Jest
(32 suites, 1 043 tests) et par ESLint.

## Corrections livrées

### Sécurité et habilitations

- Les jetons du portail usager portent désormais `scope: 'usager'` et sont
  refusés par l'API d'administration ; les comptes inactifs et les rôles non
  staff sont refusés aussi (`backend/middleware/auth.js`).
- Un membre du personnel ne peut plus attribuer un rôle supérieur au sien ni
  modifier un utilisateur de niveau supérieur ; les changements de rôle sont
  journalisés (`utilisateurController`).
- Injection SQL possible dans la recherche de communes : valeur échappée
  (`communeService`, modèle `Commune`).
- Une vingtaine de routeurs n'avaient aucune garde de rôle au-delà de
  l'authentification : scanner, tarifs de cotisation, prolongations, journaux
  email et SMS, sites, calendrier, comptes bancaires, déclencheurs
  d'événements, référentiels, configurations SMS, modèles de messages,
  communes, imports, caisse, factures, tarification, réservations, stock,
  inventaires, exemplaires. Chacun applique maintenant un rôle minimum en
  lecture et un rôle supérieur en écriture.
- Catalogue public : les champs internes (notes, prix d'achat, propriétaire,
  code-barres, structure…) ne sont plus exposés et les notices archivées,
  perdues, sorties ou sans exemplaire sont masquées.
- Limiteur de connexion ramené à cinq tentatives par quart d'heure, comme
  documenté ; désactivation uniquement en test ou par `DISABLE_RATE_LIMIT`.
- Dépendances : `npm audit fix` appliqué (37 → 12 alertes). Le reste demande
  des montées de version majeures (nodemailer 7 → 11, exceljs) ou concerne des
  outils de développement.

### Comptabilité, facturation, caisse

- Numérotation des factures : le compteur de l'année est créé à la volée au
  changement d'exercice (commit `8de4f73`).
- Export comptable : les formats (EBP, Sage, Ciel…) référençaient des noms de
  champs absents des écritures ; une table d'alias résout `compte_general`,
  `piece_comptable`, `date_piece`, `journal_lib`, etc.
- Les écritures comptables d'une cotisation sont générées sur les deux
  chemins de création (API cotisations et tarification / caisse rapide), avec
  la structure de la cotisation. Les pièces `SOR` et `REI` sont acceptées.
- Factures du portail usager : filtre sur le statut réel des règlements et
  colonne `mode_paiement_code`. Facture : libellé et période du tarif, compte
  comptable du tarif, condition de paiement, exercice.
- Caisse : solde théorique sans les mouvements annulés ; références (modes de
  paiement, utilisateurs, comptes) triées et filtrées sur les rôles réels.
- Tarification : le mode de paiement est résolu depuis son identifiant ou son
  libellé, les clés `date_paiement` et `reference_paiement` sont lues. Dans la
  caisse rapide la cotisation est créée avant l'encaissement et le mouvement
  lui est rattaché.

### Circulation (prêts, retours, réservations, scanner)

- Retour d'un disque : la clé étrangère de réservation était `disque_id` au
  lieu de `cd_id`, ce qui provoquait une erreur 500 à chaque retour. Corrigé
  dans le modèle `Reservation`, le contrôleur des emprunts, le service de
  validation du scanner et le job d'expiration.
- `eventTriggerService.trigger()` n'existait pas : douze notifications
  (confirmation d'emprunt, rappels, etc.) échouaient silencieusement. Alias
  ajouté avec normalisation des données.
- Liste des emprunts : tous les modules (jeux, livres, films, disques),
  statuts multiples (`en_cours,en_retard`), filtre par module et par
  structure ; `structure_id` enregistré sur chaque emprunt.
- Cotisation obligatoire : vérifiée côté API (403 `COTISATION_REQUISE`, avec
  dérogation explicite) et non plus seulement dans l'interface. Limites
  d'emprunt lues dans les paramètres de la structure.
- Scanner : un exemplaire `reserve` n'est remis qu'au réservataire ; les
  retours en retard sont trouvés ; l'exemplaire est libéré quand la dernière
  réservation est annulée ou outrepassée ; la mise de côté passe par la route
  réelle de traitement de réservation.
- Portail usager : type d'article correct pour les disques, message de
  réservation.

### Notices, exemplaires, stock

- Code-barres interne généré pour tout exemplaire créé sans code
  (`JEU00012301` : module, notice sur six chiffres, numéro sur deux).
- EAN vide enregistré à `NULL` (index unique possible) ; une violation de
  l'index répond 409 `NOTICE_EXISTANTE`.
- Statut d'exemplaire : `emprunte` et `reserve` interdits à la saisie,
  passage depuis ces statuts limité à `perdu`, contrôle de structure.
  Formulaires des quatre modules alignés (`en_controle` ajouté, statuts de
  circulation grisés).
- Désherbage : exemplaires empruntés ou réservés refusés ; sortie et
  réintégration dans la transaction du lot.
- Notice créée sans exemplaire : correction d'un appel passant l'instance au
  lieu de l'identifiant (statut `indisponible` non recalculé).
- Import MARC : en-tête `X-Structure-Id` sur tous les appels, colonnes
  `dewey_code` et `source_import` ajoutées au modèle `Livre`.

### Multi-structure et paramétrage

- Les politiques de structure (cotisation obligatoire, adhésion association,
  contrôle au retour) sont enregistrées à la création et à la modification.
- Rôle `agent` accepté dans les accès par structure (migration
  `20270101_alignRolesStructure.js`).
- Sélecteur de structure de la barre d'administration restauré (fonctions
  supprimées par erreur dans la version précédente).
- Statistiques : colonnes `montant_paye` et `emplacement_id`, filtre par
  structure, semaines ISO dans la fréquentation.

### Familles et usagers

- Tarifs de cotisation : colonnes `libelle` et `montant_base` dans le service
  famille ; arbre de décision tarifaire fondé sur les foyers réels.
- Suppression d'un responsable principal de foyer refusée.

### Frontend

- Thèmes `default` et `autumn-harvest` : catalogue et fiche branchés sur
  l'API publique réelle avec échappement HTML.
- Pages emprunts et scanner : plus de JSON injecté dans les attributs
  `onclick`, résultats échappés.
- Menu désherbage réservé aux gestionnaires.

## Constats non traités (conception à prévoir)

| Domaine | Constat | Piste |
|---|---|---|
| Élu | Aucun rôle « lecture seule statistiques » ni rapport agrégé N-1 / N-2 | Rôle `lecteur_stats` + page de synthèse par période avec comparatifs |
| Comptable | Les factures n'apparaissent pas dans les exports comptables ; rôle comptable peu distinct du gestionnaire | Générer les écritures de facture ; restreindre les écritures métier au comptable |
| Facturation | Relances d'impayés et envoi de facture par email absents | Déclencheur `FACTURE_RELANCE` + action d'envoi depuis la fiche facture |
| Multi-structure | Factures et caisse non cloisonnées par structure ; structure déduite uniquement de l'en-tête `X-Structure-Id` ; sites non rattachés à une structure ; connecteurs email par structure non utilisés par l'envoi | Rattacher factures et sessions de caisse à `structure_id` ; résolution serveur par défaut ; `sites.structure_id` |
| Famille | Une cotisation familiale ne couvre pas automatiquement les membres du foyer | Règle de couverture dans `limiteEmpruntService` et le contrôle de cotisation |
| Usager | Pas de réservation depuis le portail | Route `/api/usager/reservations` + page thème |
| Circulation | Retour par EAN ambigu quand plusieurs exemplaires sont sortis ; règles de prolongation sans déclencheur | Demander le code-barres d'exemplaire ; paramétrer la prolongation par structure |
| Sécurité | CSP avec `unsafe-inline` ; `checkDynamicModuleAccess` refuse quand `modules_autorises` est `NULL` (comportement conservé et testé) | Extraire les scripts inline ; décider du sens de `NULL` |
| Tarification | Codes promotionnels non pris en compte dans `/api/tarification/creer` | Appliquer `codes_reduction` dans `tarifCalculService` |

## Tester la livraison

```bash
git pull
npm install --legacy-peer-deps
npm run migrate      # 20261231_syncNoticesExemplaires, 20270101_alignRolesStructure
npm run dev
```

Scénarios conseillés : création d'une notice avec plusieurs exemplaires sans
code-barres, scan d'un exemplaire pour prêt puis retour (jeu et disque),
réservation puis annulation, encaissement d'une cotisation en caisse rapide,
changement de structure dans la barre d'administration, connexion au portail
usager puis tentative d'accès à une route d'administration avec ce jeton.
