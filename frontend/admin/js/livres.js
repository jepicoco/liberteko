/**
 * livres.html — logique de page (extraite du script inline)
 * Dépend de : utils.js, api-admin.js, admin-template.js (chargés avant ce fichier)
 */

let livres = [];
let searchTimeout = null;
let modalInstance = null;
let viewModalInstance = null;
let deleteModalInstance = null;
let titleSearchModalInstance = null;
let livreToDelete = null;
let pagination = null;

// Exemplaires
let exemplaireModalInstance = null;
let currentArticleIdForExemplaires = null;
let exemplairesLoaded = false;

// Tom-Select instances
let tsGenres, tsThemes, tsLangues, tsEditeurs, tsCollection;

// Référentiels cache
const refCache = {
  genres: [],
  themes: [],
  langues: [],
  auteurs: [],
  editeurs: [],
  formats: [],
  collections: [],
  emplacements: [],
  rolesContributeurs: []
};

// Compteur pour les IDs uniques des lignes contributeurs
let contributeurRowId = 0;

// Donnees de recherche par titre en attente de selection
let pendingTitleSearchResults = [];
let pendingTitleSearchProvider = null;

// Load livres
async function loadLivres(page = null, limit = null) {
  try {
    const statut = document.getElementById('statutFilter').value;
    const genreId = document.getElementById('genreFilter').value;
    const formatId = document.getElementById('formatFilter').value;
    const search = document.getElementById('searchInput').value;

    const params = {};
    if (statut) params.statut = statut;
    if (genreId) params.genre_id = genreId;
    if (formatId) params.format_id = formatId;
    if (search) params.search = search;

    // Pagination params
    if (pagination) {
      params.page = page || pagination.getPage();
      params.limit = limit || pagination.getLimit();
    }

    const data = await livresAPI.getAll(params);
    livres = data.livres || [];

    // Mettre a jour la pagination si disponible
    if (pagination && data.pagination) {
      pagination.update(data.pagination);
    }

    renderLivres(livres);
  } catch (error) {
    console.error('Error loading livres:', error);
    document.getElementById('livresList').innerHTML = `
      <div class="alert alert-danger">
        Erreur lors du chargement des livres: ${error.message}
      </div>
    `;
  }
}

// Load référentiels
async function loadReferentiels() {
  try {
    const [genres, themes, langues, auteurs, editeurs, formats, collections, emplacements, roles] = await Promise.all([
      livresAPI.getGenres(),
      referentielsAPI.getThemes(),
      referentielsAPI.getLangues(),
      referentielsAPI.getAuteurs(),
      referentielsAPI.getEditeurs(),
      livresAPI.getFormats(),
      livresAPI.getCollections(),
      livresAPI.getEmplacements(),
      livresAPI.getRolesContributeurs()
    ]);

    refCache.genres = genres.genres || genres || [];
    refCache.themes = themes.items || themes || [];
    refCache.langues = langues.items || langues || [];
    refCache.auteurs = auteurs.items || auteurs || [];
    refCache.editeurs = editeurs.items || editeurs || [];
    refCache.formats = formats.formats || formats || [];
    refCache.collections = collections.collections || collections || [];
    refCache.emplacements = emplacements.emplacements || emplacements || [];
    refCache.rolesContributeurs = roles.roles || roles || [];

    populateFilters();
    populateFormSelects();
  } catch (error) {
    console.error('Error loading référentiels:', error);
  }
}

function populateFilters() {
  const genreSelect = document.getElementById('genreFilter');
  genreSelect.innerHTML = '<option value="">Tous genres</option>';
  refCache.genres.forEach(g => {
    genreSelect.innerHTML += `<option value="${g.id}">${g.nom}</option>`;
  });

  const formatSelect = document.getElementById('formatFilter');
  formatSelect.innerHTML = '<option value="">Tous formats</option>';
  refCache.formats.forEach(f => {
    formatSelect.innerHTML += `<option value="${f.id}">${f.nom}</option>`;
  });
}

function populateFormSelects() {
  const formatSelect = document.getElementById('format_id');
  formatSelect.innerHTML = '<option value="">-- Sélectionner --</option>';
  refCache.formats.forEach(f => {
    formatSelect.innerHTML += `<option value="${f.id}">${f.nom}</option>`;
  });

  const emplacementSelect = document.getElementById('emplacement_id');
  emplacementSelect.innerHTML = '<option value="">-- Sélectionner --</option>';
  refCache.emplacements.forEach(e => {
    const codeText = e.code ? `[${e.code}] ` : '';
    emplacementSelect.innerHTML += `<option value="${e.id}" data-couleur="${e.couleur || '#6c757d'}" data-icone="${e.icone || 'geo-alt'}">${codeText}${e.libelle}</option>`;
  });
}

// Helper pour creer un nouveau referentiel via TomSelect
async function createReferentielLivre(type, input, callback) {
  try {
    let result;
    const nom = input.trim();

    if (type === 'genre') {
      result = await livresAPI.createGenre({ nom, actif: true });
      refCache.genres.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'theme') {
      result = await referentielsAPI.createTheme({ nom, actif: true });
      refCache.themes.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'langue') {
      result = await referentielsAPI.createLangue({ nom, actif: true });
      refCache.langues.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'editeur') {
      result = await livresAPI.createEditeur({ nom, actif: true });
      refCache.editeurs.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'collection') {
      result = await livresAPI.createCollection({ nom, actif: true });
      refCache.collections.push(result);
      callback({ value: result.id, text: result.nom });
    }

    showToast(`"${nom}" cree avec succes`, 'success');
  } catch (error) {
    console.error(`Erreur creation ${type}:`, error);
    showToast(`Erreur: ${error.message}`, 'error');
    callback();
  }
}

function initTomSelects() {
  tsGenres = new TomSelect('#select_genres', {
    plugins: ['remove_button'],
    options: refCache.genres.map(g => ({ value: g.id, text: g.nom })),
    create: (input, callback) => createReferentielLivre('genre', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsThemes = new TomSelect('#select_themes', {
    plugins: ['remove_button'],
    options: refCache.themes.map(t => ({ value: t.id, text: t.nom })),
    create: (input, callback) => createReferentielLivre('theme', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsLangues = new TomSelect('#select_langues', {
    plugins: ['remove_button'],
    options: refCache.langues.map(l => ({ value: l.id, text: l.nom })),
    create: (input, callback) => createReferentielLivre('langue', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsEditeurs = new TomSelect('#select_editeurs', {
    plugins: ['remove_button'],
    options: refCache.editeurs.map(e => ({ value: e.id, text: e.nom })),
    create: (input, callback) => createReferentielLivre('editeur', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsCollection = new TomSelect('#select_collection', {
    options: [{ value: '', text: '-- Aucune --' }, ...refCache.collections.map(c => ({ value: c.id, text: c.nom }))],
    allowEmptyOption: true,
    create: (input, callback) => createReferentielLivre('collection', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });
}

function clearTomSelects() {
  [tsGenres, tsThemes, tsLangues, tsEditeurs].forEach(ts => {
    if (ts) ts.clear();
  });
  if (tsCollection) tsCollection.setValue('');
}

// ==================== CONTRIBUTEURS ====================

function addContributeurRow(auteurId = '', role = 'auteur') {
  const container = document.getElementById('contributeurs-container');
  const noContrib = document.getElementById('no-contributeurs');
  if (noContrib) noContrib.classList.add('d-none');

  const rowId = ++contributeurRowId;

  const roleOptions = refCache.rolesContributeurs.map(r => {
    const selected = r.code === role ? 'selected' : '';
    return `<option value="${r.code}" ${selected}>${escapeHtml(r.libelle)}</option>`;
  }).join('');

  const row = document.createElement('div');
  row.className = 'row g-2 mb-2 align-items-center contributeur-row';
  row.id = `contributeur-row-${rowId}`;
  row.innerHTML = `
    <div class="col-md-6">
      <select class="form-select form-select-sm contributeur-select" data-row="${rowId}">
      </select>
    </div>
    <div class="col-md-4">
      <select class="form-select form-select-sm role-select" data-row="${rowId}">
        ${roleOptions}
      </select>
    </div>
    <div class="col-md-2">
      <button type="button" class="btn btn-sm btn-outline-danger w-100" onclick="removeContributeurRow(${rowId})">
        <i class="bi bi-trash"></i>
      </button>
    </div>
  `;

  container.appendChild(row);

  // Preparer les options pour TomSelect
  const tsOptions = refCache.auteurs.map(a => ({
    value: String(a.id),
    text: a.prenom ? `${a.prenom} ${a.nom}` : a.nom
  }));

  // Initialiser TomSelect sur le select contributeur
  const ts = new TomSelect(row.querySelector('.contributeur-select'), {
    create: true,
    createOnBlur: true,
    persist: false,
    maxItems: 1,
    placeholder: 'Rechercher ou creer...',
    options: tsOptions
  });

  // Definir la valeur si un auteurId est fourni
  if (auteurId) {
    ts.setValue(String(auteurId));
  }
}

function removeContributeurRow(rowId) {
  const row = document.getElementById(`contributeur-row-${rowId}`);
  if (row) {
    // Detruire TomSelect avant de supprimer
    const select = row.querySelector('.contributeur-select');
    if (select && select.tomselect) {
      select.tomselect.destroy();
    }
    row.remove();
  }

  // Afficher le message si plus de contributeurs
  const container = document.getElementById('contributeurs-container');
  if (container.children.length === 0) {
    document.getElementById('no-contributeurs').classList.remove('d-none');
  }
}

function clearContributeurs() {
  const container = document.getElementById('contributeurs-container');
  // Detruire tous les TomSelect
  container.querySelectorAll('.contributeur-select').forEach(select => {
    if (select.tomselect) select.tomselect.destroy();
  });
  container.innerHTML = '';
  document.getElementById('no-contributeurs').classList.remove('d-none');
  contributeurRowId = 0;
}

function getContributeursData() {
  const rows = document.querySelectorAll('.contributeur-row');
  const contributeurs = [];

  rows.forEach(row => {
    const select = row.querySelector('.contributeur-select');
    const roleSelect = row.querySelector('.role-select');

    const value = select.tomselect ? select.tomselect.getValue() : select.value;
    const role = roleSelect.value;

    if (value) {
      // Si c'est un nombre, c'est un ID existant
      if (/^\d+$/.test(value)) {
        contributeurs.push({ auteur_id: parseInt(value), role });
      } else {
        // Sinon c'est un nouveau nom
        contributeurs.push({ nouveau: value, role });
      }
    }
  });

  return contributeurs;
}

function setContributeurs(auteursRef) {
  clearContributeurs();
  if (!auteursRef || auteursRef.length === 0) return;

  auteursRef.forEach(a => {
    const role = a.LivreAuteur?.role || 'auteur';

    // Ajouter l'auteur au cache s'il n'existe pas (nouvel auteur)
    if (!refCache.auteurs.find(x => x.id === a.id)) {
      refCache.auteurs.push({
        id: a.id,
        nom: a.nom,
        prenom: a.prenom
      });
    }

    addContributeurRow(a.id, role);
  });
}

function renderLivres(list) {
  const container = document.getElementById('livresList');
  const viewMode = pagination ? pagination.getViewMode() : 'list';
  const actionsVisible = pagination ? pagination.getActionsVisible() : false;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <p class="text-center text-secondary p-4">
        <i class="bi bi-book fs-1 d-block mb-2"></i>
        Aucun livre trouve
      </p>
    `;
    return;
  }

  if (viewMode === 'cards') {
    // Vue cartes
    container.innerHTML = `
      <div class="cards-grid">
        ${list.map(livre => `
          <div class="item-card status-${livre.statut || 'disponible'}" onclick="viewLivre(${livre.id})" style="cursor:pointer;">
            <div class="card-img-wrapper">
              ${livre.image_url
                ? `<img src="${livre.image_url}" class="card-img-top" alt="${escapeHtml(livre.titre)}" onerror="this.outerHTML='<div class=card-img-placeholder><i class=bi bi-book></i></div>'">`
                : '<div class="card-img-placeholder"><i class="bi bi-book"></i></div>'
              }
              ${NoticeExemplaires.badgeDispo(livre, 'status-badge')}
            </div>
            <div class="card-body">
              <h6 class="card-title text-truncate" title="${escapeHtml(livre.titre)}">
                ${escapeHtml(livre.titre)}
                ${livre.tome ? `<span class="badge bg-secondary">T.${livre.tome}</span>` : ''}
              </h6>
              <p class="card-text mb-1">${formatAuteurs(livre)}</p>
              <p class="card-text">${livre.annee_publication || '-'} - ${livre.formatRef?.nom || '-'}</p>
            </div>
            ${actionsVisible ? `
            <div class="card-actions">
              <div class="btn-group btn-group-sm w-100">
                <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewLivre(${livre.id})" title="Voir">
                  <i class="bi bi-eye"></i>
                </button>
                <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editLivre(${livre.id})" title="Modifier">
                  <i class="bi bi-pencil"></i>
                </button>
                <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${livre.id}, '${escapeHtml(livre.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                  <i class="bi bi-boxes"></i>
                </button>
                <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${livre.id})" title="Imprimer">
                  <i class="bi bi-printer"></i>
                </button>
                <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteLivre(${livre.id}, '${escapeHtml(livre.titre).replace(/'/g, "\\'")}')" title="Supprimer">
                  <i class="bi bi-trash"></i>
                </button>
              </div>
            </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  } else {
    // Vue liste (tableau)
    container.innerHTML = `
      <div class="table-responsive">
      <table class="table table-hover">
        <thead>
          <tr>
            <th style="width: 60px;"></th>
            <th>Code</th>
            <th>Titre</th>
            <th>Auteur(s)</th>
            <th>Annee</th>
            <th>Format</th>
            <th>Statut</th>
            ${actionsVisible ? '<th>Actions</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${list.map(livre => `
            <tr class="livre-row" onclick="viewLivre(${livre.id})" style="cursor:pointer;">
              <td>
                ${livre.image_url
                  ? `<img src="${livre.image_url}" alt="${escapeHtml(livre.titre)}" class="livre-cover" onerror="this.parentElement.innerHTML='<div class=livre-cover-placeholder><i class=bi bi-book></i></div>'">`
                  : '<div class="livre-cover-placeholder"><i class="bi bi-book"></i></div>'
                }
              </td>
              <td><code class="text-muted small">${livre.code_barre || '-'}</code></td>
              <td>
                <strong>${escapeHtml(livre.titre)}</strong>
                ${livre.tome ? `<span class="badge bg-secondary ms-1">T.${livre.tome}</span>` : ''}
                ${livre.sous_titre ? `<br><small class="text-muted">${escapeHtml(livre.sous_titre)}</small>` : ''}
              </td>
              <td>${formatAuteurs(livre)}</td>
              <td>${livre.annee_publication || '-'}</td>
              <td>${livre.formatRef?.nom || '-'}</td>
              <td>${NoticeExemplaires.badgeDispo(livre)}</td>
              ${actionsVisible ? `
              <td>
                <div class="btn-group btn-group-sm">
                  <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewLivre(${livre.id})" title="Voir">
                    <i class="bi bi-eye"></i>
                  </button>
                  <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editLivre(${livre.id})" title="Modifier">
                    <i class="bi bi-pencil"></i>
                  </button>
                  <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${livre.id}, '${escapeHtml(livre.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                    <i class="bi bi-boxes"></i>
                  </button>
                  <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${livre.id})" title="Imprimer">
                    <i class="bi bi-printer"></i>
                  </button>
                  <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteLivre(${livre.id}, '${escapeHtml(livre.titre).replace(/'/g, "\\'")}')" title="Supprimer">
                    <i class="bi bi-trash"></i>
                  </button>
                </div>
              </td>
              ` : ''}
            </tr>
          `).join('')}
        </tbody>
      </table>
      </div>
    `;
  }
}

function printLabel(id) {
  barcodesAPI.printLivreLabel(id);
}

function formatAuteurs(livre) {
  if (livre.auteursRef && livre.auteursRef.length > 0) {
    return livre.auteursRef.map(a => a.prenom ? `${a.prenom} ${a.nom}` : a.nom).join(', ');
  }
  return '-';
}

function formatStatut(statut) {
  const map = {
    'disponible': '<span class="badge bg-success">Disponible</span>',
    'emprunte': '<span class="badge bg-warning text-dark">Emprunté</span>',
    'maintenance': '<span class="badge bg-info">Maintenance</span>',
    'perdu': '<span class="badge bg-danger">Perdu</span>',
    'archive': '<span class="badge bg-secondary">Archivé</span>'
  };
  return map[statut] || statut;
}


function handleSearch() {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    if (pagination) pagination.reset();
    loadLivres();
  }, 500);
}

// Modal functions
function openCreateModal() {
  document.getElementById('modalTitle').textContent = 'Nouveau livre';
  document.getElementById('livreForm').reset();
  document.getElementById('livreId').value = '';
  clearTomSelects();
  clearContributeurs();
  clearEnrichmentHighlights();
  NoticeExemplaires.setMode(false);

  // Cacher la barre d'enrichissement en mode creation
  document.getElementById('enrichmentBar').classList.add('d-none');

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('livreModal'));
  }
  modalInstance.show();
}

async function editLivre(id) {
  try {
    const livre = await livresAPI.getById(id);
    console.log('Livre charge:', livre);

    // Reset le formulaire d'abord
    document.getElementById('livreForm').reset();

    document.getElementById('modalTitle').innerHTML = '<i class="bi bi-pencil me-2"></i>Modifier le livre';
    document.getElementById('livreId').value = livre.id;
    document.getElementById('titre').value = livre.titre || '';
    document.getElementById('sous_titre').value = livre.sous_titre || '';
    document.getElementById('tome').value = livre.tome || '';
    document.getElementById('annee_publication').value = livre.annee_publication || '';
    document.getElementById('nb_pages').value = livre.nb_pages || '';
    // Afficher le code EAN seulement si c'est un vrai EAN (pas un code interne LIVxxxxxxx)
    const codeEan = livre.code_barre || '';
    document.getElementById('code_ean').value = (codeEan && !codeEan.startsWith('LIV')) ? codeEan : '';
    document.getElementById('isbn').value = livre.isbn || '';
    document.getElementById('resume').value = livre.resume || '';
    document.getElementById('format_id').value = livre.format_id || '';
    document.getElementById('emplacement_id').value = livre.emplacement_id || '';
    NoticeExemplaires.setMode(true, livre);
    document.getElementById('notes').value = livre.notes || '';
    document.getElementById('image_url').value = livre.image_url || '';

    console.log('ISBN defini:', livre.isbn);
    console.log('Code EAN defini:', (codeEan && !codeEan.startsWith('LIV')) ? codeEan : 'vide');

    clearTomSelects();
    clearContributeurs();

    // Charger les contributeurs avec leurs roles
    if (livre.auteursRef && livre.auteursRef.length) {
      setContributeurs(livre.auteursRef);
    }

    // Attendre un tick pour que TomSelect soit pret
    setTimeout(() => {
      if (livre.genresRef && livre.genresRef.length) {
        tsGenres.setValue(livre.genresRef.map(g => String(g.id)));
      }
      if (livre.themesRef && livre.themesRef.length) {
        tsThemes.setValue(livre.themesRef.map(t => String(t.id)));
      }
      if (livre.languesRef && livre.languesRef.length) {
        tsLangues.setValue(livre.languesRef.map(l => String(l.id)));
      }
      if (livre.editeursRef && livre.editeursRef.length) {
        tsEditeurs.setValue(livre.editeursRef.map(e => String(e.id)));
      }
      if (livre.collection_id) {
        tsCollection.setValue(String(livre.collection_id));
      }
    }, 50);

    // Afficher la barre d'enrichissement et charger les APIs
    showEnrichmentBar(livre);

    if (!modalInstance) {
      modalInstance = new bootstrap.Modal(document.getElementById('livreModal'));
    }
    modalInstance.show();
  } catch (error) {
    showToast('Erreur lors du chargement: ' + error.message, 'danger');
  }
}

async function viewLivre(id) {
  try {
    const livre = await livresAPI.getById(id);

    // Reset exemplaires state
    exemplairesLoaded = false;
    currentArticleIdForExemplaires = id;

    const content = document.getElementById('viewLivreContent');
    content.innerHTML = `
      <!-- Contenu Details -->
      <div id="view-tab-details">
          <div class="row">
            <div class="col-md-4 text-center">
              ${livre.image_url
                ? `<img src="${livre.image_url}" alt="${escapeHtml(livre.titre)}" class="img-fluid rounded mb-3" style="max-height: 300px;">`
                : '<div class="bg-secondary rounded d-flex align-items-center justify-content-center mb-3" style="height: 250px;"><i class="bi bi-book text-white" style="font-size: 4rem;"></i></div>'
              }
            </div>
            <div class="col-md-8">
              <h4>${escapeHtml(livre.titre)}</h4>
              ${livre.sous_titre ? `<p class="text-muted fst-italic">${escapeHtml(livre.sous_titre)}</p>` : ''}

              <div class="mb-3">
                ${livre.tome ? `<span class="badge bg-secondary me-2">Tome ${livre.tome}</span>` : ''}
                ${livre.annee_publication ? `<span class="badge bg-secondary me-2">${livre.annee_publication}</span>` : ''}
                ${livre.nb_pages ? `<span class="badge bg-info me-2">${livre.nb_pages} pages</span>` : ''}
                <span class="badge bg-${getStatutColor(livre.statut)}">${getStatutLabel(livre.statut)}</span>
              </div>

              ${livre.resume ? `<p>${escapeHtml(livre.resume)}</p>` : ''}

              ${livre.auteursRef?.length ? `
                <p><strong><i class="bi bi-person me-1"></i>Auteur(s):</strong>
                  ${livre.auteursRef.map(a => a.prenom ? `${a.prenom} ${a.nom}` : a.nom).join(', ')}
                </p>
              ` : ''}

              ${livre.editeursRef?.length ? `
                <p><strong><i class="bi bi-building me-1"></i>Editeur(s):</strong>
                  ${livre.editeursRef.map(e => e.nom).join(', ')}
                </p>
              ` : ''}

              ${livre.genresRef?.length ? `
                <p><strong><i class="bi bi-tags me-1"></i>Genres:</strong>
                  ${livre.genresRef.map(g => `<span class="badge bg-primary me-1">${g.nom}</span>`).join('')}
                </p>
              ` : ''}

              ${livre.themesRef?.length ? `
                <p><strong><i class="bi bi-palette me-1"></i>Themes:</strong>
                  ${livre.themesRef.map(t => `<span class="badge bg-info me-1">${t.nom}</span>`).join('')}
                </p>
              ` : ''}

              ${livre.collectionRef ? `
                <p><strong><i class="bi bi-collection me-1"></i>Collection:</strong> ${livre.collectionRef.nom}</p>
              ` : ''}

              <hr>

              <div class="row small text-muted">
                <div class="col-6">
                  <p class="mb-1"><strong>ISBN:</strong> ${livre.isbn || '-'}</p>
                  <p class="mb-1"><strong>Code-barres:</strong> ${livre.code_barre || '-'}</p>
                  <p class="mb-1"><strong>Format:</strong> ${livre.formatRef?.nom || '-'}</p>
                  <p class="mb-1"><strong>Emplacement:</strong> ${livre.emplacementRef ? `
                    <span class="d-inline-flex align-items-center gap-1">
                      <span style="width:10px;height:10px;border-radius:50%;background:${livre.emplacementRef.couleur || '#6c757d'};display:inline-block;"></span>
                      <i class="bi bi-${livre.emplacementRef.icone || 'geo-alt'}" style="color:${livre.emplacementRef.couleur || '#6c757d'};"></i>
                      ${livre.emplacementRef.code ? `[${livre.emplacementRef.code}]` : ''} ${livre.emplacementRef.libelle}
                    </span>
                  ` : '-'}</p>
                </div>
                <div class="col-6">
                  <p class="mb-1"><strong>Etat:</strong> ${getEtatLabel(livre.etat)}</p>
                  <p class="mb-1"><strong>Emprunts:</strong> ${livre.nb_emprunts || 0}</p>
                  <p class="mb-1"><strong>Acquisition:</strong> ${livre.date_acquisition || '-'}</p>
                  <p class="mb-1"><strong>Langues:</strong> ${livre.languesRef?.map(l => l.nom).join(', ') || '-'}</p>
                </div>
              </div>

              ${livre.notes ? `
                <div class="mt-3 p-2 bg-light rounded small">
                  <strong><i class="bi bi-sticky me-1"></i>Notes:</strong> ${escapeHtml(livre.notes)}
                </div>
              ` : ''}
            </div>
          </div>
          <div id="thematiques-container-${id}" class="mt-3">
            <!-- Thematiques IA chargees dynamiquement -->
          </div>
      </div>
    `;

    document.getElementById('btnEditFromView').onclick = () => {
      if (viewModalInstance) viewModalInstance.hide();
      editLivre(id);
    };

    // Charger les thematiques IA si le module est actif
    if (typeof isModuleActive === 'function' && isModuleActive('recherche_ia')) {
      const themContainer = document.getElementById(`thematiques-container-${id}`);
      themContainer.innerHTML = await ThematiquesArticle.renderSection('livre', id, true);
    }

    if (!viewModalInstance) {
      viewModalInstance = new bootstrap.Modal(document.getElementById('viewLivreModal'));
    }
    viewModalInstance.show();
  } catch (error) {
    console.error('Error viewing livre:', error);
    showToast('Erreur lors du chargement du livre', 'danger');
  }
}

function getStatutColor(statut) {
  const colors = {
    'disponible': 'success',
    'emprunte': 'warning',
    'maintenance': 'info',
    'perdu': 'danger',
    'archive': 'secondary'
  };
  return colors[statut] || 'secondary';
}

function getStatutLabel(statut) {
  const labels = {
    'disponible': 'Disponible',
    'emprunte': 'Emprunté',
    'maintenance': 'Maintenance',
    'perdu': 'Perdu',
    'archive': 'Archivé'
  };
  return labels[statut] || statut;
}

function getEtatLabel(etat) {
  const labels = {
    'neuf': 'Neuf',
    'tres_bon': 'Très bon',
    'bon': 'Bon',
    'acceptable': 'Acceptable',
    'mauvais': 'Mauvais'
  };
  return labels[etat] || etat;
}

function deleteLivre(id, title) {
  livreToDelete = id;
  document.getElementById('deleteLivreTitle').textContent = title || 'ce livre';
  if (!deleteModalInstance) {
    deleteModalInstance = new bootstrap.Modal(document.getElementById('deleteModal'));
  }
  deleteModalInstance.show();
}

async function confirmDelete() {
  if (!livreToDelete) return;

  try {
    await livresAPI.delete(livreToDelete);
    if (deleteModalInstance) deleteModalInstance.hide();
    showToast('Livre supprimé avec succès', 'success');
    loadLivres();
  } catch (error) {
    showToast('Erreur lors de la suppression: ' + error.message, 'danger');
  } finally {
    livreToDelete = null;
  }
}

// Fonction pour traiter les valeurs auteurs/editeurs (peut etre ID ou nouveau nom)
function processSelectValues(values) {
  return values.map(val => {
    // Si ca commence par 'new_', c'est un nouveau nom a creer
    if (typeof val === 'string' && val.startsWith('new_')) {
      return { nouveau: val.replace('new_', '') };
    }
    // Sinon c'est un ID existant
    return Number(val);
  }).filter(v => v);
}

// Form submission
document.getElementById('livreForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Enregistrement...';

  try {
    const id = document.getElementById('livreId').value;

    const formData = {
      titre: document.getElementById('titre').value,
      sous_titre: document.getElementById('sous_titre').value || null,
      tome: document.getElementById('tome').value || null,
      annee_publication: document.getElementById('annee_publication').value || null,
      nb_pages: document.getElementById('nb_pages').value || null,
      code_ean: document.getElementById('code_ean').value || null,
      isbn: document.getElementById('isbn').value || null,
      resume: document.getElementById('resume').value || null,
      image_url: document.getElementById('image_url').value || null,
      format_id: document.getElementById('format_id').value || null,
      collection_id: tsCollection.getValue() || null,
      emplacement_id: document.getElementById('emplacement_id').value || null,
      notes: document.getElementById('notes').value || null,
      genres: tsGenres.getValue().map(Number).filter(n => !isNaN(n)),
      themes: tsThemes.getValue().map(Number).filter(n => !isNaN(n)),
      langues: tsLangues.getValue().map(Number).filter(n => !isNaN(n)),
      contributeurs: getContributeursData(),
      editeurs: processSelectValues(tsEditeurs.getValue())
    };

    if (!id) {
      Object.assign(formData, NoticeExemplaires.collectPayload());
      const resultat = await NoticeExemplaires.creerAvecDoublon(() => livresAPI.create(formData), formData);
      if (resultat === 'cancel') return;
      showToast(resultat === 'added' ? 'Exemplaire(s) ajoute(s) a la notice existante' : 'Livre cree avec succes', 'success');
    } else {
      await livresAPI.update(id, formData);
      showToast('Livre modifie avec succes', 'success');
    }

    modalInstance.hide();
    loadLivres();
  } catch (error) {
    showToast('Erreur: ' + error.message, 'danger');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<i class="bi bi-check-lg me-1"></i>Enregistrer';
  }
});

// ==================== ISBN LOOKUP ====================
let lookupModalInstance = null;
let currentLookupResult = null;
let scannerBuffer = '';
let scannerTimeout = null;
let isLookupModalOpen = false;
let cameraStream = null;
let quaggaRunning = false;
let configuredApis = [];

// Table de conversion AZERTY -> QWERTY pour les scanners
const azertyToQwerty = {
  '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5',
  '-': '6', 'è': '7', '_': '8', 'ç': '9', 'à': '0',
  ')': '-', '=': '='
};

// Convertit les caracteres AZERTY en chiffres
function convertScannerInput(input) {
  let result = '';
  for (const char of input) {
    result += azertyToQwerty[char] || char;
  }
  return result;
}

// Verifie si c'est un ISBN valide (10 ou 13 chiffres)
function isValidISBN(code) {
  const cleaned = code.replace(/[-\s]/g, '');
  return /^(97[89])?\d{9}[\dX]$/i.test(cleaned);
}

// Charge les APIs configurees pour les livres
async function loadConfiguredApis() {
  try {
    const response = await apiRequest('/parametres/apis-externes');
    const configs = response.configurations || [];
    configuredApis = configs
      .filter(c => c.actif && c.collections_supportees?.includes('livre'))
      .sort((a, b) => (a.priorite || 0) - (b.priorite || 0));

    const apisList = document.getElementById('lookupApisList');
    if (configuredApis.length === 0) {
      apisList.innerHTML = '<span class="text-warning">Aucune API configuree pour les livres</span>';
    } else {
      apisList.innerHTML = configuredApis.map((api, idx) =>
        `<span class="badge bg-${api.par_defaut ? 'success' : 'secondary'} me-1">${idx + 1}. ${api.libelle}</span>`
      ).join('');
    }
  } catch (error) {
    console.error('Erreur chargement APIs:', error);
    document.getElementById('lookupApisList').innerHTML = '<span class="text-danger">Erreur de chargement</span>';
  }
}

// Gestionnaire global des frappes clavier pour le scanner
function handleScannerKeypress(event) {
  if (!isLookupModalOpen) return;

  // Ignorer si on est dans un input (sauf si c'est le mode scanner actif)
  const activeTab = document.querySelector('#scanModeTabs .nav-link.active');
  if (activeTab && activeTab.id !== 'tab-scanner') return;

  // Ne pas capturer si on est dans un champ de saisie
  if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') return;

  // Caracteres du scanner (chiffres ou caracteres AZERTY pour chiffres)
  const char = event.key;
  if (char.length === 1 && (char >= '0' && char <= '9' || azertyToQwerty[char])) {
    event.preventDefault();

    // Ajouter au buffer
    scannerBuffer += char;
    document.getElementById('scannerBuffer').classList.remove('d-none');
    document.getElementById('scannerBufferDisplay').textContent = convertScannerInput(scannerBuffer);

    // Reset le timeout
    clearTimeout(scannerTimeout);
    scannerTimeout = setTimeout(() => {
      if (scannerBuffer.length >= 10) {
        // C'est probablement un scan complet
        const isbn = convertScannerInput(scannerBuffer);
        if (isValidISBN(isbn)) {
          doLookup(isbn);
        }
      }
      // Reset buffer
      scannerBuffer = '';
      document.getElementById('scannerBuffer').classList.add('d-none');
    }, 100); // Les scanners envoient tres vite, 100ms suffit
  } else if (char === 'Enter' && scannerBuffer.length > 0) {
    // Enter = fin du scan
    event.preventDefault();
    clearTimeout(scannerTimeout);
    const isbn = convertScannerInput(scannerBuffer);
    scannerBuffer = '';
    document.getElementById('scannerBuffer').classList.add('d-none');

    if (isValidISBN(isbn)) {
      doLookup(isbn);
    } else {
      showToast('Code invalide: ' + isbn, 'warning');
    }
  }
}

// Camera functions
async function startCamera() {
  try {
    const video = document.getElementById('cameraPreview');
    const placeholder = document.getElementById('cameraPlaceholder');

    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }
    });

    video.srcObject = cameraStream;
    video.classList.remove('d-none');
    placeholder.classList.add('d-none');
    document.getElementById('btnStartCamera').classList.add('d-none');
    document.getElementById('btnStopCamera').classList.remove('d-none');

    await video.play();

    // Demarrer Quagga pour la detection
    if (typeof Quagga !== 'undefined') {
      Quagga.init({
        inputStream: {
          type: 'LiveStream',
          target: video,
          constraints: {
            facingMode: 'environment'
          }
        },
        decoder: {
          readers: ['ean_reader', 'ean_8_reader']
        },
        locate: true
      }, function(err) {
        if (err) {
          console.error('Quagga init error:', err);
          return;
        }
        Quagga.start();
        quaggaRunning = true;
      });

      Quagga.onDetected(function(result) {
        if (result && result.codeResult && result.codeResult.code) {
          const code = result.codeResult.code;
          if (isValidISBN(code)) {
            stopCamera();
            doLookup(code);
          }
        }
      });
    }
  } catch (error) {
    console.error('Camera error:', error);
    showToast('Impossible d\'acceder a la camera: ' + error.message, 'danger');
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }

  if (quaggaRunning && typeof Quagga !== 'undefined') {
    Quagga.stop();
    quaggaRunning = false;
  }

  const video = document.getElementById('cameraPreview');
  const placeholder = document.getElementById('cameraPlaceholder');

  video.classList.add('d-none');
  placeholder.classList.remove('d-none');
  document.getElementById('btnStartCamera').classList.remove('d-none');
  document.getElementById('btnStopCamera').classList.add('d-none');
}

function openLookupModal() {
  resetLookupUI();
  loadConfiguredApis();

  if (!lookupModalInstance) {
    lookupModalInstance = new bootstrap.Modal(document.getElementById('lookupModal'));

    // Event listeners pour ouverture/fermeture
    document.getElementById('lookupModal').addEventListener('shown.bs.modal', () => {
      isLookupModalOpen = true;
    });
    document.getElementById('lookupModal').addEventListener('hidden.bs.modal', () => {
      isLookupModalOpen = false;
      stopCamera();
      scannerBuffer = '';
    });
  }

  lookupModalInstance.show();
}

function resetLookupUI() {
  const lookupInput = document.getElementById('lookupInput');
  if (lookupInput) lookupInput.value = '';

  // Reset zone classique (mode manuel)
  document.getElementById('lookupLoading').classList.add('d-none');
  document.getElementById('lookupResults').classList.add('d-none');
  document.getElementById('lookupNotFound').classList.add('d-none');
  document.getElementById('lookupError').classList.add('d-none');
  document.getElementById('btnUseResults').classList.add('d-none');

  // Reset zone scanner
  resetScanner();

  currentLookupResult = null;
}

function handleLookupKeyup(event) {
  if (event.key === 'Enter') {
    const input = document.getElementById('lookupInput').value.trim();
    doLookup(input);
  }
}

// Variable pour stocker le resultat du scanner
let currentScannerResult = null;

// Detecter si on est en mode scanner
function isInScannerMode() {
  const activeTab = document.querySelector('#scanModeTabs .nav-link.active');
  return activeTab && activeTab.id === 'tab-scanner';
}

async function doLookup(inputValue) {
  const input = inputValue || document.getElementById('lookupInput')?.value?.trim();
  if (!input) {
    showToast('Veuillez saisir un ISBN ou un titre', 'warning');
    return;
  }

  const isScannerMode = isInScannerMode();

  if (isScannerMode) {
    // Mode scanner: afficher dans la zone scanner
    document.getElementById('scannerReady').classList.add('d-none');
    document.getElementById('scannerLoading').classList.remove('d-none');
    document.getElementById('scannerResult').classList.add('d-none');
    document.getElementById('scannerNotFound').classList.add('d-none');
    document.getElementById('scannerError').classList.add('d-none');
    document.getElementById('scannerSearchingCode').textContent = input;
    document.getElementById('scannerSearchingApi').textContent = 'Interrogation des APIs...';
  } else {
    // Mode manuel ou camera: afficher en bas
    document.getElementById('lookupLoading').classList.remove('d-none');
    document.getElementById('lookupResults').classList.add('d-none');
    document.getElementById('lookupNotFound').classList.add('d-none');
    document.getElementById('lookupError').classList.add('d-none');
    document.getElementById('btnUseResults').classList.add('d-none');
    document.getElementById('lookupSearchingApi').textContent = 'Interrogation des APIs...';
  }

  try {
    // Notice deja au catalogue ? Proposer l'ajout d'un exemplaire plutot qu'une nouvelle notice
    if (await NoticeExemplaires.checkLocal(input)) {
      if (isScannerMode) {
        document.getElementById('scannerLoading').classList.add('d-none');
        document.getElementById('scannerReady').classList.remove('d-none');
      } else {
        document.getElementById('lookupLoading').classList.add('d-none');
      }
      return;
    }
    const result = await lookupAPI.search(input, 'livre');

    if (isScannerMode) {
      document.getElementById('scannerLoading').classList.add('d-none');

      if (result.found && result.data) {
        currentScannerResult = result.data;
        currentScannerResult._searchedCode = input;
        displayScannerResults(result);
      } else {
        document.getElementById('scannerNotFound').classList.remove('d-none');
        document.getElementById('scannerNotFoundCode').textContent = input;
      }
    } else {
      document.getElementById('lookupLoading').classList.add('d-none');

      if (result.found && result.data) {
        currentLookupResult = result.data;
        currentLookupResult._searchedCode = input;
        displayLookupResults(result);
      } else {
        document.getElementById('lookupNotFound').classList.remove('d-none');
      }
    }
  } catch (error) {
    if (isScannerMode) {
      document.getElementById('scannerLoading').classList.add('d-none');
      document.getElementById('scannerError').classList.remove('d-none');
      document.getElementById('scannerErrorMsg').textContent = error.message;
    } else {
      document.getElementById('lookupLoading').classList.add('d-none');
      document.getElementById('lookupError').classList.remove('d-none');
      document.getElementById('lookupErrorMsg').textContent = error.message;
    }
  }
}

// Afficher les resultats dans la zone scanner
function displayScannerResults(result) {
  const data = result.data;

  document.getElementById('scannerResultTitre').textContent = data.titre || data.title || 'Sans titre';
  document.getElementById('scannerResultAuteur').textContent = data.auteur || (Array.isArray(data.authors) ? data.authors.join(', ') : data.authors) || '-';
  document.getElementById('scannerResultEditeur').textContent = data.editeur || data.publisher || '-';
  document.getElementById('scannerResultAnnee').textContent = data.annee_publication || data.year || '-';
  document.getElementById('scannerResultIsbn').textContent = data.isbn || data.isbn13 || data._searchedCode || '-';

  const description = data.description || 'Pas de description';
  document.getElementById('scannerResultDescription').textContent =
    description.length > 200 ? description.substring(0, 200) + '...' : description;

  // Source API
  if (result.provider) {
    document.getElementById('scannerSourceApi').textContent = 'Source: ' + result.provider;
  }

  // Image
  const img = document.getElementById('scannerResultImage');
  const noImg = document.getElementById('scannerResultNoImage');
  if (data.image_url || data.cover) {
    img.src = data.image_url || data.cover;
    img.classList.remove('d-none');
    noImg.classList.add('d-none');
  } else {
    img.src = '';
    img.classList.add('d-none');
    noImg.classList.remove('d-none');
  }

  document.getElementById('scannerResult').classList.remove('d-none');
}

// Utiliser les resultats du scanner
function useScannerResults() {
  if (!currentScannerResult) return;

  // Copier vers currentLookupResult pour reutiliser useResults()
  currentLookupResult = currentScannerResult;
  useResults();
}

// Reinitialiser le scanner pour un nouveau scan
function resetScanner() {
  currentScannerResult = null;
  document.getElementById('scannerReady').classList.remove('d-none');
  document.getElementById('scannerLoading').classList.add('d-none');
  document.getElementById('scannerResult').classList.add('d-none');
  document.getElementById('scannerNotFound').classList.add('d-none');
  document.getElementById('scannerError').classList.add('d-none');
  document.getElementById('scannerBuffer').classList.add('d-none');
  scannerBuffer = '';
}

function displayLookupResults(result) {
  const data = result.data;

  document.getElementById('lookupTitre').textContent = data.titre || data.title || 'Sans titre';

  // Formater les auteurs (peut etre un array d'objets {nom, prenom, role} ou de strings)
  let auteursDisplay = '-';
  if (data.auteurs && Array.isArray(data.auteurs)) {
    auteursDisplay = data.auteurs.map(a => {
      if (typeof a === 'object' && a.nom) {
        const name = a.prenom ? `${a.prenom} ${a.nom}` : a.nom;
        // Ajouter le role si different d'auteur
        if (a.role && a.role !== 'auteur') {
          return `${name} (${a.role})`;
        }
        return name;
      }
      return a;
    }).join(', ');
  } else if (data.auteur) {
    auteursDisplay = data.auteur;
  } else if (Array.isArray(data.authors)) {
    auteursDisplay = data.authors.join(', ');
  }
  document.getElementById('lookupAuteur').textContent = auteursDisplay;

  document.getElementById('lookupEditeur').textContent = data.editeur || data.publisher || '-';
  document.getElementById('lookupAnnee').textContent = data.annee_publication || data.year || '-';
  document.getElementById('lookupIsbn').textContent = data.isbn || data.isbn13 || data._searchedCode || '-';
  document.getElementById('lookupDescription').textContent = data.description || 'Pas de description';

  // Source API
  if (result.provider) {
    document.getElementById('lookupSourceApi').textContent = 'Source: ' + result.provider;
  }

  const img = document.getElementById('lookupImage');
  if (data.image_url || data.cover) {
    img.src = data.image_url || data.cover;
    img.classList.remove('d-none');
  } else {
    img.src = '';
    img.classList.add('d-none');
  }

  document.getElementById('lookupResults').classList.remove('d-none');
  document.getElementById('btnUseResults').classList.remove('d-none');
}

// Fonctions de nettoyage des donnees BNF
function cleanBNFTitle(rawTitle) {
  if (!rawTitle) return { titre: '', sousTitre: '' };

  // Separer titre et sous-titre (souvent separes par " / " ou " : ")
  let titre = rawTitle;
  let sousTitre = '';

  // Pattern BNF: "Titre principal / scenario de X ; dessin de Y"
  if (rawTitle.includes(' / ')) {
    const parts = rawTitle.split(' / ');
    titre = parts[0].trim();
    sousTitre = parts.slice(1).join(' / ').trim();
  } else if (rawTitle.includes(' : ')) {
    const parts = rawTitle.split(' : ');
    titre = parts[0].trim();
    sousTitre = parts.slice(1).join(' : ').trim();
  }

  return { titre, sousTitre };
}

function cleanBNFAuthor(rawAuthor) {
  if (!rawAuthor) return { nom: '', prenom: '', role: '' };

  // Pattern BNF: "Tot (1977-....). Auteur du texte"
  let author = rawAuthor;
  let role = '';

  // Extraire le role
  const roleMatch = author.match(/\.\s*(Auteur[^,]*|Illustrateur[^,]*|Traducteur[^,]*|Scenariste[^,]*|Dessinateur[^,]*)$/i);
  if (roleMatch) {
    role = roleMatch[1].trim();
    author = author.replace(roleMatch[0], '').trim();
  }

  // Supprimer les dates "(1977-....)"
  author = author.replace(/\s*\(\d{4}(-(\d{4}|\.{3,4}))?\)\s*/g, '').trim();

  // Separer nom/prenom si possible
  const parts = author.split(/\s+/);
  let nom = author;
  let prenom = '';

  if (parts.length >= 2) {
    // Heuristique: le dernier mot est souvent le nom
    prenom = parts.slice(0, -1).join(' ');
    nom = parts[parts.length - 1];
  }

  return { nom, prenom, role, fullName: author };
}

function extractEANFromDescription(description) {
  if (!description) return null;
  // Pattern: "Code à barres commercial : EAN 9782916739564"
  const match = description.match(/EAN\s*(\d{13})/i);
  return match ? match[1] : null;
}

function cleanBNFDescription(description) {
  if (!description) return '';
  // Supprimer les mentions de code-barres
  return description
    .replace(/Code\s+[aà]\s+barres\s+commercial\s*:\s*EAN\s*\d{13}/gi, '')
    .replace(/Code\s+[aà]\s+barres\s*:\s*EAN\s*\d{13}/gi, '')
    .trim();
}

function useResults() {
  if (!currentLookupResult) return;
  lookupModalInstance.hide();

  document.getElementById('modalTitle').innerHTML = '<i class="bi bi-book me-2"></i>Nouveau livre (depuis scan)';
  document.getElementById('livreForm').reset();
  document.getElementById('livreId').value = '';

  const data = currentLookupResult;

  // Titre et sous-titre
  // Le backend BNF parse maintenant correctement titre/sous_titre
  // Fallback sur le parsing frontend si sous_titre non fourni
  let titre = data.titre || data.title || '';
  let sousTitre = data.sous_titre || '';

  if (!sousTitre && titre) {
    // Fallback: parser le titre si le backend n'a pas separe
    const parsed = cleanBNFTitle(titre);
    titre = parsed.titre;
    sousTitre = parsed.sousTitre;
  }

  document.getElementById('titre').value = titre;
  document.getElementById('sous_titre').value = sousTitre;

  // Codes EAN et ISBN
  const eanFromDesc = extractEANFromDescription(data.description);
  const ean = eanFromDesc || data._searchedCode || data.isbn || '';
  document.getElementById('code_ean').value = ean.replace(/[-\s]/g, '');
  document.getElementById('isbn').value = data.isbn || ean || '';

  // Autres champs
  document.getElementById('annee_publication').value = data.annee_publication || data.year || '';
  document.getElementById('nb_pages').value = data.nb_pages || data.nombre_pages || data.pageCount || '';
  document.getElementById('image_url').value = data.image_url || data.cover || '';

  // La BNF ne fournit pas de vrai resume, juste des infos bibliographiques
  // Ces infos vont dans les notes internes
  if (data.description) {
    const cleanDesc = cleanBNFDescription(data.description);
    const notesContent = `[Source: BNF] ${cleanDesc}`;
    document.getElementById('notes').value = notesContent;
  }
  // Le resume reste vide (a remplir manuellement ou via autre API comme Google Books)
  document.getElementById('resume').value = '';

  // Gerer les auteurs via le nouveau systeme de contributeurs
  clearTomSelects();
  clearContributeurs();

  if (data.auteurs && Array.isArray(data.auteurs)) {
    data.auteurs.forEach(auteurData => {
      // Le backend renvoie maintenant des objets {nom, prenom, role}
      if (typeof auteurData === 'object' && auteurData.nom) {
        // Construire le nom complet: "Prenom Nom"
        const fullName = auteurData.prenom
          ? `${auteurData.prenom} ${auteurData.nom}`
          : auteurData.nom;
        // Utiliser le role fourni par l'API (auteur, traducteur, illustrateur, etc.)
        const role = auteurData.role || 'auteur';
        addContributeurRowWithName(fullName, role);
      } else if (typeof auteurData === 'string') {
        // Fallback: ancienne API retournant des strings
        const cleaned = cleanBNFAuthor(auteurData);
        if (cleaned.fullName) {
          addContributeurRowWithName(cleaned.fullName, 'auteur');
        }
      }
    });
  } else if (data.auteur) {
    // Auteur unique (string)
    const cleaned = cleanBNFAuthor(data.auteur);
    if (cleaned.fullName) {
      addContributeurRowWithName(cleaned.fullName, 'auteur');
    }
  }

  // Editeur
  if (data.editeur) {
    tsEditeurs.addOption({ value: 'new_' + data.editeur, text: data.editeur });
    tsEditeurs.addItem('new_' + data.editeur);
  }

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('livreModal'));
  }
  modalInstance.show();

  currentLookupResult = null;
}

// Ajouter le listener global pour le scanner
document.addEventListener('keypress', handleScannerKeypress);

// ============================================
// GESTION DES EXEMPLAIRES
// ============================================

// === Modale Gestion des Exemplaires ===
let exemplairesListModalInstance = null;

async function openExemplairesModal(articleId, titre) {
  currentArticleIdForExemplaires = articleId;

  // Mettre le titre
  document.getElementById('exemplaires_article_titre').textContent = titre || 'Livre';

  // Ouvrir la modale
  if (!exemplairesListModalInstance) {
    exemplairesListModalInstance = new bootstrap.Modal(document.getElementById('exemplairesListModal'));
  }
  exemplairesListModalInstance.show();

  // Charger les exemplaires
  await loadExemplairesModal(articleId);
}

async function loadExemplairesModal(articleId) {
  currentArticleIdForExemplaires = articleId;
  const container = document.getElementById('exemplaires_modal_list');

  try {
    container.innerHTML = '<div class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></div>';

    const [exemplaires, stats] = await Promise.all([
      exemplairesAPI.getByArticle('livres', articleId),
      exemplairesAPI.getStats('livres', articleId)
    ]);

    // Mettre a jour stats
    document.getElementById('modal_stat_disponibles').textContent = stats.disponibles || 0;
    document.getElementById('modal_stat_empruntes').textContent = stats.empruntes || 0;
    document.getElementById('modal_stat_maintenance').textContent = stats.maintenance || 0;
    document.getElementById('modal_stat_total').textContent = stats.total || 0;

    // Rendre liste
    const list = exemplaires.exemplaires || exemplaires;
    if (!list || !list.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-4">
          <i class="bi bi-box-seam fs-1"></i>
          <p class="mt-2">Aucun exemplaire pour ce livre</p>
          <button class="btn btn-sm btn-success" onclick="openCreateExemplaireModal()">
            <i class="bi bi-plus"></i> Creer le premier exemplaire
          </button>
        </div>`;
      return;
    }

    container.innerHTML = list.map(ex => `
      <div class="card mb-2">
        <div class="card-body py-2">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <span class="badge bg-${getExemplaireStatutColor(ex.statut)} me-2">${getExemplaireStatutLabel(ex.statut)}</span>
              <strong>#${ex.numero_exemplaire || ex.id}</strong>
              ${ex.code_barre ? `<code class="ms-2">${ex.code_barre}</code>` : '<span class="text-muted ms-2 small"><i>Sans code-barre</i></span>'}
            </div>
            <div>
              <span class="badge bg-${getExemplaireEtatColor(ex.etat)}">${getExemplaireEtatLabel(ex.etat)}</span>
              <button class="btn btn-sm btn-outline-primary ms-2" onclick="editExemplaire(${ex.id})" title="Modifier">
                <i class="bi bi-pencil"></i>
              </button>
              ${ex.statut !== 'emprunte' ? `
              <button class="btn btn-sm btn-outline-danger" onclick="deleteExemplaire(${ex.id})" title="Supprimer">
                <i class="bi bi-trash"></i>
              </button>` : ''}
            </div>
          </div>
          ${ex.emplacement ? `<small class="text-muted"><i class="bi bi-geo-alt"></i> ${ex.emplacement.libelle || ex.emplacement.nom}</small>` : ''}
          ${ex.notes ? `<small class="d-block text-muted fst-italic">${escapeHtml(ex.notes)}</small>` : ''}
        </div>
      </div>
    `).join('');

  } catch (error) {
    console.error('Erreur chargement exemplaires:', error);
    container.innerHTML = `<div class="alert alert-danger">Erreur: ${error.message}</div>`;
  }
}

// Charger les exemplaires d'un livre
async function loadExemplaires(articleId) {
  currentArticleIdForExemplaires = articleId;
  const container = document.getElementById('exemplaires_list') || document.getElementById('exemplaires_modal_list');

  try {
    container.innerHTML = '<div class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></div>';

    const [exemplaires, stats] = await Promise.all([
      exemplairesAPI.getByArticle('livres', articleId),
      exemplairesAPI.getStats('livres', articleId)
    ]);

    // Mettre a jour stats
    document.getElementById('stat_disponibles').textContent = stats.disponibles || 0;
    document.getElementById('stat_empruntes').textContent = stats.empruntes || 0;
    document.getElementById('stat_maintenance').textContent = stats.maintenance || 0;
    document.getElementById('stat_total').textContent = stats.total || 0;
    document.getElementById('view_exemplaires_count').textContent = stats.total || 0;

    // Rendre liste
    const list = exemplaires.exemplaires || exemplaires;
    if (!list || !list.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-4">
          <i class="bi bi-box-seam fs-1"></i>
          <p class="mt-2">Aucun exemplaire pour ce livre</p>
          <button class="btn btn-sm btn-primary" onclick="openCreateExemplaireModal()">
            <i class="bi bi-plus"></i> Creer le premier exemplaire
          </button>
        </div>`;
      return;
    }

    container.innerHTML = list.map(ex => `
      <div class="card mb-2">
        <div class="card-body py-2">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <span class="badge bg-${getExemplaireStatutColor(ex.statut)} me-2">${getExemplaireStatutLabel(ex.statut)}</span>
              <strong>#${ex.numero_exemplaire || ex.id}</strong>
              ${ex.code_barre ? `<code class="ms-2">${ex.code_barre}</code>` : '<span class="text-muted ms-2 small"><i>Sans code-barre</i></span>'}
            </div>
            <div>
              <span class="badge bg-${getExemplaireEtatColor(ex.etat)}">${getExemplaireEtatLabel(ex.etat)}</span>
              <button class="btn btn-sm btn-outline-primary ms-2" onclick="editExemplaire(${ex.id})" title="Modifier">
                <i class="bi bi-pencil"></i>
              </button>
              ${ex.statut !== 'emprunte' ? `
              <button class="btn btn-sm btn-outline-danger" onclick="deleteExemplaire(${ex.id})" title="Supprimer">
                <i class="bi bi-trash"></i>
              </button>` : ''}
            </div>
          </div>
          ${ex.emplacement ? `<small class="text-muted"><i class="bi bi-geo-alt"></i> ${ex.emplacement.libelle || ex.emplacement.nom}</small>` : ''}
          ${ex.notes ? `<small class="d-block text-muted fst-italic">${escapeHtml(ex.notes)}</small>` : ''}
        </div>
      </div>
    `).join('');

  } catch (error) {
    console.error('Erreur chargement exemplaires:', error);
    container.innerHTML = `<div class="alert alert-danger">Erreur: ${error.message}</div>`;
  }
}

// Couleurs et labels pour les exemplaires
function getExemplaireStatutColor(statut) {
  const colors = { disponible: 'success', emprunte: 'warning', reserve: 'info', maintenance: 'secondary', perdu: 'danger', archive: 'dark' };
  return colors[statut] || 'secondary';
}

function getExemplaireStatutLabel(statut) {
  const labels = { disponible: 'Disponible', emprunte: 'Emprunte', reserve: 'Reserve', maintenance: 'Maintenance', perdu: 'Perdu', archive: 'Archive' };
  return labels[statut] || statut;
}

function getExemplaireEtatColor(etat) {
  const colors = { neuf: 'success', tres_bon: 'primary', bon: 'info', acceptable: 'warning', mauvais: 'danger' };
  return colors[etat] || 'secondary';
}

function getExemplaireEtatLabel(etat) {
  const labels = { neuf: 'Neuf', tres_bon: 'Tres bon', bon: 'Bon', acceptable: 'Acceptable', mauvais: 'Mauvais' };
  return labels[etat] || etat;
}

// Ouvrir modal creation exemplaire
function openCreateExemplaireModal() {
  document.getElementById('exemplaireModalTitle').textContent = 'Nouvel exemplaire';
  document.getElementById('exemplaireForm').reset();
  document.getElementById('exemplaireId').value = '';
  document.getElementById('exemplaire_etat').value = 'tres_bon';
  document.getElementById('exemplaire_statut').value = 'disponible';

  // Remplir le select des emplacements
  populateEmplacementSelect();

  if (!exemplaireModalInstance) {
    exemplaireModalInstance = new bootstrap.Modal(document.getElementById('exemplaireModal'));
  }
  exemplaireModalInstance.show();

  // Autofocus sur le champ code-barre après ouverture
  document.getElementById('exemplaireModal').addEventListener('shown.bs.modal', function focusHandler() {
    document.getElementById('exemplaire_code_barre').focus();
    this.removeEventListener('shown.bs.modal', focusHandler);
  });
}

// Remplir le select des emplacements
function populateEmplacementSelect() {
  const select = document.getElementById('exemplaire_emplacement');
  select.innerHTML = '<option value="">-- Aucun --</option>';
  if (refCache.emplacements && refCache.emplacements.length) {
    refCache.emplacements.forEach(emp => {
      const opt = document.createElement('option');
      opt.value = emp.id;
      opt.textContent = emp.libelle || emp.nom || `Emplacement ${emp.id}`;
      select.appendChild(opt);
    });
  }
}

// Editer un exemplaire
async function editExemplaire(id) {
  try {
    const ex = await apiRequest(`/exemplaires/livre/${id}`);

    document.getElementById('exemplaireModalTitle').textContent = `Exemplaire #${ex.numero_exemplaire || ex.id}`;
    document.getElementById('exemplaireId').value = ex.id;
    document.getElementById('exemplaire_code_barre').value = ex.code_barre || '';
    document.getElementById('exemplaire_etat').value = ex.etat || 'tres_bon';
    document.getElementById('exemplaire_statut').value = ex.statut || 'disponible';
    document.getElementById('exemplaire_prix_achat').value = ex.prix_achat || '';
    document.getElementById('exemplaire_date_acquisition').value = ex.date_acquisition ? ex.date_acquisition.split('T')[0] : '';
    document.getElementById('exemplaire_notes').value = ex.notes || '';

    // Remplir et selectionner l'emplacement
    populateEmplacementSelect();
    document.getElementById('exemplaire_emplacement').value = ex.emplacement_id || '';

    if (!exemplaireModalInstance) {
      exemplaireModalInstance = new bootstrap.Modal(document.getElementById('exemplaireModal'));
    }
    exemplaireModalInstance.show();
  } catch (error) {
    console.error('Erreur chargement exemplaire:', error);
    showToast('Erreur: ' + error.message, 'danger');
  }
}

// Sauvegarder un exemplaire
async function saveExemplaire() {
  const id = document.getElementById('exemplaireId').value;
  const data = {
    code_barre: document.getElementById('exemplaire_code_barre').value || null,
    etat: document.getElementById('exemplaire_etat').value,
    statut: document.getElementById('exemplaire_statut').value,
    emplacement_id: document.getElementById('exemplaire_emplacement').value || null,
    prix_achat: document.getElementById('exemplaire_prix_achat').value || null,
    date_acquisition: document.getElementById('exemplaire_date_acquisition').value || null,
    notes: document.getElementById('exemplaire_notes').value || null
  };

  try {
    if (id) {
      await exemplairesAPI.update('livre', id, data);
      showToast('Exemplaire modifie avec succes', 'success');
    } else {
      await exemplairesAPI.create('livres', currentArticleIdForExemplaires, data);
      showToast('Exemplaire cree avec succes', 'success');
    }
    exemplaireModalInstance.hide();
    loadExemplairesModal(currentArticleIdForExemplaires);
  } catch (error) {
    console.error('Erreur sauvegarde exemplaire:', error);
    showToast('Erreur: ' + error.message, 'danger');
  }
}

// Supprimer un exemplaire
async function deleteExemplaire(id) {
  if (!confirm('Supprimer cet exemplaire ?')) return;

  try {
    await exemplairesAPI.delete('livre', id);
    showToast('Exemplaire supprime', 'success');
    loadExemplairesModal(currentArticleIdForExemplaires);
  } catch (error) {
    console.error('Erreur suppression exemplaire:', error);
    showToast('Erreur: ' + error.message, 'danger');
  }
}

// Scanner un code-barre pour l'exemplaire (placeholder)
function scanExemplaireBarcode() {
  document.getElementById('exemplaire_code_barre').focus();
  showToast('Scannez le code-barre avec votre scanner', 'info');
}


// ==================== ENRICHISSEMENT ====================

let currentEnrichmentData = null;

// Mapping des champs entre API et formulaire
const fieldMapping = {
  titre: { formId: 'titre', label: 'Titre' },
  sous_titre: { formId: 'sous_titre', label: 'Sous-titre' },
  annee_publication: { formId: 'annee_publication', label: 'Annee' },
  nombre_pages: { formId: 'nb_pages', label: 'Pages' },
  nb_pages: { formId: 'nb_pages', label: 'Pages' },
  isbn: { formId: 'isbn', label: 'ISBN' },
  description: { formId: 'resume', label: 'Resume', isResume: true },
  image_url: { formId: 'image_url', label: 'Couverture' },
  editeur: { formId: null, label: 'Editeur', isEditeur: true },
  auteurs: { formId: null, label: 'Auteur(s)', isAuteurs: true }
};

// Afficher la barre d'enrichissement avec les APIs disponibles
async function showEnrichmentBar(livre) {
  const bar = document.getElementById('enrichmentBar');
  const buttonsContainer = document.getElementById('enrichmentButtons');

  // Recuperer les APIs configurees pour les livres
  try {
    const token = localStorage.getItem('authToken') || localStorage.getItem('token');
    const response = await fetch('/api/lookup/providers?collection=livre', {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!response.ok) {
      bar.classList.add('d-none');
      return;
    }

    const data = await response.json();
    const providers = data.providers || [];

    if (providers.length === 0) {
      bar.classList.add('d-none');
      return;
    }

    // Generer les boutons
    buttonsContainer.innerHTML = providers.map(p => `
      <button type="button" class="btn btn-sm btn-outline-primary" onclick="enrichFromAPI('${p.provider}', '${p.libelle}')" data-provider="${p.provider}">
        <i class="bi bi-cloud-download me-1"></i>${p.libelle}
      </button>
    `).join('');

    bar.classList.remove('d-none');
    document.getElementById('enrichmentStatus').classList.add('d-none');

  } catch (error) {
    console.error('Erreur chargement APIs:', error);
    bar.classList.add('d-none');
  }
}

// Enrichir depuis une API specifique
async function enrichFromAPI(provider, providerLabel) {
  const isbn = document.getElementById('isbn').value || document.getElementById('code_ean').value;
  const titre = document.getElementById('titre').value;

  // Si pas d'ISBN ni d'EAN, chercher par titre
  if (!isbn) {
    if (!titre || titre.length < 2) {
      showToast('Aucun ISBN/EAN ni titre pour effectuer la recherche', 'warning');
      return;
    }
    // Recherche par titre
    await searchByTitle(provider, providerLabel, titre);
    return;
  }

  // Mettre le bouton en loading
  const btn = document.querySelector(`[data-provider="${provider}"]`);
  const originalHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Recherche...';

  // Nettoyer les anciens highlights
  clearEnrichmentHighlights();

  try {
    const token = localStorage.getItem('authToken') || localStorage.getItem('token');
    const response = await fetch(`/api/lookup/search?code=${encodeURIComponent(isbn)}&collection=livre&provider=${provider}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!response.ok) {
      throw new Error('Erreur API');
    }

    const result = await response.json();

    if (!result.found || !result.data) {
      showToast(`Aucun resultat trouve sur ${providerLabel}`, 'warning');
      return;
    }

    currentEnrichmentData = result.data;
    showToast(`Donnees recuperees depuis ${providerLabel}`, 'success');

    // Comparer et afficher les differences
    compareAndHighlight(result.data, provider);

    // Afficher la legende
    document.getElementById('enrichmentStatus').classList.remove('d-none');

  } catch (error) {
    showToast(`Erreur lors de l'enrichissement: ${error.message}`, 'danger');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

// Recherche par titre avec resultats multiples
async function searchByTitle(provider, providerLabel, titre) {
  // Mettre le bouton en loading
  const btn = document.querySelector(`[data-provider="${provider}"]`);
  const originalHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Recherche par titre...';

  // Nettoyer les anciens highlights
  clearEnrichmentHighlights();

  try {
    const token = localStorage.getItem('authToken') || localStorage.getItem('token');
    const response = await fetch('/api/lookup/title/search', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: titre,
        collection: 'livre',
        maxResults: 10,
        provider: provider
      })
    });

    if (!response.ok) {
      throw new Error('Erreur API');
    }

    const result = await response.json();

    if (!result.found || !result.results || result.results.length === 0) {
      showToast(`Aucun resultat trouve sur ${providerLabel} pour "${titre}"`, 'warning');
      return;
    }

    // Si un seul resultat, l'appliquer directement
    if (result.results.length === 1) {
      applyTitleSearchResult(result.results[0], provider, providerLabel);
      return;
    }

    // Plusieurs resultats -> ouvrir le modal de selection
    pendingTitleSearchResults = result.results;
    pendingTitleSearchProvider = { provider, providerLabel };
    showTitleSearchResultsModal(result.results, titre);

  } catch (error) {
    showToast(`Erreur lors de la recherche par titre: ${error.message}`, 'danger');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

// Afficher le modal de selection des resultats
function showTitleSearchResultsModal(results, searchTitle) {
  const container = document.getElementById('titleSearchResults');
  const info = document.getElementById('titleSearchInfo');

  info.innerHTML = `<i class="bi bi-info-circle me-1"></i>
    ${results.length} resultat(s) trouve(s) pour "<strong>${escapeHtml(searchTitle)}</strong>".
    Selectionnez celui qui correspond au livre.`;

  container.innerHTML = results.map((r, index) => {
    const display = r._display || r;
    const providerBadge = r.provider ? `<span class="badge bg-secondary me-2">${r.provider.toUpperCase()}</span>` : '';
    return `
      <a href="#" class="list-group-item list-group-item-action" onclick="selectTitleSearchResult(${index}); return false;">
        <div class="d-flex w-100 align-items-start">
          ${display.image_url ?
            `<img src="${display.image_url}" alt="" class="me-3" style="width: 50px; height: 70px; object-fit: cover; border-radius: 4px;">` :
            `<div class="me-3 d-flex align-items-center justify-content-center bg-secondary text-white" style="width: 50px; height: 70px; border-radius: 4px;"><i class="bi bi-book"></i></div>`
          }
          <div class="flex-grow-1">
            <div class="d-flex w-100 justify-content-between">
              <h6 class="mb-1">${providerBadge}${escapeHtml(display.titre || r.titre || 'Sans titre')}</h6>
              <small class="text-muted">${display.annee || r.annee_publication || ''}</small>
            </div>
            <p class="mb-1 text-muted small">
              ${display.auteurs || (r.auteurs && r.auteurs.join(', ')) || 'Auteur inconnu'}
            </p>
            <small class="text-muted">
              ${display.editeur || r.editeur || ''}
              ${display.isbn || r.isbn ? ` - ISBN: ${display.isbn || r.isbn}` : ''}
            </small>
          </div>
        </div>
      </a>
    `;
  }).join('');

  // Ouvrir le modal
  if (!titleSearchModalInstance) {
    titleSearchModalInstance = new bootstrap.Modal(document.getElementById('titleSearchResultsModal'));
  }
  titleSearchModalInstance.show();
}

// Selectionner un resultat de recherche par titre
function selectTitleSearchResult(index) {
  const result = pendingTitleSearchResults[index];
  const { provider, providerLabel } = pendingTitleSearchProvider;

  // Fermer le modal
  if (titleSearchModalInstance) {
    titleSearchModalInstance.hide();
  }

  // Appliquer le resultat
  applyTitleSearchResult(result, provider, providerLabel);

  // Nettoyer
  pendingTitleSearchResults = [];
  pendingTitleSearchProvider = null;
}

// Appliquer un resultat de recherche par titre
function applyTitleSearchResult(result, provider, providerLabel) {
  currentEnrichmentData = result;
  showToast(`Donnees recuperees depuis ${providerLabel}`, 'success');

  // Comparer et afficher les differences
  compareAndHighlight(result, provider);

  // Afficher la legende
  document.getElementById('enrichmentStatus').classList.remove('d-none');
}

// Comparer les donnees API avec le formulaire et surligner
function compareAndHighlight(apiData, provider) {
  for (const [apiField, config] of Object.entries(fieldMapping)) {
    const apiValue = apiData[apiField];

    // Si pas de valeur API, ignorer
    if (apiValue === null || apiValue === undefined || apiValue === '') continue;

    // Cas special: description BNF va dans notes, pas resume
    if (config.isResume && provider === 'bnf') {
      // BNF: description = infos techniques -> notes
      highlightField('notes', apiValue, 'Notes BNF', provider);
      continue;
    }

    // Cas special: editeur (TomSelect)
    if (config.isEditeur) {
      highlightEditeur(apiValue);
      continue;
    }

    // Cas special: auteurs (TomSelect)
    if (config.isAuteurs && Array.isArray(apiValue)) {
      highlightAuteurs(apiValue);
      continue;
    }

    if (!config.formId) continue;

    const formElement = document.getElementById(config.formId);
    if (!formElement) continue;

    const formValue = formElement.value || '';
    const apiValueStr = String(apiValue).trim();
    const formValueStr = String(formValue).trim();

    highlightField(config.formId, apiValueStr, config.label, provider, formValueStr);
  }
}

// Surligner un champ avec la difference
function highlightField(fieldId, apiValue, label, provider, currentValue = null) {
  const element = document.getElementById(fieldId);
  if (!element) return;

  const container = element.closest('.mb-3') || element.closest('.col-md-4') || element.closest('.col-md-6') || element.parentElement;
  if (!container) return;

  // Supprimer l'ancien highlight s'il existe
  const existingDiff = container.querySelector('.enrichment-diff');
  if (existingDiff) existingDiff.remove();

  const current = currentValue !== null ? currentValue : (element.value || '');

  // Comparer les valeurs
  const isSame = current.toLowerCase().trim() === apiValue.toLowerCase().trim();
  const isEmpty = !current.trim();

  if (isSame && !isEmpty) {
    // Valeur identique -> cadre vert
    element.classList.remove('border-warning', 'bg-warning-subtle');
    element.classList.add('border-success', 'bg-success-subtle');
    element.style.borderWidth = '2px';
  } else {
    // Valeur differente -> cadre jaune + afficher la difference
    element.classList.remove('border-success', 'bg-success-subtle');
    element.classList.add('border-warning', 'bg-warning-subtle');
    element.style.borderWidth = '2px';

    // Afficher la valeur API en dessous
    const diffDiv = document.createElement('div');
    diffDiv.className = 'enrichment-diff mt-1 p-2 bg-warning bg-opacity-25 rounded small';
    diffDiv.style.cursor = 'pointer';
    diffDiv.innerHTML = `
      <div class="d-flex justify-content-between align-items-start">
        <div>
          <strong class="text-warning-emphasis"><i class="bi bi-cloud me-1"></i>${provider.toUpperCase()}:</strong>
          <span class="text-dark">${escapeHtml(apiValue.substring(0, 200))}${apiValue.length > 200 ? '...' : ''}</span>
        </div>
        <button type="button" class="btn btn-sm btn-warning ms-2" onclick="applyEnrichmentValue('${fieldId}', this)" title="Appliquer cette valeur">
          <i class="bi bi-check-lg"></i>
        </button>
      </div>
    `;
    diffDiv.dataset.value = apiValue;

    container.appendChild(diffDiv);
  }
}

// Appliquer une valeur d'enrichissement
function applyEnrichmentValue(fieldId, buttonElement) {
  const diffDiv = buttonElement.closest('.enrichment-diff');
  const value = diffDiv.dataset.value;
  const element = document.getElementById(fieldId);

  if (element) {
    element.value = value;
    // Passer en vert
    element.classList.remove('border-warning', 'bg-warning-subtle');
    element.classList.add('border-success', 'bg-success-subtle');
  }

  // Supprimer le bloc de difference
  diffDiv.remove();
}

// Surligner les editeurs
function highlightEditeur(editeur) {
  if (!editeur || !tsEditeurs) return;

  const currentValues = tsEditeurs.getValue();
  const container = document.getElementById('select_editeurs').closest('.col-md-6') || document.getElementById('select_editeurs').parentElement;

  // Supprimer l'ancien highlight
  const existingDiff = container.querySelector('.enrichment-diff');
  if (existingDiff) existingDiff.remove();

  // Verifier si l'editeur est deja present
  const editeurNom = typeof editeur === 'string' ? editeur : editeur.nom;
  const alreadyHas = currentValues.some(v => {
    const opt = tsEditeurs.options[v];
    return opt && opt.text.toLowerCase() === editeurNom.toLowerCase();
  });

  const tsWrapper = container.querySelector('.ts-wrapper');
  if (alreadyHas) {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
  } else if (editeurNom) {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-warning)';

    const diffDiv = document.createElement('div');
    diffDiv.className = 'enrichment-diff mt-1 p-2 bg-warning bg-opacity-25 rounded small';
    diffDiv.innerHTML = `
      <div class="d-flex justify-content-between align-items-center">
        <span><i class="bi bi-building me-1"></i><strong>API:</strong> ${escapeHtml(editeurNom)}</span>
        <button type="button" class="btn btn-sm btn-warning" onclick="applyEnrichmentEditeur('${escapeHtml(editeurNom)}')" title="Ajouter cet editeur">
          <i class="bi bi-plus-lg"></i>
        </button>
      </div>
    `;
    container.appendChild(diffDiv);
  }
}

function applyEnrichmentEditeur(editeurNom) {
  if (!tsEditeurs) return;
  tsEditeurs.addOption({ value: 'new_' + editeurNom, text: editeurNom });
  tsEditeurs.addItem('new_' + editeurNom);

  // Supprimer le bloc et passer en vert
  const container = document.getElementById('select_editeurs').closest('.col-md-6') || document.getElementById('select_editeurs').parentElement;
  const diffDiv = container.querySelector('.enrichment-diff');
  if (diffDiv) diffDiv.remove();

  const tsWrapper = container.querySelector('.ts-wrapper');
  if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
}

// Surligner les auteurs (propose d'ajouter comme contributeurs avec leur role)
function highlightAuteurs(auteurs) {
  if (!auteurs || !auteurs.length) return;

  const container = document.getElementById('contributeurs-container').closest('.card-body');
  if (!container) return;

  // Supprimer l'ancien highlight
  const existingDiff = container.querySelector('.enrichment-diff');
  if (existingDiff) existingDiff.remove();

  // Recuperer les noms des contributeurs actuels
  const currentNames = [];
  document.querySelectorAll('.contributeur-row .contributeur-select').forEach(select => {
    const ts = select.tomselect;
    if (ts) {
      const val = ts.getValue();
      const opt = ts.options[val];
      if (opt) currentNames.push(opt.text.toLowerCase());
    }
  });

  const newAuteurs = [];
  for (const auteur of auteurs) {
    let auteurNom, auteurRole;
    if (typeof auteur === 'string') {
      auteurNom = cleanBNFAuthor(auteur).fullName;
      auteurRole = 'auteur';
    } else if (typeof auteur === 'object' && auteur.nom) {
      // Nouveau format avec {nom, prenom, role}
      auteurNom = auteur.prenom ? `${auteur.prenom} ${auteur.nom}` : auteur.nom;
      auteurRole = auteur.role || 'auteur';
    } else {
      auteurNom = auteur.fullName || `${auteur.prenom || ''} ${auteur.nom || ''}`.trim();
      auteurRole = auteur.role || 'auteur';
    }
    if (!auteurNom) continue;

    if (!currentNames.includes(auteurNom.toLowerCase())) {
      newAuteurs.push({ nom: auteurNom, role: auteurRole });
    }
  }

  if (newAuteurs.length === 0) {
    // Tous les auteurs sont deja presents
    container.style.border = '2px solid var(--bs-success)';
    container.style.borderRadius = '0.375rem';
  } else {
    container.style.border = '2px solid var(--bs-warning)';
    container.style.borderRadius = '0.375rem';

    // Afficher avec le role si different d'auteur
    const displayNames = newAuteurs.map(a => {
      if (a.role && a.role !== 'auteur') {
        return `${escapeHtml(a.nom)} (${a.role})`;
      }
      return escapeHtml(a.nom);
    }).join(', ');

    const diffDiv = document.createElement('div');
    diffDiv.className = 'enrichment-diff mt-2 p-2 bg-warning bg-opacity-25 rounded small';
    diffDiv.innerHTML = `
      <div class="d-flex justify-content-between align-items-center">
        <span><i class="bi bi-person me-1"></i><strong>API:</strong> ${displayNames}</span>
        <button type="button" class="btn btn-sm btn-warning" onclick="applyEnrichmentAuteurs()" title="Ajouter ces contributeurs">
          <i class="bi bi-plus-lg"></i>
        </button>
      </div>
    `;
    diffDiv.dataset.auteurs = JSON.stringify(newAuteurs);
    container.appendChild(diffDiv);
  }
}

function applyEnrichmentAuteurs() {
  const container = document.getElementById('contributeurs-container').closest('.card-body');
  if (!container) return;

  const diffDiv = container.querySelector('.enrichment-diff');
  if (!diffDiv) return;

  const auteurs = JSON.parse(diffDiv.dataset.auteurs || '[]');
  for (const auteur of auteurs) {
    // Le format peut etre {nom, role} ou une simple string (ancien format)
    if (typeof auteur === 'object' && auteur.nom) {
      addContributeurRowWithName(auteur.nom, auteur.role || 'auteur');
    } else {
      addContributeurRowWithName(auteur, 'auteur');
    }
  }

  diffDiv.remove();
  container.style.border = '2px solid var(--bs-success)';
}

// Ajouter une ligne contributeur avec un nom (nouveau)
function addContributeurRowWithName(nom, role = 'auteur') {
  const container = document.getElementById('contributeurs-container');
  const noContrib = document.getElementById('no-contributeurs');
  if (noContrib) noContrib.classList.add('d-none');

  const rowId = ++contributeurRowId;

  const roleOptions = refCache.rolesContributeurs.map(r => {
    const selected = r.code === role ? 'selected' : '';
    return `<option value="${r.code}" ${selected}>${escapeHtml(r.libelle)}</option>`;
  }).join('');

  const row = document.createElement('div');
  row.className = 'row g-2 mb-2 align-items-center contributeur-row';
  row.id = `contributeur-row-${rowId}`;
  row.innerHTML = `
    <div class="col-md-6">
      <select class="form-select form-select-sm contributeur-select" data-row="${rowId}">
      </select>
    </div>
    <div class="col-md-4">
      <select class="form-select form-select-sm role-select" data-row="${rowId}">
        ${roleOptions}
      </select>
    </div>
    <div class="col-md-2">
      <button type="button" class="btn btn-sm btn-outline-danger w-100" onclick="removeContributeurRow(${rowId})">
        <i class="bi bi-trash"></i>
      </button>
    </div>
  `;

  container.appendChild(row);

  // Preparer les options pour TomSelect
  const tsOptions = refCache.auteurs.map(a => ({
    value: String(a.id),
    text: a.prenom ? `${a.prenom} ${a.nom}` : a.nom
  }));

  // Initialiser TomSelect
  const ts = new TomSelect(row.querySelector('.contributeur-select'), {
    create: true,
    createOnBlur: true,
    persist: false,
    maxItems: 1,
    placeholder: 'Rechercher ou creer...',
    options: tsOptions
  });

  // Ajouter et selectionner le nouveau nom
  ts.addOption({ value: 'new_' + nom, text: nom });
  ts.setValue('new_' + nom);
}

// Nettoyer tous les highlights d'enrichissement
function clearEnrichmentHighlights() {
  // Supprimer les classes de highlight des inputs
  document.querySelectorAll('.border-success, .border-warning').forEach(el => {
    el.classList.remove('border-success', 'border-warning', 'bg-success-subtle', 'bg-warning-subtle');
    el.style.borderWidth = '';
  });

  // Supprimer les blocs de difference
  document.querySelectorAll('.enrichment-diff').forEach(el => el.remove());

  // Nettoyer les TomSelect wrappers
  document.querySelectorAll('.ts-wrapper').forEach(el => {
    el.style.border = '';
  });

  // Nettoyer la bordure du container contributeurs
  const contribContainer = document.getElementById('contributeurs-container');
  if (contribContainer) {
    const cardBody = contribContainer.closest('.card-body');
    if (cardBody) {
      cardBody.style.border = '';
    }
  }

  document.getElementById('enrichmentStatus').classList.add('d-none');
  currentEnrichmentData = null;
}

// Init
document.addEventListener('DOMContentLoaded', async () => {
  initTemplate('livres');

  // Initialiser la pagination
  pagination = new Pagination({
    module: 'livres',
    containerId: 'paginationControls',
    onPageChange: (page, limit) => loadLivres(page, limit),
    onViewModeChange: (mode) => renderLivres(livres),
    onActionsToggle: (visible) => renderLivres(livres),
    showViewToggle: true,
    showActionsToggle: true
  });

  // Delete confirmation button handler
  document.getElementById('btnConfirmDelete').addEventListener('click', confirmDelete);

  // Nettoyer les couleurs d'enrichissement a la fermeture de la modale
  document.getElementById('livreModal').addEventListener('hidden.bs.modal', () => {
    clearEnrichmentHighlights();
  });

  await loadReferentiels();
  initTomSelects();
  loadLivres();
});


// ========== Bloc notice / exemplaires (partage) ==========
document.addEventListener('DOMContentLoaded', () => {
  if (typeof NoticeExemplaires !== 'undefined') {
    NoticeExemplaires.init('livre', {
      onManage: (article) => openExemplairesModal(article.id, article.titre),
      onOpen: (article) => editLivre(article.id),
      onAdded: () => loadLivres()
    });
  }
});
