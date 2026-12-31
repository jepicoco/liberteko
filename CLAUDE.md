# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Liberteko is a multi-collection library management system for French associations, supporting board games (Jeux), books (Livres), films, and records (Disques). Built with Node.js/Express backend and vanilla JavaScript frontend. Features include loan management, membership fees, FEC-compliant accounting exports, automated communications, and AI-powered natural language search.

## Commands

```bash
# Installation (first time setup)
npm run install:first    # Complete installation: env check, DB test, migrations, seeds, admin creation
node scripts/install.js --check  # Verify installation without making changes

# Development
npm run dev              # Start with nodemon (auto-reload)
npm start                # Production start

# Tests
npm test                           # Run all Jest tests
npm test -- pdfService             # Run specific test file by name
npm test -- --testPathPattern=auth # Run tests matching pattern
npm test -- --coverage             # Generate coverage report
npm test -- --watch                # Watch mode for development

# Code quality
npm run lint             # ESLint (backend, database, scripts, tests, frontend)
npm run lint:fix         # ESLint with auto-fix
npm run format           # Prettier
npm run format:check     # Prettier check only
# Husky pre-commit hook runs lint-staged (eslint --fix on staged .js files)

# Database Setup (run in order for fresh install)
npm run migrate          # Run pending migrations
npm run seed             # Base seeds (Sequelize CLI)
npm run init-parametrage # Initialize system parameters
npm run setup-complete-communications  # Email/SMS templates + event triggers

# Migration Runner Commands
npm run db:migrate          # Run pending migrations (same as npm run migrate)
npm run db:migrate:status   # Show migration status
npm run db:migrate:down     # Rollback last migration
npm run db:migrate:reset    # Rollback all migrations
npm run db:migrate:mark-all # Mark all migrations as executed (for existing DBs)
npm run db:check-schema     # Verify DB schema matches expected tables/columns
npm run migrate-fk          # Add missing foreign keys

# Collection Module Setup
npm run setup-jeux-normalization  # Games normalization tables
npm run setup-livres              # Books module
npm run setup-films               # Films module
npm run setup-disques             # Records module

# Accounting
npm run migrate-comptabilite      # Advanced accounting tables

# LLM/AI Features
npm run migrate-llm           # LLM configuration tables
npm run migrate-thematiques   # Unified thematiques tables

# User Refactoring (Adherent → Utilisateur)
npm run migrate-utilisateurs  # Rename adherents to utilisateurs

# Feature Setup
npm run setup-nouveautes      # Article novelty/new arrivals feature
npm run setup-themes          # Site theme customization

# Additional Migrations (run as needed)
npm run migrate-ip-autorisees     # Maintenance mode IP whitelist
npm run migrate-modules-actifs    # Module activation system
npm run migrate-horaires-vacances # Opening hours and school holidays

# Utility Scripts
npm run generate-data         # Generate mass test data
npm run seed-all              # Run all seed scripts
npm run seed-themes           # Seed default themes only
npm run job-email-reminders   # Manual email reminder job
npm run check-triggers        # Diagnostic: check event triggers status
```

## Architecture

### Backend (backend/)

**Entry Point**: `server.js` - Express app with security middleware (helmet, rate limiting, CSP in production), secret validation at startup, and route mounting.

**Core Layers**:
- `models/` - 100+ Sequelize models with associations in `index.js`. Collections use normalized reference tables (genres, authors, publishers) with many-to-many junction tables.
- `controllers/` - Business logic
- `routes/` - API definitions
- `services/`:
  - `emailService.js` - SMTP with AES-256 credential encryption
  - `eventTriggerService.js` - Automated notifications on events
  - `comptabiliteService.js` - Accounting entries generation
  - `exportComptableService.js` - Multi-format accounting exports (FEC, Sage, EBP, etc.)
  - `pdfService.js` - PDF receipt/card generation
  - `factureService.js` - Invoice generation
  - `codeBarreService.js` - Barcode generation (EAN-13)
  - `llmService.js` - LLM API integration for AI features
  - `thematiqueService.js` / `rechercheNaturelleService.js` - Natural language search
  - `enrichissementService.js` - Article metadata enrichment queue
  - `bggService.js` - BoardGameGeek API integration
  - `eanLookupService.js` - EAN barcode lookup (UPCitemdb, BNF, OpenLibrary, TMDB, etc.)
  - `joursFeriesService.js` / `vacancesScolairesService.js` - French holidays and school breaks
  - `familleService.js` - Family relationship management
  - `limiteEmpruntService.js` - Loan limits enforcement
  - `caisseService.js` - Cash register operations
  - `themeService.js` - Site theme CSS variable management
  - `migrationService.js` - Database migration status and execution via API
  - `frequentationService.js` - Visitor counting questionnaires and statistics
  - `exemplaireService.js` - Notice ↔ exemplaire bridge: derived notice status (`syncStatutNotice`, triggered by hooks in `models/hooks/exemplaireNoticeSync.js`), availability counters, initial exemplaire creation, EAN/ISBN duplicate detection, exemplaire locking for loans/returns/reservations, barcode resolution
  - `stockService.js` - Cross-module stock view: exemplaire listing, statistics, alerts, bulk updates, stock entries, movement journal (`tracer()` used by other controllers)
  - `inventaireService.js` - Physical inventory sessions (barcode scan reconciliation, closing with lost marking)
  - `lotBDPService.js` - BDP loan lots (CRUD, exemplaire attachment, return to BDP with stock exit)
- `middleware/`:
  - `auth.js` - JWT verification (`verifyToken`)
  - `checkRole.js` - Role-based access control
  - `usagerAuth.js` - Member portal authentication
  - `maintenance.js` - Maintenance mode with IP whitelist
  - `rateLimiter.js` - Rate limiting configurations
  - `validate.js` - Request validation middleware
  - `requestLogger.js` - HTTP request logging
  - `structureContext.js` - Injects current structure into request (multi-structure)
  - `groupeFrontendContext.js` - Resolves portal group from domain/slug
  - `portalResolver.js` - Resolves public portal settings from request
- `utils/` - `logger.js` (Winston with daily rotation, silent in tests), `auditLogger.js` (structured audit events), `httpError.js` (`sendError`, `safeErrorMessage`, `createHttpError`: never leak technical messages in production), `transaction.js` (`withTransaction`), `relationsSync.js` (`syncManyToMany` for junction tables), `referentielCrud.js` (`createReferentielCrud` factory for reference tables), `pagination.js` (`clampLimit`, `parsePagination`, `buildPaginationMeta`)
- `constants/` - `roles.js` (ROLE_HIERARCHY, ROLES), `modules.js` (ARTICLE_TYPES registry, `resolveArticleType`), `statuts.js` (exemplaire statuses/states, MOUVEMENT_TYPES, inventory statuses)

### Route Structure

1. **Direct routes** in server.js: `/api/auth`, `/api/utilisateurs` (alias: `/api/adherents`), `/api/jeux`, `/api/livres`, `/api/films`, `/api/disques`, `/api/emprunts`, `/api/cotisations`, `/api/tarifs-cotisation`, `/api/barcodes`, `/api/stats`

2. **Parametres routes** under `/api/parametres` (routes/parametres.js): structure, modes-paiement, codes-reduction, tarifs, configurations-email, templates-messages, llm

3. **Member portal**: `/api/usager/auth`, `/api/usager/emprunts`, `/api/prolongations`

4. **Accounting**: `/api/export-comptable/fec`, `/api/export-comptable/statistiques/:exercice`

5. **Infrastructure**: `/api/sites`, `/api/comptes-bancaires`, `/api/calendrier`, `/api/referentiels`, `/api/archives`, `/api/import`, `/api/maintenance`, `/api/public`

6. **AI Features**: `/api/thematiques`, `/api/enrichissement`

7. **Family Management**: `/api/familles` - Family groupings and relationships

8. **Communications logs**: `/api/email-logs`, `/api/sms-logs`, `/api/configurations-sms`, `/api/event-triggers`

9. **Barcode batch printing**: `/api/codes-barres-reserves`

10. **EAN Lookup**: `/api/lookup` (external APIs for barcode data: UPCitemdb, BNF, OpenLibrary, TMDB, MusicBrainz)

11. **System**: `/api/system/version` (public), `/api/system/migrations` (admin) - Version info and migration management

12. **Frequentation**: `/api/frequentation/questionnaires`, `/api/frequentation/enregistrements`, `/api/frequentation/config` - Visitor counting and tablet PWA configuration

13. **Reservations**: `/api/reservations` - Article reservation queue management

14. **Stock management** (V0.9, see `docs/STOCK.md`). Notice/exemplaire model (V0.9.1): a notice (EAN/ISBN + shared data) has N exemplaires (barcode, state, status); notice `statut` is DERIVED from its exemplaires and must never be written directly. Creating a notice also creates its exemplaires (`nb_exemplaires`, `codes_barres`…); a duplicate EAN/ISBN returns 409 `NOTICE_EXISTANTE`. Loans/returns/reservations/scanner operate on exemplaires (`exemplaire_*_id` on `emprunts`).
    - `/api/stock` - Cross-module exemplaire listing, statistics, alerts, bulk updates, stock entries, movement journal, barcode lookup
    - `/api/inventaires` - Physical inventory sessions (scan reconciliation)
    - `/api/lots-bdp` - BDP loan lots (bibliotheque module)

15. **Multi-Structure** (V0.9):
    - `/api/organisations` - Organisation CRUD
    - `/api/structures` - Structure CRUD with user access management
    - `/api/groupes-frontend` - Portal groupings
    - `/api/parametres/structure-connecteurs` - Email/SMS connector overrides per structure

### Frontend (frontend/)

- `admin/` - Bootstrap 5 admin interface
  - `js/admin-template.js` - Navbar/sidebar generator with `initTemplate(section)` function
  - `js/api-admin.js` - API client with JWT handling
- `vendor/` - Local copies of external libraries (NO CDN usage)
  - `bootstrap/` - Bootstrap CSS and JS
  - `bootstrap-icons/` - Bootstrap Icons font
  - `sweetalert2/` - SweetAlert2 (modals, toasts, confirmations)
  - `sortablejs/` - Drag & drop sorting
  - `quill/` - Rich text editor
  - `html5-qrcode/` - QR code scanner
- `themes/` - Public site themes (default, pixel-geek, ocean-blue, forest-green, etc.)
  - Each theme contains: `index.html`, `catalogue.html`, `fiche.html`, `infos.html`, `plan.html`, `aide.html`
  - Theme selection stored in `ParametresFront.theme_code`
  - `manifest.json` defines theme metadata
  - `usager/` subfolder for member portal pages
- `usager/` - Fallback member self-service portal (when no theme selected)
- `tablet/` - Visitor counting PWA for tablets
  - `index.html` - Main counting interface
  - `setup.html` - Tablet configuration (QR code scan or manual)
  - `js/app.js` - PWA logic with offline support
  - `service-worker.js` - Offline caching and sync
  - `css/default.css`, `theme-dark.css` - Light/dark themes

### Database

MySQL with Sequelize ORM. Key model groups:
- **Users**: `Utilisateur` (formerly Adherent), `UtilisateurArchive`, `Cotisation`, `Emprunt`, `Prolongation`
- **Collections**: `Jeu`, `Livre`, `Film`, `Disque` (each with normalized reference tables and many-to-many junction tables)
- **Communications**: `TemplateMessage`, `EventTrigger`, `EmailLog`, `SmsLog`, `ConfigurationEmail`, `ConfigurationSMS`
- **Accounting**: `CompteurPiece`, `EcritureComptable`, `SectionAnalytique`, `TauxTVA`, `RepartitionAnalytique`
- **AI/Thematiques**: `ConfigurationLLM`, `Thematique`, `ThematiqueAlias`, `ArticleThematique`, `EnrichissementQueue`
- **Infrastructure**: `Site`, `CompteBancaire`, `HoraireOuverture`, `FermetureExceptionnelle`, `ModuleActif`, `IpAutorisee`
- **Barcode Batches**: `ParametresCodesBarres`, `LotCodesBarres`, `CodeBarreUtilisateur`, `CodeBarreJeu`, `CodeBarreLivre`, `CodeBarreFilm`, `CodeBarreDisque`
- **External APIs**: `ConfigurationAPI` (EAN lookup providers with encrypted credentials)
- **Themes**: `ThemeSite` (CSS variable customization for site theming)
- **Family**: `Famille`, `RelationFamiliale` - Family groupings for shared memberships
- **Invoicing**: `Facture`, `LigneFacture` - Invoice generation
- **Loan Limits**: `LimiteEmprunt` - Configurable loan limits per user type/status
- **Frequentation**: `QuestionnaireFrequentation`, `EnregistrementFrequentation`, `CommuneFavorite`, `ApiKey`, `ApiKeyQuestionnaire` - Visitor counting system with tablet PWA
- **Reservations**: `Reservation` - Article reservation queue system
- **Stock**: `MouvementStock` (movement journal, all modules), `InventaireSession`, `InventaireScan` (physical inventory), `LotBDP` (BDP loan lots)
- **Multi-Structure** (V0.9):
  - `Organisation` - Parent entity (e.g., "Foyer Culturel")
  - `Structure` - Operational unit (e.g., "Bibliothèque", "Ludothèque") with its own collections, memberships, and staff
  - `GroupeFrontend` - Portal grouping for shared public websites
  - `GroupeFrontendStructure` - Junction table for portal-structure associations
  - `UtilisateurStructure` - User access per structure with role override
  - `ParametresFrontStructure` - Frontend settings per structure
  - `StructureConnecteurCategorie`, `StructureConnecteurEvenement` - Email/SMS connector overrides per category/event

**Terminology Note**: The codebase uses "utilisateur" internally for the user model. The API route `/api/adherents` is maintained as an alias for `/api/utilisateurs` for backward compatibility. Frontend labels use "usager" (member) for the public-facing portal.

### Authentication

- JWT tokens (24h expiry) via `Authorization: Bearer <token>`; every token carries a `scope` claim (`staff` or `usager`)
- Admin auth: `/api/auth` (token stored as `authToken` in the admin frontend). `verifyToken` rejects usager-scoped tokens, non-staff roles and inactive accounts
- Member auth: `/api/usager/auth` (token stored as `usager_token`, scope `usager`)
- Roles (`constants/roles.js`, `ROLE_HIERARCHY`): usager < benevole < agent < gestionnaire < comptable < administrateur. Route guards use `isBenevole()`, `isAgent()`, `isGestionnaire()`, `isComptable()`, `isAdmin()` or `checkRole([...])`
- Staff may only grant a role at or below their own level; only an administrateur grants `administrateur` (changes are audit-logged)

## Key Patterns

### Adding a New Model

1. Create `backend/models/NewModel.js`
2. Register and define associations in `backend/models/index.js`
3. Create migration in `database/migrations/`

### Adding a New Route

1. Create controller in `backend/controllers/`
2. Create route file in `backend/routes/`
3. Mount in `server.js` with appropriate middleware: `app.use('/api/route', verifyToken, checkRole(['administrateur']), routeFile)`

### Event Triggers

Automated notifications via `eventTriggerService.trigger('EVENT_CODE', data)`:
- `UTILISATEUR_CREATION`, `EMPRUNT_CONFIRMATION`, `EMPRUNT_RAPPEL_AVANT`, `EMPRUNT_RAPPEL_ECHEANCE`, `EMPRUNT_RELANCE_RETARD`, `COTISATION_CONFIRMATION`, `COTISATION_RAPPEL`

### Accounting (FEC Export)

```javascript
const comptabiliteService = require('./services/comptabiliteService');
await comptabiliteService.genererEcrituresCotisation(cotisation);
// Generates balanced debit/credit entries for FEC export
```

### Logging

```javascript
const logger = require('./utils/logger');
const auditLogger = require('./utils/auditLogger');

logger.info('Message', { context: 'value' });
auditLogger.login({ userId, email, ip, userAgent, success: true });
```

Logs stored in `logs/` with daily rotation (14 days app, 30 days errors).

## Environment Variables

```
# Database
DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, DB_PORT

# Server
PORT                  # Default: 3000
NODE_ENV              # development | production
APP_URL               # Full URL (used for CORS in production)
APP_NAME              # Application name

# Security (Min 32 chars each, validated at startup)
JWT_SECRET            # JWT signing key
EMAIL_ENCRYPTION_KEY  # AES-256-CBC for SMTP credentials

# Rate Limiting
DISABLE_RATE_LIMIT    # Set to 'true' to disable (dev only)

# Structure Info (for email/SMS templates)
STRUCTURE_NOM, STRUCTURE_ADRESSE, STRUCTURE_EMAIL, STRUCTURE_TELEPHONE
```

Generate secure secrets: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## Security Features

- Secret validation at startup (rejects weak/short values)
- CSP enabled in production
- Rate limiting: 5 login attempts/15min, 3 password resets/hour, 500 API calls/15min (disabled when `NODE_ENV=test` or `DISABLE_RATE_LIMIT=true`)
- Maintenance mode with IP whitelist

## Collection Module Pattern

Each collection (Jeu, Livre, Film, Disque) follows the same normalization pattern:
- **Main table**: `jeux`, `livres`, `films`, `disques`
- **Reference tables**: genres, authors/artists, publishers/studios, formats, locations
- **Junction tables**: `jeu_categories`, `livre_auteurs`, `film_acteurs`, etc.
- **Association naming**: uses `*Ref` suffix (e.g., `genresRef`, `auteursRef`) to avoid naming conflicts

When adding a new collection module:
1. Create reference table models (Genre*, Format*, Emplacement*)
2. Create junction table models for many-to-many relationships
3. Define all associations in `models/index.js`
4. Create migration in `database/migrations/add[Module]Normalization.js`

### Adding a New Admin Page

All admin pages follow a consistent template structure:

```html
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Page Title - Liberteko Admin</title>
  <link rel="icon" href="/public/logo_ludo_transparent_100x100.png" type="image/x-icon" />
  <link href="/vendor/bootstrap/bootstrap.min.css" rel="stylesheet">
  <link rel="stylesheet" href="/vendor/bootstrap-icons/bootstrap-icons.min.css">
  <!-- Optional: SweetAlert2 for toasts/confirmations -->
  <script src="/vendor/sweetalert2/sweetalert2.all.min.js"></script>
  <style>
    /* Page-specific styles */
  </style>
</head>
<body>
  <!-- Navigation (generated by JS) -->
  <nav id="admin-navbar"></nav>

  <div class="container-fluid mt-4">
    <div class="row">
      <!-- Sidebar (generated by JS) -->
      <div id="admin-sidebar" class="col-md-2 bg-light"></div>

      <!-- Main Content -->
      <div class="col-md-10">
        <div class="d-flex justify-content-between align-items-center mb-4">
          <div>
            <h1 class="h3 mb-0"><i class="bi bi-icon-name me-2"></i>Page Title</h1>
            <nav aria-label="breadcrumb">
              <ol class="breadcrumb mb-0">
                <li class="breadcrumb-item"><a href="parametres.html">Parametres</a></li>
                <li class="breadcrumb-item"><a href="parametres.html#section">Section</a></li>
                <li class="breadcrumb-item active">Current Page</li>
              </ol>
            </nav>
          </div>
          <button class="btn btn-primary" onclick="action()">
            <i class="bi bi-plus-lg"></i> Action
          </button>
        </div>

        <!-- Page content here -->
      </div>
    </div>
  </div>

  <!-- Scripts (order matters) -->
  <script src="/vendor/bootstrap/bootstrap.bundle.min.js"></script>
  <script src="/vendor/sweetalert2/sweetalert2.all.min.js"></script>
  <script src="js/api-admin.js"></script>
  <script src="js/auth-admin.js"></script>
  <script src="js/admin-navigation.js"></script>
  <script src="js/admin-template.js"></script>
  <script src="js/page-specific.js"></script>
</body>
</html>
```

**JavaScript initialization pattern**:
```javascript
document.addEventListener('DOMContentLoaded', async () => {
  // Initialize admin template (navbar + sidebar)
  if (typeof initTemplate === 'function') {
    await initTemplate('parametres'); // or 'catalogue', 'collections', etc.
  }

  // Load page data
  await loadData();
});
```

### Vendor Libraries Policy

**IMPORTANT**: Never use CDN links for external JavaScript libraries. All external libraries must be downloaded to `frontend/vendor/`.

To add a new library:
1. Create folder: `frontend/vendor/library-name/`
2. Download minified JS/CSS files using curl or manually
3. Reference with absolute path: `/vendor/library-name/file.min.js`

Example:
```bash
# Download a library
mkdir -p frontend/vendor/newlib
curl -L -o frontend/vendor/newlib/newlib.min.js "https://cdn.jsdelivr.net/npm/newlib@version/dist/newlib.min.js"
```

Current vendor libraries:
- `bootstrap/` - Bootstrap 5.x CSS + JS bundle
- `bootstrap-icons/` - Icon font + CSS
- `sweetalert2/` - Modal dialogs and toast notifications
- `sortablejs/` - Drag & drop list sorting
- `quill/` - Rich text WYSIWYG editor
- `html5-qrcode/` - Camera-based QR/barcode scanner
- `tom-select/` - Searchable select inputs
- `chartjs/` - Charts (statistics pages)
- `flatpickr/` - Date picker
- `quagga2/` - Camera barcode scanner (EAN)
- `leader-line/` - Connector lines (plan editor)
- `jsbarcode/` - Barcode rendering (scanner configuration sheets)

**Note**: All libraries are vendored. No admin page loads a CDN script anymore (checked by the code quality audit).

## Multi-Structure Architecture (V0.9)

The application supports multiple operational structures under a parent organisation:

```
Organisation (e.g., "Foyer Culturel de Sciez")
├── Structure: Bibliothèque
│   ├── Sites (locations)
│   ├── Collections (jeux, livres, films, disques)
│   ├── Cotisations (membership fees)
│   ├── Staff (with structure-specific roles)
│   └── Email/SMS connectors
├── Structure: Ludothèque
│   ├── Sites
│   ├── Collections
│   └── ...
└── GroupeFrontend (shared portal)
    └── Links to one or more structures
```

**Key concepts**:
- Each `Structure` has its own collections, memberships, and staff access
- `UtilisateurStructure` grants users access to specific structures with optional role override
- `GroupeFrontend` allows multiple structures to share a single public portal
- `StructureConnecteurCategorie/Evenement` override email/SMS settings per structure
- Articles (jeux, livres, etc.) have a `structure_id` foreign key
- Filtering by structure is applied via `structureContext` middleware

## Test Structure

Tests are located in `tests/unit/` with the following organization:
- `tests/unit/controllers/` - Controller unit tests
- `tests/unit/services/` - Service unit tests
- `tests/unit/middleware/` - Middleware unit tests
- `tests/unit/utils/` - Utility unit tests (httpError, transaction, relationsSync, referentielCrud, pagination)
- `tests/unit/constants/` - Constants consistency tests

Jest configuration in `jest.config.js`:
- Test timeout: 10 seconds
- Mocks are automatically cleared/reset between tests
- Coverage excludes `server.js` and `models/index.js`

## Migration System

The project uses a custom migration runner (`database/migrate.js`) that tracks executed migrations in a `migrations` table. Migrations are JavaScript files in `database/migrations/` that export `up()` and optionally `down()` functions.

**Migration file pattern**:
```javascript
const { sequelize } = require('../../backend/models');

async function up() {
  const queryInterface = sequelize.getQueryInterface();
  // Check if table/column exists before creating
  const tables = await queryInterface.showAllTables();
  if (!tables.includes('new_table')) {
    await queryInterface.createTable('new_table', { /* columns */ });
  }
}

async function down() {
  // Rollback logic
}

module.exports = { up, down };
```

Migrations should be idempotent (check before creating) to allow re-running safely.

**Migration naming**: Use date prefix `YYYYMMDD_` for migrations with dependencies to ensure correct execution order (alphabetical sort). Example: `20241218_addStructures.js` runs before `20241220_add_parametres_portail.js`.

**Admin UI**: Migrations can also be managed via the admin interface at `Paramètres > Migrations`. The page shows:
- All migrations with their status (executed/pending)
- Batch numbers and execution dates
- Button to run pending migrations

**API Endpoints**:
- `GET /api/system/migrations` - Full migration status (admin only)
- `GET /api/system/migrations/pending` - Pending count for badge display
- `POST /api/system/migrations/run` - Execute pending migrations

## Version System

The application version is tracked in `version.json` at the project root:
```json
{
  "version": "0.9.0",
  "buildDate": "2026-12-30"
}
```

**API Endpoint**: `GET /api/system/version`
- Public: Returns `{ version, buildDate }`
- Admin: Also includes `pendingMigrations` count

**Frontend Display**: Version is shown in the admin footer via `admin-template.js`. The `window.APP_VERSION` global is set on page load.

## Installation Script

The `scripts/install.js` script automates first-time setup:

1. **Environment check**: Creates `.env` from `.env.example` with secure generated secrets
2. **Database test**: Verifies MySQL connection and database existence
3. **Migrations**: Runs all pending database migrations
4. **System seeds**: Initializes templates, event triggers, and themes
5. **Admin creation**: Creates default admin account if none exists

```bash
npm run install:first        # Full installation
node scripts/install.js --check  # Verification only (no changes)
```

The script generates secure 64-character hex secrets for `JWT_SECRET` and `EMAIL_ENCRYPTION_KEY` automatically.

## Default Admin

After initialization: `admin@liberteko.local` / `admin123`
