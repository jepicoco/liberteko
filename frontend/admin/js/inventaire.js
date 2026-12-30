/**
 * Inventaire physique - sessions de récolement par scan de codes-barres
 */

const invState = {
  types: [],
  etats: [],
  page: 1,
  session: null,      // détail courant { session, emplacement, ... }
  recents: [],
  camera: null,
  cameraActive: false,
  lastScanAt: 0
};

document.addEventListener('DOMContentLoaded', async () => {
  if (typeof initTemplate === 'function') {
    await initTemplate('inventaire');
  }
  await loadReferentiels();
  await loadSessions(1);

  const params = new URLSearchParams(window.location.search);
  if (params.get('session')) {
    openSession(parseInt(params.get('session'), 10));
  } else if (params.get('type')) {
    openNewSessionModal(params.get('type'));
  }

  document.querySelector('[data-bs-target="#tabManquants"]').addEventListener('shown.bs.tab', () => loadManquants(1));
  document.querySelector('[data-bs-target="#tabInattendus"]').addEventListener('shown.bs.tab', () => loadScansByResult('inattendu', 1));
  document.querySelector('[data-bs-target="#tabInconnus"]').addEventListener('shown.bs.tab', () => loadScansByResult('inconnu', 1));

  // Garder le focus sur le champ de scan pendant une session
  document.addEventListener('click', (e) => {
    if (invState.session && invState.session.session.statut === 'en_cours' && !e.target.closest('input, select, textarea, button, a, .modal, .swal2-container')) {
      document.getElementById('scanInput').focus();
    }
  });
  window.addEventListener('structureChanged', () => { backToList(); loadSessions(1); });
});

async function loadReferentiels() {
  try {
    const refs = await stockAPI.getReferentiels();
    invState.types = refs.types || [];
    invState.etats = refs.etats || [];
  } catch (error) {
    showToast(`Référentiels indisponibles : ${toApiError(error)}`, 'error');
  }
  fillSelect(document.getElementById('filterType'), invState.types.map(t => ({ value: t.type, label: t.label })), { emptyLabel: 'Tous' });
  fillSelect(document.getElementById('scanEtat'), invState.etats.map(e => ({ value: e, label: ETAT_LABELS[e] || e })), { emptyLabel: '— Inchangé —' });
}

// ---------------------------------------------------------------------------
// Liste des sessions
// ---------------------------------------------------------------------------

async function loadSessions(page = 1) {
  invState.page = page;
  const body = document.getElementById('sessionsBody');
  body.innerHTML = '<tr><td colspan="9" class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm"></span></td></tr>';
  try {
    const data = await inventairesAPI.getAll({
      statut: document.getElementById('filterStatut').value,
      type_article: document.getElementById('filterType').value,
      page, limit: 25
    });
    const rows = data.sessions || [];
    body.innerHTML = rows.length ? rows.map(s => {
      const taux = s.nb_attendus ? Math.min(100, Math.round(s.nb_trouves / s.nb_attendus * 100)) : 0;
      return `
        <tr class="cursor-pointer" onclick="openSession(${s.id})">
          <td><strong>${escapeHtml(s.numero)}</strong></td>
          <td>${escapeHtml(s.libelle || '')}</td>
          <td>${typeBadge(s.type_article)}</td>
          <td class="small">${s.emplacement_id ? `Emplacement #${s.emplacement_id}` : 'Toute la collection'}</td>
          <td>${sessionStatutBadge(s.statut)}</td>
          <td>
            <div class="d-flex align-items-center gap-2">
              <div class="progress flex-grow-1" style="height: 8px;"><div class="progress-bar bg-success" style="width:${taux}%"></div></div>
              <small class="text-muted text-nowrap">${s.nb_trouves}/${s.nb_attendus}</small>
            </div>
            ${s.statut !== 'en_cours' ? `<small class="text-muted">${s.nb_manquants} manquant(s), ${s.nb_inattendus} inattendu(s)</small>` : ''}
          </td>
          <td class="small text-nowrap">${formatDateTime(s.date_debut)}</td>
          <td class="small">${utilisateurNom(s.createur)}</td>
          <td class="text-end"><button class="btn btn-sm btn-outline-primary" onclick="event.stopPropagation(); openSession(${s.id})"><i class="bi bi-box-arrow-in-right"></i> Ouvrir</button></td>
        </tr>`;
    }).join('') : '<tr><td colspan="9" class="text-center text-muted py-4">Aucun inventaire</td></tr>';
    document.getElementById('sessionsCount').textContent = `${data.pagination.total} session(s)`;
    renderPagination(document.getElementById('sessionsPagination'), data.pagination, loadSessions);
  } catch (error) {
    body.innerHTML = `<tr><td colspan="9" class="text-center text-danger py-4">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

function sessionStatutBadge(statut) {
  const map = { en_cours: ['primary', 'En cours'], cloture: ['success', 'Clôturé'], annule: ['secondary', 'Annulé'] };
  const [color, label] = map[statut] || ['secondary', statut];
  return `<span class="badge bg-${color}">${label}</span>`;
}

// ---------------------------------------------------------------------------
// Création
// ---------------------------------------------------------------------------

async function openNewSessionModal(type = null) {
  if (!invState.types.length) { showToast('Aucun module accessible', 'warning'); return; }
  fillSelect(document.getElementById('newType'), invState.types.map(t => ({ value: t.type, label: t.label })), { selected: type || invState.types[0].type });
  document.getElementById('newLibelle').value = '';
  document.getElementById('newNotes').value = '';
  document.getElementById('newMarquerPerdus').checked = false;
  await onNewTypeChange();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('newSessionModal')).show();
}

async function onNewTypeChange() {
  const type = document.getElementById('newType').value;
  const list = await loadEmplacementsFor(type);
  fillSelect(document.getElementById('newEmplacement'), list.map(e => ({ value: e.id, label: emplacementLabel(e) })), { emptyLabel: 'Toute la collection' });
  const info = document.getElementById('newAttendusInfo');
  info.style.display = 'none';
}

async function createSession() {
  const payload = {
    type_article: document.getElementById('newType').value,
    emplacement_id: document.getElementById('newEmplacement').value || null,
    libelle: document.getElementById('newLibelle').value.trim() || null,
    marquer_manquants_perdus: document.getElementById('newMarquerPerdus').checked,
    notes: document.getElementById('newNotes').value.trim() || null
  };
  try {
    const result = await inventairesAPI.create(payload);
    bootstrap.Modal.getInstance(document.getElementById('newSessionModal')).hide();
    showToast(result.message, 'success');
    await loadSessions(1);
    openSession(result.session.id);
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

async function openSession(id) {
  document.getElementById('viewList').style.display = 'none';
  document.getElementById('viewSession').style.display = '';
  history.replaceState(null, '', `inventaire.html?session=${id}`);
  await refreshSession(id);
  setTimeout(() => document.getElementById('scanInput').focus(), 100);
}

function backToList() {
  stopCamera();
  invState.session = null;
  document.getElementById('viewSession').style.display = 'none';
  document.getElementById('viewList').style.display = '';
  history.replaceState(null, '', 'inventaire.html');
  loadSessions(invState.page);
}

async function refreshSession(id = null) {
  const sessionId = id || (invState.session && invState.session.session.id);
  if (!sessionId) return;
  try {
    const data = await inventairesAPI.getById(sessionId);
    invState.session = data;
    renderSessionHeader();
    invState.recents = data.derniers_scans || [];
    renderRecents();
    const activeTab = document.querySelector('#sessionTabs .nav-link.active')?.dataset.bsTarget;
    if (activeTab === '#tabManquants') loadManquants(1);
    if (activeTab === '#tabInattendus') loadScansByResult('inattendu', 1);
    if (activeTab === '#tabInconnus') loadScansByResult('inconnu', 1);
  } catch (error) {
    showToast(toApiError(error), 'error');
    backToList();
  }
}

function renderSessionHeader() {
  const { session, emplacement, nb_manquants_courant } = invState.session;
  const enCours = session.statut === 'en_cours';
  document.getElementById('sessionNumero').textContent = session.numero;
  document.getElementById('sessionStatut').innerHTML = sessionStatutBadge(session.statut);
  const def = STOCK_TYPES[session.type_article] || {};
  document.getElementById('sessionSousTitre').innerHTML =
    `${typeBadge(session.type_article)} ${emplacement ? `<span class="badge bg-light text-dark border"><i class="bi bi-geo-alt"></i> ${escapeHtml(emplacementLabel(emplacement))}</span>` : '<span class="badge bg-light text-dark border">Toute la collection</span>'}`
    + (session.libelle ? ` · ${escapeHtml(session.libelle)}` : '')
    + ` · ouvert le ${formatDateTime(session.date_debut)} par ${utilisateurNom(session.createur)}`
    + (session.date_cloture ? ` · ${session.statut === 'cloture' ? 'clôturé' : 'annulé'} le ${formatDateTime(session.date_cloture)} par ${utilisateurNom(session.clotureur)}` : '')
    + (session.notes ? `<div class="small fst-italic mt-1">${escapeHtml(session.notes)}</div>` : '');

  document.getElementById('cAttendus').textContent = session.nb_attendus;
  document.getElementById('cTrouves').textContent = session.nb_trouves;
  document.getElementById('cManquants').textContent = enCours ? nb_manquants_courant : session.nb_manquants;
  document.getElementById('cInattendus').textContent = session.nb_inattendus;
  document.getElementById('cInconnus').textContent = session.nb_inconnus;
  document.getElementById('badgeManquants').textContent = enCours ? nb_manquants_courant : session.nb_manquants;
  document.getElementById('badgeInattendus').textContent = session.nb_inattendus;
  document.getElementById('badgeInconnus').textContent = session.nb_inconnus;
  const taux = session.nb_attendus ? Math.min(100, Math.round(session.nb_trouves / session.nb_attendus * 100)) : 0;
  document.getElementById('progressBar').style.width = `${taux}%`;
  document.getElementById('progressBar').textContent = '';

  document.getElementById('scanCard').style.display = enCours ? '' : 'none';
  document.getElementById('btnCloturer').style.display = enCours ? '' : 'none';
  document.getElementById('btnAnnuler').style.display = enCours ? '' : 'none';
  if (!enCours) stopCamera();
  document.title = `${session.numero} - Inventaire - Liberteko Admin`;
  void def;
}

// Scan ---------------------------------------------------------------------------

async function submitScan() {
  const input = document.getElementById('scanInput');
  const code = input.value.trim();
  if (!code || !invState.session) return;
  input.value = '';
  input.focus();
  try {
    const result = await inventairesAPI.scan(invState.session.session.id, {
      code_barre: code,
      etat_constate: document.getElementById('scanEtat').value || undefined
    });
    showScanResult(result);
    applyScanToCounters(result);
    invState.recents.unshift({ ...result.scan, article: result.article, scanneur: null });
    invState.recents = invState.recents.slice(0, 20);
    renderRecents();
    beep(result.resultat);
  } catch (error) {
    showScanResult({ resultat: 'erreur', message: toApiError(error), scan: { code_barre: code } });
    beep('inconnu');
  }
}

function applyScanToCounters(result) {
  const s = invState.session.session;
  if (result.resultat === 'trouve') { s.nb_trouves++; invState.session.nb_manquants_courant = Math.max(0, invState.session.nb_manquants_courant - 1); }
  if (result.resultat === 'inattendu') s.nb_inattendus++;
  if (result.resultat === 'inconnu') s.nb_inconnus++;
  renderSessionHeader();
}

function showScanResult(result) {
  const box = document.getElementById('scanResult');
  box.className = `border rounded p-3 mt-3 d-flex align-items-center gap-3 result-${result.resultat === 'erreur' ? 'inconnu' : result.resultat}`;
  const icons = { trouve: 'check-circle-fill text-success', inattendu: 'exclamation-triangle-fill text-warning', inconnu: 'question-circle-fill text-danger', doublon: 'arrow-repeat text-secondary', erreur: 'x-circle-fill text-danger' };
  const labels = { trouve: 'TROUVÉ', inattendu: 'INATTENDU', inconnu: 'INCONNU', doublon: 'DOUBLON', erreur: 'ERREUR' };
  const ex = result.exemplaire;
  const article = result.article || (ex && ex[invState.session.session.type_article]) || null;
  box.innerHTML = `
    <i class="bi bi-${icons[result.resultat] || 'circle'} fs-1"></i>
    <div class="flex-grow-1">
      <div class="fw-bold">${labels[result.resultat] || result.resultat} <code class="ms-2">${escapeHtml(result.scan?.code_barre || '')}</code></div>
      <div>${escapeHtml(result.message || '')}</div>
      ${article ? `<div class="small mt-1"><strong>${escapeHtml(article.titre)}</strong>${ex ? ` – ex. n° ${ex.numero_exemplaire} ${statutBadge(ex.statut)} ${etatBadge(ex.etat)}${ex.emplacement ? ` <span class="text-muted">· ${escapeHtml(emplacementLabel(ex.emplacement))}</span>` : ''}` : ''}</div>` : ''}
    </div>
    ${article ? thumb(article, 56) : ''}`;
}

function beep(resultat) {
  if (!document.getElementById('scanBeep').checked) return;
  try {
    const ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    const freq = { trouve: 880, inattendu: 520, inconnu: 220, doublon: 400 }[resultat] || 300;
    osc.frequency.value = freq;
    gain.gain.value = 0.08;
    osc.start();
    osc.stop(ctx.currentTime + (resultat === 'trouve' ? 0.12 : 0.3));
  } catch (error) {
    // audio indisponible : silencieux
  }
}

function renderRecents() {
  const body = document.getElementById('recentsBody');
  const enCours = invState.session && invState.session.session.statut === 'en_cours';
  if (!invState.recents.length) { body.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-3">Aucun scan</td></tr>'; return; }
  body.innerHTML = invState.recents.map(s => `
    <tr>
      <td class="small text-nowrap">${formatDateTime(s.created_at)}</td>
      <td><code>${escapeHtml(s.code_barre)}</code></td>
      <td>${s.article ? escapeHtml(s.article.titre) : '<span class="text-muted">—</span>'}</td>
      <td>${scanResultBadge(s.resultat)}</td>
      <td>${s.statut_exemplaire ? statutBadge(s.statut_exemplaire) : '—'}</td>
      <td class="small">${utilisateurNom(s.scanneur)}</td>
      <td class="text-end">${enCours && s.id ? `<button class="btn btn-sm btn-outline-danger" title="Annuler ce scan" onclick="deleteScan(${s.id})"><i class="bi bi-x"></i></button>` : ''}</td>
    </tr>`).join('');
}

function scanResultBadge(r) {
  const map = { trouve: ['success', 'Trouvé'], inattendu: ['warning text-dark', 'Inattendu'], inconnu: ['danger', 'Inconnu'], doublon: ['secondary', 'Doublon'] };
  const [color, label] = map[r] || ['secondary', r];
  return `<span class="badge bg-${color}">${label}</span>`;
}

async function deleteScan(scanId) {
  if (!invState.session) return;
  try {
    await inventairesAPI.deleteScan(invState.session.session.id, scanId);
    showToast('Scan annulé', 'success');
    await refreshSession();
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

// Listes -------------------------------------------------------------------------

async function loadManquants(page = 1) {
  if (!invState.session) return;
  const body = document.getElementById('manquantsBody');
  body.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-3"><span class="spinner-border spinner-border-sm"></span></td></tr>';
  try {
    const type = invState.session.session.type_article;
    const data = await inventairesAPI.getManquants(invState.session.session.id, { page, limit: 50 });
    const rows = data.exemplaires || [];
    body.innerHTML = rows.length ? rows.map(ex => {
      const article = ex[type] || {};
      return `<tr>
        <td>${thumb(article)}</td>
        <td><a href="${(STOCK_TYPES[type] || {}).pluriel || ''}.html?id=${article.id}" class="text-decoration-none">${escapeHtml(article.titre || '—')}</a> <small class="text-muted">n° ${ex.numero_exemplaire}</small></td>
        <td>${ex.code_barre ? `<code>${escapeHtml(ex.code_barre)}</code>` : '<span class="badge bg-light text-secondary border">aucun</span>'}</td>
        <td>${etatBadge(ex.etat)}</td>
        <td class="small text-muted">${ex.emplacement ? escapeHtml(emplacementLabel(ex.emplacement)) : '—'}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="5" class="text-center text-success py-3"><i class="bi bi-check-circle"></i> Aucun manquant</td></tr>';
    document.getElementById('manquantsCount').textContent = `${data.pagination.total} manquant(s)`;
    renderPagination(document.getElementById('manquantsPagination'), data.pagination, loadManquants);
  } catch (error) {
    body.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-3">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

async function loadScansByResult(resultat, page = 1) {
  if (!invState.session) return;
  const bodyId = resultat === 'inattendu' ? 'inattendusBody' : 'inconnusBody';
  const body = document.getElementById(bodyId);
  const cols = resultat === 'inattendu' ? 6 : 5;
  body.innerHTML = `<tr><td colspan="${cols}" class="text-center text-muted py-3"><span class="spinner-border spinner-border-sm"></span></td></tr>`;
  const enCours = invState.session.session.statut === 'en_cours';
  try {
    const data = await inventairesAPI.getScans(invState.session.session.id, { resultat, page, limit: 50 });
    const rows = data.scans || [];
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="${cols}" class="text-center text-muted py-3">Aucun</td></tr>`;
    } else if (resultat === 'inattendu') {
      body.innerHTML = rows.map(s => `<tr>
        <td class="small text-nowrap">${formatDateTime(s.created_at)}</td>
        <td><code>${escapeHtml(s.code_barre)}</code></td>
        <td>${s.article ? escapeHtml(s.article.titre) : '—'}</td>
        <td>${statutBadge(s.statut_exemplaire)}</td>
        <td class="small">${escapeHtml(s.commentaire || '')}</td>
        <td class="text-end">${enCours ? `<button class="btn btn-sm btn-outline-danger" onclick="deleteScan(${s.id})"><i class="bi bi-x"></i></button>` : ''}</td>
      </tr>`).join('');
    } else {
      body.innerHTML = rows.map(s => `<tr>
        <td class="small text-nowrap">${formatDateTime(s.created_at)}</td>
        <td><code>${escapeHtml(s.code_barre)}</code></td>
        <td class="small">${escapeHtml(s.commentaire || '')}</td>
        <td class="small">${utilisateurNom(s.scanneur)}</td>
        <td class="text-end">${enCours ? `<button class="btn btn-sm btn-outline-danger" onclick="deleteScan(${s.id})"><i class="bi bi-x"></i></button>` : ''}</td>
      </tr>`).join('');
    }
    renderPagination(document.getElementById(resultat === 'inattendu' ? 'inattendusPagination' : 'inconnusPagination'), data.pagination, (p) => loadScansByResult(resultat, p));
  } catch (error) {
    body.innerHTML = `<tr><td colspan="${cols}" class="text-center text-danger py-3">${escapeHtml(toApiError(error))}</td></tr>`;
  }
}

// Clôture / annulation -------------------------------------------------------------

async function cloturerSession() {
  if (!invState.session) return;
  const { session, nb_manquants_courant } = invState.session;
  const result = await Swal.fire({
    title: `Clôturer ${session.numero} ?`,
    html: `
      <div class="text-start">
        <p>${session.nb_trouves} trouvé(s) sur ${session.nb_attendus} attendu(s), <strong>${nb_manquants_courant} manquant(s)</strong>, ${session.nb_inattendus} inattendu(s), ${session.nb_inconnus} inconnu(s).</p>
        <div class="form-check mb-2">
          <input class="form-check-input" type="checkbox" id="swalMarquerPerdus" ${session.marquer_manquants_perdus ? 'checked' : ''}>
          <label class="form-check-label" for="swalMarquerPerdus">Passer les ${nb_manquants_courant} manquant(s) en statut « perdu »</label>
        </div>
        <textarea class="form-control" id="swalNotes" rows="2" placeholder="Notes de clôture (optionnel)">${escapeHtml(session.notes || '')}</textarea>
      </div>`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-check2-circle"></i> Clôturer',
    cancelButtonText: 'Annuler',
    preConfirm: () => ({
      marquer_manquants_perdus: document.getElementById('swalMarquerPerdus').checked,
      notes: document.getElementById('swalNotes').value.trim() || null
    })
  });
  if (!result.isConfirmed) return;
  try {
    const data = await inventairesAPI.cloturer(session.id, result.value);
    showToast(data.message, 'success');
    stopCamera();
    await refreshSession();
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

async function annulerSession() {
  if (!invState.session) return;
  const { session } = invState.session;
  const result = await Swal.fire({
    title: `Annuler ${session.numero} ?`,
    text: 'Les scans sont conservés pour consultation mais aucune modification de stock ne sera appliquée.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc3545',
    confirmButtonText: 'Annuler l\'inventaire',
    cancelButtonText: 'Retour'
  });
  if (!result.isConfirmed) return;
  try {
    const data = await inventairesAPI.annuler(session.id);
    showToast(data.message, 'success');
    stopCamera();
    await refreshSession();
  } catch (error) {
    showToast(toApiError(error), 'error');
  }
}

// Caméra ---------------------------------------------------------------------------

async function toggleCamera() {
  if (invState.cameraActive) { stopCamera(); return; }
  if (typeof Html5Qrcode === 'undefined') { showToast('Lecteur caméra indisponible', 'warning'); return; }
  const container = document.getElementById('cameraContainer');
  container.style.display = '';
  try {
    invState.camera = new Html5Qrcode('cameraReader');
    await invState.camera.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 280, height: 120 } },
      (decoded) => {
        const now = Date.now();
        if (now - invState.lastScanAt < 1500) return;
        invState.lastScanAt = now;
        document.getElementById('scanInput').value = decoded;
        submitScan();
      },
      () => {}
    );
    invState.cameraActive = true;
    document.getElementById('btnCamera').innerHTML = '<i class="bi bi-camera-video-off"></i> Arrêter';
  } catch (error) {
    container.style.display = 'none';
    showToast('Impossible d\'accéder à la caméra', 'error');
  }
}

function stopCamera() {
  if (invState.camera && invState.cameraActive) {
    invState.camera.stop().catch(() => {});
  }
  invState.cameraActive = false;
  invState.camera = null;
  const container = document.getElementById('cameraContainer');
  if (container) container.style.display = 'none';
  const btn = document.getElementById('btnCamera');
  if (btn) btn.innerHTML = '<i class="bi bi-camera"></i> Caméra';
}
