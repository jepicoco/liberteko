/**
 * disques.html — logique de page (extraite du script inline)
 * Dépend de : utils.js, api-admin.js, admin-template.js (chargés avant ce fichier)
 */

let disques = [];
let searchTimeout = null;
let modalInstance = null;
let viewModalInstance = null;
let deleteModalInstance = null;
let disqueToDelete = null;
let pagination = null;

// Exemplaires
let exemplaireModalInstance = null;
let exemplairesListModalInstance = null;
let currentArticleIdForExemplaires = null;
let exemplairesLoaded = false;

// Tom-Select instances
let tsGenres, tsLabel;

// Referentiels cache
const refCache = {
  genres: [],
  formats: [],
  labels: [],
  emplacements: [],
  artistes: []
};

// Load disques
async function loadDisques(page = null, limit = null) {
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

    const data = await disquesAPI.getAll(params);
    disques = data.disques || [];

    // Mettre a jour la pagination si disponible
    if (pagination && data.pagination) {
      pagination.update(data.pagination);
    }

    renderDisques(disques);
  } catch (error) {
    console.error('Error loading disques:', error);
    document.getElementById('disquesList').innerHTML = `
      <div class="alert alert-danger">
        Erreur lors du chargement des disques: ${error.message}
      </div>
    `;
  }
}

// Load référentiels
async function loadReferentiels() {
  try {
    const [genres, formats, labels, emplacements, artistes] = await Promise.all([
      disquesAPI.getGenres(),
      disquesAPI.getFormats(),
      disquesAPI.getLabels(),
      disquesAPI.getEmplacements(),
      disquesAPI.getArtistes()
    ]);

    refCache.genres = genres.genres || genres || [];
    refCache.formats = formats.formats || formats || [];
    refCache.labels = labels.labels || labels || [];
    refCache.emplacements = emplacements.emplacements || emplacements || [];
    refCache.artistes = artistes.artistes || artistes || [];

    populateFilters();
    populateFormSelects();
  } catch (error) {
    console.error('Error loading referentiels:', error);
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
  formatSelect.innerHTML = '<option value="">-- Selectionner --</option>';
  refCache.formats.forEach(f => {
    formatSelect.innerHTML += `<option value="${f.id}">${f.nom}</option>`;
  });

  const emplacementSelect = document.getElementById('emplacement_id');
  emplacementSelect.innerHTML = '<option value="">-- Selectionner --</option>';
  refCache.emplacements.forEach(e => {
    const codeText = e.code ? `[${e.code}] ` : '';
    emplacementSelect.innerHTML += `<option value="${e.id}" data-couleur="${e.couleur || '#6c757d'}" data-icone="${e.icone || 'geo-alt'}">${codeText}${e.libelle}</option>`;
  });
}

// Helper pour creer un nouveau referentiel via TomSelect
async function createReferentielDisque(type, input, callback) {
  try {
    let result;
    const nom = input.trim();

    if (type === 'genre') {
      result = await disquesAPI.createGenre({ nom, actif: true });
      refCache.genres.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'label') {
      result = await disquesAPI.createLabel({ nom, actif: true });
      refCache.labels.push(result);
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
    create: (input, callback) => createReferentielDisque('genre', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsLabel = new TomSelect('#select_label', {
    options: refCache.labels.map(l => ({ value: l.id, text: l.nom })),
    create: (input, callback) => createReferentielDisque('label', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });
}

function clearTomSelects() {
  if (tsGenres) tsGenres.clear();
  if (tsLabel) tsLabel.clear();
}

function renderDisques(list) {
  const container = document.getElementById('disquesList');
  const viewMode = pagination ? pagination.getViewMode() : 'list';
  const actionsVisible = pagination ? pagination.getActionsVisible() : false;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <p class="text-center text-secondary p-4">
        <i class="bi bi-vinyl fs-1 d-block mb-2"></i>
        Aucun disque trouve
      </p>
    `;
    return;
  }

  if (viewMode === 'cards') {
    // Vue cartes
    container.innerHTML = `
      <div class="cards-grid">
        ${list.map(disque => `
          <div class="item-card status-${disque.statut || 'disponible'}" onclick="viewDisque(${disque.id})" style="cursor:pointer;">
            <div class="card-img-wrapper">
              ${disque.image_url
                ? `<img src="${disque.image_url}" class="card-img-top" alt="${escapeHtml(disque.titre)}" onerror="this.outerHTML='<div class=card-img-placeholder><i class=bi bi-vinyl></i></div>'">`
                : '<div class="card-img-placeholder"><i class="bi bi-vinyl"></i></div>'
              }
              ${NoticeExemplaires.badgeDispo(disque, 'status-badge')}
            </div>
            <div class="card-body">
              <h6 class="card-title text-truncate" title="${escapeHtml(disque.titre)}">${escapeHtml(disque.titre)}</h6>
              <p class="card-text mb-1">
                ${disque.artistesRef?.length
                  ? disque.artistesRef.map(a => a.nom_scene || (a.prenom ? `${a.prenom} ${a.nom}` : a.nom)).slice(0, 2).join(', ')
                  : '-'}
              </p>
              <p class="card-text">
                ${disque.annee_sortie || '-'}
                ${disque.formatRef ? `<span class="badge format-badge ${getFormatClass(disque.formatRef.nom)}">${disque.formatRef.nom}</span>` : ''}
              </p>
            </div>
            ${actionsVisible ? `
            <div class="card-actions">
              <div class="btn-group btn-group-sm w-100">
                <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewDisque(${disque.id})" title="Voir">
                  <i class="bi bi-eye"></i>
                </button>
                <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editDisque(${disque.id})" title="Modifier">
                  <i class="bi bi-pencil"></i>
                </button>
                <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${disque.id}, '${escapeHtml(disque.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                  <i class="bi bi-boxes"></i>
                </button>
                <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${disque.id})" title="Imprimer">
                  <i class="bi bi-printer"></i>
                </button>
                <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteDisque(${disque.id}, '${escapeHtml(disque.titre).replace(/'/g, "\\'")}')" title="Supprimer">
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
            <th style="width:60px;"></th>
            <th>Code</th>
            <th>Titre</th>
            <th>Artiste(s)</th>
            <th>Annee</th>
            <th>Format</th>
            <th>Genres</th>
            <th>Statut</th>
            ${actionsVisible ? '<th>Actions</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${list.map(disque => `
            <tr class="disque-row" onclick="viewDisque(${disque.id})" style="cursor:pointer;">
              <td>
                ${disque.image_url
                  ? `<img src="${disque.image_url}" alt="${escapeHtml(disque.titre)}" class="disque-cover" onerror="this.outerHTML='<div class=disque-cover-placeholder><i class=bi bi-vinyl></i></div>'">`
                  : '<div class="disque-cover-placeholder"><i class="bi bi-vinyl"></i></div>'
                }
              </td>
              <td><code class="text-muted small">${disque.code_barre || '-'}</code></td>
              <td>
                <strong>${escapeHtml(disque.titre)}</strong>
                ${disque.titre_original && disque.titre_original !== disque.titre
                  ? `<br><small class="text-muted">${escapeHtml(disque.titre_original)}</small>`
                  : ''}
              </td>
              <td>
                ${disque.artistesRef?.length
                  ? disque.artistesRef.map(a => a.nom_scene || (a.prenom ? `${a.prenom} ${a.nom}` : a.nom)).join(', ')
                  : '-'}
              </td>
              <td>${disque.annee_sortie || '-'}</td>
              <td>
                ${disque.formatRef
                  ? `<span class="badge format-badge ${getFormatClass(disque.formatRef.nom)}">${disque.formatRef.nom}</span>`
                  : '-'}
              </td>
              <td>
                ${disque.genresRef?.length
                  ? disque.genresRef.slice(0, 2).map(g => `<span class="badge bg-info badge-ref">${g.nom}</span>`).join('') + (disque.genresRef.length > 2 ? `<span class="badge bg-secondary badge-ref">+${disque.genresRef.length - 2}</span>` : '')
                  : '-'}
              </td>
              <td>${NoticeExemplaires.badgeDispo(disque)}</td>
              ${actionsVisible ? `
              <td>
                <div class="btn-group btn-group-sm">
                  <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewDisque(${disque.id})" title="Voir">
                    <i class="bi bi-eye"></i>
                  </button>
                  <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editDisque(${disque.id})" title="Modifier">
                    <i class="bi bi-pencil"></i>
                  </button>
                  <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${disque.id}, '${escapeHtml(disque.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                    <i class="bi bi-boxes"></i>
                  </button>
                  <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${disque.id})" title="Imprimer">
                    <i class="bi bi-printer"></i>
                  </button>
                  <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteDisque(${disque.id}, '${escapeHtml(disque.titre).replace(/'/g, "\\'")}')" title="Supprimer">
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
  barcodesAPI.printDisqueLabel(id);
}

function getFormatClass(formatName) {
  if (!formatName) return '';
  const lower = formatName.toLowerCase();
  if (lower.includes('vinyl') || lower.includes('33') || lower.includes('45') || lower.includes('78')) return 'format-vinyl';
  if (lower.includes('cd')) return 'format-cd';
  if (lower.includes('cassette') || lower.includes('k7')) return 'format-cassette';
  return '';
}

function formatStatut(statut) {
  const map = {
    'disponible': '<span class="badge bg-success">Disponible</span>',
    'emprunte': '<span class="badge bg-warning text-dark">Emprunte</span>',
    'maintenance': '<span class="badge bg-info">Maintenance</span>',
    'perdu': '<span class="badge bg-danger">Perdu</span>',
    'archive': '<span class="badge bg-secondary">Archive</span>'
  };
  return map[statut] || statut;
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
    'tres_bon': 'Tres bon',
    'bon': 'Bon',
    'acceptable': 'Acceptable',
    'mauvais': 'Mauvais'
  };
  return labels[etat] || etat;
}


function handleSearch() {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    if (pagination) pagination.reset();
    loadDisques();
  }, 500);
}

// ========== Artistes management ==========

function addArtisteRow(artisteId = '', role = '') {
  const container = document.getElementById('artistesContainer');
  const rowId = Date.now();

  const row = document.createElement('div');
  row.className = 'row mb-2 artiste-row';
  row.id = `artiste-row-${rowId}`;
  row.innerHTML = `
    <div class="col-md-6">
      <select class="form-select artiste-select">
        <option value="">Selectionner un artiste</option>
        ${refCache.artistes.map(a => `
          <option value="${a.id}" ${a.id == artisteId ? 'selected' : ''}>
            ${a.nom_scene || (a.prenom ? `${a.prenom} ${a.nom}` : a.nom)}
          </option>
        `).join('')}
      </select>
    </div>
    <div class="col-md-4">
      <input type="text" class="form-control artiste-role" placeholder="Role (principal, featuring...)" value="${escapeHtml(role)}">
    </div>
    <div class="col-md-2">
      <button type="button" class="btn btn-outline-danger" onclick="removeArtisteRow(${rowId})">
        <i class="bi bi-trash"></i>
      </button>
    </div>
  `;

  container.appendChild(row);
}

function removeArtisteRow(rowId) {
  const row = document.getElementById(`artiste-row-${rowId}`);
  if (row) row.remove();
}

function getArtistesFromForm() {
  const artistes = [];
  document.querySelectorAll('.artiste-row').forEach(row => {
    const select = row.querySelector('.artiste-select');
    const roleInput = row.querySelector('.artiste-role');

    if (select.value) {
      artistes.push({
        id: parseInt(select.value),
        role: roleInput.value || 'principal'
      });
    }
  });
  return artistes;
}

// ========== Modal functions ==========

function openCreateModal() {
  document.getElementById('modalTitle').textContent = 'Nouveau disque';
  document.getElementById('disqueForm').reset();
  document.getElementById('disqueId').value = '';

  clearTomSelects();
  document.getElementById('artistesContainer').innerHTML = '';
  addArtisteRow();
  NoticeExemplaires.setMode(false);

  // Show first tab
  const firstTab = document.querySelector('#disqueModal .nav-link');
  bootstrap.Tab.getOrCreateInstance(firstTab).show();

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('disqueModal'));
  }
  modalInstance.show();
}

function closeModal() {
  if (modalInstance) {
    modalInstance.hide();
  }
}

async function viewDisque(id) {
  try {
    const disque = await disquesAPI.getById(id);

    // Reset exemplaires state
    exemplairesLoaded = false;
    currentArticleIdForExemplaires = id;

    const content = document.getElementById('viewDisqueContent');
    content.innerHTML = `
      <!-- Contenu Details -->
      <div id="view-tab-details">
          <div class="row">
            <div class="col-md-4 text-center">
              ${disque.image_url
                ? `<img src="${disque.image_url}" alt="${escapeHtml(disque.titre)}" class="img-fluid rounded mb-3" style="max-height: 250px;">`
                : '<div class="bg-secondary rounded d-flex align-items-center justify-content-center mb-3" style="height: 250px; width: 250px; margin: 0 auto;"><i class="bi bi-vinyl text-white" style="font-size: 4rem;"></i></div>'
              }
            </div>
            <div class="col-md-8">
              <h4>${escapeHtml(disque.titre)}</h4>
              ${disque.titre_original && disque.titre_original !== disque.titre
                ? `<p class="text-muted fst-italic">${escapeHtml(disque.titre_original)}</p>`
                : ''}

              ${disque.artistesRef?.length ? `
                <p class="mb-2">
                  <strong><i class="bi bi-person-fill me-1"></i>Artiste(s):</strong>
                  ${disque.artistesRef.map(a => a.nom_scene || (a.prenom ? `${a.prenom} ${a.nom}` : a.nom)).join(', ')}
                </p>
              ` : ''}

              <div class="mb-3">
                ${disque.annee_sortie ? `<span class="badge bg-secondary me-2">${disque.annee_sortie}</span>` : ''}
                ${disque.nb_pistes ? `<span class="badge bg-secondary me-2">${disque.nb_pistes} pistes</span>` : ''}
                ${disque.duree_totale ? `<span class="badge bg-secondary me-2">${disque.duree_totale} min</span>` : ''}
                ${disque.formatRef ? `<span class="badge format-badge ${getFormatClass(disque.formatRef.nom)}">${disque.formatRef.nom}</span>` : ''}
              </div>

              ${disque.description ? `<p>${escapeHtml(disque.description)}</p>` : ''}

              ${disque.genresRef?.length ? `
                <p><strong><i class="bi bi-tags me-1"></i>Genres:</strong>
                  ${disque.genresRef.map(g => `<span class="badge bg-info me-1">${g.nom}</span>`).join('')}
                </p>
              ` : ''}

              ${disque.labelRef ? `
                <p><strong><i class="bi bi-building me-1"></i>Label:</strong> ${disque.labelRef.nom}</p>
              ` : ''}

              <hr>

              <div class="row small text-muted">
                <div class="col-6">
                  <p class="mb-1"><strong>Emplacement:</strong> ${disque.emplacementRef ? `
                    <span class="d-inline-flex align-items-center gap-1">
                      <span style="width:10px;height:10px;border-radius:50%;background:${disque.emplacementRef.couleur || '#6c757d'};display:inline-block;"></span>
                      <i class="bi bi-${disque.emplacementRef.icone || 'geo-alt'}" style="color:${disque.emplacementRef.couleur || '#6c757d'};"></i>
                      ${disque.emplacementRef.code ? `[${disque.emplacementRef.code}]` : ''} ${disque.emplacementRef.libelle}
                    </span>
                  ` : '-'}</p>
                  <p class="mb-1"><strong>Code-barres:</strong> ${disque.code_barre || '-'}</p>
                  <p class="mb-1"><strong>N catalogue:</strong> ${disque.catalogue_number || '-'}</p>
                </div>
                <div class="col-6">
                  <p class="mb-1"><strong>Statut:</strong> ${formatStatut(disque.statut)}</p>
                  <p class="mb-1"><strong>Etat:</strong> ${getEtatLabel(disque.etat)}</p>
                  <p class="mb-1"><strong>Emprunts:</strong> ${disque.nb_emprunts || 0}</p>
                </div>
              </div>
            </div>
          </div>
          <div id="thematiques-container-${id}" class="mt-3">
            <!-- Thematiques IA chargees dynamiquement -->
          </div>
        </div>
    `;

    document.getElementById('btnEditFromView').onclick = () => {
      if (viewModalInstance) viewModalInstance.hide();
      editDisque(id);
    };

    // Charger les thematiques IA si le module est actif
    if (typeof isModuleActive === 'function' && isModuleActive('recherche_ia')) {
      const themContainer = document.getElementById(`thematiques-container-${id}`);
      themContainer.innerHTML = await ThematiquesArticle.renderSection('disque', id, true);
    }

    if (!viewModalInstance) {
      viewModalInstance = new bootstrap.Modal(document.getElementById('viewDisqueModal'));
    }
    viewModalInstance.show();
  } catch (error) {
    console.error('Error viewing disque:', error);
    showToast('Erreur lors du chargement du disque', 'danger');
  }
}

async function editDisque(id) {
  try {
    const disque = await disquesAPI.getById(id);

    document.getElementById('modalTitle').textContent = 'Modifier le disque';
    document.getElementById('disqueId').value = disque.id;

    // General info
    document.getElementById('titre').value = disque.titre || '';
    document.getElementById('titre_original').value = disque.titre_original || '';
    document.getElementById('annee_sortie').value = disque.annee_sortie || '';
    document.getElementById('nb_pistes').value = disque.nb_pistes || '';
    document.getElementById('duree_totale').value = disque.duree_totale || '';
    document.getElementById('description').value = disque.description || '';
    document.getElementById('code_barre').value = disque.code_barre || '';
    document.getElementById('ean').value = disque.ean || '';
    document.getElementById('catalogue_number').value = disque.catalogue_number || '';
    document.getElementById('image_url').value = disque.image_url || '';

    // Classification
    document.getElementById('format_id').value = disque.format_id || '';

    // Gestion
    document.getElementById('emplacement_id').value = disque.emplacement_id || '';
    NoticeExemplaires.setMode(true, disque);
    document.getElementById('prix_indicatif').value = disque.prix_indicatif || '';
    document.getElementById('notes').value = disque.notes || '';

    // Tom Selects
    clearTomSelects();
    if (disque.genresRef) tsGenres.setValue(disque.genresRef.map(g => g.id));
    if (disque.label_id) tsLabel.setValue(disque.label_id);

    // Artistes
    const container = document.getElementById('artistesContainer');
    container.innerHTML = '';
    if (disque.artistesRef?.length) {
      disque.artistesRef.forEach(a => {
        addArtisteRow(a.id, a.DisqueArtiste?.role || 'principal');
      });
    } else {
      addArtisteRow();
    }

    // Show first tab
    const firstTab = document.querySelector('#disqueModal .nav-link');
    bootstrap.Tab.getOrCreateInstance(firstTab).show();

    if (!modalInstance) {
      modalInstance = new bootstrap.Modal(document.getElementById('disqueModal'));
    }
    modalInstance.show();
  } catch (error) {
    console.error('Error loading disque for edit:', error);
    showToast('Erreur lors du chargement du disque', 'danger');
  }
}

function deleteDisque(id, title) {
  disqueToDelete = id;
  document.getElementById('deleteDisqueTitle').textContent = title;
  if (!deleteModalInstance) {
    deleteModalInstance = new bootstrap.Modal(document.getElementById('deleteModal'));
  }
  deleteModalInstance.show();
}

async function confirmDelete() {
  if (!disqueToDelete) return;

  try {
    await disquesAPI.delete(disqueToDelete);
    showToast('Disque supprime avec succes', 'success');

    if (deleteModalInstance) deleteModalInstance.hide();
    disqueToDelete = null;
    loadDisques();
  } catch (error) {
    console.error('Error deleting disque:', error);
    showToast('Erreur lors de la suppression', 'danger');
  }
}

// Form submission
document.getElementById('disqueForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Enregistrement...';

  try {
    const id = document.getElementById('disqueId').value;

    const formData = {
      titre: document.getElementById('titre').value,
      titre_original: document.getElementById('titre_original').value || null,
      annee_sortie: document.getElementById('annee_sortie').value || null,
      nb_pistes: document.getElementById('nb_pistes').value || null,
      duree_totale: document.getElementById('duree_totale').value || null,
      description: document.getElementById('description').value || null,
      ean: document.getElementById('ean').value || null,
      catalogue_number: document.getElementById('catalogue_number').value || null,
      image_url: document.getElementById('image_url').value || null,
      format_id: document.getElementById('format_id').value || null,
      label_id: tsLabel.getValue() || null,
      emplacement_id: document.getElementById('emplacement_id').value || null,
      prix_indicatif: document.getElementById('prix_indicatif').value || null,
      notes: document.getElementById('notes').value || null,
      genres: tsGenres.getValue().map(Number),
      artistes: getArtistesFromForm()
    };

    if (!id) {
      Object.assign(formData, NoticeExemplaires.collectPayload());
      const resultat = await NoticeExemplaires.creerAvecDoublon(() => disquesAPI.create(formData), formData);
      if (resultat === 'cancel') return;
      showToast(resultat === 'added' ? 'Exemplaire(s) ajoute(s) a la notice existante' : 'Disque cree avec succes', 'success');
    } else {
      await disquesAPI.update(id, formData);
      showToast('Disque modifie avec succes', 'success');
    }

    closeModal();
    loadDisques();
  } catch (error) {
    console.error('Error saving disque:', error);
    showToast('Erreur: ' + error.message, 'danger');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Enregistrer';
  }
});

// Delete confirmation handler
document.getElementById('btnConfirmDelete').addEventListener('click', confirmDelete);

// ============================================
// GESTION DES EXEMPLAIRES
// ============================================

// Ouvrir la modale de gestion des exemplaires
async function openExemplairesModal(articleId, titre) {
  currentArticleIdForExemplaires = articleId;
  document.getElementById('exemplaires_article_titre').textContent = titre || 'Article';

  if (!exemplairesListModalInstance) {
    exemplairesListModalInstance = new bootstrap.Modal(document.getElementById('exemplairesListModal'));
  }
  exemplairesListModalInstance.show();
  await loadExemplairesModal(articleId);
}

// Charger les exemplaires dans la modale
async function loadExemplairesModal(articleId) {
  const container = document.getElementById('exemplaires_modal_list');

  try {
    container.innerHTML = '<div class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></div>';

    const [exemplaires, stats] = await Promise.all([
      exemplairesAPI.getByArticle('disques', articleId),
      exemplairesAPI.getStats('disques', articleId)
    ]);

    // Mettre a jour stats (modale)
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
          <p class="mt-2">Aucun exemplaire pour ce disque</p>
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

// Charger les exemplaires d'un disque
async function loadExemplaires(articleId) {
  currentArticleIdForExemplaires = articleId;
  const container = document.getElementById('exemplaires_list');

  try {
    container.innerHTML = '<div class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></div>';

    const [exemplaires, stats] = await Promise.all([
      exemplairesAPI.getByArticle('disques', articleId),
      exemplairesAPI.getStats('disques', articleId)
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
          <p class="mt-2">Aucun exemplaire pour ce disque</p>
          <button class="btn btn-sm btn-warning" onclick="openCreateExemplaireModal()">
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
    const ex = await apiRequest(`/exemplaires/disque/${id}`);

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
      await exemplairesAPI.update('disque', id, data);
      showToast('Exemplaire modifie avec succes', 'success');
    } else {
      await exemplairesAPI.create('disques', currentArticleIdForExemplaires, data);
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
    await exemplairesAPI.delete('disque', id);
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


// Load on page load
document.addEventListener('DOMContentLoaded', async () => {
  initTemplate('disques');

  // Initialiser la pagination
  pagination = new Pagination({
    module: 'disques',
    containerId: 'paginationControls',
    onPageChange: (page, limit) => loadDisques(page, limit),
    onViewModeChange: (mode) => renderDisques(disques),
    onActionsToggle: (visible) => renderDisques(disques),
    showViewToggle: true,
    showActionsToggle: true
  });

  await loadReferentiels();
  initTomSelects();
  loadDisques();
});

// =========== EAN LOOKUP ===========

let lookupModalInstance = null;
let lookupCameraScanner = null;
let currentLookupResult = null;

function openLookupModal() {
  resetLookupUI();
  if (!lookupModalInstance) {
    lookupModalInstance = new bootstrap.Modal(document.getElementById('lookupModal'));
  }
  lookupModalInstance.show();
  document.getElementById('lookupInput').focus();
}

function resetLookupUI() {
  document.getElementById('lookupInput').value = '';
  document.getElementById('lookupLoading').classList.add('d-none');
  document.getElementById('lookupResults').classList.add('d-none');
  document.getElementById('lookupNotFound').classList.add('d-none');
  document.getElementById('lookupError').classList.add('d-none');
  document.getElementById('btnUseResults').classList.add('d-none');
  document.getElementById('cameraSection').classList.add('d-none');
  currentLookupResult = null;
}

function handleLookupKeyup(event) {
  if (event.key === 'Enter') {
    doLookup();
  }
}

async function doLookup() {
  const input = document.getElementById('lookupInput').value.trim();
  if (!input) {
    showToast('Veuillez saisir un code EAN ou un titre d\'album', 'warning')
    return;
  }

  // Reset UI
  document.getElementById('lookupLoading').classList.remove('d-none');
  document.getElementById('lookupResults').classList.add('d-none');
  document.getElementById('lookupNotFound').classList.add('d-none');
  document.getElementById('lookupError').classList.add('d-none');
  document.getElementById('btnUseResults').classList.add('d-none');

  try {
    if (await NoticeExemplaires.checkLocal(input)) {
      document.getElementById('lookupLoading').classList.add('d-none');
      return;
    }
    // Utilise l'API generique avec collection 'disque'
    const result = await lookupAPI.search(input, 'disque');

    document.getElementById('lookupLoading').classList.add('d-none');

    if (result.found && result.data) {
      currentLookupResult = result.data;
      displayLookupResults(result);
    } else {
      document.getElementById('lookupNotFound').classList.remove('d-none');
    }
  } catch (error) {
    document.getElementById('lookupLoading').classList.add('d-none');
    document.getElementById('lookupError').classList.remove('d-none');
    document.getElementById('lookupErrorMsg').textContent = error.message;
  }
}

function displayLookupResults(result) {
  const data = result.data;

  document.getElementById('lookupSource').textContent = result.source || 'inconnu';
  document.getElementById('lookupTitre').textContent = data.titre || data.title || 'Sans titre';
  document.getElementById('lookupArtiste').textContent = data.artiste || data.artist || '-';
  document.getElementById('lookupAnnee').textContent = data.annee || data.year || '-';
  document.getElementById('lookupPistes').textContent = data.nb_pistes || data.tracks || '-';
  document.getElementById('lookupLabel').textContent = data.label || '-';

  // Genres
  const genres = data.genres || [];
  if (Array.isArray(genres) && genres.length > 0) {
    document.getElementById('lookupGenres').innerHTML = genres.map(g =>
      `<span class="badge bg-info me-1">${typeof g === 'string' ? g : g.name}</span>`
    ).join('');
  } else {
    document.getElementById('lookupGenres').innerHTML = '';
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

function useResults() {
  if (!currentLookupResult) return;

  lookupModalInstance.hide();

  document.getElementById('modalTitle').textContent = 'Nouveau disque (depuis EAN)';
  document.getElementById('disqueForm').reset();
  document.getElementById('disqueId').value = '';

  // Pre-remplir les champs de base
  const data = currentLookupResult;
  document.getElementById('titre').value = data.titre || data.title || '';
  document.getElementById('annee_sortie').value = data.annee || data.year || '';
  document.getElementById('nb_pistes').value = data.nb_pistes || data.tracks || '';
  document.getElementById('image_url').value = data.image_url || data.cover || '';
  document.getElementById('ean').value = data.ean || '';
  document.getElementById('catalogue_number').value = data.catalogue_number || data.catalog_number || '';

  // Duree si disponible
  if (data.duree_totale || data.duration) {
    document.getElementById('duree_totale').value = data.duree_totale || data.duration || '';
  }

  clearTomSelects();
  document.getElementById('artistesContainer').innerHTML = '';
  addArtisteRow();

  // Show first tab
  const firstTab = document.querySelector('#disqueModal .nav-link');
  bootstrap.Tab.getOrCreateInstance(firstTab).show();

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('disqueModal'));
  }
  modalInstance.show();

  currentLookupResult = null;
}

// Camera scanning for EAN lookup
async function startCameraScan() {
  document.getElementById('cameraSection').classList.remove('d-none');

  try {
    lookupCameraScanner = new Html5Qrcode('lookupCameraReader');
    await lookupCameraScanner.start(
      { facingMode: 'environment' },
      {
        fps: 10,
        qrbox: { width: 250, height: 100 },
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E
        ]
      },
      onCameraScanSuccess,
      () => {}
    );
  } catch (err) {
    console.error('Camera error:', err);
    showToast('Impossible d\'acceder a la camera: ' + err, 'error')
    document.getElementById('cameraSection').classList.add('d-none');
  }
}

async function onCameraScanSuccess(decodedText) {
  await stopCameraScan();
  document.getElementById('lookupInput').value = decodedText;
  doLookup();
}

async function stopCameraScan() {
  if (lookupCameraScanner) {
    try {
      await lookupCameraScanner.stop();
      lookupCameraScanner.clear();
    } catch (e) {
      console.warn('Stop camera error:', e);
    }
    lookupCameraScanner = null;
  }
  document.getElementById('cameraSection').classList.add('d-none');
}

document.getElementById('lookupModal').addEventListener('hidden.bs.modal', () => {
  stopCameraScan();
});


// ========== Bloc notice / exemplaires (partage) ==========
document.addEventListener('DOMContentLoaded', () => {
  if (typeof NoticeExemplaires !== 'undefined') {
    NoticeExemplaires.init('disque', {
      onManage: (article) => openExemplairesModal(article.id, article.titre),
      onOpen: (article) => editDisque(article.id),
      onAdded: () => loadDisques()
    });
  }
});
