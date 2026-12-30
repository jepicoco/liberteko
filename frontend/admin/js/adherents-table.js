// ============================================
// Gestion du tableau des adherents ameliore
// ============================================

let filteredAdherents = [];

/**
 * Affiche les tags d'un adherent sous forme de badges
 * @param {Array} tags - Tableau des tags de l'adherent
 * @returns {string} HTML des badges
 */
function renderAdherentTags(tags) {
  if (!tags || tags.length === 0) return '';

  return `<div class="mt-1">${tags.map(tag => `
    <span class="user-tag-badge" style="background-color: ${tag.couleur || '#6c757d'};" title="${tag.libelle}">
      <i class="bi ${tag.icone || 'bi-tag'}"></i>
      ${tag.libelle}
    </span>
  `).join(' ')}</div>`;
}

/**
 * Affiche les adherents (pagination geree par pagination.js)
 */
function renderAdherents(list) {
  const container = document.getElementById('adherentsList');
  filteredAdherents = list;

  // Mettre a jour le compteur
  document.getElementById('adherentsCount').textContent = `${list.length} usager(s)`;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <p class="text-center text-secondary p-4">
        <i class="bi bi-inbox" style="font-size: 3rem;"></i><br>
        Aucun usager trouve
      </p>
    `;
    return;
  }

  container.innerHTML = `
    <div class="table-responsive">
      <table class="table table-hover table-sm">
        <thead class="table-light">
          <tr>
            <th style="width: 40px;">
              <input type="checkbox" class="form-check-input" id="selectAll" onchange="toggleSelectAll()">
            </th>
            <th style="cursor: pointer;" onclick="sortAndRender('code_barre')">
              Code-barre ${getSortIcon('code_barre')}
            </th>
            <th style="cursor: pointer;" onclick="sortAndRender('nom')">
              Nom ${getSortIcon('nom')}
            </th>
            <th style="cursor: pointer;" onclick="sortAndRender('email')">
              Email ${getSortIcon('email')}
            </th>
            <th>Telephone</th>
            <th>Role</th>
            <th style="cursor: pointer;" onclick="sortAndRender('statut')">
              Statut ${getSortIcon('statut')}
            </th>
            <th style="cursor: pointer;" onclick="sortAndRender('date_adhesion')">
              Date adhesion ${getSortIcon('date_adhesion')}
            </th>
            <th style="width: 250px;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(adherent => {
            const roleColors = {
              'administrateur': 'danger',
              'comptable': 'warning',
              'gestionnaire': 'info',
              'benevole': 'primary',
              'usager': 'secondary'
            };
            const roleColor = roleColors[adherent.role] || 'secondary';
            const roleText = adherent.role ? adherent.role.charAt(0).toUpperCase() + adherent.role.slice(1) : 'Usager';

            return `
              <tr>
                <td>
                  <input type="checkbox" class="form-check-input adherent-checkbox" value="${adherent.id}">
                </td>
                <td><small class="font-monospace">${adherent.code_barre || 'N/A'}</small></td>
                <td>
                  <div>
                    <strong>${adherent.prenom} ${adherent.nom}</strong>
                    ${adherent.adhesion_association ? '<i class="bi bi-building-fill text-success ms-1" title="Membre association"></i>' : ''}
                    ${adherent.est_compte_enfant ? '<i class="bi bi-person-heart text-info ms-1" title="Compte enfant rattache a un parent"></i>' : ''}
                  </div>
                  ${renderAdherentTags(adherent.tags)}
                </td>
                <td><small>${adherent.email}</small></td>
                <td><small>${adherent.telephone || '-'}</small></td>
                <td><span class="badge bg-${roleColor}">${roleText}</span></td>
                <td>
                  ${adherent.statut === 'actif'
                    ? '<span class="badge bg-success">Actif</span>'
                    : adherent.statut === 'suspendu'
                    ? '<span class="badge bg-danger">Suspendu</span>'
                    : '<span class="badge bg-warning text-dark">Inactif</span>'}
                </td>
                <td><small>${new Date(adherent.date_adhesion).toLocaleDateString('fr-FR')}</small></td>
                <td>
                  <div class="btn-group btn-group-sm" role="group">
                    <button class="btn btn-outline-primary" onclick="viewAdherent(${adherent.id})" title="Voir details">
                      <i class="bi bi-eye"></i>
                    </button>
                    <button class="btn btn-outline-secondary" onclick="editAdherent(${adherent.id})" title="Modifier">
                      <i class="bi bi-pencil"></i>
                    </button>
                    <button class="btn btn-outline-info" onclick="printCard(${adherent.id})" title="Carte">
                      <i class="bi bi-printer"></i>
                    </button>
                    <button class="btn btn-outline-danger" onclick="deleteAdherent(${adherent.id})" title="Supprimer">
                      <i class="bi bi-trash"></i>
                    </button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>

    <!-- Barre d'actions groupees -->
    <div id="bulkActionsBar" class="alert alert-info d-none" role="alert">
      <div class="d-flex justify-content-between align-items-center">
        <span><strong><span id="selectedCount">0</span> usager(s) selectionne(s)</strong></span>
        <div class="btn-group btn-group-sm">
          <button class="btn btn-outline-primary" onclick="bulkSendEmail()">
            <i class="bi bi-envelope"></i> Envoyer email
          </button>
          <button class="btn btn-outline-success" onclick="bulkSendSMS()">
            <i class="bi bi-phone"></i> Envoyer SMS
          </button>
          <button class="btn btn-outline-secondary" onclick="bulkExport()">
            <i class="bi bi-download"></i> Exporter selection
          </button>
        </div>
      </div>
    </div>
  `;

  // Mettre a jour compteur selection
  updateBulkActionsBar();
}

/**
 * Tri et rendu
 */
function sortAndRender(column) {
  const sorted = sortAdherents(filteredAdherents, column);
  renderAdherents(sorted);
}

/**
 * Toggle sélection tous
 */
function toggleSelectAll() {
  const selectAll = document.getElementById('selectAll');
  const checkboxes = document.querySelectorAll('.adherent-checkbox');

  checkboxes.forEach(cb => {
    cb.checked = selectAll.checked;
  });

  updateBulkActionsBar();
}

/**
 * Met à jour la barre d'actions groupées
 */
function updateBulkActionsBar() {
  const checkboxes = document.querySelectorAll('.adherent-checkbox:checked');
  const count = checkboxes.length;
  const bar = document.getElementById('bulkActionsBar');
  const countSpan = document.getElementById('selectedCount');

  if (bar) {
    if (count > 0) {
      bar.classList.remove('d-none');
      countSpan.textContent = count;
    } else {
      bar.classList.add('d-none');
    }
  }

  // Écouter les changements sur les checkboxes
  document.querySelectorAll('.adherent-checkbox').forEach(cb => {
    cb.onchange = updateBulkActionsBar;
  });
}

/**
 * Exporte les adhérents en CSV
 */
function exportAdherentsCSV() {
  if (adherents.length === 0) {
    showToast('Aucun adhérent à exporter', 'warning');
    return;
  }

  exportToCSV(adherents, `adherents_${new Date().toISOString().split('T')[0]}.csv`);
}

/**
 * Exporte la sélection
 */
function bulkExport() {
  const selected = getSelectedAdherents();
  if (selected.length === 0) {
    showToast('Aucun adhérent sélectionné', 'warning');
    return;
  }

  exportToCSV(selected, `adherents_selection_${new Date().toISOString().split('T')[0]}.csv`);
}

/**
 * Récupère les adhérents sélectionnés
 */
function getSelectedAdherents() {
  const checkboxes = document.querySelectorAll('.adherent-checkbox:checked');
  const ids = Array.from(checkboxes).map(cb => parseInt(cb.value));
  return adherents.filter(a => ids.includes(a.id));
}

/**
 * Envoi email groupé
 */
async function bulkSendEmail() {
  const selected = getSelectedAdherents();
  if (selected.length === 0) {
    showToast('Aucun adhérent sélectionné', 'warning');
    return;
  }

  const result = await Swal.fire({
    title: `Email groupé (${selected.length} destinataire(s))`,
    html: `
      <div class="text-start">
        <div class="mb-3">
          <label class="form-label">Objet</label>
          <input id="bulk_email_objet" class="form-control" placeholder="Objet de l'email">
        </div>
        <div class="mb-3">
          <label class="form-label">Message</label>
          <textarea id="bulk_email_message" class="form-control" rows="6" placeholder="Votre message..."></textarea>
        </div>
      </div>`,
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-envelope"></i> Envoyer',
    cancelButtonText: 'Annuler',
    width: '600px',
    preConfirm: () => {
      const objet = document.getElementById('bulk_email_objet').value.trim();
      const message = document.getElementById('bulk_email_message').value.trim();
      if (!objet || !message) {
        Swal.showValidationMessage('Veuillez renseigner l\'objet et le message');
        return false;
      }
      return { objet, message };
    }
  });
  if (!result.isConfirmed) return;

  await runBulkSend(selected, {
    label: 'email',
    canSend: (a) => !!a.email,
    send: (a) => apiRequest(`/adherents/${a.id}/send-email`, {
      method: 'POST',
      body: JSON.stringify({ mode: 'custom', subject: result.value.objet, body: result.value.message })
    })
  });
}

/**
 * Envoie sequentiellement un message a chaque adherent selectionne et affiche un bilan
 * @param {Array} adherents - adherents selectionnes
 * @param {Object} options - { label, canSend(adherent) => boolean, send(adherent) => Promise }
 */
async function runBulkSend(adherents, { label, canSend, send }) {
  let envoyes = 0;
  let ignores = 0;
  const erreurs = [];

  Swal.fire({
    title: `Envoi des ${label}s en cours...`,
    html: `<div id="bulk_progress">0 / ${adherents.length}</div>`,
    allowOutsideClick: false,
    showConfirmButton: false,
    didOpen: () => Swal.showLoading()
  });

  for (let i = 0; i < adherents.length; i++) {
    const adherent = adherents[i];
    if (!canSend(adherent)) {
      ignores++;
    } else {
      try {
        await send(adherent);
        envoyes++;
      } catch (error) {
        erreurs.push(`${adherent.prenom || ''} ${adherent.nom || ''} : ${error.message || 'erreur'}`);
      }
    }
    const progress = document.getElementById('bulk_progress');
    if (progress) progress.textContent = `${i + 1} / ${adherents.length}`;
  }

  await Swal.fire({
    icon: erreurs.length === 0 ? 'success' : 'warning',
    title: `Bilan de l'envoi groupé`,
    html: `
      <div class="text-start">
        <p><i class="bi bi-check-circle text-success"></i> ${envoyes} ${label}(s) envoyé(s)</p>
        ${ignores ? `<p><i class="bi bi-dash-circle text-muted"></i> ${ignores} ignoré(s) (coordonnée manquante)</p>` : ''}
        ${erreurs.length ? `<p><i class="bi bi-x-circle text-danger"></i> ${erreurs.length} échec(s)</p><ul class="small text-muted">${erreurs.slice(0, 5).map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul>` : ''}
      </div>`
  });
}

/**
 * Envoi SMS groupé
 */
async function bulkSendSMS() {
  const selected = getSelectedAdherents();
  if (selected.length === 0) {
    showToast('Aucun adhérent sélectionné', 'warning');
    return;
  }

  const result = await Swal.fire({
    title: `SMS groupé (${selected.length} destinataire(s))`,
    html: `
      <div class="text-start">
        <label class="form-label">Message (max 160 caractères)</label>
        <textarea id="bulk_sms_message" class="form-control" rows="4" maxlength="160" placeholder="Votre message..."></textarea>
        <small class="text-muted"><span id="bulk_sms_count">0</span>/160 caractères</small>
      </div>`,
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-phone"></i> Envoyer',
    cancelButtonText: 'Annuler',
    width: '500px',
    didOpen: () => {
      const textarea = document.getElementById('bulk_sms_message');
      const counter = document.getElementById('bulk_sms_count');
      textarea.addEventListener('input', () => { counter.textContent = textarea.value.length; });
    },
    preConfirm: () => {
      const message = document.getElementById('bulk_sms_message').value.trim();
      if (!message) {
        Swal.showValidationMessage('Veuillez saisir un message');
        return false;
      }
      return { message };
    }
  });
  if (!result.isConfirmed) return;

  await runBulkSend(selected, {
    label: 'SMS',
    canSend: (a) => !!a.telephone,
    send: (a) => apiRequest(`/adherents/${a.id}/send-sms`, {
      method: 'POST',
      body: JSON.stringify({ mode: 'custom', body: result.value.message })
    })
  });
}

/**
 * Toggle affichage des filtres
 */
function toggleFilters() {
  const filtersSection = document.getElementById('filtersSection');
  const toggleText = document.getElementById('filterToggleText');

  if (filtersSection.style.display === 'none') {
    filtersSection.style.display = 'block';
    toggleText.textContent = 'Masquer filtres';
  } else {
    filtersSection.style.display = 'none';
    toggleText.textContent = 'Afficher filtres';
  }
}

/**
 * Réinitialise les filtres
 */
function resetFilters() {
  document.getElementById('searchInput').value = '';
  document.getElementById('statutFilter').value = '';
  document.getElementById('roleFilter').value = '';
  document.getElementById('assocFilter').value = '';
  // Nouveaux filtres sexe et tag
  const sexeFilter = document.getElementById('sexeFilter');
  const tagFilter = document.getElementById('tagFilter');
  if (sexeFilter) sexeFilter.value = '';
  if (tagFilter) tagFilter.value = '';
  loadAdherents();
}
