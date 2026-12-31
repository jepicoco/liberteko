/**
 * jeux.html — logique de page (extraite du script inline)
 * Dépend de : utils.js, api-admin.js, admin-template.js (chargés avant ce fichier)
 */

let jeux = [];
let searchTimeout = null;
let modalInstance = null;
let viewModalInstance = null;
let deleteModalInstance = null;
let titleSearchModalInstance = null;
let jeuToDelete = null;
let pagination = null;

// Exemplaires
let exemplaireModalInstance = null;
let currentArticleIdForExemplaires = null;
let exemplairesLoaded = false;

// Tom-Select instances
let tsCategories, tsThemes, tsMecanismes, tsLangues;
let tsEditeurs, tsAuteurs, tsIllustrateurs;
let tsGamme, tsEmplacement;

// Referentiels cache
const refCache = {
  categories: [],
  themes: [],
  mecanismes: [],
  langues: [],
  editeurs: [],
  auteurs: [],
  illustrateurs: [],
  gammes: [],
  emplacements: []
};

// Donnees de recherche par titre en attente de selection
let pendingTitleSearchResults = [];

// Load jeux avec referentiels
async function loadJeux(page = null, limit = null) {
  try {
    const statut = document.getElementById('statutFilter').value;
    const categorieId = document.getElementById('categorieFilter').value;
    const search = document.getElementById('searchInput').value;

    const params = { include_refs: true };
    if (statut) params.statut = statut;
    if (categorieId) params.categorie_id = categorieId;
    if (search) params.search = search;

    // Pagination params
    if (pagination) {
      params.page = page || pagination.getPage();
      params.limit = limit || pagination.getLimit();
    }

    const data = await jeuxAPI.getAll(params);
    jeux = data.jeux;

    // Mettre a jour la pagination si disponible
    if (pagination && data.pagination) {
      pagination.update(data.pagination);
    }

    renderJeux(jeux);
  } catch (error) {
    console.error('Error loading jeux:', error);
    document.getElementById('jeuxList').innerHTML = `
      <div class="alert alert-danger">
        Erreur lors du chargement des jeux: ${error.message}
      </div>
    `;
  }
}

// Charger les categories pour le filtre
async function loadCategoriesFilter() {
  try {
    const result = await referentielsAPI.getCategories({ actif: 'true' });
    const categories = result.items || result;
    refCache.categories = categories;

    const select = document.getElementById('categorieFilter');
    select.innerHTML = '<option value="">Toutes categories</option>';
    categories.forEach(cat => {
      const option = document.createElement('option');
      option.value = cat.id;
      option.textContent = cat.nom;
      select.appendChild(option);
    });
  } catch (error) {
    console.error('Error loading categories:', error);
  }
}

// Charger tous les referentiels pour le formulaire
async function loadAllReferentiels() {
  try {
    const [cats, themes, mecas, langues, editeurs, auteurs, illus, gammes, emps] = await Promise.all([
      referentielsAPI.getCategories({ actif: 'true' }),
      referentielsAPI.getThemes({ actif: 'true' }),
      referentielsAPI.getMecanismes({ actif: 'true' }),
      referentielsAPI.getLangues({ actif: 'true' }),
      referentielsAPI.getEditeurs({ actif: 'true' }),
      referentielsAPI.getAuteurs({ actif: 'true' }),
      referentielsAPI.getIllustrateurs({ actif: 'true' }),
      referentielsAPI.getGammes({ actif: 'true' }),
      referentielsAPI.getEmplacements({ actif: 'true' })
    ]);

    refCache.categories = cats.items || cats;
    refCache.themes = themes.items || themes;
    refCache.mecanismes = mecas.items || mecas;
    refCache.langues = langues.items || langues;
    refCache.editeurs = editeurs.items || editeurs;
    refCache.auteurs = auteurs.items || auteurs;
    refCache.illustrateurs = illus.items || illus;
    refCache.gammes = gammes.items || gammes;
    refCache.emplacements = emps.items || emps;
  } catch (error) {
    console.error('Error loading referentiels:', error);
  }
}

function renderJeux(list) {
  const container = document.getElementById('jeuxList');
  const viewMode = pagination ? pagination.getViewMode() : 'list';
  const actionsVisible = pagination ? pagination.getActionsVisible() : false;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <p class="text-center text-secondary p-4">
        <i class="bi bi-dice-5 fs-1 d-block mb-2"></i>
        Aucun jeu trouve
      </p>
    `;
    return;
  }

  if (viewMode === 'cards') {
    // Vue cartes
    container.innerHTML = `
      <div class="cards-grid">
        ${list.map(jeu => `
          <div class="item-card status-${jeu.statut || 'disponible'}" onclick="viewJeu(${jeu.id})" style="cursor:pointer;">
            <div class="card-img-wrapper">
              ${jeu.image_url
                ? `<img src="${jeu.image_url}" class="card-img-top" alt="${jeu.titre}" onerror="this.outerHTML='<div class=card-img-placeholder><i class=bi bi-dice-5></i></div>'">`
                : '<div class="card-img-placeholder"><i class="bi bi-dice-5"></i></div>'
              }
              ${NoticeExemplaires.badgeDispo(jeu, 'status-badge')}
            </div>
            <div class="card-body">
              <h6 class="card-title text-truncate" title="${jeu.titre}">${jeu.titre}</h6>
              <p class="card-text mb-1">
                <i class="bi bi-people"></i> ${jeu.nb_joueurs_min || '?'}-${jeu.nb_joueurs_max || '?'}
                <span class="ms-2"><i class="bi bi-clock"></i> ${jeu.duree_partie || '?'}min</span>
              </p>
              <p class="card-text">
                <i class="bi bi-person"></i> ${jeu.age_min || '?'}+ ans
              </p>
            </div>
            ${actionsVisible ? `
            <div class="card-actions">
              <div class="btn-group btn-group-sm w-100">
                <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewJeu(${jeu.id})" title="Voir">
                  <i class="bi bi-eye"></i>
                </button>
                <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editJeu(${jeu.id})" title="Modifier">
                  <i class="bi bi-pencil"></i>
                </button>
                <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${jeu.id}, '${escapeHtml(jeu.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                  <i class="bi bi-boxes"></i>
                </button>
                <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${jeu.id})" title="Imprimer">
                  <i class="bi bi-printer"></i>
                </button>
                <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteJeu(${jeu.id}, '${escapeHtml(jeu.titre).replace(/'/g, "\\'")}')" title="Supprimer">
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
            <th>Code</th>
            <th>Titre</th>
            <th>Categories</th>
            <th>Joueurs</th>
            <th>Age</th>
            <th>Duree</th>
            <th>Statut</th>
            ${actionsVisible ? '<th>Actions</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${list.map(jeu => `
            <tr class="jeu-row" onclick="viewJeu(${jeu.id})" style="cursor:pointer;">
              <td><code>${jeu.code_barre || '-'}</code></td>
              <td>
                <strong>${jeu.titre}</strong><br>
                <small class="text-secondary">${formatEditeurs(jeu)}</small>
              </td>
              <td class="jeu-badges">${formatCategoriesBadges(jeu)}</td>
              <td>${jeu.nb_joueurs_min || '?'}-${jeu.nb_joueurs_max || '?'}</td>
              <td>${jeu.age_min || '?'}+</td>
              <td>${jeu.duree_partie || '?'} min</td>
              <td>${NoticeExemplaires.badgeDispo(jeu)}</td>
              ${actionsVisible ? `
              <td>
                <div class="btn-group btn-group-sm">
                  <button class="btn btn-outline-primary" onclick="event.stopPropagation(); viewJeu(${jeu.id})" title="Voir">
                    <i class="bi bi-eye"></i>
                  </button>
                  <button class="btn btn-outline-secondary" onclick="event.stopPropagation(); editJeu(${jeu.id})" title="Modifier">
                    <i class="bi bi-pencil"></i>
                  </button>
                  <button class="btn btn-outline-success" onclick="event.stopPropagation(); openExemplairesModal(${jeu.id}, '${escapeHtml(jeu.titre).replace(/'/g, "\\'")}')" title="Exemplaires">
                    <i class="bi bi-boxes"></i>
                  </button>
                  <button class="btn btn-outline-info" onclick="event.stopPropagation(); printLabel(${jeu.id})" title="Imprimer">
                    <i class="bi bi-printer"></i>
                  </button>
                  <button class="btn btn-outline-danger" onclick="event.stopPropagation(); deleteJeu(${jeu.id}, '${escapeHtml(jeu.titre).replace(/'/g, "\\'")}')" title="Supprimer">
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

function formatEditeurs(jeu) {
  if (jeu.editeursRef && jeu.editeursRef.length > 0) {
    return jeu.editeursRef.map(e => e.nom).join(', ');
  }
  return jeu.editeur || 'N/A';
}

function formatCategoriesBadges(jeu) {
  if (jeu.categoriesRef && jeu.categoriesRef.length > 0) {
    return jeu.categoriesRef.map(cat =>
      `<span class="badge badge-ref" style="background-color:${cat.couleur || '#6c757d'}">${cat.nom}</span>`
    ).join('');
  }
  // Fallback anciens champs texte
  if (jeu.categories) {
    return jeu.categories.split(',').map(c =>
      `<span class="badge badge-ref bg-secondary">${c.trim()}</span>`
    ).join('');
  }
  return '-';
}

function formatStatut(statut) {
  const map = {
    'disponible': '<span class="badge bg-success">Disponible</span>',
    'emprunte': '<span class="badge bg-warning text-dark">Emprunte</span>',
    'maintenance': '<span class="badge bg-info">Maintenance</span>',
    'perdu': '<span class="badge bg-danger">Perdu</span>'
  };
  return map[statut] || statut;
}

function handleSearch() {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    if (pagination) pagination.reset();
    loadJeux();
  }, 500);
}

// ========== Tom-Select initialization ==========

// Helper pour creer un nouveau referentiel via TomSelect
async function createReferentiel(type, input, callback) {
  try {
    let result;
    const nom = input.trim();

    if (type === 'categorie') {
      result = await referentielsAPI.createCategorie({ nom, actif: true });
      refCache.categories.push(result);
      callback({ value: result.id, text: result.nom, color: result.couleur || '#6c757d' });
    } else if (type === 'theme') {
      result = await referentielsAPI.createTheme({ nom, actif: true });
      refCache.themes.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'mecanisme') {
      result = await referentielsAPI.createMecanisme({ nom, actif: true });
      refCache.mecanismes.push(result);
      callback({ value: result.id, text: result.nom });
    } else if (type === 'langue') {
      result = await referentielsAPI.createLangue({ nom, actif: true });
      refCache.langues.push(result);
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
  // Multi-selects avec creation
  tsCategories = new TomSelect('#select_categories', {
    plugins: ['remove_button'],
    options: refCache.categories.map(c => ({ value: c.id, text: c.nom, color: c.couleur })),
    create: (input, callback) => createReferentiel('categorie', input, callback),
    createOnBlur: true,
    render: {
      option: (data, escape) => `<div><span class="badge me-2" style="background-color:${data.color || '#6c757d'}">&nbsp;</span>${escape(data.text)}</div>`,
      item: (data, escape) => `<div class="badge me-1" style="background-color:${data.color || '#6c757d'}">${escape(data.text)}</div>`,
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsThemes = new TomSelect('#select_themes', {
    plugins: ['remove_button'],
    options: refCache.themes.map(t => ({ value: t.id, text: t.nom })),
    create: (input, callback) => createReferentiel('theme', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsMecanismes = new TomSelect('#select_mecanismes', {
    plugins: ['remove_button'],
    options: refCache.mecanismes.map(m => ({ value: m.id, text: m.nom })),
    create: (input, callback) => createReferentiel('mecanisme', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsLangues = new TomSelect('#select_langues', {
    plugins: ['remove_button'],
    options: refCache.langues.map(l => ({ value: l.id, text: l.nom + (l.code ? ` (${l.code})` : '') })),
    create: (input, callback) => createReferentiel('langue', input, callback),
    createOnBlur: true,
    render: {
      option_create: (data, escape) => `<div class="create">Ajouter <strong>${escape(data.input)}</strong>...</div>`
    }
  });

  tsEditeurs = new TomSelect('#select_editeurs', {
    plugins: ['remove_button'],
    create: true,
    createOnBlur: true,
    options: refCache.editeurs.map(e => ({ value: e.id, text: e.nom }))
  });

  tsAuteurs = new TomSelect('#select_auteurs', {
    plugins: ['remove_button'],
    create: true,
    createOnBlur: true,
    options: refCache.auteurs.map(a => ({ value: a.id, text: a.prenom ? `${a.prenom} ${a.nom}` : a.nom }))
  });

  tsIllustrateurs = new TomSelect('#select_illustrateurs', {
    plugins: ['remove_button'],
    create: true,
    createOnBlur: true,
    options: refCache.illustrateurs.map(i => ({ value: i.id, text: i.prenom ? `${i.prenom} ${i.nom}` : i.nom }))
  });

  // Single selects
  tsGamme = new TomSelect('#select_gamme', {
    options: [{ value: '', text: '-- Aucune --' }, ...refCache.gammes.map(g => ({ value: g.id, text: g.nom }))],
    allowEmptyOption: true
  });

  tsEmplacement = new TomSelect('#select_emplacement', {
    options: [{ value: '', text: '-- Aucun --' }, ...refCache.emplacements.map(e => ({
      value: e.id,
      text: e.libelle,
      couleur: e.couleur || '#6c757d',
      icone: e.icone || 'geo-alt',
      code: e.code || ''
    }))],
    allowEmptyOption: true,
    render: {
      option: function(data, escape) {
        if (!data.value) return `<div class="option">${escape(data.text)}</div>`;
        return `<div class="option d-flex align-items-center gap-2">
          <span style="width:12px;height:12px;border-radius:50%;background:${data.couleur};display:inline-block;border:1px solid rgba(0,0,0,0.2);"></span>
          <i class="bi bi-${data.icone}" style="color:${data.couleur};"></i>
          ${data.code ? `<span class="badge bg-secondary" style="font-size:0.65rem;">${escape(data.code)}</span>` : ''}
          <span>${escape(data.text)}</span>
        </div>`;
      },
      item: function(data, escape) {
        if (!data.value) return `<div class="item">${escape(data.text)}</div>`;
        return `<div class="item d-flex align-items-center gap-1">
          <span style="width:10px;height:10px;border-radius:50%;background:${data.couleur};display:inline-block;"></span>
          <i class="bi bi-${data.icone}" style="color:${data.couleur};font-size:0.85rem;"></i>
          <span>${escape(data.text)}</span>
        </div>`;
      }
    }
  });
}

function destroyTomSelects() {
  [tsCategories, tsThemes, tsMecanismes, tsLangues, tsEditeurs, tsAuteurs, tsIllustrateurs, tsGamme, tsEmplacement].forEach(ts => {
    if (ts) ts.destroy();
  });
}

function clearTomSelects() {
  [tsCategories, tsThemes, tsMecanismes, tsLangues, tsEditeurs, tsAuteurs, tsIllustrateurs].forEach(ts => {
    if (ts) ts.clear();
  });
  if (tsGamme) tsGamme.setValue('');
  if (tsEmplacement) tsEmplacement.setValue('');
}

// ========== EAN multiples ==========

function renderEanAlternatifs(eans) {
  const container = document.getElementById('ean-alternatifs');
  container.innerHTML = '';

  if (!eans || eans.length === 0) return;

  // Filtrer les EAN non-principaux
  const alternatifs = eans.filter(e => !e.principal);

  alternatifs.forEach(eanObj => {
    const div = document.createElement('div');
    div.className = 'input-group mb-1';
    div.innerHTML = `
      <input type="text" class="form-control form-control-sm font-monospace ean-alternatif"
             value="${eanObj.ean}" maxlength="13" data-id="${eanObj.id || ''}">
      <button type="button" class="btn btn-sm btn-outline-danger" onclick="removeEanAlternatif(this)" title="Supprimer">
        <i class="bi bi-x"></i>
      </button>
    `;
    container.appendChild(div);
  });
}

function addEanAlternatif() {
  const container = document.getElementById('ean-alternatifs');
  const div = document.createElement('div');
  div.className = 'input-group mb-1';
  div.innerHTML = `
    <input type="text" class="form-control form-control-sm font-monospace ean-alternatif"
           placeholder="Code EAN alternatif" maxlength="13" data-id="">
    <button type="button" class="btn btn-sm btn-outline-danger" onclick="removeEanAlternatif(this)" title="Supprimer">
      <i class="bi bi-x"></i>
    </button>
  `;
  container.appendChild(div);
  div.querySelector('input').focus();
}

function removeEanAlternatif(btn) {
  btn.closest('.input-group').remove();
}

function clearEanAlternatifs() {
  document.getElementById('ean-alternatifs').innerHTML = '';
}

function collectEans() {
  const eans = [];

  // EAN principal
  const principal = document.getElementById('ean').value.trim();
  if (principal) {
    eans.push({ ean: principal, principal: true });
  }

  // EAN alternatifs
  document.querySelectorAll('.ean-alternatif').forEach(input => {
    const val = input.value.trim();
    if (val) {
      eans.push({ ean: val, principal: false, id: input.dataset.id || null });
    }
  });

  return eans;
}

// ========== Modal functions ==========

async function openCreateModal() {
  document.getElementById('modalTitle').textContent = 'Nouveau jeu';
  document.getElementById('jeuForm').reset();
  document.getElementById('jeuId').value = '';

  clearTomSelects();
  clearEanAlternatifs();
  NoticeExemplaires.setMode(false);

  // Cacher la barre d'enrichissement pour les nouveaux jeux
  document.getElementById('enrichmentBar').classList.add('d-none');
  clearEnrichmentHighlights();

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('jeuModal'));
  }
  modalInstance.show();
}

function closeModal() {
  if (modalInstance) {
    modalInstance.hide();
  }
}

async function editJeu(id) {
  try {
    const data = await jeuxAPI.getById(id);
    const jeu = data.jeu;

    document.getElementById('modalTitle').innerHTML = '<i class="bi bi-puzzle me-2"></i>Modifier le jeu';
    document.getElementById('jeuId').value = jeu.id;
    document.getElementById('titre').value = jeu.titre || '';
    document.getElementById('ean').value = jeu.ean || '';
    renderEanAlternatifs(jeu.eans);
    document.getElementById('annee_sortie').value = jeu.annee_sortie || '';
    document.getElementById('image_url').value = jeu.image_url || '';
    document.getElementById('age_min').value = jeu.age_min || '';
    document.getElementById('nb_joueurs_min').value = jeu.nb_joueurs_min || '';
    document.getElementById('nb_joueurs_max').value = jeu.nb_joueurs_max || '';
    document.getElementById('duree_partie').value = jeu.duree_partie || '';
    document.getElementById('description').value = jeu.description || '';
    NoticeExemplaires.setMode(true, jeu);
    document.getElementById('notes').value = jeu.notes || '';

    // Remplir les Tom-Selects avec les referentiels
    clearTomSelects();

    if (jeu.categoriesRef) tsCategories.setValue(jeu.categoriesRef.map(c => c.id));
    if (jeu.themesRef) tsThemes.setValue(jeu.themesRef.map(t => t.id));
    if (jeu.mecanismesRef) tsMecanismes.setValue(jeu.mecanismesRef.map(m => m.id));
    if (jeu.languesRef) tsLangues.setValue(jeu.languesRef.map(l => l.id));
    if (jeu.editeursRef) tsEditeurs.setValue(jeu.editeursRef.map(e => e.id));
    if (jeu.auteursRef) tsAuteurs.setValue(jeu.auteursRef.map(a => a.id));
    if (jeu.illustrateursRef) tsIllustrateurs.setValue(jeu.illustrateursRef.map(i => i.id));
    if (jeu.gamme_id) tsGamme.setValue(jeu.gamme_id);
    if (jeu.emplacement_id) tsEmplacement.setValue(jeu.emplacement_id);

    // Afficher la barre d'enrichissement
    showEnrichmentBar(jeu);

    if (!modalInstance) {
      modalInstance = new bootstrap.Modal(document.getElementById('jeuModal'));
    }
    modalInstance.show();
  } catch (error) {
    showToast('Erreur lors du chargement du jeu: ' + error.message, 'error')
  }
}

async function viewJeu(id) {
  try {
    const data = await jeuxAPI.getById(id);
    const jeu = data.jeu;

    // Reset exemplaires state
    exemplairesLoaded = false;
    currentArticleIdForExemplaires = id;

    const content = document.getElementById('viewJeuContent');
    content.innerHTML = `
      <!-- Contenu Details -->
      <div id="view-tab-details">
          <div class="row">
            <div class="col-md-4 text-center">
              ${jeu.image_url
                ? `<img src="${jeu.image_url}" alt="${escapeHtml(jeu.titre)}" class="img-fluid rounded mb-3" style="max-height: 300px;">`
                : '<div class="bg-secondary rounded d-flex align-items-center justify-content-center mb-3" style="height: 200px;"><i class="bi bi-dice-5 text-white" style="font-size: 4rem;"></i></div>'
              }
            </div>
            <div class="col-md-8">
              <h4>${escapeHtml(jeu.titre)}</h4>

              <div class="mb-3">
                ${jeu.annee_sortie ? `<span class="badge bg-secondary me-2">${jeu.annee_sortie}</span>` : ''}
                ${jeu.age_min ? `<span class="badge bg-info me-2">${jeu.age_min}+ ans</span>` : ''}
                ${jeu.nb_joueurs_min || jeu.nb_joueurs_max ? `<span class="badge bg-primary me-2">${jeu.nb_joueurs_min || '?'}-${jeu.nb_joueurs_max || '?'} joueurs</span>` : ''}
                ${jeu.duree_partie ? `<span class="badge bg-warning text-dark me-2">${jeu.duree_partie} min</span>` : ''}
                <span class="badge bg-${getStatutColor(jeu.statut)}">${getStatutLabel(jeu.statut)}</span>
              </div>

              ${jeu.description ? `<p>${escapeHtml(jeu.description)}</p>` : ''}

              ${jeu.categoriesRef?.length ? `
                <p><strong><i class="bi bi-tag me-1"></i>Categories:</strong>
                  ${jeu.categoriesRef.map(c => `<span class="badge bg-primary me-1">${c.nom}</span>`).join('')}
                </p>
              ` : ''}

              ${jeu.themesRef?.length ? `
                <p><strong><i class="bi bi-palette me-1"></i>Themes:</strong>
                  ${jeu.themesRef.map(t => `<span class="badge bg-info me-1">${t.nom}</span>`).join('')}
                </p>
              ` : ''}

              ${jeu.mecanismesRef?.length ? `
                <p><strong><i class="bi bi-gear me-1"></i>Mecanismes:</strong>
                  ${jeu.mecanismesRef.map(m => `<span class="badge bg-secondary me-1">${m.nom}</span>`).join('')}
                </p>
              ` : ''}

              ${jeu.editeursRef?.length ? `
                <p><strong><i class="bi bi-building me-1"></i>Editeur(s):</strong>
                  ${jeu.editeursRef.map(e => e.nom).join(', ')}
                </p>
              ` : ''}

              ${jeu.auteursRef?.length ? `
                <p><strong><i class="bi bi-person me-1"></i>Auteur(s):</strong>
                  ${jeu.auteursRef.map(a => a.prenom ? `${a.prenom} ${a.nom}` : a.nom).join(', ')}
                </p>
              ` : ''}

              ${jeu.illustrateursRef?.length ? `
                <p><strong><i class="bi bi-brush me-1"></i>Illustrateur(s):</strong>
                  ${jeu.illustrateursRef.map(i => i.prenom ? `${i.prenom} ${i.nom}` : i.nom).join(', ')}
                </p>
              ` : ''}

              <hr>

              <div class="row small text-muted">
                <div class="col-6">
                  <p class="mb-1"><strong>Code-barres:</strong> ${jeu.code_barre || '-'}</p>
                  <p class="mb-1"><strong>Gamme:</strong> ${jeu.gammeRef?.nom || '-'}</p>
                  <p class="mb-1"><strong>Emplacement:</strong> ${jeu.emplacementRef ? `
                    <span class="d-inline-flex align-items-center gap-1">
                      <span style="width:10px;height:10px;border-radius:50%;background:${jeu.emplacementRef.couleur || '#6c757d'};display:inline-block;"></span>
                      <i class="bi bi-${jeu.emplacementRef.icone || 'geo-alt'}" style="color:${jeu.emplacementRef.couleur || '#6c757d'};"></i>
                      ${jeu.emplacementRef.code ? `[${jeu.emplacementRef.code}]` : ''} ${jeu.emplacementRef.libelle}
                    </span>
                  ` : '-'}</p>
                </div>
                <div class="col-6">
                  <p class="mb-1"><strong>Langues:</strong> ${jeu.languesRef?.map(l => l.nom).join(', ') || '-'}</p>
                  <p class="mb-1"><strong>Emprunts:</strong> ${jeu.nb_emprunts || 0}</p>
                </div>
              </div>

              ${jeu.notes ? `
                <div class="mt-3 p-2 bg-light rounded small">
                  <strong><i class="bi bi-sticky me-1"></i>Notes:</strong> ${escapeHtml(jeu.notes)}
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
      editJeu(id);
    };

    // Charger les thematiques IA si le module est actif
    if (typeof isModuleActive === 'function' && isModuleActive('recherche_ia')) {
      const themContainer = document.getElementById(`thematiques-container-${id}`);
      themContainer.innerHTML = await ThematiquesArticle.renderSection('jeu', id, true);
    }

    if (!viewModalInstance) {
      viewModalInstance = new bootstrap.Modal(document.getElementById('viewJeuModal'));
    }
    viewModalInstance.show();
  } catch (error) {
    console.error('Error viewing jeu:', error);
    showToast('Erreur lors du chargement du jeu', 'danger');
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


function printLabel(id) {
  barcodesAPI.printJeuLabel(id);
}

function deleteJeu(id, title) {
  jeuToDelete = id;
  document.getElementById('deleteJeuTitle').textContent = title || 'ce jeu';
  if (!deleteModalInstance) {
    deleteModalInstance = new bootstrap.Modal(document.getElementById('deleteModal'));
  }
  deleteModalInstance.show();
}

async function confirmDelete() {
  if (!jeuToDelete) return;

  try {
    await jeuxAPI.delete(jeuToDelete);
    if (deleteModalInstance) deleteModalInstance.hide();
    showToast('Jeu supprimé avec succès', 'success');
    loadJeux();
  } catch (error) {
    showToast('Erreur lors de la suppression: ' + error.message, 'danger');
  } finally {
    jeuToDelete = null;
  }
}

// Form submission
document.getElementById('jeuForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Enregistrement...';

  try {
    const id = document.getElementById('jeuId').value;

    // Collecter les IDs des referentiels selectionnes
    const eansList = collectEans();
    const formData = {
      titre: document.getElementById('titre').value,
      ean: document.getElementById('ean').value || null,
      eans: eansList, // EAN multiples
      annee_sortie: document.getElementById('annee_sortie').value || null,
      image_url: document.getElementById('image_url').value || null,
      age_min: document.getElementById('age_min').value || null,
      nb_joueurs_min: document.getElementById('nb_joueurs_min').value || null,
      nb_joueurs_max: document.getElementById('nb_joueurs_max').value || null,
      duree_partie: document.getElementById('duree_partie').value || null,
      description: document.getElementById('description').value || null,
      notes: document.getElementById('notes').value || null,

      // Nouveaux champs normalises
      categorie_ids: tsCategories.getValue().map(Number),
      theme_ids: tsThemes.getValue().map(Number),
      mecanisme_ids: tsMecanismes.getValue().map(Number),
      langue_ids: tsLangues.getValue().map(Number),
      editeur_ids: tsEditeurs.getValue().map(Number),
      auteur_ids: tsAuteurs.getValue().map(Number),
      illustrateur_ids: tsIllustrateurs.getValue().map(Number),
      gamme_id: tsGamme.getValue() ? Number(tsGamme.getValue()) : null,
      emplacement_id: tsEmplacement.getValue() ? Number(tsEmplacement.getValue()) : null
    };

    if (!id) {
      Object.assign(formData, NoticeExemplaires.collectPayload());
      const resultat = await NoticeExemplaires.creerAvecDoublon(() => jeuxAPI.create(formData), formData);
      if (resultat === 'cancel') return;
      showToast(resultat === 'added' ? 'Exemplaire(s) ajoute(s) a la notice existante' : 'Jeu cree avec succes !', 'success');
    } else {
      await jeuxAPI.update(id, formData);
      showToast('Jeu modifie avec succes !', 'success')
    }

    closeModal();
    loadJeux();
  } catch (error) {
    showToast('Erreur: ' + error.message, 'error')
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Enregistrer';
  }
});

// Load on page load
document.addEventListener('DOMContentLoaded', async () => {
  initTemplate('jeux');

  // Initialiser la pagination
  pagination = new Pagination({
    module: 'jeux',
    containerId: 'paginationControls',
    onPageChange: (page, limit) => loadJeux(page, limit),
    onViewModeChange: (mode) => renderJeux(jeux),
    onActionsToggle: (visible) => renderJeux(jeux),
    showViewToggle: true,
    showActionsToggle: true
  });

  // Delete confirmation button handler
  document.getElementById('btnConfirmDelete').addEventListener('click', confirmDelete);

  // Charger les referentiels d'abord
  await loadAllReferentiels();
  initTomSelects();

  loadCategoriesFilter();
  loadJeux();
});

// =========== EAN LOOKUP ===========

let lookupModalInstance = null;
let currentLookupResult = null;
let scannerBuffer = '';
let scannerTimeout = null;
let isLookupModalOpen = false;
let cameraStream = null;
let quaggaRunning = false;
let configuredApis = [];
let currentScannerResult = null;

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

// Verifie si c'est un code EAN valide (8-14 chiffres)
function isValidEAN(code) {
  const cleaned = code.replace(/[-\s]/g, '');
  return /^\d{8,14}$/.test(cleaned);
}

// Charge les APIs configurees pour les jeux
async function loadConfiguredApis() {
  try {
    const response = await apiRequest('/parametres/apis-externes');
    const configs = response.configurations || [];
    configuredApis = configs
      .filter(c => c.actif && c.collections_supportees?.includes('jeu'))
      .sort((a, b) => (a.priorite || 0) - (b.priorite || 0));

    const apisList = document.getElementById('lookupApisList');
    if (configuredApis.length === 0) {
      apisList.innerHTML = '<span class="text-warning">Aucune API configuree pour les jeux</span>';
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
      if (scannerBuffer.length >= 8) {
        // C'est probablement un scan complet
        const ean = convertScannerInput(scannerBuffer);
        if (isValidEAN(ean)) {
          doLookup(ean);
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
    const ean = convertScannerInput(scannerBuffer);
    scannerBuffer = '';
    document.getElementById('scannerBuffer').classList.add('d-none');

    if (isValidEAN(ean)) {
      doLookup(ean);
    } else {
      showToast('Code invalide: ' + ean, 'warning');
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

    // Demarrer Quagga pour la detection si disponible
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
          readers: ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader']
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
          if (isValidEAN(code)) {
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

  if (video) video.classList.add('d-none');
  if (placeholder) placeholder.classList.remove('d-none');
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

// Detecter si on est en mode scanner
function isInScannerMode() {
  const activeTab = document.querySelector('#scanModeTabs .nav-link.active');
  return activeTab && activeTab.id === 'tab-scanner';
}

function handleLookupKeyup(event) {
  if (event.key === 'Enter') {
    doLookup();
  }
}

async function doLookup(scannerInput = null) {
  // Si input fourni (depuis scanner), sinon prendre du champ manuel
  const input = scannerInput || document.getElementById('lookupInput').value.trim();
  if (!input) {
    showToast('Veuillez saisir un code EAN ou un titre de jeu', 'warning')
    return;
  }

  const isScannerMode = isInScannerMode() && scannerInput;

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
    // Mode manuel: afficher dans la zone classique
    document.getElementById('lookupLoading').classList.remove('d-none');
    document.getElementById('lookupResults').classList.add('d-none');
    document.getElementById('lookupNotFound').classList.add('d-none');
    document.getElementById('lookupError').classList.add('d-none');
    document.getElementById('btnUseResults').classList.add('d-none');
  }

  // Detecter si c'est un code EAN (uniquement des chiffres, 8-14 caracteres)
  const isEAN = /^\d{8,14}$/.test(input.replace(/[- ]/g, ''));

  try {
    if (isEAN) {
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
      // Recherche par code EAN
      const result = await lookupAPI.search(input, 'jeu');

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
          displayLookupResults(result);
        } else {
          document.getElementById('lookupNotFound').classList.remove('d-none');
        }
      }
    } else {
      // Recherche par titre avec resultats multiples
      await searchByTitle(input);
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
  document.getElementById('scannerResultEditeur').textContent = data.editeur || data.publisher || '-';
  document.getElementById('scannerResultAuteur').textContent = data.auteur || data.designer || '-';
  document.getElementById('scannerResultAnnee').textContent = data.annee_sortie || data.year || '-';

  // Gerer les differents formats de champs joueurs
  const joueursMin = data.joueurs_min || data.nb_joueurs_min || data.minPlayers;
  const joueursMax = data.joueurs_max || data.nb_joueurs_max || data.maxPlayers;
  document.getElementById('scannerResultJoueurs').textContent =
    joueursMin && joueursMax ? `${joueursMin}-${joueursMax}` : joueursMin || '-';

  document.getElementById('scannerResultDuree').textContent = data.duree_partie || data.playingTime || '-';
  document.getElementById('scannerResultAge').textContent = data.age_minimum || data.age_min || data.minAge || '-';

  document.getElementById('scannerResultDescription').textContent =
    (data.description || 'Pas de description').substring(0, 300) + (data.description?.length > 300 ? '...' : '');

  // Source API
  if (result.provider || result.source) {
    document.getElementById('scannerSourceApi').textContent = 'Source: ' + (result.provider || result.source);
  }

  // Image
  const img = document.getElementById('scannerResultImage');
  const noImg = document.getElementById('scannerResultNoImage');
  const imageUrl = data.image_url || data.thumbnail_url || data.image;

  if (imageUrl) {
    img.src = imageUrl;
    img.classList.remove('d-none');
    noImg.classList.add('d-none');
  } else {
    img.classList.add('d-none');
    noImg.classList.remove('d-none');
  }

  document.getElementById('scannerResult').classList.remove('d-none');
}

// Utiliser les resultats du scanner
function useScannerResults() {
  if (!currentScannerResult) return;

  // Copier vers currentLookupResult et utiliser la fonction existante
  currentLookupResult = currentScannerResult;
  lookupModalInstance.hide();
  useResultsData(currentScannerResult);
}

// Recherche par titre avec resultats multiples
async function searchByTitle(titre) {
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
        collection: 'jeu',
        maxResults: 10
      })
    });

    document.getElementById('lookupLoading').classList.add('d-none');

    if (!response.ok) {
      throw new Error('Erreur API');
    }

    const result = await response.json();

    if (!result.found || !result.results || result.results.length === 0) {
      document.getElementById('lookupNotFound').classList.remove('d-none');
      return;
    }

    // Si un seul resultat, l'utiliser directement
    if (result.results.length === 1) {
      currentLookupResult = result.results[0];
      displayLookupResults({ found: true, source: 'bgg', data: result.results[0] });
      return;
    }

    // Plusieurs resultats -> ouvrir le modal de selection
    pendingTitleSearchResults = result.results;
    showTitleSearchResultsModal(result.results, titre);

  } catch (error) {
    document.getElementById('lookupLoading').classList.add('d-none');
    throw error;
  }
}

// Afficher le modal de selection des resultats
function showTitleSearchResultsModal(results, searchTitle) {
  const container = document.getElementById('titleSearchResults');
  const info = document.getElementById('titleSearchInfo');

  info.innerHTML = `<i class="bi bi-info-circle me-1"></i>
    ${results.length} resultat(s) trouve(s) pour "<strong>${escapeHtml(searchTitle)}</strong>".
    Selectionnez celui qui correspond au jeu.`;

  container.innerHTML = results.map((r, index) => {
    const display = r._display || r;
    return `
      <a href="#" class="list-group-item list-group-item-action" onclick="selectTitleSearchResult(${index}); return false;">
        <div class="d-flex w-100 align-items-start">
          ${display.image_url ?
            `<img src="${display.image_url}" alt="" class="me-3" style="width: 60px; height: 60px; object-fit: cover; border-radius: 4px;">` :
            `<div class="me-3 d-flex align-items-center justify-content-center bg-secondary text-white" style="width: 60px; height: 60px; border-radius: 4px;"><i class="bi bi-dice-5"></i></div>`
          }
          <div class="flex-grow-1">
            <div class="d-flex w-100 justify-content-between">
              <h6 class="mb-1">${escapeHtml(display.titre || r.titre || 'Sans titre')}</h6>
              <small class="text-muted">${display.annee || r.annee_sortie || ''}</small>
            </div>
            <p class="mb-1 text-muted small">
              ${display.auteurs || r.auteur || 'Auteur inconnu'}
              ${display.editeur || r.editeur ? ` - ${display.editeur || r.editeur}` : ''}
            </p>
            <small class="text-muted">
              ${display.joueurs || (r.joueurs_min && r.joueurs_max ? `${r.joueurs_min}-${r.joueurs_max} joueurs` : '')}
              ${display.duree || (r.duree_partie ? ` - ${r.duree_partie} min` : '')}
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

  // Fermer le modal de selection
  if (titleSearchModalInstance) {
    titleSearchModalInstance.hide();
  }

  // Afficher dans le modal principal
  currentLookupResult = result;
  displayLookupResults({ found: true, source: 'bgg', data: result });

  // Nettoyer
  pendingTitleSearchResults = [];
}


function displayLookupResults(result) {
  // La nouvelle API retourne les donnees dans result.data
  const data = result.data;

  document.getElementById('lookupSource').textContent = result.source || 'inconnu';
  document.getElementById('lookupTitre').textContent = data.titre || data.title || 'Sans titre';
  document.getElementById('lookupEditeur').textContent = data.editeur || data.publisher || '-';
  document.getElementById('lookupAuteur').textContent = data.auteur || data.designer || '-';
  document.getElementById('lookupAnnee').textContent = data.annee_sortie || data.year || '-';

  // Gerer les differents formats de champs joueurs (BGG: joueurs_min/max, autres: nb_joueurs_min/max)
  const joueursMin = data.joueurs_min || data.nb_joueurs_min || data.minPlayers;
  const joueursMax = data.joueurs_max || data.nb_joueurs_max || data.maxPlayers;
  document.getElementById('lookupJoueurs').textContent =
    joueursMin && joueursMax ? `${joueursMin}-${joueursMax}` : joueursMin || '-';

  document.getElementById('lookupDuree').textContent = data.duree_partie || data.playingTime || '-';
  document.getElementById('lookupAge').textContent = data.age_minimum || data.age_min || data.minAge || '-';

  // Categories peuvent etre un tableau ou une chaine
  let categories = data.categorie || data.categories || '';
  if (Array.isArray(categories)) {
    categories = categories.join(', ');
  }
  document.getElementById('lookupCategorie').textContent = categories
    ? `Categorie: ${categories}`
    : '';
  document.getElementById('lookupDescription').textContent = data.description || 'Pas de description';

  const img = document.getElementById('lookupImage');
  if (data.image_url || data.thumbnail_url || data.image) {
    img.src = data.image_url || data.thumbnail_url || data.image;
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
  useResultsData(currentLookupResult);
  currentLookupResult = null;
}

// Fonction partagee pour utiliser les resultats (depuis scanner ou manuel)
function useResultsData(data) {
  document.getElementById('modalTitle').innerHTML = '<i class="bi bi-puzzle me-2"></i>Nouveau jeu (depuis API)';
  document.getElementById('jeuForm').reset();
  document.getElementById('jeuId').value = '';

  // Cacher la barre d'enrichissement pour les nouveaux jeux
  document.getElementById('enrichmentBar').classList.add('d-none');
  clearEnrichmentHighlights();
  clearEanAlternatifs();

  // Pre-remplir les champs de base (gere les formats BGG, Wikiludo et legacy)
  document.getElementById('titre').value = data.titre || data.title || '';
  document.getElementById('ean').value = data.ean || '';
  document.getElementById('annee_sortie').value = data.annee_sortie || data.year || '';
  document.getElementById('image_url').value = data.image_url || '';
  document.getElementById('age_min').value = data.age_minimum || data.age_min || data.minAge || '';
  document.getElementById('nb_joueurs_min').value = data.joueurs_min || data.nb_joueurs_min || data.minPlayers || '';
  document.getElementById('nb_joueurs_max').value = data.joueurs_max || data.nb_joueurs_max || data.maxPlayers || '';
  document.getElementById('duree_partie').value = data.duree_partie || data.playingTime || '';
  document.getElementById('description').value = data.description || '';

  clearTomSelects();

  // Note: Les champs texte de BGG/Wikiludo (editeur, auteur, categorie) restent en texte
  // L'utilisateur devra selectionner/creer les referentiels manuellement
  // ou une future evolution pourra matcher automatiquement

  if (!modalInstance) {
    modalInstance = new bootstrap.Modal(document.getElementById('jeuModal'));
  }
  modalInstance.show();
}

// Ajouter le listener global pour le scanner physique
document.addEventListener('keypress', handleScannerKeypress);

// Nettoyer les highlights quand le modal de jeu se ferme
document.getElementById('jeuModal').addEventListener('hidden.bs.modal', () => {
  clearEnrichmentHighlights();
  document.getElementById('enrichmentBar').classList.add('d-none');
});

// ==================== ENRICHISSEMENT ====================

let currentEnrichmentData = null;

// Mapping des champs entre API et formulaire pour les jeux
const fieldMapping = {
  titre: { formId: 'titre', label: 'Titre' },
  ean: { formId: 'ean', label: 'Code EAN' },
  annee_sortie: { formId: 'annee_sortie', label: 'Annee' },
  joueurs_min: { formId: 'nb_joueurs_min', label: 'Joueurs min' },
  joueurs_max: { formId: 'nb_joueurs_max', label: 'Joueurs max' },
  duree_partie: { formId: 'duree_partie', label: 'Duree' },
  age_minimum: { formId: 'age_min', label: 'Age min' },
  description: { formId: 'description', label: 'Description' },
  image_url: { formId: 'image_url', label: 'Image' },
  editeur: { formId: null, label: 'Editeur', isEditeur: true },
  auteur: { formId: null, label: 'Auteur(s)', isAuteurs: true },
  categories: { formId: null, label: 'Categories', isCategories: true },
  mecanismes: { formId: null, label: 'Mecanismes', isMecanismes: true }
};

// Afficher la barre d'enrichissement avec les APIs disponibles
async function showEnrichmentBar(jeu) {
  const bar = document.getElementById('enrichmentBar');
  const buttonsContainer = document.getElementById('enrichmentButtons');

  try {
    const token = localStorage.getItem('authToken') || localStorage.getItem('token');
    const response = await fetch('/api/lookup/providers?collection=jeu', {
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
  const titre = document.getElementById('titre').value;

  if (!titre || titre.length < 2) {
    showToast('Saisissez un titre pour effectuer la recherche', 'warning');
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
    const response = await fetch('/api/lookup/title/search', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: titre,
        collection: 'jeu',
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
      applyEnrichmentResult(result.results[0], provider, providerLabel);
      return;
    }

    // Plusieurs resultats -> ouvrir le modal de selection
    pendingTitleSearchResults = result.results;
    pendingEnrichmentProvider = { provider, providerLabel };
    showEnrichmentResultsModal(result.results, titre);

  } catch (error) {
    showToast(`Erreur lors de l'enrichissement: ${error.message}`, 'danger');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

let pendingEnrichmentProvider = null;

// Afficher le modal de selection des resultats pour enrichissement
function showEnrichmentResultsModal(results, searchTitle) {
  const container = document.getElementById('titleSearchResults');
  const info = document.getElementById('titleSearchInfo');

  info.innerHTML = `<i class="bi bi-info-circle me-1"></i>
    ${results.length} resultat(s) trouve(s) pour "<strong>${escapeHtml(searchTitle)}</strong>".
    Selectionnez celui qui correspond au jeu.`;

  container.innerHTML = results.map((r, index) => {
    const display = r._display || r;
    return `
      <a href="#" class="list-group-item list-group-item-action" onclick="selectEnrichmentResult(${index}); return false;">
        <div class="d-flex w-100 align-items-start">
          ${display.image_url ?
            `<img src="${display.image_url}" alt="" class="me-3" style="width: 60px; height: 60px; object-fit: cover; border-radius: 4px;">` :
            `<div class="me-3 d-flex align-items-center justify-content-center bg-secondary text-white" style="width: 60px; height: 60px; border-radius: 4px;"><i class="bi bi-dice-5"></i></div>`
          }
          <div class="flex-grow-1">
            <div class="d-flex w-100 justify-content-between">
              <h6 class="mb-1">${escapeHtml(display.titre || r.titre || 'Sans titre')}</h6>
              <small class="text-muted">${display.annee || r.annee_sortie || ''}</small>
            </div>
            <p class="mb-1 text-muted small">
              ${display.auteurs || r.auteur || 'Auteur inconnu'}
              ${display.editeur || r.editeur ? ` - ${display.editeur || r.editeur}` : ''}
            </p>
            <small class="text-muted">
              ${display.joueurs || (r.joueurs_min && r.joueurs_max ? `${r.joueurs_min}-${r.joueurs_max} joueurs` : '')}
              ${display.duree || (r.duree_partie ? ` - ${r.duree_partie} min` : '')}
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

// Selectionner un resultat pour enrichissement
function selectEnrichmentResult(index) {
  const result = pendingTitleSearchResults[index];
  const { provider, providerLabel } = pendingEnrichmentProvider || { provider: 'bgg', providerLabel: 'BGG' };

  // Fermer le modal de selection
  if (titleSearchModalInstance) {
    titleSearchModalInstance.hide();
  }

  // Appliquer le resultat pour enrichissement
  applyEnrichmentResult(result, provider, providerLabel);

  // Nettoyer
  pendingTitleSearchResults = [];
  pendingEnrichmentProvider = null;
}

// Appliquer un resultat d'enrichissement
function applyEnrichmentResult(result, provider, providerLabel) {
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

    // Cas special: editeur (TomSelect)
    if (config.isEditeur) {
      highlightEditeur(apiValue);
      continue;
    }

    // Cas special: auteurs (TomSelect)
    if (config.isAuteurs) {
      highlightAuteurs(apiValue);
      continue;
    }

    // Cas special: categories (TomSelect)
    if (config.isCategories && Array.isArray(apiValue)) {
      highlightCategories(apiValue);
      continue;
    }

    // Cas special: mecanismes (TomSelect)
    if (config.isMecanismes && Array.isArray(apiValue)) {
      highlightMecanismes(apiValue);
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
  const container = document.getElementById('select_editeurs').closest('.col-md-4') || document.getElementById('select_editeurs').parentElement;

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
        <button type="button" class="btn btn-sm btn-warning" onclick="applyEnrichmentEditeur('${escapeHtml(editeurNom).replace(/'/g, "\\'")}')" title="Ajouter cet editeur">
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
  const container = document.getElementById('select_editeurs').closest('.col-md-4') || document.getElementById('select_editeurs').parentElement;
  const diffDiv = container.querySelector('.enrichment-diff');
  if (diffDiv) diffDiv.remove();

  const tsWrapper = container.querySelector('.ts-wrapper');
  if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
}

// Surligner les auteurs
function highlightAuteurs(auteurs) {
  if (!auteurs || !tsAuteurs) return;

  // Convertir en tableau si c'est une string
  const auteursList = typeof auteurs === 'string' ? auteurs.split(',').map(a => a.trim()) : [auteurs];

  const currentValues = tsAuteurs.getValue();
  const container = document.getElementById('select_auteurs').closest('.col-md-4') || document.getElementById('select_auteurs').parentElement;

  // Supprimer l'ancien highlight
  const existingDiff = container.querySelector('.enrichment-diff');
  if (existingDiff) existingDiff.remove();

  const newAuteurs = [];
  for (const auteur of auteursList) {
    const auteurNom = typeof auteur === 'string' ? auteur : auteur.nom;
    if (!auteurNom) continue;

    const alreadyHas = currentValues.some(v => {
      const opt = tsAuteurs.options[v];
      return opt && opt.text.toLowerCase() === auteurNom.toLowerCase();
    });

    if (!alreadyHas) {
      newAuteurs.push(auteurNom);
    }
  }

  const tsWrapper = container.querySelector('.ts-wrapper');
  if (newAuteurs.length === 0) {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
  } else {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-warning)';

    const diffDiv = document.createElement('div');
    diffDiv.className = 'enrichment-diff mt-1 p-2 bg-warning bg-opacity-25 rounded small';
    diffDiv.innerHTML = `
      <div class="d-flex justify-content-between align-items-center">
        <span><i class="bi bi-person me-1"></i><strong>API:</strong> ${newAuteurs.map(a => escapeHtml(a)).join(', ')}</span>
        <button type="button" class="btn btn-sm btn-warning" onclick="applyEnrichmentAuteurs()" title="Ajouter ces auteurs">
          <i class="bi bi-plus-lg"></i>
        </button>
      </div>
    `;
    diffDiv.dataset.auteurs = JSON.stringify(newAuteurs);
    container.appendChild(diffDiv);
  }
}

function applyEnrichmentAuteurs() {
  const container = document.getElementById('select_auteurs').closest('.col-md-4') || document.getElementById('select_auteurs').parentElement;
  const diffDiv = container.querySelector('.enrichment-diff');
  if (!diffDiv || !tsAuteurs) return;

  const auteurs = JSON.parse(diffDiv.dataset.auteurs || '[]');
  for (const auteurNom of auteurs) {
    tsAuteurs.addOption({ value: 'new_' + auteurNom, text: auteurNom });
    tsAuteurs.addItem('new_' + auteurNom);
  }

  diffDiv.remove();
  const tsWrapper = container.querySelector('.ts-wrapper');
  if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
}

// Surligner les categories
function highlightCategories(categories) {
  if (!categories || !categories.length || !tsCategories) return;

  const currentValues = tsCategories.getValue();
  const container = document.getElementById('select_categories').closest('.col-md-6') || document.getElementById('select_categories').parentElement;

  const existingDiff = container.querySelector('.enrichment-diff');
  if (existingDiff) existingDiff.remove();

  const newCats = [];
  for (const cat of categories) {
    const catNom = typeof cat === 'string' ? cat : cat.nom;
    if (!catNom) continue;

    const alreadyHas = currentValues.some(v => {
      const opt = tsCategories.options[v];
      return opt && opt.text.toLowerCase() === catNom.toLowerCase();
    });

    if (!alreadyHas) {
      newCats.push(catNom);
    }
  }

  const tsWrapper = container.querySelector('.ts-wrapper');
  if (newCats.length === 0) {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
  } else {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-warning)';

    const diffDiv = document.createElement('div');
    diffDiv.className = 'enrichment-diff mt-1 p-2 bg-warning bg-opacity-25 rounded small';
    diffDiv.innerHTML = `
      <div class="d-flex justify-content-between align-items-center">
        <span><i class="bi bi-tag me-1"></i><strong>API:</strong> ${newCats.map(c => escapeHtml(c)).join(', ')}</span>
        <button type="button" class="btn btn-sm btn-warning" onclick="applyEnrichmentCategories()" title="Ajouter ces categories">
          <i class="bi bi-plus-lg"></i>
        </button>
      </div>
    `;
    diffDiv.dataset.categories = JSON.stringify(newCats);
    container.appendChild(diffDiv);
  }
}

function applyEnrichmentCategories() {
  const container = document.getElementById('select_categories').closest('.col-md-6') || document.getElementById('select_categories').parentElement;
  const diffDiv = container.querySelector('.enrichment-diff');
  if (!diffDiv || !tsCategories) return;

  const categories = JSON.parse(diffDiv.dataset.categories || '[]');
  for (const catNom of categories) {
    tsCategories.addOption({ value: 'new_' + catNom, text: catNom });
    tsCategories.addItem('new_' + catNom);
  }

  diffDiv.remove();
  const tsWrapper = container.querySelector('.ts-wrapper');
  if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
}

// Surligner les mecanismes
function highlightMecanismes(mecanismes) {
  if (!mecanismes || !mecanismes.length || !tsMecanismes) return;

  const currentValues = tsMecanismes.getValue();
  const container = document.getElementById('select_mecanismes').closest('.col-md-6') || document.getElementById('select_mecanismes').parentElement;

  const existingDiff = container.querySelector('.enrichment-diff');
  if (existingDiff) existingDiff.remove();

  const newMecas = [];
  for (const meca of mecanismes) {
    const mecaNom = typeof meca === 'string' ? meca : meca.nom;
    if (!mecaNom) continue;

    const alreadyHas = currentValues.some(v => {
      const opt = tsMecanismes.options[v];
      return opt && opt.text.toLowerCase() === mecaNom.toLowerCase();
    });

    if (!alreadyHas) {
      newMecas.push(mecaNom);
    }
  }

  const tsWrapper = container.querySelector('.ts-wrapper');
  if (newMecas.length === 0) {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
  } else {
    if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-warning)';

    const diffDiv = document.createElement('div');
    diffDiv.className = 'enrichment-diff mt-1 p-2 bg-warning bg-opacity-25 rounded small';
    diffDiv.innerHTML = `
      <div class="d-flex justify-content-between align-items-center">
        <span><i class="bi bi-gear me-1"></i><strong>API:</strong> ${newMecas.map(m => escapeHtml(m)).join(', ')}</span>
        <button type="button" class="btn btn-sm btn-warning" onclick="applyEnrichmentMecanismes()" title="Ajouter ces mecanismes">
          <i class="bi bi-plus-lg"></i>
        </button>
      </div>
    `;
    diffDiv.dataset.mecanismes = JSON.stringify(newMecas);
    container.appendChild(diffDiv);
  }
}

function applyEnrichmentMecanismes() {
  const container = document.getElementById('select_mecanismes').closest('.col-md-6') || document.getElementById('select_mecanismes').parentElement;
  const diffDiv = container.querySelector('.enrichment-diff');
  if (!diffDiv || !tsMecanismes) return;

  const mecanismes = JSON.parse(diffDiv.dataset.mecanismes || '[]');
  for (const mecaNom of mecanismes) {
    tsMecanismes.addOption({ value: 'new_' + mecaNom, text: mecaNom });
    tsMecanismes.addItem('new_' + mecaNom);
  }

  diffDiv.remove();
  const tsWrapper = container.querySelector('.ts-wrapper');
  if (tsWrapper) tsWrapper.style.border = '2px solid var(--bs-success)';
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

  currentEnrichmentData = null;
}

// ============================================
// GESTION DES EXEMPLAIRES
// ============================================

// Charger les exemplaires d'un jeu
// === Modale Gestion des Exemplaires ===
let exemplairesListModalInstance = null;

async function openExemplairesModal(articleId, titre) {
  currentArticleIdForExemplaires = articleId;

  // Mettre le titre
  document.getElementById('exemplaires_article_titre').textContent = titre || 'Jeu';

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
      exemplairesAPI.getByArticle('jeux', articleId),
      exemplairesAPI.getStats('jeux', articleId)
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
          <p class="mt-2">Aucun exemplaire pour ce jeu</p>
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

async function loadExemplaires(articleId) {
  currentArticleIdForExemplaires = articleId;
  const container = document.getElementById('exemplaires_list') || document.getElementById('exemplaires_modal_list');

  try {
    container.innerHTML = '<div class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></div>';

    const [exemplaires, stats] = await Promise.all([
      exemplairesAPI.getByArticle('jeux', articleId),
      exemplairesAPI.getStats('jeux', articleId)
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
          <p class="mt-2">Aucun exemplaire pour ce jeu</p>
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
    const ex = await apiRequest(`/exemplaires/jeu/${id}`);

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
      await exemplairesAPI.update('jeu', id, data);
      showToast('Exemplaire modifie avec succes', 'success');
    } else {
      await exemplairesAPI.create('jeux', currentArticleIdForExemplaires, data);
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
    await exemplairesAPI.delete('jeu', id);
    showToast('Exemplaire supprime', 'success');
    loadExemplairesModal(currentArticleIdForExemplaires);
  } catch (error) {
    console.error('Erreur suppression exemplaire:', error);
    showToast('Erreur: ' + error.message, 'danger');
  }
}

// Scanner un code-barre pour l'exemplaire (placeholder)
function scanExemplaireBarcode() {
  // Pour l'instant, juste focus sur le champ
  document.getElementById('exemplaire_code_barre').focus();
  showToast('Scannez le code-barre avec votre scanner', 'info');
}


// ========== Bloc notice / exemplaires (partage) ==========
document.addEventListener('DOMContentLoaded', () => {
  if (typeof NoticeExemplaires !== 'undefined') {
    NoticeExemplaires.init('jeu', {
      onManage: (article) => openExemplairesModal(article.id, article.titre),
      onOpen: (article) => editJeu(article.id),
      onAdded: () => loadJeux()
    });
  }
});
