/**
 * films.html — logique de page (extraite du script inline)
 * Dépend de : utils.js, api-admin.js, admin-template.js (chargés avant ce fichier)
 */

let films = [];
let searchTimeout = null;
let modalInstance = null;
let viewModalInstance = null;
let deleteModalInstance = null;
let filmToDelete = null;
let pagination = null;

// Exemplaires
let exemplaireModalInstance = null;
let exemplairesListModalInstance = null;
let currentArticleIdForExemplaires = null;
let exemplairesLoaded = false;

// Tom-Select instances
let tsGenres, tsThemes, tsLangues, tsSousTitres, tsRealisateurs, tsStudios;

// Referentiels cache
const refCache = {
  genres: [],
  themes: [],
  langues: [],
  supports: [],
  emplacements: [],
  realisateurs: [],
  acteurs: [],
  studios: []
};

// Load films
async function loadFilms(page = null, limit = null) {
  try {
    const statut = document.getElementById('statutFilter').value;
    const genreId = document.getElementById('genreFilter').value;
    const supportId = document.getElementById('supportFilter').value;
    const search = document.getElementById('searchInput').value;

    const params = {};
    if (statut) params.statut = statut;
    if (genreId) params.genre_id = genreId;
    if (supportId) params.support_id = supportId;
    if (search) params.search = search;

    // Pagination params
    if (pagination) {
      params.page = page || pagination.getPage();
      params.limit = limit || pagination.getLimit();
    }

    const data = await filmsAPI.getAll(params);
    films = data.films || [];

    // Mettre a jour la pagination si disponible
    if (pagination && data.pagination) {
      pagination.update(data.pagination);
    }

    renderFilms(films);
  } catch (error) {
    console.error('Error loading films:', error);
    document.getElementById('filmsList').innerHTML = `
      <div class="alert alert-danger">
        Erreur lors du chargement des films: ${error.message}
      </div>
    `;
  }
}

// Charger les genres pour le filtre
async function loadGenresFilter() {
  try {
    const genres = await filmsAPI.getGenres();
    refCache.genres = genres;

    const select = document.getElementById('genreFilter');
    select.innerHTML = '<option value="">Tous genres</option>';
    genres.forEach(g => {
      const option = document.createElement('option');
      option.value = g.id;
      option.textContent = g.nom;
      select.appendChild(option);
    });
  } catch (error) {
    console.error('Error loading genres:', error);
  }
}

// Charger les supports pour le filtre
async function loadSupportsFilter() {
  try {
    const supports = await filmsAPI.getSupports();
    refCache.supports = supports;

    const select = document.getElementById('supportFilter');
    select.innerHTML = '<option value="">Tous supports</option>';
    supports.forEach(s => {
      const option = document.createElement('option');
      option.value = s.id;
      option.textContent = s.nom;
      select.appendChild(option);
    });

    // Aussi remplir le select du formulaire
    const formSelect = document.getElementById('support_id');
    formSelect.innerHTML = '<option value="">-- Selectionner --</option>';
    supports.forEach(s => {
      const option = document.createElement('option');
      option.value = s.id;
      option.textContent = s.nom;
      formSelect.appendChild(option);
    });
  } catch (error) {
    console.error('Error loading supports:', error);
  }
}

// Charger tous les referentiels pour le formulaire
async function loadAllReferentiels() {
  try {
    const [genres, themes, langues, supports, emplacements, realisateurs, acteurs, studios] = await Promise.all([
      filmsAPI.getGenres(),
      referentielsAPI.getThemes({ actif: 'true' }),
      referentielsAPI.getLangues({ actif: 'true' }),
      filmsAPI.getSupports(),
      filmsAPI.getEmplacements(),
      filmsAPI.getRealisateurs(),
      filmsAPI.getActeurs(),
      filmsAPI.getStudios()
    ]);

    refCache.genres = genres;
    refCache.themes = themes.items || themes;
    refCache.langues = langues.items || langues;
    refCache.supports = supports;
    refCache.emplacements = emplacements;
    refCache.realisateurs = realisateurs;
    refCache.acteurs = acteurs;
    refCache.studios = studios;

    // Remplir les selects du formulaire
    const emplacementSelect = document.getElementById('emplacement_id');
    emplacementSelect.innerHTML = '<option value="">-- Selectionner --</option>';
    emplacements.forEach(e => {
      const option = document.createElement('option');
      option.value = e.id;
      option.dataset.couleur = e.couleur || '#6c757d';
      option.dataset.icone = e.icone || 'geo-alt';
      const codeText = e.code ? `[${e.code}] ` : '';
      option.textContent = `${codeText}${e.libelle}`;
      emplacementSelect.appendChild(option);
    });
  } catch (error) {
    console.error('Error loading referentiels:', error);
  }
}

function renderFilms(list) {
  const container = document.getElementById('filmsList');
  const viewMode = pagination ? pagination.getViewMode() : 'list';
  const actionsVisible = pagination ? pagination.getActionsVisible() : false;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <p class="text-center text-secondary p-4">
        <i class="bi bi-film fs-1 d-block mb-2"></i>
        Aucun film trouve
      </p>
    `;
    return;
  }

  if (viewMode === 'cards') {
    // Vue cartes
    container.innerHTML = `
      <div class="cards-grid">
        ${list.map(film => `
          <div class="item-card status-${film.statut || 'disponible'}" onclick="viewFilm(${film.id})" style="cursor:pointer;">
            <div class="card-img-wrapper">
              ${film.image_url
                ? `<img src="${film.image_url}" class="card-img-top" alt="${escapeHtml(film.titre)}" onerror="this.outerHTML='<div class=card-img-placeholder><i class=bi bi-film></i></div>'">`
                : '<div class="card-img-placeholder"><i class="bi bi-film"></i></div>'
              }
              ${NoticeExemplaires.badgeDispo(film, 'status-badge')}
            </div>
            <div class="card-body">
              <h6 class="card-title text-truncate" title="${escapeHtml(film.titre)}">${escapeHtml(film.titre)}</h6>
              <p class="card-text mb-1">
                ${film.annee_sortie || '-'} - ${film.duree ? `${film.duree}min` : '-'}
              </p>
              <p class="card-text">
                <span class="badge classification-badge classification-${film.classification || 'TP'}">${getClassificationLabel(film.classification)}</span>
                ${film.supportRef?.nom || ''}
              </p>
            </div>
            ${actionsVisible ? `
            <div class="card-actions">
              <div class="btn-group btn-group-sm w-100">
                <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewFilm(${film.id})" title="Voir">
                  <i class="bi bi-eye"></i>
                </button>
                <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editFilm(${film.id})" title="Modifier">
                  <i class="bi bi-pencil"></i>
                </button>
                <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${film.id}, '${escapeHtml(film.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                  <i class="bi bi-boxes"></i>
                </button>
                <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${film.id})" title="Imprimer">
                  <i class="bi bi-printer"></i>
                </button>
                <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteFilm(${film.id}, '${escapeHtml(film.titre).replace(/'/g, "\\'")}')" title="Supprimer">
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
            <th>Annee</th>
            <th>Duree</th>
            <th>Support</th>
            <th>Classification</th>
            <th>Statut</th>
            ${actionsVisible ? '<th>Actions</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${list.map(film => `
            <tr class="film-row" onclick="viewFilm(${film.id})" style="cursor:pointer;">
              <td>
                ${film.image_url
                  ? `<img src="${film.image_url}" alt="${escapeHtml(film.titre)}" class="film-poster" onerror="this.outerHTML='<div class=film-poster-placeholder><i class=bi bi-film></i></div>'">`
                  : '<div class="film-poster-placeholder"><i class="bi bi-film"></i></div>'
                }
              </td>
              <td><code class="text-muted small">${film.code_barre || '-'}</code></td>
              <td>
                <strong>${escapeHtml(film.titre)}</strong>
                ${film.titre_original && film.titre_original !== film.titre
                  ? `<br><small class="text-muted">${escapeHtml(film.titre_original)}</small>`
                  : ''}
                ${film.realisateursRef?.length
                  ? `<br><small class="text-secondary"><i class="bi bi-camera-reels"></i> ${film.realisateursRef.map(r => r.prenom ? `${r.prenom} ${r.nom}` : r.nom).join(', ')}</small>`
                  : ''}
              </td>
              <td>${film.annee_sortie || '-'}</td>
              <td>${film.duree ? `${film.duree} min` : '-'}</td>
              <td>${film.supportRef?.nom || '-'}</td>
              <td>
                <span class="badge classification-badge classification-${film.classification || 'TP'}">
                  ${getClassificationLabel(film.classification)}
                </span>
              </td>
              <td>${NoticeExemplaires.badgeDispo(film)}</td>
              ${actionsVisible ? `
              <td>
                <div class="btn-group btn-group-sm">
                  <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewFilm(${film.id})" title="Voir">
                    <i class="bi bi-eye"></i>
                  </button>
                  <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editFilm(${film.id})" title="Modifier">
                    <i class="bi bi-pencil"></i>
                  </button>
                  <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${film.id}, '${escapeHtml(film.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                    <i class="bi bi-boxes"></i>
                  </button>
                  <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${film.id})" title="Imprimer">
                    <i class="bi bi-printer"></i>
                  </button>
                  <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteFilm(${film.id}, '${escapeHtml(film.titre).replace(/'/g, "\\'")}')" title="Supprimer">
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
  barcodesAPI.printFilmLabel(id);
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

function getClassificationLabel(classification) {
  const labels = {
    'TP': 'Tout Public',
    '-10': '-10 ans',
    '-12': '-12 ans',
    '-16': '-16 ans',
    '-18': '-18 ans'
  };
  return labels[classification] || 'Tout Public';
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
    loadFilms();
  }, 500);
}

// ========== Tom-Select initialization ==========

// Helper pour creer un nouveau referentiel via TomSelect
async function createReferentielFilm(type, input, callback) {
  try {
    let result;
    const nom = input.trim();

    if (type === 'genre') {
      result = await filmsAPI.createGenre({ nom, actif: true });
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
    } else if (type === 'realisateur') {
      result = await filmsAPI.createRealisateur({ nom, actif: true });
      refCache.realisateurs.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'studio') {
      result = await filmsAPI.createStudio({ nom, actif: true });
      refCache.studios.push(result);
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
    create: (input, callback) => createReferentielFilm('genre', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsThemes = new TomSelect('#select_themes', {
    plugins: ['remove_button'],
    options: refCache.themes.map(t => ({ value: t.id, text: t.nom })),
    create: (input, callback) => createReferentielFilm('theme', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsLangues = new TomSelect('#select_langues', {
    plugins: ['remove_button'],
    options: refCache.langues.map(l => ({ value: l.id, text: l.nom + (l.code ? ` (${l.code})` : '') })),
    create: (input, callback) => createReferentielFilm('langue', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsSousTitres = new TomSelect('#select_soustitres', {
    plugins: ['remove_button'],
    options: refCache.langues.map(l => ({ value: l.id, text: l.nom + (l.code ? ` (${l.code})` : '') })),
    create: (input, callback) => createReferentielFilm('langue', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsRealisateurs = new TomSelect('#select_realisateurs', {
    plugins: ['remove_button'],
    options: refCache.realisateurs.map(r => ({
      value: r.id,
      text: r.prenom ? `${r.prenom} ${r.nom}` : r.nom
    })),
    create: (input, callback) => createReferentielFilm('realisateur', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsStudios = new TomSelect('#select_studios', {
    plugins: ['remove_button'],
    options: refCache.studios.map(s => ({ value: s.id, text: s.nom })),
    create: (input, callback) => createReferentielFilm('studio', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });
}

function clearTomSelects() {
  [tsGenres, tsThemes, tsLangues, tsSousTitres, tsRealisateurs, tsStudios].forEach(ts => {
    if (ts) ts.clear();
  });
}

// ========== Acteurs management ==========

function addActeurRow(acteurId = '', role = '') {
  const container = document.getElementById('acteursContainer');
  const rowId = Date.now();

  const row = document.createElement('div');
  row.className = 'row mb-2 acteur-row';
  row.id = `acteur-row-${rowId}`;
  row.innerHTML = `
    <div class="col-md-5">
      <select class="form-select acteur-select">
        <option value="">Selectionner un acteur</option>
        ${refCache.acteurs.map(a => `
          <option value="${a.id}" ${a.id == acteurId ? 'selected' : ''}>
            ${a.prenom ? `${a.prenom} ${a.nom}` : a.nom}
          </option>
        `).join('')}
      </select>
    </div>
    <div class="col-md-5">
      <input type="text" class="form-control acteur-role" placeholder="Role (ex: John Doe)" value="${escapeHtml(role)}">
    </div>
    <div class="col-md-2">
      <button type="button" class="btn btn-outline-danger" onclick="removeActeurRow(${rowId})">
        <i class="bi bi-trash"></i>
      </button>
    </div>
  `;

  container.appendChild(row);
}

function removeActeurRow(rowId) {
  const row = document.getElementById(`acteur-row-${rowId}`);
  if (row) row.remove();
}

function getActeursFromForm() {
  const acteurs = [];
  document.querySelectorAll('.acteur-row').forEach(row => {
    const select = row.querySelector('.acteur-select');
    const roleInput = row.querySelector('.acteur-role');

    if (select.value) {
      acteurs.push({
        id: parseInt(select.value),
        role: roleInput.value || null
      });
    }
  });
  return acteurs;
}

// ========== Modal functions ==========

function openCreateModal() {
  document.getElementById('modalTitle').innerHTML = '<i class="bi bi-film me-2"></i>Nouveau film';
  document.getElementById('filmForm').reset();
  document.getElementById('filmId').value = '';

  // Cacher la barre d'enrichissement pour les nouveaux films
  document.getElementById('enrichmentBar').classList.add('d-none');

  clearTomSelects();
  document.getElementById('acteursContainer').innerHTML = '';
  addActeurRow();
  NoticeExemplaires.setMode(false);

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('filmModal'));
  }
  modalInstance.show();
}

function closeModal() {
  if (modalInstance) {
    modalInstance.hide();
  }
}

async function viewFilm(id) {
  try {
    const film = await filmsAPI.getById(id);

    // Reset exemplaires state
    exemplairesLoaded = false;
    currentArticleIdForExemplaires = id;

    const content = document.getElementById('viewFilmContent');
    content.innerHTML = `
      <!-- Contenu Details -->
      <div id="view-tab-details">
          <div class="row">
            <div class="col-md-4 text-center">
              ${film.image_url
                ? `<img src="${film.image_url}" alt="${escapeHtml(film.titre)}" class="img-fluid rounded mb-3" style="max-height: 300px;">`
                : '<div class="bg-secondary rounded d-flex align-items-center justify-content-center mb-3" style="height: 300px;"><i class="bi bi-film text-white" style="font-size: 4rem;"></i></div>'
              }
              ${film.bande_annonce_url
                ? `<a href="${film.bande_annonce_url}" target="_blank" class="btn btn-outline-danger btn-sm">
                    <i class="bi bi-play-circle me-1"></i>Bande-annonce
                  </a>`
                : ''}
            </div>
            <div class="col-md-8">
              <h4>${escapeHtml(film.titre)}</h4>
              ${film.titre_original && film.titre_original !== film.titre
                ? `<p class="text-muted fst-italic">${escapeHtml(film.titre_original)}</p>`
                : ''}

              <div class="mb-3">
                ${film.annee_sortie ? `<span class="badge bg-secondary me-2">${film.annee_sortie}</span>` : ''}
                ${film.duree ? `<span class="badge bg-secondary me-2">${film.duree} min</span>` : ''}
                <span class="badge classification-badge classification-${film.classification || 'TP'}">${getClassificationLabel(film.classification)}</span>
                <span class="badge bg-${getStatutColor(film.statut)} ms-2">${getStatutLabel(film.statut)}</span>
              </div>

              ${film.synopsis ? `<p>${escapeHtml(film.synopsis)}</p>` : ''}

              ${film.realisateursRef?.length ? `
                <p><strong><i class="bi bi-camera-reels me-1"></i>Realisateur(s):</strong>
                  ${film.realisateursRef.map(r => r.prenom ? `${r.prenom} ${r.nom}` : r.nom).join(', ')}
                </p>
              ` : ''}

              ${film.acteursRef?.length ? `
                <p><strong><i class="bi bi-people me-1"></i>Casting:</strong></p>
                <ul class="list-unstyled ps-3">
                  ${film.acteursRef.map(a => `
                    <li>
                      ${a.prenom ? `${a.prenom} ${a.nom}` : a.nom}
                      ${a.FilmActeur?.role ? `<span class="text-muted fst-italic"> - ${a.FilmActeur.role}</span>` : ''}
                    </li>
                  `).join('')}
                </ul>
              ` : ''}

              ${film.genresRef?.length ? `
                <p><strong><i class="bi bi-tags me-1"></i>Genres:</strong>
                  ${film.genresRef.map(g => `<span class="badge bg-info me-1">${g.nom}</span>`).join('')}
                </p>
              ` : ''}

              ${film.studiosRef?.length ? `
                <p><strong><i class="bi bi-building me-1"></i>Studios:</strong>
                  ${film.studiosRef.map(s => s.nom).join(', ')}
                </p>
              ` : ''}

              <hr>

              <div class="row small text-muted">
                <div class="col-6">
                  <p class="mb-1"><strong>Support:</strong> ${film.supportRef?.nom || '-'}</p>
                  <p class="mb-1"><strong>Emplacement:</strong> ${film.emplacementRef ? `
                    <span class="d-inline-flex align-items-center gap-1">
                      <span style="width:10px;height:10px;border-radius:50%;background:${film.emplacementRef.couleur || '#6c757d'};display:inline-block;"></span>
                      <i class="bi bi-${film.emplacementRef.icone || 'geo-alt'}" style="color:${film.emplacementRef.couleur || '#6c757d'};"></i>
                      ${film.emplacementRef.code ? `[${film.emplacementRef.code}]` : ''} ${film.emplacementRef.libelle}
                    </span>
                  ` : '-'}</p>
                  <p class="mb-1"><strong>Code-barres:</strong> ${film.code_barre || '-'}</p>
                </div>
                <div class="col-6">
                  <p class="mb-1"><strong>Etat:</strong> ${getEtatLabel(film.etat)}</p>
                  <p class="mb-1"><strong>Emprunts:</strong> ${film.nb_emprunts || 0}</p>
                  <p class="mb-1"><strong>Acquisition:</strong> ${film.date_acquisition || '-'}</p>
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
      editFilm(id);
    };

    // Charger les thematiques IA si le module est actif
    if (typeof isModuleActive === 'function' && isModuleActive('recherche_ia')) {
      const themContainer = document.getElementById(`thematiques-container-${id}`);
      themContainer.innerHTML = await ThematiquesArticle.renderSection('film', id, true);
    }

    if (!viewModalInstance) {
      viewModalInstance = new bootstrap.Modal(document.getElementById('viewFilmModal'));
    }
    viewModalInstance.show();
  } catch (error) {
    console.error('Error viewing film:', error);
    showToast('Erreur lors du chargement du film', 'danger');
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
    'emprunte': 'Emprunte',
    'maintenance': 'Maintenance',
    'perdu': 'Perdu',
    'archive': 'Archive'
  };
  return labels[statut] || statut;
}

async function editFilm(id) {
  try {
    const film = await filmsAPI.getById(id);

    document.getElementById('modalTitle').innerHTML = '<i class="bi bi-film me-2"></i>Modifier le film';
    document.getElementById('filmId').value = film.id;

    // Afficher la barre d'enrichissement
    document.getElementById('enrichmentBar').classList.remove('d-none');
    showEnrichmentBar(film);

    // General info
    document.getElementById('titre').value = film.titre || '';
    document.getElementById('titre_original').value = film.titre_original || '';
    document.getElementById('annee_sortie').value = film.annee_sortie || '';
    document.getElementById('duree').value = film.duree || '';
    document.getElementById('synopsis').value = film.synopsis || '';
    document.getElementById('code_barre').value = film.code_barre || '';
    document.getElementById('ean').value = film.ean || '';
    document.getElementById('image_url').value = film.image_url || '';
    document.getElementById('bande_annonce_url').value = film.bande_annonce_url || '';

    // Classification
    document.getElementById('classification').value = film.classification || 'TP';

    // Gestion
    document.getElementById('support_id').value = film.support_id || '';
    document.getElementById('emplacement_id').value = film.emplacement_id || '';
    NoticeExemplaires.setMode(true, film);
    document.getElementById('nb_emprunts').value = film.nb_emprunts || 0;
    document.getElementById('prix_indicatif').value = film.prix_indicatif || '';
    document.getElementById('notes').value = film.notes || '';

    // Tom Selects
    clearTomSelects();
    if (film.genresRef) tsGenres.setValue(film.genresRef.map(g => g.id));
    if (film.themesRef) tsThemes.setValue(film.themesRef.map(t => t.id));
    if (film.languesRef) tsLangues.setValue(film.languesRef.map(l => l.id));
    if (film.sousTitresRef) tsSousTitres.setValue(film.sousTitresRef.map(l => l.id));
    if (film.realisateursRef) tsRealisateurs.setValue(film.realisateursRef.map(r => r.id));
    if (film.studiosRef) tsStudios.setValue(film.studiosRef.map(s => s.id));

    // Acteurs
    const container = document.getElementById('acteursContainer');
    container.innerHTML = '';
    if (film.acteursRef?.length) {
      film.acteursRef.forEach(a => {
        addActeurRow(a.id, a.FilmActeur?.role || '');
      });
    } else {
      addActeurRow();
    }

    if (!modalInstance) {
      modalInstance = new bootstrap.Modal(document.getElementById('filmModal'));
    }
    modalInstance.show();
  } catch (error) {
    console.error('Error loading film for edit:', error);
    showToast('Erreur lors du chargement du film', 'danger');
  }
}

function deleteFilm(id, title) {
  filmToDelete = id;
  document.getElementById('deleteFilmTitle').textContent = title;
  if (!deleteModalInstance) {
    deleteModalInstance = new bootstrap.Modal(document.getElementById('deleteModal'));
  }
  deleteModalInstance.show();
}

async function confirmDelete() {
  if (!filmToDelete) return;

  try {
    await filmsAPI.delete(filmToDelete);
    showToast('Film supprimé avec succès', 'success');

    if (deleteModalInstance) deleteModalInstance.hide();
    filmToDelete = null;
    loadFilms();
  } catch (error) {
    console.error('Error deleting film:', error);
    showToast('Erreur lors de la suppression', 'danger');
  }
}

// Form submission
document.getElementById('filmForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Enregistrement...';

  try {
    const id = document.getElementById('filmId').value;

    const formData = {
      titre: document.getElementById('titre').value,
      titre_original: document.getElementById('titre_original').value || null,
      annee_sortie: document.getElementById('annee_sortie').value || null,
      duree: document.getElementById('duree').value || null,
      synopsis: document.getElementById('synopsis').value || null,
      ean: document.getElementById('ean').value || null,
      image_url: document.getElementById('image_url').value || null,
      bande_annonce_url: document.getElementById('bande_annonce_url').value || null,
      classification: document.getElementById('classification').value,
      support_id: document.getElementById('support_id').value || null,
      emplacement_id: document.getElementById('emplacement_id').value || null,
      prix_indicatif: document.getElementById('prix_indicatif').value || null,
      notes: document.getElementById('notes').value || null,
      genres: tsGenres.getValue().map(Number),
      themes: tsThemes.getValue().map(Number),
      langues: tsLangues.getValue().map(Number),
      sous_titres: tsSousTitres.getValue().map(Number),
      realisateurs: tsRealisateurs.getValue().map(Number),
      studios: tsStudios.getValue().map(Number),
      acteurs: getActeursFromForm()
    };

    if (!id) {
      Object.assign(formData, NoticeExemplaires.collectPayload());
      const resultat = await NoticeExemplaires.creerAvecDoublon(() => filmsAPI.create(formData), formData);
      if (resultat === 'cancel') return;
      showToast(resultat === 'added' ? 'Exemplaire(s) ajoute(s) a la notice existante' : 'Film créé avec succès', 'success');
    } else {
      await filmsAPI.update(id, formData);
      showToast('Film modifié avec succès', 'success');
    }

    closeModal();
    loadFilms();
  } catch (error) {
    console.error('Error saving film:', error);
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
      exemplairesAPI.getByArticle('films', articleId),
      exemplairesAPI.getStats('films', articleId)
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
          <p class="mt-2">Aucun exemplaire pour ce film</p>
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

// Charger les exemplaires d'un film
async function loadExemplaires(articleId) {
  currentArticleIdForExemplaires = articleId;
  const container = document.getElementById('exemplaires_list');

  try {
    container.innerHTML = '<div class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></div>';

    const [exemplaires, stats] = await Promise.all([
      exemplairesAPI.getByArticle('films', articleId),
      exemplairesAPI.getStats('films', articleId)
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
          <p class="mt-2">Aucun exemplaire pour ce film</p>
          <button class="btn btn-sm btn-danger" onclick="openCreateExemplaireModal()">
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
    const ex = await apiRequest(`/exemplaires/film/${id}`);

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
      await exemplairesAPI.update('film', id, data);
      showToast('Exemplaire modifie avec succes', 'success');
    } else {
      await exemplairesAPI.create('films', currentArticleIdForExemplaires, data);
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
    await exemplairesAPI.delete('film', id);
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
  initTemplate('films');

  // Initialiser la pagination
  pagination = new Pagination({
    module: 'films',
    containerId: 'paginationControls',
    onPageChange: (page, limit) => loadFilms(page, limit),
    onViewModeChange: (mode) => renderFilms(films),
    onActionsToggle: (visible) => renderFilms(films),
    showViewToggle: true,
    showActionsToggle: true
  });

  // Charger les referentiels d'abord
  await loadAllReferentiels();
  initTomSelects();

  loadGenresFilter();
  loadSupportsFilter();
  loadFilms();
});

// =========== ENRICHISSEMENT ===========

// Afficher la barre d'enrichissement avec les APIs disponibles
async function showEnrichmentBar(film) {
  const bar = document.getElementById('enrichmentBar');
  const buttonsContainer = document.getElementById('enrichmentButtons');

  try {
    // Charger les APIs actives pour les films
    const response = await fetch('/api/parametres/apis-externes/actives?collection=film', {
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
    });

    if (!response.ok) {
      bar.classList.add('d-none');
      return;
    }

    const data = await response.json();
    const apis = data.configurations || [];

    if (apis.length === 0) {
      bar.classList.add('d-none');
      return;
    }

    // Generer les boutons
    buttonsContainer.innerHTML = apis.map(api => `
      <button type="button" class="btn btn-sm btn-outline-${api.couleur || 'secondary'}"
              onclick="enrichFromApi('${api.provider}', '${film.titre || ''}', '${film.ean || ''}')"
              title="${api.description || ''}">
        <i class="${api.icone || 'bi-search'}"></i> ${api.libelle}
      </button>
    `).join('');

    bar.classList.remove('d-none');
  } catch (error) {
    console.warn('Erreur chargement APIs enrichissement:', error);
    bar.classList.add('d-none');
  }
}

// Enrichir depuis une API externe
async function enrichFromApi(provider, titre, ean) {
  const query = ean || titre;
  if (!query) {
    showToast('Aucune donnee pour rechercher', 'warning');
    return;
  }

  try {
    showToast('Recherche en cours...', 'info');

    const result = await lookupAPI.search(query, 'film');

    if (result.found && result.data) {
      // Proposer de mettre a jour les champs vides
      const data = result.data;
      let updated = 0;

      // Titre original
      if (!document.getElementById('titre_original').value && (data.titre_original || data.original_title)) {
        document.getElementById('titre_original').value = data.titre_original || data.original_title;
        updated++;
      }

      // Annee
      if (!document.getElementById('annee_sortie').value && (data.annee || data.year)) {
        document.getElementById('annee_sortie').value = data.annee || data.year;
        updated++;
      }

      // Duree
      if (!document.getElementById('duree').value && (data.duree || data.runtime)) {
        document.getElementById('duree').value = data.duree || data.runtime;
        updated++;
      }

      // Synopsis
      if (!document.getElementById('synopsis').value && (data.synopsis || data.description)) {
        document.getElementById('synopsis').value = data.synopsis || data.description;
        updated++;
      }

      // Image
      if (!document.getElementById('image_url').value && (data.image_url || data.poster)) {
        document.getElementById('image_url').value = data.image_url || data.poster;
        updated++;
      }

      // Bande-annonce
      if (!document.getElementById('bande_annonce_url').value && (data.bande_annonce_url || data.trailer)) {
        document.getElementById('bande_annonce_url').value = data.bande_annonce_url || data.trailer;
        updated++;
      }

      if (updated > 0) {
        showToast(`${updated} champ(s) mis a jour depuis ${result.source}`, 'success');
      } else {
        showToast('Aucun nouveau champ a completer', 'info');
      }
    } else {
      showToast('Aucun resultat trouve', 'warning');
    }
  } catch (error) {
    showToast('Erreur: ' + error.message, 'danger');
  }
}

// =========== EAN LOOKUP ===========

let lookupModalInstance = null;
let cameraScanner = null;
let currentLookupResult = null;
let currentScannerResult = null;
let configuredApis = [];
let isLookupModalOpen = false;

// Scanner physique - variables
let scannerBuffer = '';
let scannerTimeout = null;

// Table de conversion AZERTY -> QWERTY pour les scanners
const azertyToQwerty = {
  '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5',
  '-': '6', 'è': '7', '_': '8', 'ç': '9', 'à': '0',
  ')': '-', '=': '='
};

// Charger les APIs configurees
async function loadConfiguredApis() {
  try {
    const response = await fetch('/api/parametres/apis-externes/actives?collection=film', {
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
    });
    if (response.ok) {
      const data = await response.json();
      configuredApis = data.configurations || [];
      const apisList = document.getElementById('lookupApisList');
      if (configuredApis.length > 0) {
        apisList.innerHTML = configuredApis.map(api =>
          `<span class="badge bg-${api.couleur || 'secondary'} me-1">${api.libelle}</span>`
        ).join('');
      } else {
        apisList.innerHTML = '<span class="text-warning">Aucune API configuree pour les films</span>';
      }
    }
  } catch (error) {
    console.warn('Erreur chargement APIs:', error);
  }
}

function openLookupModal() {
  resetLookupUI();
  resetScanner();
  loadConfiguredApis();
  isLookupModalOpen = true;

  if (!lookupModalInstance) {
    lookupModalInstance = new bootstrap.Modal(document.getElementById('lookupModal'));
  }
  lookupModalInstance.show();

  // Activer l'ecoute du scanner physique
  document.addEventListener('keypress', handleScannerKeypress);
}

function resetLookupUI() {
  const lookupInput = document.getElementById('lookupInput');
  if (lookupInput) lookupInput.value = '';
  document.getElementById('lookupLoading').classList.add('d-none');
  document.getElementById('lookupResults').classList.add('d-none');
  document.getElementById('lookupNotFound').classList.add('d-none');
  document.getElementById('lookupError').classList.add('d-none');
  document.getElementById('btnUseResults').classList.add('d-none');
  currentLookupResult = null;
}

// Gestion du scanner physique
function handleScannerKeypress(event) {
  if (!isLookupModalOpen) return;

  // Verifier qu'on est dans l'onglet scanner
  const scannerTab = document.getElementById('mode-scanner');
  if (!scannerTab || !scannerTab.classList.contains('active')) return;

  // Ignorer si focus sur un input
  if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;

  // Convertir AZERTY -> QWERTY si necessaire
  let char = event.key;
  if (azertyToQwerty[char]) {
    char = azertyToQwerty[char];
  }

  // Filtrer les caracteres non numeriques (sauf Enter)
  if (char === 'Enter') {
    if (scannerBuffer.length >= 8) {
      // Code complet, lancer la recherche
      const code = scannerBuffer;
      scannerBuffer = '';
      clearTimeout(scannerTimeout);
      document.getElementById('scannerBuffer').textContent = '';
      searchByScanner(code);
    }
    return;
  }

  if (!/[\d]/.test(char)) return;

  // Ajouter au buffer
  scannerBuffer += char;
  document.getElementById('scannerBuffer').textContent = scannerBuffer;

  // Reset du timeout
  clearTimeout(scannerTimeout);
  scannerTimeout = setTimeout(() => {
    if (scannerBuffer.length >= 8) {
      const code = scannerBuffer;
      scannerBuffer = '';
      document.getElementById('scannerBuffer').textContent = '';
      searchByScanner(code);
    } else {
      scannerBuffer = '';
      document.getElementById('scannerBuffer').textContent = '';
    }
  }, 200);
}

// Recherche via scanner physique
async function searchByScanner(code) {
  // Afficher l'etat de recherche
  document.getElementById('scannerReady').classList.add('d-none');
  document.getElementById('scannerSearching').classList.remove('d-none');
  document.getElementById('scannerResult').classList.add('d-none');
  document.getElementById('scannerNotFound').classList.add('d-none');
  document.getElementById('scannerSearchCode').textContent = code;

  try {
    if (await NoticeExemplaires.checkLocal(code)) {
      document.getElementById('scannerSearching').classList.add('d-none');
      return;
    }
    const result = await lookupAPI.search(code, 'film');

    document.getElementById('scannerSearching').classList.add('d-none');

    if (result.found && result.data) {
      currentScannerResult = result.data;
      currentScannerResult.ean = code;
      displayScannerResults(result);
    } else {
      document.getElementById('scannerNotFound').classList.remove('d-none');
      document.getElementById('scannerNotFoundCode').textContent = code;
    }
  } catch (error) {
    document.getElementById('scannerSearching').classList.add('d-none');
    document.getElementById('scannerNotFound').classList.remove('d-none');
    document.getElementById('scannerNotFoundCode').textContent = code + ' - ' + error.message;
  }
}

function displayScannerResults(result) {
  const data = result.data;

  document.getElementById('scannerResultSource').textContent = result.source || 'inconnu';
  document.getElementById('scannerResultTitre').textContent = data.titre || data.title || 'Sans titre';

  const titreOriginal = data.titre_original || data.original_title;
  const titreOriginalEl = document.getElementById('scannerResultTitreOriginal');
  if (titreOriginal && titreOriginal !== (data.titre || data.title)) {
    titreOriginalEl.textContent = titreOriginal;
    titreOriginalEl.classList.remove('d-none');
  } else {
    titreOriginalEl.classList.add('d-none');
  }

  document.getElementById('scannerResultAnnee').textContent = data.annee || data.year || '-';
  document.getElementById('scannerResultDuree').textContent = data.duree ? `${data.duree} min` : '-';
  document.getElementById('scannerResultSynopsis').textContent = data.synopsis || data.description || '';

  const img = document.getElementById('scannerResultImage');
  if (data.image_url || data.poster) {
    img.src = data.image_url || data.poster;
    img.classList.remove('d-none');
  } else {
    img.classList.add('d-none');
  }

  document.getElementById('scannerResult').classList.remove('d-none');
}

function useScannerResults() {
  if (!currentScannerResult) return;
  useResultsData(currentScannerResult);
}

function resetScanner() {
  scannerBuffer = '';
  clearTimeout(scannerTimeout);
  currentScannerResult = null;

  document.getElementById('scannerReady').classList.remove('d-none');
  document.getElementById('scannerSearching').classList.add('d-none');
  document.getElementById('scannerResult').classList.add('d-none');
  document.getElementById('scannerNotFound').classList.add('d-none');
  document.getElementById('scannerBuffer').textContent = '';
}

// Camera
async function startCamera() {
  document.getElementById('cameraPlaceholder').classList.add('d-none');
  document.getElementById('cameraPreview').classList.remove('d-none');

  try {
    cameraScanner = new Html5Qrcode('cameraReader');
    await cameraScanner.start(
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
      async (decodedText) => {
        await stopCamera();
        // Passer a l'onglet scanner et afficher le resultat
        document.getElementById('tab-scanner').click();
        searchByScanner(decodedText);
      },
      () => {}
    );
  } catch (err) {
    console.error('Camera error:', err);
    showToast('Impossible d\'acceder a la camera: ' + err, 'error')
    document.getElementById('cameraPlaceholder').classList.remove('d-none');
    document.getElementById('cameraPreview').classList.add('d-none');
  }
}

async function stopCamera() {
  if (cameraScanner) {
    try {
      await cameraScanner.stop();
      cameraScanner.clear();
    } catch (e) {
      console.warn('Stop camera error:', e);
    }
    cameraScanner = null;
  }
  document.getElementById('cameraPlaceholder').classList.remove('d-none');
  document.getElementById('cameraPreview').classList.add('d-none');
}

function handleLookupKeyup(event) {
  if (event.key === 'Enter') {
    doLookup();
  }
}

async function doLookup() {
  const input = document.getElementById('lookupInput').value.trim();
  if (!input) {
    showToast('Veuillez saisir un code EAN ou un titre de film', 'warning')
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
    const result = await lookupAPI.search(input, 'film');

    document.getElementById('lookupLoading').classList.add('d-none');

    if (result.found && result.data) {
      currentLookupResult = result.data;
      currentLookupResult.ean = input.match(/^\d{8,13}$/) ? input : null;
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

  const titreOriginal = data.titre_original || data.original_title;
  const lookupTitreOriginalEl = document.getElementById('lookupTitreOriginal');
  if (titreOriginal && titreOriginal !== (data.titre || data.title)) {
    lookupTitreOriginalEl.textContent = titreOriginal;
    lookupTitreOriginalEl.classList.remove('d-none');
  } else {
    lookupTitreOriginalEl.classList.add('d-none');
  }

  document.getElementById('lookupRealisateur').textContent = data.realisateur || data.director || '-';
  document.getElementById('lookupAnnee').textContent = data.annee || data.year || '-';
  document.getElementById('lookupDuree').textContent = data.duree || data.runtime || '-';

  // Genres
  const genres = data.genres || [];
  if (Array.isArray(genres) && genres.length > 0) {
    document.getElementById('lookupGenres').innerHTML = genres.map(g =>
      `<span class="badge bg-info me-1">${typeof g === 'string' ? g : g.name}</span>`
    ).join('');
  } else {
    document.getElementById('lookupGenres').innerHTML = '';
  }

  document.getElementById('lookupSynopsis').textContent = data.synopsis || data.description || 'Pas de synopsis';

  const img = document.getElementById('lookupImage');
  if (data.image_url || data.poster) {
    img.src = data.image_url || data.poster;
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
  useResultsData(currentLookupResult);
}

// Fonction partagee pour utiliser les resultats
function useResultsData(data) {
  if (lookupModalInstance) lookupModalInstance.hide();

  document.getElementById('modalTitle').innerHTML = '<i class="bi bi-film me-2"></i>Nouveau film (depuis API)';
  document.getElementById('filmForm').reset();
  document.getElementById('filmId').value = '';

  // Pre-remplir les champs de base
  document.getElementById('titre').value = data.titre || data.title || '';
  document.getElementById('titre_original').value = data.titre_original || data.original_title || '';
  document.getElementById('annee_sortie').value = data.annee || data.year || '';
  document.getElementById('duree').value = data.duree || data.runtime || '';
  document.getElementById('synopsis').value = data.synopsis || data.description || '';
  document.getElementById('image_url').value = data.image_url || data.poster || '';
  document.getElementById('ean').value = data.ean || '';

  // Bande-annonce si disponible
  if (data.bande_annonce_url || data.trailer) {
    document.getElementById('bande_annonce_url').value = data.bande_annonce_url || data.trailer || '';
  }

  clearTomSelects();
  document.getElementById('acteursContainer').innerHTML = '';
  addActeurRow();

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('filmModal'));
  }
  modalInstance.show();

  currentLookupResult = null;
  currentScannerResult = null;
}

// Cleanup quand la modale se ferme
document.getElementById('lookupModal').addEventListener('hidden.bs.modal', () => {
  isLookupModalOpen = false;
  document.removeEventListener('keypress', handleScannerKeypress);
  stopCamera();
  resetScanner();
});

// Gestion des onglets de la modale scanner
document.querySelectorAll('#scanModeTabs button').forEach(tab => {
  tab.addEventListener('shown.bs.tab', (e) => {
    if (e.target.id === 'tab-camera') {
      // Ne pas demarrer automatiquement
    } else {
      stopCamera();
    }
  });
});


// ========== Bloc notice / exemplaires (partage) ==========
document.addEventListener('DOMContentLoaded', () => {
  if (typeof NoticeExemplaires !== 'undefined') {
    NoticeExemplaires.init('film', {
      onManage: (article) => openExemplairesModal(article.id, article.titre),
      onOpen: (article) => editFilm(article.id),
      onAdded: () => loadFilms()
    });
  }
});
