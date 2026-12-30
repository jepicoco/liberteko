/**
 * Lots BDP - suivi des lots de livres prêtés par la Bibliothèque Départementale
 */

const lotsState = { page: 1, detailLot: null, detailPage: 1 };

document.addEventListener('DOMContentLoaded', async () => {
  if (typeof initTemplate === 'function') {
    await initTemplate('lots-bdp');
  }
  fillSelect(document.getElementById('detailStatutFilter'), Object.keys(STATUT_LABELS).map(s => ({ value: s, label: STATUT_LABELS[s] })), { emptyLabel: 'Tous statuts' });
  document.getElementById('filterSearch').addEventListener('input', debounce(() => loadLots(1), 350));
  await Promise.all([loadStats(), loadLots(1)]);

  const lotParam = new URLSearchParams(window.location.search).get('lot');
  if (lotParam) openDetail(parseInt(lotParam, 10));

  window.addEventListener('structureChanged', () => { loadStats(); loadLots(1); });
});

async function loadStats() {
  const row = document.getElementById('kpiRow');
  try {
    const data = await lotsBDPAPI.getStats();
    const s = data.stats;
    const kpi = (label, value, color) => `
      <div class="col-6 col-md-3">
        <div class="card kpi-card h-100" style="border-left-color: var(--bs-${color});">
          <div class="card-body py-2 px-3"><div class="kpi-label">${label}</div><div class="kpi-value text-${color}">${value}</div></div>
        </div>
      </div>`;
    row.innerHTML = kpi('Lots au total', s.total, 'primary') + kpi('En cours', s.enCours, 'info') + kpi('En retard', s.enRetard, s.enRetard ? 'danger' : 'secondary') + kpi('Retournés', s.retournes, 'success');
  } catch (error) {
    row.innerHTML = `<div class="col-12"><div class="alert alert-danger py-2 mb-0">${escapeHtml(toApiError(error))}</div></div>`;
  }
}

async function loadLots(page = 1) {
  lotsState.page = page;
  const body = document.getElementById('lotsBody');
  body.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm"></span></td></tr>';
  try {
    const data = await lotsBDPAPI.getAll({ status: document.getElementById('filterStatus').value, search: document.getElementById('filterSearch').value.trim(), page, limit: 25 });
    const lots = data.lots || [];
    body.innerHTML = lots.length ? lots.map(l => `
      <tr>
        <td><a href="#" class="fw-semibold text-decoration-none" onclick="event.preventDefault(); openDetail(${l.id})">${escapeHtml(l.numero_lot)}</a></td>
        <td>${l.date_reception ? formatDate(l.date_reception) : '<span class="text-muted">—</span>'}</td>
        <td>${l.date_retour_prevue ? formatDate(l.date_retour_prevue) : '<span class="text-muted">—</span>'}</td>
        <td>${l.nb_exemplaires}${l.retourne ? ` <small class="text-muted">(${l.nb_exemplaires_retournes} retournés)</small>` : ''}</td>
        <td>${lotStatutBadge(l)}</td>
        <td class="small text-muted">${escapeHtml(l.notes || '')}</td>
        <td class="text-end text-nowrap">
          <button class="btn btn-sm btn-outline-secondary" title="Détail" onclick="openDetail(${l.id})"><i class="bi bi-eye"></i></button>
          <button class="btn btn-sm btn-outline-primary" title="Modifier" onclick="openLotModal(${l.id})"><i class="bi bi-pencil"></i></button>
          ${!l.retourne ? `<button class="btn btn-sm btn-outline-success" title="Retour à la BDP" onclick="retournerLot(${l.id}, '${escapeHtml(l.numero_lot).replace(/'/g, '&#39;')}')"><i class="bi bi-box-arrow-left"></i> Retour</button>` : ''}
        </td>
      </tr>`).join('') : '<tr><td colspan="7" class="text-center text-muted py-4">Aucun lot</td></tr>';
    document.getElementById('lotsCount').textContent = `${data.pagination.total} lot(s)`;
    renderPagination(document.getElementById('lotsPagination'), data.pagination, loadLots);
    lotsState.lots = lots;
  } catch (error) {
    body.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

function lotStatutBadge(l) {
  if (l.retourne) return `<span class="badge bg-success"><i class="bi bi-check-circle"></i> Retourné le ${formatDate(l.date_retour_effectif)}</span>`;
  if (l.isOverdue) return `<span class="badge bg-danger"><i class="bi bi-exclamation-triangle"></i> En retard de ${Math.abs(l.daysUntilReturn)} j</span>`;
  if (l.daysUntilReturn !== null && l.daysUntilReturn !== undefined) return `<span class="badge bg-${l.daysUntilReturn <= 30 ? 'warning text-dark' : 'info'}"><i class="bi bi-clock"></i> ${l.daysUntilReturn} j restants</span>`;
  return '<span class="badge bg-info">En cours</span>';
}

// Création / édition ---------------------------------------------------------------

async function openLotModal(id = null) {
  document.getElementById('lotId').value = id || '';
  document.getElementById('lotModalTitle').textContent = id ? 'Modifier le lot' : 'Nouveau lot';
  ['lotNumero', 'lotReception', 'lotRetourPrevu', 'lotNotes'].forEach(f => { document.getElementById(f).value = ''; });
  if (id) {
    try {
      const data = await lotsBDPAPI.getById(id);
      const l = data.lot;
      document.getElementById('lotNumero').value = l.numero_lot || '';
      document.getElementById('lotReception').value = l.date_reception ? String(l.date_reception).slice(0, 10) : '';
      document.getElementById('lotRetourPrevu').value = l.date_retour_prevue ? String(l.date_retour_prevue).slice(0, 10) : '';
      document.getElementById('lotNotes').value = l.notes || '';
    } catch (error) {
      showToast(toApiError(error), 'error');
      return;
    }
  } else {
    document.getElementById('lotReception').value = new Date().toISOString().slice(0, 10);
  }
  bootstrap.Modal.getOrCreateInstance(document.getElementById('lotModal')).show();
}

async function saveLot() {
  const id = document.getElementById('lotId').value;
  const payload = {
    numero_lot: document.getElementById('lotNumero').value.trim(),
    date_reception: document.getElementById('lotReception').value || null,
    date_retour_prevue: document.getElementById('lotRetourPrevu').value || null,
    notes: document.getElementById('lotNotes').value.trim() || null
  };
  if (!payload.numero_lot) { showToast('Le numéro de lot est requis', 'warning'); return; }
  try {
    const result = id ? await lotsBDPAPI.update(id, payload) : await lotsBDPAPI.create(payload);
    bootstrap.Modal.getInstance(document.getElementById('lotModal')).hide();
    showToast(result.message, 'success');
    await Promise.all([loadStats(), loadLots(lotsState.page)]);
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

// Détail ------------------------------------------------------------------------------

async function openDetail(id) {
  try {
    const data = await lotsBDPAPI.getById(id);
    lotsState.detailLot = data.lot;
    document.getElementById('detailNumero').textContent = data.lot.numero_lot;
    const parStatut = Object.entries(data.par_statut || {}).map(([s, n]) => `<span class="me-2">${statutBadge(s)} ${n}</span>`).join('') || '<span class="text-muted">Aucun exemplaire rattaché</span>';
    document.getElementById('detailHeader').innerHTML = `
      <div class="d-flex flex-wrap gap-3 align-items-center">
        ${lotStatutBadge(data.lot)}
        <span class="small"><strong>Reçu le :</strong> ${data.lot.date_reception ? formatDate(data.lot.date_reception) : '—'}</span>
        <span class="small"><strong>Retour prévu :</strong> ${data.lot.date_retour_prevue ? formatDate(data.lot.date_retour_prevue) : '—'}</span>
        <span class="small"><strong>Exemplaires :</strong> ${data.nb_exemplaires_reels}</span>
        ${!data.lot.retourne ? `<button class="btn btn-sm btn-success ms-auto" onclick="retournerLot(${data.lot.id}, '${escapeHtml(data.lot.numero_lot).replace(/'/g, '&#39;')}', true)"><i class="bi bi-box-arrow-left"></i> Retour à la BDP</button>` : ''}
      </div>
      <div class="mt-2 small">${parStatut}</div>
      ${data.lot.notes ? `<div class="small text-muted fst-italic mt-1">${escapeHtml(data.lot.notes)}</div>` : ''}`;
    document.getElementById('btnAjouterExemplaires').style.display = data.lot.retourne ? 'none' : '';
    document.getElementById('detailStatutFilter').value = '';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('detailModal')).show();
    await loadDetailExemplaires(1);
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

async function loadDetailExemplaires(page = 1) {
  if (!lotsState.detailLot) return;
  lotsState.detailPage = page;
  const body = document.getElementById('detailBody');
  body.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-3"><span class="spinner-border spinner-border-sm"></span></td></tr>';
  try {
    const data = await lotsBDPAPI.getExemplaires(lotsState.detailLot.id, { statut: document.getElementById('detailStatutFilter').value, page, limit: 50 });
    const rows = data.exemplaires || [];
    const retourne = lotsState.detailLot.retourne;
    body.innerHTML = rows.length ? rows.map(ex => `
      <tr>
        <td>${thumb(ex.livre)}</td>
        <td><a href="livres.html?id=${ex.livre?.id}" class="text-decoration-none">${escapeHtml(ex.livre?.titre || '—')}</a> <small class="text-muted">n° ${ex.numero_exemplaire}</small></td>
        <td class="small">${escapeHtml(ex.livre?.isbn || '')}</td>
        <td>${ex.code_barre ? `<code>${escapeHtml(ex.code_barre)}</code>` : '<span class="badge bg-light text-secondary border">aucun</span>'}</td>
        <td>${statutBadge(ex.statut)}</td>
        <td>${etatBadge(ex.etat)}</td>
        <td class="small text-muted">${ex.emplacement ? escapeHtml(emplacementLabel(ex.emplacement)) : '—'}</td>
        <td class="text-end">${!retourne ? `<button class="btn btn-sm btn-outline-danger" title="Détacher du lot" onclick="retirerExemplaire(${ex.id})"><i class="bi bi-x"></i></button>` : ''}</td>
      </tr>`).join('') : '<tr><td colspan="8" class="text-center text-muted py-3">Aucun exemplaire</td></tr>';
    document.getElementById('detailCount').textContent = `${data.pagination.total} exemplaire(s)`;
    renderPagination(document.getElementById('detailPagination'), data.pagination, loadDetailExemplaires);
  } catch (error) {
    body.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-3">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

async function retirerExemplaire(exemplaireId) {
  if (!lotsState.detailLot) return;
  try {
    await lotsBDPAPI.removeExemplaire(lotsState.detailLot.id, exemplaireId);
    showToast('Exemplaire détaché du lot', 'success');
    await Promise.all([loadDetailExemplaires(lotsState.detailPage), loadLots(lotsState.page)]);
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

/**
 * Rattache des exemplaires existants au lot en scannant leurs codes-barres
 */
async function ajouterExemplairesParCodes() {
  if (!lotsState.detailLot) return;
  const result = await Swal.fire({
    title: 'Rattacher des exemplaires',
    html: '<textarea id="swalCodes" class="form-control font-monospace" rows="6" placeholder="Un code-barre par ligne"></textarea><div class="form-text text-start">Les exemplaires doivent déjà exister dans la collection Livres.</div>',
    showCancelButton: true,
    confirmButtonText: 'Rattacher',
    cancelButtonText: 'Annuler',
    didOpen: () => document.getElementById('swalCodes').focus(),
    preConfirm: () => document.getElementById('swalCodes').value.split(/\r?\n/).map(c => c.trim()).filter(Boolean)
  });
  if (!result.isConfirmed || !result.value.length) return;

  const ids = [];
  const introuvables = [];
  for (const code of result.value) {
    try {
      const data = await stockAPI.getByBarcode(code);
      if (data.type_article === 'livre') ids.push(data.exemplaire.id); else introuvables.push(`${code} (${data.type_article})`);
    } catch (error) {
      introuvables.push(code);
    }
  }
  if (ids.length) {
    try {
      const res = await lotsBDPAPI.addExemplaires(lotsState.detailLot.id, ids);
      showToast(res.message, 'success');
    } catch (error) {
      showToast(toApiError(error), 'error');
    }
  }
  if (introuvables.length) {
    await Swal.fire({ icon: 'warning', title: `${introuvables.length} code(s) non rattaché(s)`, html: `<div class="text-start small font-monospace">${introuvables.map(escapeHtml).join('<br>')}</div>` });
  }
  await Promise.all([openDetail(lotsState.detailLot.id), loadLots(lotsState.page), loadStats()]);
}

// Retour ---------------------------------------------------------------------------------

async function retournerLot(id, numero, fromDetail = false) {
  const confirm = await Swal.fire({
    title: `Retourner le lot ${numero} à la BDP ?`,
    html: '<div class="text-start small">Tous les exemplaires du lot <strong>sortent du stock</strong> (statut « sorti », mouvement tracé). Les exemplaires encore empruntés sont signalés et restent en stock.</div>',
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-box-arrow-left"></i> Confirmer le retour',
    cancelButtonText: 'Annuler'
  });
  if (!confirm.isConfirmed) return;

  await executerRetour(id, numero, false, fromDetail);
}

async function executerRetour(id, numero, forcer, fromDetail) {
  try {
    const result = await lotsBDPAPI.retourner(id, { forcer });
    showToast(result.message, 'success');
    if (result.exemplaires_empruntes && result.exemplaires_empruntes.length) {
      await Swal.fire({
        icon: 'info',
        title: `${result.exemplaires_empruntes.length} exemplaire(s) encore emprunté(s)`,
        html: `<div class="text-start small">Ils resteront en stock jusqu'à leur retour :<ul>${result.exemplaires_empruntes.map(e => `<li>${escapeHtml(e.titre || '')} <code>${escapeHtml(e.code_barre || '')}</code></li>`).join('')}</ul></div>`
      });
    }
    await Promise.all([loadStats(), loadLots(lotsState.page)]);
    if (fromDetail) openDetail(id);
  } catch (error) {
    // 409 : exemplaires empruntés, proposer de forcer
    if (/encore emprunt/i.test(error.message || '') && !forcer) {
      const again = await Swal.fire({
        icon: 'warning',
        title: 'Exemplaires encore empruntés',
        html: `<div class="text-start small">${escapeHtml(error.message)}.<br>Retourner quand même le lot ? Les exemplaires empruntés resteront en stock et sortiront à leur retour.</div>`,
        showCancelButton: true,
        confirmButtonText: 'Retourner quand même',
        cancelButtonText: 'Annuler'
      });
      if (again.isConfirmed) await executerRetour(id, numero, true, fromDetail);
      return;
    }
    showToast(toApiError(error), 'error');
  }
}
