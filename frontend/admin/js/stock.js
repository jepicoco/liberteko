/**
 * Gestion de stock - page principale
 * Exemplaires (listing, modifications en masse, édition), mouvements, alertes,
 * notices sans exemplaire, entrées en stock.
 */

const stockState = {
  types: [],            // types accessibles [{ type, module, label, pluriel }]
  statuts: [],
  etats: [],
  typesMouvement: [],
  currentType: null,
  page: 1,
  sort: 'titre',
  order: 'ASC',
  selection: new Map(), // id -> { id, label }
  exemplaires: [],
  mouvementsPage: 1,
  mouvementsLoaded: false,
  alertesLoaded: false,
  noticesType: null,
  noticesPage: 1,
  noticesLoaded: false,
  entreeArticle: null,
  stats: null
};

// ---------------------------------------------------------------------------
// Initialisation
// ---------------------------------------------------------------------------

document.addEventListener('DOMContentLoaded', async () => {
  if (typeof initTemplate === 'function') {
    await initTemplate('stock');
  }
  await loadReferentiels();
  bindEvents();
  await Promise.all([loadStats(), loadExemplaires(1)]);

  window.addEventListener('structureChanged', () => refreshAll());

  const params = new URLSearchParams(window.location.search);
  if (params.get('tab')) {
    const btn = document.querySelector(`[data-bs-target="#tab${params.get('tab')}"]`);
    if (btn) bootstrap.Tab.getOrCreateInstance(btn).show();
  }
});

async function loadReferentiels() {
  try {
    const refs = await stockAPI.getReferentiels();
    stockState.types = refs.types || [];
    stockState.statuts = refs.statuts || [];
    stockState.etats = refs.etats || [];
    stockState.typesMouvement = refs.types_mouvement || [];
  } catch (error) {
    showToast(`Référentiels indisponibles : ${toApiError(error)}`, 'error');
    stockState.types = [];
  }

  if (!stockState.currentType && stockState.types.length) {
    const wanted = new URLSearchParams(window.location.search).get('type');
    stockState.currentType = stockState.types.find(t => t.type === wanted)?.type || stockState.types[0].type;
  }
  stockState.noticesType = stockState.currentType;

  renderTypePills('typePills', stockState.currentType, (type) => { stockState.currentType = type; clearSelection(); loadFilterEmplacements(); loadExemplaires(1); });
  renderTypePills('noticesTypePills', stockState.noticesType, (type) => { stockState.noticesType = type; loadNotices(1); });

  // Filtres statut / état
  const filterStatut = document.getElementById('filterStatut');
  stockState.statuts.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s; opt.textContent = STATUT_LABELS[s] || s;
    filterStatut.appendChild(opt);
  });
  fillSelect(document.getElementById('filterEtat'), stockState.etats.map(e => ({ value: e, label: ETAT_LABELS[e] || e })), { emptyLabel: 'Tous' });
  fillSelect(document.getElementById('mvtType'), stockState.types.map(t => ({ value: t.type, label: t.label })), { emptyLabel: 'Tous' });
  fillSelect(document.getElementById('mvtTypeMouvement'), stockState.typesMouvement.map(m => ({ value: m, label: MOUVEMENT_LABELS[m] || m })), { emptyLabel: 'Tous' });
  await loadFilterEmplacements();
}

function renderTypePills(containerId, active, onSelect) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!stockState.types.length) {
    container.innerHTML = '<li class="text-muted small">Aucun module accessible</li>';
    return;
  }
  container.innerHTML = stockState.types.map(t => {
    const def = STOCK_TYPES[t.type] || {};
    return `<li class="nav-item"><a class="nav-link py-1 px-3 ${t.type === active ? 'active' : ''}" href="#" data-type="${t.type}"><i class="bi bi-${def.icon || 'box'}"></i> ${escapeHtml(t.label)}</a></li>`;
  }).join('');
  container.querySelectorAll('a[data-type]').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      container.querySelectorAll('a').forEach(x => x.classList.remove('active'));
      a.classList.add('active');
      onSelect(a.dataset.type);
    });
  });
}

function bindEvents() {
  document.getElementById('filterSearch').addEventListener('input', debounce(() => loadExemplaires(1), 350));
  ['filterStatut', 'filterEtat', 'filterEmplacement', 'filterSansCB', 'filterSansEmpl'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => loadExemplaires(1));
  });
  ['mvtType', 'mvtTypeMouvement', 'mvtSource', 'mvtDateDebut', 'mvtDateFin'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => loadMouvements(1));
  });
  document.getElementById('mvtCodeBarre').addEventListener('input', debounce(() => loadMouvements(1), 350));
  document.getElementById('noticesSearch').addEventListener('input', debounce(() => loadNotices(1), 350));
  document.getElementById('entreeSearch').addEventListener('input', debounce(searchEntreeArticles, 300));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#entreeResults') && !e.target.closest('#entreeSearch')) {
      document.getElementById('entreeResults').style.display = 'none';
    }
  });

  document.querySelector('[data-bs-target="#tabMouvements"]').addEventListener('shown.bs.tab', () => { if (!stockState.mouvementsLoaded) loadMouvements(1); });
  document.querySelector('[data-bs-target="#tabAlertes"]').addEventListener('shown.bs.tab', () => { if (!stockState.alertesLoaded) loadAlertes(); });
  document.querySelector('[data-bs-target="#tabNotices"]').addEventListener('shown.bs.tab', () => { if (!stockState.noticesLoaded) loadNotices(1); });
}

async function refreshAll() {
  clearSelection();
  stockState.mouvementsLoaded = false;
  stockState.alertesLoaded = false;
  stockState.noticesLoaded = false;
  await Promise.all([loadStats(), loadExemplaires(stockState.page)]);
  const active = document.querySelector('#stockTabs .nav-link.active')?.dataset.bsTarget;
  if (active === '#tabMouvements') loadMouvements(1);
  if (active === '#tabAlertes') loadAlertes();
  if (active === '#tabNotices') loadNotices(1);
}

async function loadFilterEmplacements() {
  if (!stockState.currentType) return;
  const list = await loadEmplacementsFor(stockState.currentType);
  fillSelect(document.getElementById('filterEmplacement'), list.map(e => ({ value: e.id, label: emplacementLabel(e) })), { emptyLabel: 'Tous' });
}

// ---------------------------------------------------------------------------
// Statistiques
// ---------------------------------------------------------------------------

async function loadStats() {
  const row = document.getElementById('kpiRow');
  try {
    const data = await stockAPI.getStatistiques();
    stockState.stats = data;
    const t = data.totaux;
    const kpi = (label, value, cls = '', sub = '', onclick = '') => `
      <div class="col-6 col-md-4 col-xl">
        <div class="card kpi-card h-100 ${onclick ? 'cursor-pointer' : ''}" ${onclick ? `onclick="${onclick}"` : ''}>
          <div class="card-body py-2 px-3">
            <div class="kpi-label">${label}</div>
            <div class="kpi-value ${cls}">${value}</div>
            ${sub ? `<small class="text-muted">${sub}</small>` : ''}
          </div>
        </div>
      </div>`;
    row.innerHTML = [
      kpi('Exemplaires en stock', t.en_stock.toLocaleString('fr-FR'), '', `${t.total_exemplaires.toLocaleString('fr-FR')} au total`),
      kpi('Valeur du fonds', formatMontant(t.valeur_fonds), 'text-success', 'prix d\'achat ou indicatif'),
      kpi('Disponibles', t.disponibles.toLocaleString('fr-FR'), 'text-success', '', 'filterQuick(\'disponible\')'),
      kpi('Empruntés', t.empruntes.toLocaleString('fr-FR'), 'text-primary', '', 'filterQuick(\'emprunte\')'),
      kpi('En maintenance', t.maintenance.toLocaleString('fr-FR'), t.maintenance ? 'text-warning' : '', '', 'filterQuick(\'maintenance\')'),
      kpi('Perdus', t.perdus.toLocaleString('fr-FR'), t.perdus ? 'text-danger' : '', '', 'filterQuick(\'perdu\')'),
      kpi('Notices sans exemplaire', t.notices_sans_exemplaire.toLocaleString('fr-FR'), t.notices_sans_exemplaire ? 'text-warning' : '', `sur ${t.nb_notices.toLocaleString('fr-FR')} notices`, 'showTab(\'Notices\')'),
      kpi('Sans code-barre', t.sans_code_barre.toLocaleString('fr-FR'), t.sans_code_barre ? 'text-secondary' : '', 'en stock', 'filterQuick(null, true)')
    ].join('');
    row.querySelectorAll('.kpi-card').forEach(c => c.classList.add('kpi-' + (c.querySelector('.kpi-value').className.replace('kpi-value', '').trim().replace('text-', '') || 'primary')));
    renderModulesStats(data.modules);
  } catch (error) {
    row.innerHTML = `<div class="col-12"><div class="alert alert-danger py-2 mb-0">Statistiques indisponibles : ${escapeHtml(toApiError(error))}</div></div>`;
  }
}

function renderModulesStats(modules) {
  const container = document.getElementById('modulesStatsContainer');
  if (!modules || !modules.length) { container.innerHTML = '<div class="col-12 text-muted">Aucun module</div>'; return; }
  container.innerHTML = modules.map(m => {
    const def = STOCK_TYPES[m.type_article] || {};
    const total = m.total_exemplaires || 1;
    const bar = Object.entries(m.par_statut).filter(([, n]) => n > 0).map(([s, n]) =>
      `<div class="progress-bar bg-${STATUT_BADGES[s] || 'secondary'}" style="width:${(n / total * 100).toFixed(1)}%" title="${STATUT_LABELS[s] || s} : ${n}"></div>`).join('');
    const etats = Object.entries(m.par_etat).map(([e, n]) => `<span class="me-2">${etatBadge(e)} ${n}</span>`).join('');
    return `
      <div class="col-md-6">
        <div class="card h-100">
          <div class="card-header d-flex justify-content-between align-items-center bg-${def.color || 'secondary'} text-white">
            <span><i class="bi bi-${def.icon || 'box'}"></i> ${escapeHtml(m.label)}</span>
            <span class="badge bg-light text-dark">${m.total_exemplaires} exemplaire(s)</span>
          </div>
          <div class="card-body">
            <div class="progress mb-2" style="height: 14px;">${bar}</div>
            <div class="small mb-3">${Object.entries(m.par_statut).filter(([, n]) => n > 0).map(([s, n]) => `<span class="me-2">${statutBadge(s)} ${n}</span>`).join('') || '<span class="text-muted">Aucun exemplaire</span>'}</div>
            <div class="row g-2 small">
              <div class="col-6"><div class="text-muted">Valeur du fonds</div><div class="fw-semibold">${formatMontant(m.valeur_fonds)}</div>${m.nb_sans_valeur ? `<div class="text-muted">${m.nb_sans_valeur} sans valeur connue</div>` : ''}</div>
              <div class="col-6"><div class="text-muted">Notices</div><div class="fw-semibold">${m.nb_notices} <span class="text-muted fw-normal">dont ${m.notices_sans_exemplaire} sans exemplaire</span></div></div>
              <div class="col-12"><div class="text-muted">États (en stock)</div><div>${etats}</div></div>
              <div class="col-12"><div class="text-muted">Sans code-barre : <strong>${m.sans_code_barre}</strong></div></div>
            </div>
          </div>
          <div class="card-footer bg-white d-flex gap-2">
            <button class="btn btn-sm btn-outline-primary" onclick="goToType('${m.type_article}')"><i class="bi bi-list-ul"></i> Voir les exemplaires</button>
            <a class="btn btn-sm btn-outline-secondary" href="inventaire.html?type=${m.type_article}"><i class="bi bi-upc-scan"></i> Inventorier</a>
          </div>
        </div>
      </div>`;
  }).join('');
}

function goToType(type) {
  stockState.currentType = type;
  document.querySelectorAll('#typePills a').forEach(a => a.classList.toggle('active', a.dataset.type === type));
  loadFilterEmplacements();
  loadExemplaires(1);
  showTab('Exemplaires');
}

function showTab(name) {
  const btn = document.querySelector(`[data-bs-target="#tab${name}"]`);
  if (btn) bootstrap.Tab.getOrCreateInstance(btn).show();
}

function filterQuick(statut, sansCodeBarre = false) {
  document.getElementById('filterStatut').value = statut || '';
  document.getElementById('filterSansCB').checked = Boolean(sansCodeBarre);
  showTab('Exemplaires');
  loadExemplaires(1);
}

function resetFilters() {
  ['filterSearch', 'filterStatut', 'filterEtat', 'filterEmplacement'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('filterSansCB').checked = false;
  document.getElementById('filterSansEmpl').checked = false;
  loadExemplaires(1);
}

function setSort(key) {
  if (stockState.sort === key) {
    stockState.order = stockState.order === 'ASC' ? 'DESC' : 'ASC';
  } else {
    stockState.sort = key;
    stockState.order = 'ASC';
  }
  loadExemplaires(1);
}

// ---------------------------------------------------------------------------
// Exemplaires
// ---------------------------------------------------------------------------

function currentFilters() {
  const statutValue = document.getElementById('filterStatut').value;
  const params = {
    search: document.getElementById('filterSearch').value.trim(),
    etat: document.getElementById('filterEtat').value,
    emplacement_id: document.getElementById('filterEmplacement').value,
    sans_code_barre: document.getElementById('filterSansCB').checked ? 'true' : '',
    sans_emplacement: document.getElementById('filterSansEmpl').checked ? 'true' : '',
    sort: stockState.sort,
    order: stockState.order,
    limit: 50
  };
  if (statutValue === '__en_stock') params.en_stock = 'true';
  else if (statutValue === '__hors_stock') params.hors_stock = 'true';
  else if (statutValue) params.statut = statutValue;
  return params;
}

async function loadExemplaires(page = 1) {
  const body = document.getElementById('exemplairesBody');
  if (!stockState.currentType) {
    body.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4">Aucun module de collection accessible</td></tr>';
    return;
  }
  stockState.page = page;
  body.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm"></span> Chargement…</td></tr>';
  try {
    const data = await stockAPI.getExemplaires(stockState.currentType, { ...currentFilters(), page });
    stockState.exemplaires = data.exemplaires || [];
    renderExemplaires();
    document.getElementById('exemplairesCount').textContent = `${data.pagination.total.toLocaleString('fr-FR')} exemplaire(s)`;
    renderPagination(document.getElementById('exemplairesPagination'), data.pagination, loadExemplaires);
  } catch (error) {
    body.innerHTML = `<tr><td colspan="10" class="text-center text-danger py-4">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

function renderExemplaires() {
  const body = document.getElementById('exemplairesBody');
  const type = stockState.currentType;
  const def = STOCK_TYPES[type] || {};
  if (!stockState.exemplaires.length) {
    body.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4">Aucun exemplaire ne correspond aux filtres</td></tr>';
    document.getElementById('selectAll').checked = false;
    return;
  }
  body.innerHTML = stockState.exemplaires.map(ex => {
    const article = ex[type] || {};
    const valeur = ex.prix_achat ?? article.prix_indicatif;
    const label = `${article.titre || 'Notice #' + ex[type + '_id']} – ex. ${ex.numero_exemplaire}`;
    return `
      <tr class="${stockState.selection.has(ex.id) ? 'table-active' : ''}">
        <td><input type="checkbox" class="form-check-input" ${stockState.selection.has(ex.id) ? 'checked' : ''} onchange="toggleSelection(${ex.id}, this.checked)"></td>
        <td>${thumb(article)}</td>
        <td>
          <a href="${def.pluriel || type + 's'}.html?id=${article.id || ''}" class="fw-semibold text-decoration-none">${escapeHtml(article.titre || '—')}</a>
          <div class="small text-muted">Exemplaire n° ${ex.numero_exemplaire}${ex.notes ? ` · <i class="bi bi-chat-left-text" title="${escapeHtml(ex.notes)}"></i>` : ''}</div>
        </td>
        <td>${ex.code_barre ? `<code>${escapeHtml(ex.code_barre)}</code>` : '<span class="badge bg-light text-secondary border">aucun</span>'}</td>
        <td>${statutBadge(ex.statut)}</td>
        <td>${etatBadge(ex.etat)}</td>
        <td>${ex.emplacement ? escapeHtml(emplacementLabel(ex.emplacement)) : '<span class="text-muted">—</span>'}</td>
        <td class="text-end">${valeur !== null && valeur !== undefined ? formatMontant(valeur) : '<span class="text-muted">—</span>'}${ex.prix_achat === null && article.prix_indicatif ? ' <small class="text-muted" title="prix indicatif de la notice">*</small>' : ''}</td>
        <td>${ex.date_acquisition ? formatDate(ex.date_acquisition) : '<span class="text-muted">—</span>'}</td>
        <td class="text-end text-nowrap">
          <button class="btn btn-sm btn-outline-secondary" title="Historique" onclick="openHistorique('${type}', ${ex.id}, '${escapeHtml(label).replace(/'/g, '&#39;')}')"><i class="bi bi-clock-history"></i></button>
          <button class="btn btn-sm btn-outline-primary" title="Modifier" onclick="openEditExemplaire('${type}', ${ex.id})"><i class="bi bi-pencil"></i></button>
        </td>
      </tr>`;
  }).join('');
  document.getElementById('selectAll').checked = stockState.exemplaires.every(ex => stockState.selection.has(ex.id));
}

// Sélection ------------------------------------------------------------------

function toggleSelection(id, checked) {
  if (checked) stockState.selection.set(id, true); else stockState.selection.delete(id);
  updateSelectionBar();
  renderExemplaires();
}

function toggleSelectAll(checked) {
  stockState.exemplaires.forEach(ex => { if (checked) stockState.selection.set(ex.id, true); else stockState.selection.delete(ex.id); });
  updateSelectionBar();
  renderExemplaires();
}

function clearSelection() {
  stockState.selection.clear();
  updateSelectionBar();
  if (stockState.exemplaires.length) renderExemplaires();
}

function updateSelectionBar() {
  const bar = document.getElementById('selectionBar');
  const count = stockState.selection.size;
  document.getElementById('selectionCount').textContent = count;
  bar.style.display = count ? 'block' : 'none';
}

// Modification en masse --------------------------------------------------------

let bulkAction = null;

async function openBulkModal(action) {
  if (!stockState.selection.size) return;
  bulkAction = action;
  const titles = { statut: 'Changer le statut', etat: 'Changer l\'état', emplacement: 'Déplacer' };
  document.getElementById('bulkModalTitle').textContent = titles[action];
  document.getElementById('bulkCount').textContent = stockState.selection.size;
  ['Statut', 'Etat', 'Emplacement'].forEach(f => { document.getElementById('bulkField' + f).style.display = 'none'; });
  document.getElementById('bulkMotif').value = '';

  if (action === 'statut') {
    fillSelect(document.getElementById('bulkStatut'), stockState.statuts.filter(s => s !== 'emprunte').map(s => ({ value: s, label: STATUT_LABELS[s] || s })));
    document.getElementById('bulkFieldStatut').style.display = '';
  } else if (action === 'etat') {
    fillSelect(document.getElementById('bulkEtat'), stockState.etats.map(e => ({ value: e, label: ETAT_LABELS[e] || e })));
    document.getElementById('bulkFieldEtat').style.display = '';
  } else {
    const list = await loadEmplacementsFor(stockState.currentType);
    fillSelect(document.getElementById('bulkEmplacement'), list.map(e => ({ value: e.id, label: emplacementLabel(e) })), { emptyLabel: '— Aucun —' });
    document.getElementById('bulkFieldEmplacement').style.display = '';
  }
  bootstrap.Modal.getOrCreateInstance(document.getElementById('bulkModal')).show();
}

async function confirmBulk() {
  const ids = [...stockState.selection.keys()];
  const payload = { ids, motif: document.getElementById('bulkMotif').value.trim() || undefined };
  if (bulkAction === 'statut') payload.statut = document.getElementById('bulkStatut').value;
  if (bulkAction === 'etat') payload.etat = document.getElementById('bulkEtat').value;
  if (bulkAction === 'emplacement') payload.emplacement_id = document.getElementById('bulkEmplacement').value || null;

  try {
    const result = await stockAPI.updateExemplaires(stockState.currentType, payload);
    bootstrap.Modal.getInstance(document.getElementById('bulkModal')).hide();
    const ignores = result.ignores || [];
    if (ignores.length) {
      await Swal.fire({
        icon: 'warning',
        title: `${result.modifies} modifié(s), ${ignores.length} ignoré(s)`,
        html: `<ul class="text-start small">${ignores.slice(0, 10).map(i => `<li>#${i.id} : ${escapeHtml(i.raison)}</li>`).join('')}</ul>`
      });
    } else {
      showToast(result.message, 'success');
    }
    clearSelection();
    await Promise.all([loadExemplaires(stockState.page), loadStats()]);
    stockState.mouvementsLoaded = false;
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

// Édition unitaire ----------------------------------------------------------------

async function openEditExemplaire(type, id) {
  try {
    const data = await exemplairesAPI.getById(type, id);
    const ex = data.exemplaire || data;
    const article = ex[type] || {};
    document.getElementById('editType').value = type;
    document.getElementById('editId').value = ex.id;
    document.getElementById('editTitre').textContent = `${article.titre || ''} – n° ${ex.numero_exemplaire}`;
    document.getElementById('editCodeBarre').value = ex.code_barre || '';
    fillSelect(document.getElementById('editStatut'), stockState.statuts.map(s => ({ value: s, label: STATUT_LABELS[s] || s })), { selected: ex.statut });
    fillSelect(document.getElementById('editEtat'), stockState.etats.map(e => ({ value: e, label: ETAT_LABELS[e] || e })), { selected: ex.etat || 'bon' });
    const list = await loadEmplacementsFor(type);
    fillSelect(document.getElementById('editEmplacement'), list.map(e => ({ value: e.id, label: emplacementLabel(e) })), { emptyLabel: '— Aucun —', selected: ex.emplacement_id || '' });
    document.getElementById('editPrix').value = ex.prix_achat ?? '';
    document.getElementById('editDate').value = ex.date_acquisition ? String(ex.date_acquisition).slice(0, 10) : '';
    document.getElementById('editNotes').value = ex.notes || '';
    document.getElementById('editMotif').value = '';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('editModal')).show();
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

async function saveExemplaire() {
  const type = document.getElementById('editType').value;
  const id = document.getElementById('editId').value;
  const payload = {
    code_barre: document.getElementById('editCodeBarre').value.trim() || null,
    statut: document.getElementById('editStatut').value,
    etat: document.getElementById('editEtat').value,
    emplacement_id: document.getElementById('editEmplacement').value || null,
    prix_achat: document.getElementById('editPrix').value === '' ? null : parseFloat(document.getElementById('editPrix').value),
    date_acquisition: document.getElementById('editDate').value || null,
    notes: document.getElementById('editNotes').value.trim() || null,
    motif: document.getElementById('editMotif').value.trim() || undefined
  };
  try {
    await apiRequest(`/exemplaires/${type}/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    bootstrap.Modal.getInstance(document.getElementById('editModal')).hide();
    showToast('Exemplaire mis à jour', 'success');
    stockState.mouvementsLoaded = false;
    await Promise.all([loadExemplaires(stockState.page), loadStats()]);
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

// Historique ------------------------------------------------------------------------

async function openHistorique(type, id, label) {
  document.getElementById('historiqueTitre').textContent = label || '';
  const body = document.getElementById('historiqueBody');
  body.innerHTML = '<div class="text-center text-muted py-3"><span class="spinner-border spinner-border-sm"></span></div>';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('historiqueModal')).show();
  try {
    const data = await stockAPI.getHistorique(type, id);
    body.innerHTML = renderTimeline(data.mouvements || []);
  } catch (error) {
    body.innerHTML = `<div class="alert alert-danger">${escapeHtml(toApiError(error))}</div>`;
  }
}

function renderTimeline(mouvements) {
  if (!mouvements.length) return '<p class="text-muted mb-0">Aucun mouvement enregistré pour cet exemplaire.</p>';
  return `<div class="timeline">${mouvements.map(m => `
    <div class="timeline-item">
      <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
        <div>${mouvementBadge(m.type_mouvement)} <span class="badge bg-light text-secondary border">${escapeHtml(SOURCE_LABELS[m.source] || m.source)}</span></div>
        <small class="text-muted">${formatDateTime(m.created_at)} · ${utilisateurNom(m.utilisateur)}</small>
      </div>
      <div class="mt-1">${describeChangement(m)}</div>
      ${m.motif ? `<div class="small mt-1"><i class="bi bi-chat-quote text-muted"></i> ${escapeHtml(m.motif)}</div>` : ''}
      ${m.commentaire ? `<div class="small text-muted fst-italic">${escapeHtml(m.commentaire)}</div>` : ''}
      ${m.valeur !== null && m.valeur !== undefined ? `<div class="small text-muted">Valeur : ${formatMontant(m.valeur)}</div>` : ''}
    </div>`).join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Mouvements
// ---------------------------------------------------------------------------

async function loadMouvements(page = 1) {
  stockState.mouvementsPage = page;
  stockState.mouvementsLoaded = true;
  const body = document.getElementById('mouvementsBody');
  body.innerHTML = '<tr><td colspan="9" class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm"></span> Chargement…</td></tr>';
  try {
    const data = await stockAPI.getMouvements({
      type_article: document.getElementById('mvtType').value,
      type_mouvement: document.getElementById('mvtTypeMouvement').value,
      source: document.getElementById('mvtSource').value,
      date_debut: document.getElementById('mvtDateDebut').value,
      date_fin: document.getElementById('mvtDateFin').value,
      code_barre: document.getElementById('mvtCodeBarre').value.trim(),
      page, limit: 50
    });
    const rows = data.mouvements || [];
    body.innerHTML = rows.length ? rows.map(m => `
      <tr>
        <td class="text-nowrap small">${formatDateTime(m.created_at)}</td>
        <td>${typeBadge(m.type_article)}</td>
        <td>${m.article ? `<a href="${(STOCK_TYPES[m.type_article] || {}).pluriel || ''}.html?id=${m.article.id}" class="text-decoration-none">${escapeHtml(m.article.titre)}</a>` : `<span class="text-muted">Notice #${m.article_id}</span>`}${m.exemplaire_id ? ` <small class="text-muted">ex. #${m.exemplaire_id}</small>` : ' <small class="text-muted">(supprimé)</small>'}</td>
        <td>${m.code_barre ? `<code>${escapeHtml(m.code_barre)}</code>` : '<span class="text-muted">—</span>'}</td>
        <td>${mouvementBadge(m.type_mouvement)}</td>
        <td class="small">${describeChangement(m)}</td>
        <td class="small">${m.motif ? escapeHtml(m.motif) : '<span class="text-muted">—</span>'}${m.commentaire ? `<div class="text-muted fst-italic">${escapeHtml(m.commentaire)}</div>` : ''}</td>
        <td><span class="badge bg-light text-secondary border">${escapeHtml(SOURCE_LABELS[m.source] || m.source)}</span></td>
        <td class="small">${utilisateurNom(m.utilisateur)}</td>
      </tr>`).join('') : '<tr><td colspan="9" class="text-center text-muted py-4">Aucun mouvement</td></tr>';
    document.getElementById('mouvementsCount').textContent = `${data.pagination.total.toLocaleString('fr-FR')} mouvement(s)`;
    renderPagination(document.getElementById('mouvementsPagination'), data.pagination, loadMouvements);
  } catch (error) {
    body.innerHTML = `<tr><td colspan="9" class="text-center text-danger py-4">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

// ---------------------------------------------------------------------------
// Alertes
// ---------------------------------------------------------------------------

async function loadAlertes() {
  stockState.alertesLoaded = true;
  const container = document.getElementById('alertesContainer');
  container.innerHTML = '<div class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm"></span></div>';
  try {
    const data = await stockAPI.getAlertes(20);
    const total = data.totaux.maintenance + data.totaux.perdus + data.totaux.lots_bdp_retard;
    const badge = document.getElementById('alertesBadge');
    badge.textContent = total;
    badge.classList.toggle('d-none', total === 0);

    const exRow = (type, ex) => {
      const article = ex[type] || {};
      return `<tr>
        <td>${thumb(article, 28)}</td>
        <td><a href="${(STOCK_TYPES[type] || {}).pluriel || ''}.html?id=${article.id}" class="text-decoration-none">${escapeHtml(article.titre || '—')}</a> <small class="text-muted">n° ${ex.numero_exemplaire}</small></td>
        <td>${ex.code_barre ? `<code>${escapeHtml(ex.code_barre)}</code>` : '—'}</td>
        <td>${etatBadge(ex.etat)}</td>
        <td class="small text-muted">${ex.emplacement ? escapeHtml(emplacementLabel(ex.emplacement)) : '—'}</td>
        <td class="small text-muted">${formatDate(ex.updated_at)}</td>
        <td class="text-end text-nowrap">
          <button class="btn btn-sm btn-outline-secondary" onclick="openHistorique('${type}', ${ex.id}, '${escapeHtml(article.titre || '').replace(/'/g, '&#39;')}')"><i class="bi bi-clock-history"></i></button>
          <button class="btn btn-sm btn-outline-primary" onclick="openEditExemplaire('${type}', ${ex.id})"><i class="bi bi-pencil"></i></button>
        </td></tr>`;
    };
    const section = (title, icon, color, nb, rows, empty) => `
      <div class="card mb-3">
        <div class="card-header d-flex justify-content-between align-items-center">
          <span><i class="bi bi-${icon} text-${color}"></i> ${title}</span>
          <span class="badge bg-${nb ? color : 'secondary'}">${nb}</span>
        </div>
        ${rows ? `<div class="table-responsive"><table class="table table-sm table-hover mb-0 table-stock"><tbody>${rows}</tbody></table></div>` : `<div class="card-body text-muted small">${empty}</div>`}
      </div>`;

    const maintenanceRows = data.modules.flatMap(m => m.maintenance.map(ex => exRow(m.type_article, ex))).join('');
    const perdusRows = data.modules.flatMap(m => m.perdus.map(ex => exRow(m.type_article, ex))).join('');
    const lotRow = (l, retard) => `<tr>
      <td><strong>${escapeHtml(l.numero_lot)}</strong></td>
      <td>${l.nb_exemplaires} exemplaire(s)</td>
      <td>Retour prévu le ${formatDate(l.date_retour_prevue)}</td>
      <td>${retard ? `<span class="badge bg-danger">${Math.abs(Math.ceil((new Date() - new Date(l.date_retour_prevue)) / 86400000))} j de retard</span>` : `<span class="badge bg-warning text-dark">dans ${Math.ceil((new Date(l.date_retour_prevue) - new Date()) / 86400000)} j</span>`}</td>
      <td class="text-end"><a href="lots-bdp.html?lot=${l.id}" class="btn btn-sm btn-outline-primary"><i class="bi bi-box-seam"></i> Gérer</a></td></tr>`;
    const lotsRows = [...data.lots_bdp.en_retard.map(l => lotRow(l, true)), ...data.lots_bdp.a_retourner.map(l => lotRow(l, false))].join('');

    container.innerHTML =
      section('Exemplaires en maintenance', 'tools', 'warning', data.totaux.maintenance, maintenanceRows, 'Aucun exemplaire en maintenance.') +
      section('Exemplaires perdus', 'question-diamond', 'danger', data.totaux.perdus, perdusRows, 'Aucun exemplaire déclaré perdu.') +
      section('Lots BDP à retourner', 'box-seam', 'danger', data.totaux.lots_bdp_retard + data.totaux.lots_bdp_a_retourner, lotsRows, 'Aucun lot BDP en retard ni à retourner sous 30 jours.');
  } catch (error) {
    container.innerHTML = `<div class="alert alert-danger">${escapeHtml(toApiError(error))}</div>`;
  }
}

// ---------------------------------------------------------------------------
// Notices sans exemplaire
// ---------------------------------------------------------------------------

async function loadNotices(page = 1) {
  stockState.noticesLoaded = true;
  stockState.noticesPage = page;
  const body = document.getElementById('noticesBody');
  if (!stockState.noticesType) { body.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4">Aucun module accessible</td></tr>'; return; }
  body.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm"></span></td></tr>';
  try {
    const data = await stockAPI.getNoticesSansExemplaire(stockState.noticesType, { page, limit: 50, search: document.getElementById('noticesSearch').value.trim() });
    const type = stockState.noticesType;
    const rows = data.articles || [];
    body.innerHTML = rows.length ? rows.map(a => `
      <tr>
        <td>${thumb(a)}</td>
        <td><a href="${(STOCK_TYPES[type] || {}).pluriel || ''}.html?id=${a.id}" class="text-decoration-none fw-semibold">${escapeHtml(a.titre)}</a></td>
        <td>${a.prix_indicatif ? formatMontant(a.prix_indicatif) : '<span class="text-muted">—</span>'}</td>
        <td class="small text-muted">${formatDate(a.created_at)}</td>
        <td class="text-end"><button class="btn btn-sm btn-primary" onclick="openEntreeModal('${type}', ${a.id}, '${escapeHtml(a.titre).replace(/'/g, '&#39;')}')"><i class="bi bi-box-arrow-in-down"></i> Créer des exemplaires</button></td>
      </tr>`).join('') : '<tr><td colspan="5" class="text-center text-muted py-4">Toutes les notices ont au moins un exemplaire</td></tr>';
    document.getElementById('noticesCount').textContent = `${data.pagination.total.toLocaleString('fr-FR')} notice(s)`;
    renderPagination(document.getElementById('noticesPagination'), data.pagination, loadNotices);
  } catch (error) {
    body.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

// ---------------------------------------------------------------------------
// Entrée en stock
// ---------------------------------------------------------------------------

async function openEntreeModal(type = null, articleId = null, titre = null) {
  if (!stockState.types.length) { showToast('Aucun module accessible', 'warning'); return; }
  fillSelect(document.getElementById('entreeType'), stockState.types.map(t => ({ value: t.type, label: t.label })), { selected: type || stockState.currentType });
  fillSelect(document.getElementById('entreeEtat'), stockState.etats.map(e => ({ value: e, label: ETAT_LABELS[e] || e })), { selected: 'bon' });
  document.getElementById('entreeQuantite').value = 1;
  document.getElementById('entreePrix').value = '';
  document.getElementById('entreeDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('entreeCodes').value = '';
  document.getElementById('entreeMotif').value = '';
  document.getElementById('entreeSearch').value = '';
  document.getElementById('entreeResults').style.display = 'none';
  setEntreeArticle(articleId ? { id: articleId, titre } : null);
  await onEntreeTypeChange();
  await loadProvenances();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('entreeModal')).show();
  if (!articleId) setTimeout(() => document.getElementById('entreeSearch').focus(), 300);
}

async function onEntreeTypeChange() {
  const type = document.getElementById('entreeType').value;
  const list = await loadEmplacementsFor(type);
  fillSelect(document.getElementById('entreeEmplacement'), list.map(e => ({ value: e.id, label: emplacementLabel(e) })), { emptyLabel: '— Aucun —' });
  if (stockState.entreeArticle && stockState.entreeArticle.type && stockState.entreeArticle.type !== type) setEntreeArticle(null);
}

async function loadProvenances() {
  const select = document.getElementById('entreeProvenance');
  if (select.options.length > 1) return;
  try {
    const data = await apiRequest('/provenances');
    const list = Array.isArray(data) ? data : (data.provenances || []);
    fillSelect(select, list.filter(p => p.actif !== false).map(p => ({ value: p.id, label: p.libelle || p.nom || p.code })), { emptyLabel: '— Non précisée —' });
  } catch (error) {
    // provenances optionnelles
  }
}

function setEntreeArticle(article) {
  stockState.entreeArticle = article ? { ...article, type: document.getElementById('entreeType').value } : null;
  document.getElementById('entreeArticleId').value = article ? article.id : '';
  document.getElementById('entreeSelected').innerHTML = article
    ? `<i class="bi bi-check-circle text-success"></i> ${escapeHtml(article.titre || 'Notice #' + article.id)}`
    : 'Aucune notice sélectionnée';
}

async function searchEntreeArticles() {
  const terme = document.getElementById('entreeSearch').value.trim();
  const results = document.getElementById('entreeResults');
  if (terme.length < 2) { results.style.display = 'none'; return; }
  const type = document.getElementById('entreeType').value;
  const def = STOCK_TYPES[type];
  try {
    const data = await apiRequest(`/${def.pluriel}?search=${encodeURIComponent(terme)}&limit=10`);
    const items = data[def.pluriel] || data.items || [];
    results.innerHTML = items.length ? items.map(a => `
      <a href="#" class="list-group-item list-group-item-action d-flex align-items-center gap-2 search-result-item" data-id="${a.id}" data-titre="${escapeHtml(a.titre)}">
        ${thumb(a, 28)}<div><div class="fw-semibold">${escapeHtml(a.titre)}</div><small class="text-muted">${escapeHtml(a.ean || a.isbn || a.code_barre || '')}${a.exemplaires ? ` · ${a.exemplaires.length} ex.` : ''}</small></div>
      </a>`).join('') : '<div class="list-group-item text-muted small">Aucune notice trouvée</div>';
    results.style.display = 'block';
    results.querySelectorAll('a[data-id]').forEach(a => a.addEventListener('click', (e) => {
      e.preventDefault();
      setEntreeArticle({ id: parseInt(a.dataset.id, 10), titre: a.dataset.titre });
      results.style.display = 'none';
      document.getElementById('entreeSearch').value = a.dataset.titre;
    }));
  } catch (error) {
    results.innerHTML = `<div class="list-group-item text-danger small">${escapeHtml(toApiError(error))}</div>`;
    results.style.display = 'block';
  }
}

async function confirmEntree() {
  const articleId = document.getElementById('entreeArticleId').value;
  if (!articleId) { showToast('Sélectionnez une notice', 'warning'); return; }
  const type = document.getElementById('entreeType').value;
  const codes = document.getElementById('entreeCodes').value.split(/\r?\n/).map(c => c.trim()).filter(Boolean);
  const payload = {
    quantite: parseInt(document.getElementById('entreeQuantite').value, 10) || 1,
    etat: document.getElementById('entreeEtat').value,
    prix_achat: document.getElementById('entreePrix').value === '' ? null : parseFloat(document.getElementById('entreePrix').value),
    date_acquisition: document.getElementById('entreeDate').value || null,
    emplacement_id: document.getElementById('entreeEmplacement').value || null,
    provenance_id: document.getElementById('entreeProvenance').value || null,
    codes_barres: codes,
    motif: document.getElementById('entreeMotif').value.trim() || undefined
  };
  if (codes.length > payload.quantite) { showToast('Plus de codes-barres que d\'exemplaires', 'warning'); return; }
  try {
    const result = await stockAPI.entrerEnStock(type, articleId, payload);
    bootstrap.Modal.getInstance(document.getElementById('entreeModal')).hide();
    showToast(result.message, 'success');
    stockState.mouvementsLoaded = false;
    stockState.noticesLoaded = false;
    await Promise.all([loadStats(), loadExemplaires(stockState.page)]);
    if (document.querySelector('#stockTabs .nav-link.active')?.dataset.bsTarget === '#tabNotices') loadNotices(stockState.noticesPage);
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

// ---------------------------------------------------------------------------
// Recherche rapide par code-barre
// ---------------------------------------------------------------------------

async function quickBarcodeLookup() {
  const input = document.getElementById('quickBarcode');
  const code = input.value.trim();
  if (!code) return;
  try {
    const data = await stockAPI.getByBarcode(code);
    const type = data.type_article;
    const ex = data.exemplaire;
    const article = ex[type] || {};
    document.getElementById('barcodeTitre').textContent = `${article.titre || ''} – n° ${ex.numero_exemplaire}`;
    document.getElementById('barcodeBody').innerHTML = `
      <div class="d-flex gap-3 mb-3">
        ${thumb(article, 72)}
        <div class="flex-grow-1">
          <div class="d-flex flex-wrap gap-2 mb-2">${typeBadge(type)} ${statutBadge(ex.statut)} ${etatBadge(ex.etat)}</div>
          <div class="small"><strong>Code-barre :</strong> <code>${escapeHtml(ex.code_barre || '')}</code></div>
          <div class="small"><strong>Emplacement :</strong> ${ex.emplacement ? escapeHtml(emplacementLabel(ex.emplacement)) : '—'}</div>
          <div class="small"><strong>Valeur :</strong> ${ex.prix_achat ? formatMontant(ex.prix_achat) : (article.prix_indicatif ? formatMontant(article.prix_indicatif) + ' (indicatif)' : '—')}</div>
          ${ex.notes ? `<div class="small text-muted fst-italic">${escapeHtml(ex.notes)}</div>` : ''}
        </div>
        <div class="d-flex flex-column gap-2">
          <button class="btn btn-sm btn-outline-primary" onclick="bootstrap.Modal.getInstance(document.getElementById('barcodeModal')).hide(); openEditExemplaire('${type}', ${ex.id})"><i class="bi bi-pencil"></i> Modifier</button>
          <a class="btn btn-sm btn-outline-secondary" href="${(STOCK_TYPES[type] || {}).pluriel || ''}.html?id=${article.id}"><i class="bi bi-box-arrow-up-right"></i> Notice</a>
        </div>
      </div>
      <h6 class="text-muted">Historique</h6>
      ${renderTimeline(data.historique || [])}`;
    bootstrap.Modal.getOrCreateInstance(document.getElementById('barcodeModal')).show();
    input.value = '';
  } catch (error) {
    showToast(toApiError(error), 'warning');
    input.select();
  }
}
