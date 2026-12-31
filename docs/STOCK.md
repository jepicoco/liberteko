# Gestion de stock

Module transverse de suivi des exemplaires physiques des quatre collections
(jeux, livres, films, disques). Il complète la gestion des exemplaires par
notice (`/api/{jeux,livres,films,disques}/:id/exemplaires`) avec une vue
globale, un journal des mouvements, des inventaires par scan et le suivi des
lots BDP.

## Concepts

| Notion | Description |
|---|---|
| **Exemplaire** | Objet physique rattaché à une notice (`exemplaires_jeux`, `exemplaires_livres`, …). Porte un code-barre, un statut, un état, un emplacement, un prix d'achat. |
| **Statuts en stock** | `disponible`, `emprunte`, `reserve`, `en_controle`, `maintenance` : l'exemplaire appartient au fonds. |
| **Statuts hors stock** | `perdu`, `archive`, `sorti` : l'exemplaire ne compte plus dans la valeur du fonds. |
| **Mouvement** | Ligne du journal `mouvements_stock` décrivant un événement sur un exemplaire : avant / après, motif, source, utilisateur. |
| **Inventaire** | Session de récolement : on scanne les codes-barres d'un périmètre (collection entière ou un emplacement), le système compare au stock attendu. |
| **Lot BDP** | Ensemble de livres prêtés par la Bibliothèque Départementale, à retourner à une date donnée. |

Les constantes partagées sont dans `backend/constants/statuts.js`
(`EXEMPLAIRE_STATUTS`, `MOUVEMENT_TYPES`, `INVENTAIRE_STATUTS`…) et
`backend/constants/modules.js` (`ARTICLE_TYPES`, `resolveArticleType`).

## Modèle notice / exemplaires (V0.9.1)

Une **notice** porte les informations communes à toutes les copies (EAN ou
ISBN, titre, auteurs, éditeur, description…). Un **exemplaire** porte les
informations physiques d'une copie (code-barres interne, état, statut,
emplacement, prix et date d'achat, provenance). Toute la circulation
(emprunt, retour, réservation, contrôle, mise en rayon, inventaire,
désherbage) travaille sur l'exemplaire.

### Statut de notice dérivé

Le champ `statut` des tables `jeux`, `livres`, `films`, `disques` n'est plus
saisi : il est **recalculé depuis les exemplaires** par
`exemplaireService.syncStatutNotice`, déclenché automatiquement par les hooks
Sequelize des modèles `Exemplaire*` (`backend/models/hooks/exemplaireNoticeSync.js`).
Priorité : `disponible` > `reserve` > `en_controle` > `emprunte` >
`maintenance` > `perdu` > `sorti` > `archive` ; une notice sans exemplaire
est `indisponible`. Les API de liste et de détail exposent en plus
`nb_exemplaires`, `nb_disponibles`, `nb_empruntes`, `nb_reserves`,
`nb_en_controle`, `nb_maintenance`.

### Création d'une notice

`POST /api/{jeux,livres,films,disques}` crée la notice **et** ses exemplaires
dans une même transaction. Champs acceptés en plus des champs de notice :

| Champ | Description |
|---|---|
| `nb_exemplaires` | Nombre de copies (défaut 1, 0 = notice seule, max 100) |
| `codes_barres` | Liste (ou chaîne séparée par `;` / retours à la ligne) de codes-barres ; les manquants sont générés |
| `etat`, `emplacement_id`, `prix_achat` (ou `valeur_achat`), `date_acquisition`, `provenance_id` | Valeurs par défaut des exemplaires |
| `exemplaires` | Alternative : liste détaillée `[{ code_barre, etat, emplacement_id, prix_achat, date_acquisition, provenance_id, notes }]` |
| `forcer_doublon` | Créer malgré une notice existante portant le même identifiant |

Si une notice porte déjà le même EAN / ISBN (jeux et disques : dans la
structure courante ; livres et films : globalement), la création répond
**409** `{ code: 'NOTICE_EXISTANTE', article: { id, titre, nb_exemplaires, nb_disponibles… } }`.
L'interface propose alors d'ajouter les exemplaires à la notice existante via
`POST /api/stock/:type/articles/:articleId/entree`.

Les imports (CSV jeux : colonne `Quantité` / `Nb exemplaires` ; notices
livres : un exemplaire par nouvelle notice et par ligne de lot BDP) créent
également les exemplaires.

### Codes-barres internes générés

Un exemplaire créé sans code-barres (création de notice, entrée en stock,
import) reçoit un code interne généré par
`exemplaireService.genererCodeExemplaire` : préfixe du module sur trois
lettres (`JEU`, `LIV`, `FIL`, `DIS`), identifiant de la notice sur six
chiffres, numéro d'exemplaire sur deux chiffres. Exemple : `JEU00012301` pour
le premier exemplaire de la notice jeu n° 123. L'unicité est vérifiée dans la
table des exemplaires et dans celle des notices (codes hérités) ; en cas de
collision le numéro est incrémenté. Le code peut être remplacé ensuite par
une étiquette imprimée depuis la fiche exemplaire.

Un EAN vide est enregistré à `NULL` (jamais `''`), ce qui permet l'index
unique `(structure_id, ean)` ; une violation de cet index répond **409**
`NOTICE_EXISTANTE` comme la détection applicative.

### Circulation

- `POST /api/emprunts` accepte `exemplaire_id` ou `code_barre_exemplaire` ;
  sinon le premier exemplaire disponible est verrouillé (`FOR UPDATE`). L'emprunt
  renseigne `exemplaire_{jeu,livre,film,disque}_id`.
- Le retour, le contrôle (`en_controle`), la mise en rayon, les réservations
  (`reserve`) et leur expiration font évoluer le statut de l'exemplaire ; la
  notice suit.
- `GET /api/barcodes/scan/:code` résout d'abord un **code-barres
  d'exemplaire**, puis un code-barres de notice hérité, puis un EAN / ISBN. La
  réponse contient `exemplaire` et `disponibilite` ; `statut` reflète
  l'exemplaire scanné.
- `GET /api/exemplaires/search-by-ean/:code` : notice locale pour un code
  (utilisé avant toute recherche externe).

### Règles de modification d'un exemplaire

`PATCH /api/exemplaires/:type/:id` (fiche exemplaire, page stock) :

- `emprunte` et `reserve` ne se saisissent jamais à la main : ils sont posés
  par la circulation (prêts, réservations, scanner). La demande répond 400.
- Un exemplaire `emprunte` ou `reserve` ne peut passer qu'à `perdu` ; tout
  autre changement attend le retour ou l'annulation de la réservation.
- `en_controle`, `maintenance`, `disponible`, `perdu`, `archive` sont libres.
  Le formulaire d'administration affiche `emprunte`, `reserve` et `sorti`
  grisés à titre d'information.
- Un exemplaire d'une autre structure que celle sélectionnée (`X-Structure-Id`)
  répond 403, sauf pour un administrateur.
- Le désherbage refuse les exemplaires `emprunte` ou `reserve` ; la sortie et
  la réintégration sont exécutées dans une transaction avec le lot.

### Migration de rattrapage

`database/migrations/20261231_syncNoticesExemplaires.js` : ajoute
`en_controle` aux ENUM, crée l'exemplaire n°1 des notices qui n'en ont aucun,
rattache les emprunts en cours à un exemplaire, réserve un exemplaire par
réservation prête, recalcule tous les statuts de notice et ajoute un index
unique `(structure_id, ean)` sur les jeux et les disques s'il n'y a pas de
doublon (sinon un avertissement liste les EAN à dédoublonner).

## Types de mouvement

| Type | Déclencheur |
|---|---|
| `entree` | Création d'un exemplaire (fiche notice, entrée en stock multiple, import) |
| `sortie` | Désherbage validé, retour d'un lot BDP, passage manuel en `sorti`/`archive` |
| `reintegration` | Annulation d'une sortie de désherbage, retour d'un statut hors stock vers en stock |
| `perte` / `retrouve` | Passage en `perdu` (manuel ou clôture d'inventaire) / sortie de `perdu` |
| `maintenance` / `retour_maintenance` | Entrée / sortie du statut `maintenance` |
| `changement_etat` | Modification de l'état physique (y compris état constaté à l'inventaire) |
| `deplacement` | Changement d'emplacement |
| `correction` | Autre modification ou mouvement manuel |
| `suppression` | Suppression de la fiche exemplaire (le mouvement conserve le code-barre) |

Le type est déduit automatiquement de l'avant / après par
`stockService.deduireTypeMouvement` : le statut prime, puis l'emplacement,
puis l'état.

### Points d'entrée tracés

- `exemplaireController` : création, modification (si statut/état/emplacement
  changent), suppression.
- `desherbageController.validerLot` / `reintegrerArticle` : sortie et
  réintégration, référence `lot_sortie`.
- `inventaireService` : changement d'état constaté, pertes à la clôture,
  référence `inventaire_session`.
- `lotBDPService.retourner` : sortie des exemplaires, référence `lot_bdp`.
- `stockService.modifierExemplaires` / `entrerEnStock` : actions de la page Stock.

Le helper `stockService.tracer()` ne lève jamais d'erreur : un échec
d'écriture dans le journal est logué mais ne bloque pas l'opération métier.

## API

Toutes les routes exigent un jeton (`verifyToken`) et appliquent le contexte
de structure (`structureContext`). Lecture : `isAgent()`. Écriture :
`isGestionnaire()`. Les routes par module vérifient l'accès au module via
`checkDynamicModuleAccess`. `:type` accepte `jeu|livre|film|disque` (ou le
pluriel / code module).

### `/api/stock`

| Méthode | Route | Description |
|---|---|---|
| GET | `/referentiels` | Types accessibles à l'utilisateur, statuts, états, types de mouvement |
| GET | `/statistiques` | Totaux et détail par module : répartition par statut / état, valeur du fonds, notices sans exemplaire, sans code-barre |
| GET | `/alertes?limite=20` | Exemplaires en maintenance et perdus, lots BDP en retard / à retourner sous 30 jours |
| GET | `/mouvements` | Journal paginé. Filtres : `type_article`, `type_mouvement` (liste séparée par virgules), `source`, `date_debut`, `date_fin`, `code_barre`, `article_id`, `exemplaire_id`, `utilisateur_id`, `page`, `limit` |
| POST | `/mouvements` | Mouvement manuel `{ type_article, exemplaire_id, type_mouvement?, motif, commentaire }` |
| GET | `/by-barcode/:codeBarre` | Exemplaire tous modules + historique |
| GET | `/:type/exemplaires` | Liste paginée. Filtres : `statut` (liste), `en_stock`, `hors_stock`, `etat`, `emplacement_id`, `article_id`, `provenance_id`, `search` (titre ou code-barre exact), `sans_code_barre`, `sans_emplacement`, `sort`, `order` |
| PATCH | `/:type/exemplaires` | Modification en masse `{ ids: [], statut?, etat?, emplacement_id?, notes?, motif? }` → `{ modifies, ignores: [{ id, raison }] }` |
| GET | `/:type/exemplaires/:id/historique` | Mouvements d'un exemplaire |
| POST | `/:type/articles/:articleId/entree` | Entrée en stock `{ quantite, etat, emplacement_id, prix_achat, date_acquisition, provenance_id, codes_barres: [], motif }` |
| GET | `/:type/notices-sans-exemplaire` | Notices sans exemplaire (`search`, `page`, `limit`) |

Règles de la modification en masse : le statut `emprunte` n'est pas
assignable (géré par les emprunts) ; un exemplaire emprunté ne change pas
de statut, sauf vers `perdu`.

### `/api/inventaires`

| Méthode | Route | Description |
|---|---|---|
| GET | `/` | Sessions paginées (`statut`, `type_article`) |
| POST | `/` | Ouvre une session `{ type_article, emplacement_id?, libelle?, marquer_manquants_perdus?, notes? }`. Calcule `nb_attendus`. |
| GET | `/:id` | Détail, compteurs, manquants courants, 20 derniers scans |
| GET | `/:id/scans?resultat=` | Scans paginés (`trouve`, `inattendu`, `inconnu`, `doublon`) |
| GET | `/:id/manquants` | Exemplaires attendus non scannés |
| POST | `/:id/scan` | `{ code_barre, etat_constate?, commentaire? }` → `{ resultat, scan, exemplaire, article, message }` |
| DELETE | `/:id/scans/:scanId` | Annule un scan et corrige les compteurs |
| POST | `/:id/cloturer` | `{ marquer_manquants_perdus?, notes? }` : fige `nb_manquants`, passe éventuellement les manquants en `perdu` |
| POST | `/:id/annuler` | Annule la session (scans conservés, aucune modification de stock) |

Périmètre attendu : exemplaires de statut `disponible` ou `reserve`, de
l'emplacement choisi (le cas échéant) et de la structure courante. Un
exemplaire scanné mais emprunté, en maintenance, perdu, sorti ou rangé à un
autre emplacement est signalé **inattendu**. Un code sans correspondance est
**inconnu**. Un code déjà scanné est un **doublon** (non compté).

### `/api/lots-bdp` (module bibliothèque)

| Méthode | Route | Description |
|---|---|---|
| GET | `/` | Lots paginés (`status` : `enCours`, `retard`, `retourne` ; `search`) |
| GET | `/stats` | Compteurs, lots en retard, lots à retourner sous 30 jours |
| POST | `/` | Création manuelle `{ numero_lot, date_reception, date_retour_prevue, notes }` |
| GET / PUT | `/:id` | Détail (répartition des exemplaires par statut) / mise à jour |
| GET | `/:id/exemplaires` | Exemplaires du lot (`statut`, pagination) |
| POST | `/:id/exemplaires` | Rattache des exemplaires existants `{ exemplaire_ids: [] }` |
| DELETE | `/:id/exemplaires/:exemplaireId` | Détache un exemplaire |
| POST | `/:id/retour` | Retour à la BDP : exemplaires non empruntés → `sorti` + mouvement. `409` avec la liste des empruntés, `{ forcer: true }` pour retourner quand même |

L'ancienne route `POST /api/import/livres/lots/:lotId/retour` délègue au
même service (elle écrivait auparavant un statut `retourne_bdp` absent de
l'ENUM).

## Interface d'administration

| Page | Rôle minimum (menu) | Contenu |
|---|---|---|
| `stock.html` | bénévole | KPI, exemplaires filtrables par module avec sélection et actions en masse, édition unitaire, historique, journal des mouvements, alertes, notices sans exemplaire, statistiques par module, entrée en stock, recherche rapide par code-barre |
| `inventaire.html` | bénévole | Liste des sessions, création, écran de scan (douchette, saisie ou caméra via html5-qrcode), compteurs temps réel, listes manquants / inattendus / inconnus, clôture et annulation |
| `lots-bdp.html` | gestionnaire, module bibliothèque | Suivi des lots, création / édition, détail des exemplaires, rattachement par codes-barres, retour à la BDP |

Les trois pages partagent `js/stock-common.js` (libellés, badges, pagination,
chargement des emplacements) et les clients `stockAPI`, `inventairesAPI`,
`lotsBDPAPI` de `js/api-admin.js`. Les pages sont visibles des bénévoles pour
la consultation et le scan ; les écritures sont refusées côté API en dessous
du rôle gestionnaire.

## Base de données

Migration `database/migrations/20261230_addGestionStock.js` (idempotente) :

- `mouvements_stock` : journal, `created_at` seul, index sur
  (type_article, article_id), (type_article, exemplaire_id), type_mouvement,
  created_at, structure_id, (reference_type, reference_id).
- `inventaires_sessions` : numéro `INV-YYYYMMDD-XXX` unique, compteurs,
  statut `en_cours | cloture | annule`.
- `inventaires_scans` : scans d'une session (`ON DELETE CASCADE`).

```bash
npm run migrate
```

## Tests

```bash
npm test -- stockService
npm test -- exemplaireService
npm test -- inventaireService
npm test -- lotBDPService
```

Les tests unitaires mockent `backend/models` ; ils couvrent la déduction des
types de mouvement, les modifications en masse, l'entrée en stock, le cycle
de scan (trouvé / inattendu / inconnu / doublon), la clôture d'inventaire et
le retour de lot BDP.
