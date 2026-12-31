/**
 * Constantes et helpers partagés par les pages de gestion de stock
 * (stock.html, inventaire.html, lots-bdp.html)
 */

const STOCK_TYPES = {
  jeu: { type: 'jeu', module: 'ludotheque', pluriel: 'jeux', label: 'Jeux', singulier: 'Jeu', icon: 'dice-6', color: 'primary' },
  livre: { type: 'livre', module: 'bibliotheque', pluriel: 'livres', label: 'Livres', singulier: 'Livre', icon: 'book', color: 'success' },
  film: { type: 'film', module: 'filmotheque', pluriel: 'films', label: 'Films', singulier: 'Film', icon: 'film', color: 'danger' },
  disque: { type: 'disque', module: 'discotheque', pluriel: 'disques', label: 'Disques', singulier: 'Disque', icon: 'disc', color: 'warning' }
};

const STATUT_LABELS = {
  disponible: 'Disponible', emprunte: 'Emprunté', reserve: 'Réservé', en_controle: 'En contrôle', maintenance: 'Maintenance',
  perdu: 'Perdu', archive: 'Archivé', sorti: 'Sorti'
};
const STATUT_BADGES = {
  disponible: 'success', emprunte: 'primary', reserve: 'info', en_controle: 'warning', maintenance: 'warning',
  perdu: 'danger', archive: 'secondary', sorti: 'dark'
};
const ETAT_LABELS = { neuf: 'Neuf', tres_bon: 'Très bon', bon: 'Bon', acceptable: 'Acceptable', mauvais: 'Mauvais' };
const ETAT_BADGES = { neuf: 'success', tres_bon: 'success', bon: 'primary', acceptable: 'warning', mauvais: 'danger' };
const MOUVEMENT_LABELS = {
  entree: 'Entrée', sortie: 'Sortie', reintegration: 'Réintégration', perte: 'Perte', retrouve: 'Retrouvé',
  maintenance: 'Mise en maintenance', retour_maintenance: 'Retour de maintenance', changement_etat: 'Changement d\'état',
  deplacement: 'Déplacement', inventaire: 'Inventaire', correction: 'Correction', suppression: 'Suppression'
};
const MOUVEMENT_BADGES = {
  entree: 'success', sortie: 'dark', reintegration: 'info', perte: 'danger', retrouve: 'success',
  maintenance: 'warning', retour_maintenance: 'primary', changement_etat: 'secondary',
  deplacement: 'info', inventaire: 'primary', correction: 'secondary', suppression: 'danger'
};
const SOURCE_LABELS = {
  manuel: 'Manuel', exemplaire: 'Fiche exemplaire', desherbage: 'Désherbage', inventaire: 'Inventaire',
  import: 'Import', emprunt: 'Emprunt', systeme: 'Système'
};

function statutBadge(statut) {
  if (!statut) return '<span class="text-muted">-</span>';
  return `<span class="badge bg-${STATUT_BADGES[statut] || 'secondary'}">${escapeHtml(STATUT_LABELS[statut] || statut)}</span>`;
}

function etatBadge(etat) {
  if (!etat) return '<span class="text-muted">-</span>';
  return `<span class="badge bg-${ETAT_BADGES[etat] || 'secondary'} bg-opacity-75">${escapeHtml(ETAT_LABELS[etat] || etat)}</span>`;
}

function mouvementBadge(type) {
  return `<span class="badge bg-${MOUVEMENT_BADGES[type] || 'secondary'}">${escapeHtml(MOUVEMENT_LABELS[type] || type)}</span>`;
}

function typeBadge(type) {
  const def = STOCK_TYPES[type];
  if (!def) return escapeHtml(type || '');
  return `<span class="badge bg-${def.color}"><i class="bi bi-${def.icon}"></i> ${def.singulier}</span>`;
}

function thumb(article, size = 36) {
  if (article && article.image_url) {
    return `<img src="${escapeHtml(article.image_url)}" class="thumb" alt="" style="width:${size}px;height:${size}px;" loading="lazy" onerror="this.outerHTML='<span class=\\'thumb-placeholder\\'><i class=\\'bi bi-image\\'></i></span>'">`;
  }
  return `<span class="thumb-placeholder" style="width:${size}px;height:${size}px;"><i class="bi bi-image"></i></span>`;
}

function utilisateurNom(u) {
  if (!u) return '<span class="text-muted">—</span>';
  return escapeHtml(`${u.prenom || ''} ${u.nom || ''}`.trim() || '—');
}

/**
 * Décrit un mouvement : « disponible → maintenance », « bon → acceptable », « A1 → B2 »
 */
function describeChangement(m) {
  const parts = [];
  if (m.statut_avant !== m.statut_apres && (m.statut_avant || m.statut_apres)) {
    parts.push(`${statutBadge(m.statut_avant)} <i class="bi bi-arrow-right mvt-arrow"></i> ${statutBadge(m.statut_apres)}`);
  }
  if (m.etat_avant !== m.etat_apres && (m.etat_avant || m.etat_apres)) {
    parts.push(`${etatBadge(m.etat_avant)} <i class="bi bi-arrow-right mvt-arrow"></i> ${etatBadge(m.etat_apres)}`);
  }
  if (m.emplacement_avant_id !== m.emplacement_apres_id && (m.emplacement_avant_id || m.emplacement_apres_id)) {
    parts.push(`<small class="text-muted">Empl. ${m.emplacement_avant_id || '—'} <i class="bi bi-arrow-right"></i> ${m.emplacement_apres_id || '—'}</small>`);
  }
  return parts.length ? parts.join('<br>') : '<span class="text-muted">—</span>';
}

/**
 * Pagination Bootstrap générique
 * @param {HTMLElement} container - <ul class="pagination">
 * @param {{page, totalPages}} pagination
 * @param {(page:number)=>void} onPage
 */
function renderPagination(container, pagination, onPage) {
  if (!container) return;
  const { page = 1, totalPages = 1 } = pagination || {};
  if (totalPages <= 1) { container.innerHTML = ''; return; }
  const items = [];
  const add = (p, label, disabled = false, active = false) => {
    items.push(`<li class="page-item ${disabled ? 'disabled' : ''} ${active ? 'active' : ''}"><a class="page-link" href="#" data-page="${p}">${label}</a></li>`);
  };
  add(page - 1, '&laquo;', page <= 1);
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  if (start > 1) { add(1, '1'); if (start > 2) items.push('<li class="page-item disabled"><span class="page-link">…</span></li>'); }
  for (let p = start; p <= end; p++) add(p, String(p), false, p === page);
  if (end < totalPages) { if (end < totalPages - 1) items.push('<li class="page-item disabled"><span class="page-link">…</span></li>'); add(totalPages, String(totalPages)); }
  add(page + 1, '&raquo;', page >= totalPages);
  container.innerHTML = items.join('');
  container.querySelectorAll('a.page-link').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const p = parseInt(a.dataset.page, 10);
      if (p >= 1 && p <= totalPages && p !== page) onPage(p);
    });
  });
}

/**
 * Charge (avec cache) les emplacements actifs d'un module
 */
const _emplacementsCache = {};
async function loadEmplacementsFor(type) {
  if (_emplacementsCache[type]) return _emplacementsCache[type];
  try {
    const data = await apiRequest(`/plans/refs/emplacements/${type}`);
    const list = Array.isArray(data) ? data : (data.emplacements || []);
    _emplacementsCache[type] = list;
    return list;
  } catch (error) {
    console.warn('Emplacements indisponibles pour', type, error.message);
    _emplacementsCache[type] = [];
    return [];
  }
}

function emplacementLabel(e) {
  if (!e) return '';
  return [e.code, e.libelle].filter(Boolean).join(' – ');
}

function fillSelect(select, items, { valueKey = 'value', labelKey = 'label', emptyLabel = null, selected = '' } = {}) {
  if (!select) return;
  const options = [];
  if (emptyLabel !== null) options.push(`<option value="">${escapeHtml(emptyLabel)}</option>`);
  items.forEach(item => {
    const value = typeof item === 'string' ? item : item[valueKey];
    const label = typeof item === 'string' ? item : item[labelKey];
    options.push(`<option value="${escapeHtml(String(value))}" ${String(value) === String(selected) ? 'selected' : ''}>${escapeHtml(label)}</option>`);
  });
  select.innerHTML = options.join('');
}

function toApiError(error) {
  return (error && error.message) || 'Erreur inattendue';
}
