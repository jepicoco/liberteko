/**
 * Bloc « Exemplaires » partagé par les fiches notices (jeux, livres, films, disques).
 *
 * Modèle : 1 notice (EAN / ISBN + informations générales) + N exemplaires (informations physiques).
 * - Création : nombre d'exemplaires, codes-barres, état, date et prix d'achat, provenance.
 * - Modification : résumé de disponibilité + bouton vers la gestion des exemplaires.
 * - Doublon (HTTP 409 NOTICE_EXISTANTE) : proposer d'ajouter les exemplaires à la notice existante.
 * - Recherche locale par EAN / ISBN avant d'interroger les API externes.
 *
 * Dépend de : bootstrap (modal), apiRequest / exemplairesAPI / provenancesAPI (api-admin.js), showToast (utils.js).
 */
(function (global) {
  const STATUT_LABELS = {
    disponible: 'Disponible', emprunte: 'Emprunté', reserve: 'Réservé', en_controle: 'En contrôle',
    maintenance: 'Maintenance', en_reparation: 'En réparation', indisponible: 'Sans exemplaire',
    perdu: 'Perdu', archive: 'Archivé', sorti: 'Sorti'
  };
  const STATUT_COLORS = {
    disponible: 'success', emprunte: 'warning', reserve: 'info', en_controle: 'warning',
    maintenance: 'secondary', en_reparation: 'secondary', indisponible: 'dark',
    perdu: 'danger', archive: 'secondary', sorti: 'dark'
  };

  let typeCourant = null;
  let options = {};
  let articleCourant = null;
  let provenancesChargees = false;

  function esc(value) {
    const s = value == null ? '' : String(value);
    if (typeof global.escapeHtml === 'function') return global.escapeHtml(s);
    return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function val(id) {
    const el = document.getElementById(id);
    return el ? String(el.value).trim() : '';
  }

  function toast(message, level) {
    if (typeof global.showToast === 'function') global.showToast(message, level || 'success');
  }

  function blockHtml() {
    return `
      <div id="nxCreateFields">
        <div class="row">
          <div class="col-md-2 mb-3">
            <label for="nx_nb" class="form-label fw-bold">Exemplaires *</label>
            <input type="number" id="nx_nb" class="form-control" min="0" max="100" value="1" required>
            <div class="form-text">0 = notice seule</div>
          </div>
          <div class="col-md-4 mb-3">
            <label for="nx_codes" class="form-label">Codes-barres des exemplaires</label>
            <textarea id="nx_codes" class="form-control font-monospace" rows="2"
              placeholder="Un code par ligne (scan douchette possible). Vide = génération automatique."></textarea>
            <div class="form-text" id="nxCodesHelp"></div>
          </div>
          <div class="col-md-2 mb-3">
            <label for="nx_etat" class="form-label">État physique</label>
            <select id="nx_etat" class="form-select">
              <option value="neuf">Neuf</option>
              <option value="tres_bon">Très bon</option>
              <option value="bon" selected>Bon</option>
              <option value="acceptable">Acceptable</option>
              <option value="mauvais">Mauvais</option>
            </select>
          </div>
          <div class="col-md-2 mb-3">
            <label for="nx_date" class="form-label">Date d'acquisition</label>
            <input type="date" id="nx_date" class="form-control">
          </div>
          <div class="col-md-2 mb-3">
            <label for="nx_prix" class="form-label">Prix d'achat (EUR)</label>
            <input type="number" id="nx_prix" class="form-control" step="0.01" min="0" placeholder="0.00">
          </div>
        </div>
        <div class="row">
          <div class="col-md-4">
            <label for="nx_provenance" class="form-label">Provenance</label>
            <select id="nx_provenance" class="form-select">
              <option value="">-- Aucune --</option>
            </select>
          </div>
          <div class="col-md-8 d-flex align-items-end">
            <div class="form-text mb-2">
              <i class="bi bi-info-circle me-1"></i>La notice porte les informations communes (EAN, titre, auteurs…) ;
              chaque exemplaire porte son code-barres, son état et son statut.
            </div>
          </div>
        </div>
      </div>
      <div id="nxEditInfo" class="d-none">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2">
          <div id="nxEditSummary"></div>
          <button type="button" class="btn btn-outline-success btn-sm" id="nxManageBtn">
            <i class="bi bi-boxes me-1"></i>Gérer les exemplaires
          </button>
        </div>
        <div class="form-text">Statut, état, date et prix d'achat se gèrent exemplaire par exemplaire.</div>
      </div>`;
  }

  function parseCodes() {
    const ta = document.getElementById('nx_codes');
    if (!ta) return [];
    return ta.value.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
  }

  function majAideCodes() {
    const help = document.getElementById('nxCodesHelp');
    if (!help) return;
    const nb = parseInt(val('nx_nb'), 10) || 0;
    const codes = parseCodes();
    if (codes.length === 0) {
      help.textContent = nb > 0 ? `${nb} code(s) interne(s) généré(s) automatiquement.` : 'Aucun exemplaire ne sera créé.';
    } else if (codes.length > nb) {
      help.textContent = `${codes.length} codes saisis : le nombre d'exemplaires sera porté à ${codes.length}.`;
    } else {
      help.textContent = `${codes.length} code(s) saisi(s), ${nb - codes.length} généré(s) automatiquement.`;
    }
  }

  async function loadProvenances() {
    if (provenancesChargees) return;
    const select = document.getElementById('nx_provenance');
    if (!select || typeof global.provenancesAPI === 'undefined') return;
    try {
      const data = await global.provenancesAPI.getAll();
      const liste = Array.isArray(data) ? data : (data.provenances || data.data || []);
      select.innerHTML = '<option value="">-- Aucune --</option>' +
        liste.filter(p => p.actif !== false).map(p => `<option value="${p.id}">${esc(p.nom || p.libelle || p.code)}</option>`).join('');
      provenancesChargees = true;
    } catch (e) {
      /* provenances optionnelles */
    }
  }

  function render() {
    const block = document.getElementById('nxBlock');
    if (!block || block.dataset.rendered === '1') return;
    block.innerHTML = blockHtml();
    block.dataset.rendered = '1';
    if (!typeCourant && block.dataset.type) typeCourant = block.dataset.type;

    const btn = document.getElementById('nxManageBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        if (articleCourant && typeof options.onManage === 'function') options.onManage(articleCourant);
      });
    }
    ['nx_nb', 'nx_codes'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', majAideCodes);
    });
    loadProvenances();
  }

  /**
   * @param {string} type 'jeu' | 'livre' | 'film' | 'disque'
   * @param {{onManage?: Function, onOpen?: Function, onAdded?: Function}} opts
   */
  function init(type, opts) {
    typeCourant = type;
    options = opts || {};
    render();
  }

  /**
   * Bascule le bloc en mode création (champs) ou modification (résumé + bouton).
   */
  function setMode(isEdit, article) {
    render();
    articleCourant = article || null;
    const create = document.getElementById('nxCreateFields');
    const edit = document.getElementById('nxEditInfo');
    const nbInput = document.getElementById('nx_nb');
    if (!create || !edit) return;

    if (isEdit) {
      create.classList.add('d-none');
      edit.classList.remove('d-none');
      if (nbInput) nbInput.required = false;
      const summary = document.getElementById('nxEditSummary');
      if (summary) {
        const nb = article && article.nb_exemplaires != null ? Number(article.nb_exemplaires) : null;
        const dispo = article && article.nb_disponibles != null ? Number(article.nb_disponibles) : 0;
        summary.innerHTML = nb === null
          ? badgeDispo(article)
          : `<strong>${nb}</strong> exemplaire${nb > 1 ? 's' : ''}, <strong>${dispo}</strong> disponible${dispo > 1 ? 's' : ''} ${badgeDispo(article)}`;
      }
    } else {
      create.classList.remove('d-none');
      edit.classList.add('d-none');
      if (nbInput) { nbInput.required = true; nbInput.value = '1'; }
      const codes = document.getElementById('nx_codes'); if (codes) codes.value = '';
      const etat = document.getElementById('nx_etat'); if (etat) etat.value = 'bon';
      const date = document.getElementById('nx_date'); if (date) date.value = '';
      const prix = document.getElementById('nx_prix'); if (prix) prix.value = '';
      const prov = document.getElementById('nx_provenance'); if (prov) prov.value = '';
      majAideCodes();
    }
  }

  /**
   * Données « exemplaires » à fusionner dans le payload de création de la notice.
   */
  function collectPayload() {
    const nbInput = document.getElementById('nx_nb');
    if (!nbInput) return {};
    const codes = parseCodes();
    let nb = parseInt(nbInput.value, 10);
    if (!Number.isFinite(nb) || nb < 0) nb = 1;
    if (codes.length > nb) nb = codes.length;
    const payload = { nb_exemplaires: nb };
    if (nb === 0) return payload;
    if (codes.length) payload.codes_barres = codes;
    const etat = val('nx_etat'); if (etat) payload.etat = etat;
    const date = val('nx_date'); if (date) payload.date_acquisition = date;
    const prix = val('nx_prix'); if (prix !== '') payload.prix_achat = Number(prix);
    const prov = val('nx_provenance'); if (prov) payload.provenance_id = Number(prov);
    return payload;
  }

  /**
   * Badge « M/N dispo » (ou statut hérité si les compteurs sont absents).
   */
  function badgeDispo(article, cssClass) {
    if (!article) return '';
    const base = cssClass || 'badge';
    if (article.nb_exemplaires == null) {
      const statut = article.statut || 'disponible';
      return `<span class="${base} bg-${STATUT_COLORS[statut] || 'secondary'}">${esc(STATUT_LABELS[statut] || statut)}</span>`;
    }
    const total = Number(article.nb_exemplaires);
    const dispo = Number(article.nb_disponibles || 0);
    let color = 'success';
    let label;
    if (total === 0) {
      color = 'dark'; label = 'Sans exemplaire';
    } else if (dispo === 0) {
      color = STATUT_COLORS[article.statut] || 'warning';
      label = total === 1 ? (STATUT_LABELS[article.statut] || 'Indisponible') : `0/${total} dispo`;
    } else if (dispo === total) {
      label = total === 1 ? 'Disponible' : `${total}/${total} dispo`;
    } else {
      color = 'primary'; label = `${dispo}/${total} dispo`;
    }
    return `<span class="${base} bg-${color}" title="${total} exemplaire(s), ${dispo} disponible(s)">${esc(label)}</span>`;
  }

  function resumeNotice(art) {
    const compteurs = art.nb_exemplaires != null
      ? `${art.nb_exemplaires} exemplaire(s), ${art.nb_disponibles || 0} disponible(s)`
      : (STATUT_LABELS[art.statut] || '');
    return `
      <div class="d-flex align-items-center gap-3 border rounded p-2 mb-3">
        ${art.image_url ? `<img src="${esc(art.image_url)}" alt="" class="rounded" style="width:48px;height:48px;object-fit:cover">` : '<i class="bi bi-journal-bookmark fs-3 text-muted"></i>'}
        <div>
          <strong>${esc(art.titre)}</strong>
          <div class="small text-muted">${esc(compteurs)}</div>
        </div>
      </div>`;
  }

  /**
   * Boîte de dialogue Bootstrap (empilable au-dessus de la modale de la fiche).
   * @returns {Promise<string>} valeur du bouton cliqué, 'cancel' si fermée
   */
  function dialog({ title, html, buttons }) {
    return new Promise(resolve => {
      const ancien = document.getElementById('nxDialog');
      if (ancien) ancien.remove();
      const el = document.createElement('div');
      el.className = 'modal fade';
      el.id = 'nxDialog';
      el.tabIndex = -1;
      el.innerHTML = `
        <div class="modal-dialog">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">${title}</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fermer"></button>
            </div>
            <div class="modal-body">${html}</div>
            <div class="modal-footer flex-wrap">
              ${buttons.map(b => `<button type="button" class="btn ${b.cls || 'btn-secondary'}" data-nx-action="${b.value}">${b.label}</button>`).join('')}
            </div>
          </div>
        </div>`;
      document.body.appendChild(el);
      const modal = new bootstrap.Modal(el, { backdrop: 'static' });
      let result = 'cancel';
      el.querySelectorAll('[data-nx-action]').forEach(btn => {
        btn.addEventListener('click', () => { result = btn.dataset.nxAction; modal.hide(); });
      });
      el.addEventListener('hidden.bs.modal', () => {
        el.remove();
        // Conserver l'état « modal ouverte » si la fiche est toujours affichée dessous
        if (document.querySelector('.modal.show')) document.body.classList.add('modal-open');
        resolve(result);
      }, { once: true });
      modal.show();
    });
  }

  /**
   * Entrée en stock d'exemplaires sur une notice existante.
   */
  async function entrerEnStock(articleId, payload) {
    const p = payload || {};
    const body = {
      quantite: p.nb_exemplaires || 1,
      codes_barres: p.codes_barres,
      etat: p.etat,
      emplacement_id: p.emplacement_id || undefined,
      prix_achat: p.prix_achat,
      date_acquisition: p.date_acquisition,
      provenance_id: p.provenance_id,
      motif: 'Ajout depuis la fiche notice'
    };
    return global.apiRequest(`/stock/${typeCourant}/articles/${articleId}/entree`, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  }

  /**
   * Exécute la création ; en cas de doublon (409), propose d'ajouter les exemplaires à la notice existante.
   * @returns {Promise<'created'|'added'|'cancel'>}
   */
  async function creerAvecDoublon(createFn, payload) {
    try {
      await createFn();
      return 'created';
    } catch (error) {
      const data = error && error.data;
      if (!(error && error.status === 409 && data && data.code === 'NOTICE_EXISTANTE' && data.article)) throw error;

      const existant = data.article;
      const nb = payload && payload.nb_exemplaires != null ? Number(payload.nb_exemplaires) : 1;
      const choix = await dialog({
        title: '<i class="bi bi-exclamation-triangle text-warning me-2"></i>Notice déjà présente',
        html: `<p>${esc(data.message || 'Une notice existe déjà avec cet identifiant.')}</p>${resumeNotice(existant)}<p class="mb-0">Que souhaitez-vous faire ?</p>`,
        buttons: [
          nb > 0 ? { value: 'added', label: `Ajouter ${nb} exemplaire${nb > 1 ? 's' : ''} à cette notice`, cls: 'btn-success' } : null,
          { value: 'open', label: 'Ouvrir la notice existante', cls: 'btn-outline-primary' },
          { value: 'force', label: 'Créer quand même un doublon', cls: 'btn-outline-danger' },
          { value: 'cancel', label: 'Annuler', cls: 'btn-secondary' }
        ].filter(Boolean)
      });

      if (choix === 'added') {
        await entrerEnStock(existant.id, payload);
        if (typeof options.onAdded === 'function') options.onAdded(existant);
        return 'added';
      }
      if (choix === 'force') {
        if (payload) payload.forcer_doublon = true;
        await createFn();
        return 'created';
      }
      if (choix === 'open' && typeof options.onOpen === 'function') options.onOpen(existant);
      return 'cancel';
    }
  }

  /**
   * Avant une recherche externe par code : la notice est-elle déjà au catalogue ?
   * @returns {Promise<boolean>} true si l'utilisateur a traité le cas (ne pas poursuivre la recherche)
   */
  async function checkLocal(code) {
    const brut = String(code || '').trim();
    const chiffres = brut.replace(/[^0-9Xx]/g, '');
    if (chiffres.length < 8 || typeof global.exemplairesAPI === 'undefined' || typeof global.exemplairesAPI.searchByEan !== 'function') return false;

    let result;
    try {
      result = await global.exemplairesAPI.searchByEan(brut);
    } catch (e) {
      return false;
    }
    if (!result || !result.found || !result.article) return false;

    const art = result.article;
    const memeModule = !typeCourant || !result.module || result.module === typeCourant;
    const choix = await dialog({
      title: '<i class="bi bi-journal-check text-success me-2"></i>Déjà au catalogue',
      html: `<p>Le code <code>${esc(brut)}</code> correspond à une notice déjà présente${memeModule ? '' : ` (module « ${esc(result.module)} »)`}.</p>${resumeNotice(art)}<p class="mb-0">${memeModule ? 'Ajouter un exemplaire plutôt que créer une nouvelle notice ?' : 'Poursuivre la recherche externe pour ce module ?'}</p>`,
      buttons: [
        memeModule ? { value: 'added', label: 'Ajouter un exemplaire', cls: 'btn-success' } : null,
        memeModule ? { value: 'open', label: 'Ouvrir la notice', cls: 'btn-outline-primary' } : null,
        { value: 'continue', label: 'Continuer la recherche externe', cls: 'btn-outline-secondary' },
        { value: 'cancel', label: 'Annuler', cls: 'btn-secondary' }
      ].filter(Boolean)
    });

    if (choix === 'continue') return false;
    if (choix === 'added') {
      try {
        await entrerEnStock(art.id, { nb_exemplaires: 1 });
        toast(`Exemplaire ajouté à « ${art.titre} »`, 'success');
        if (typeof options.onAdded === 'function') options.onAdded(art);
      } catch (error) {
        toast('Erreur : ' + error.message, 'error');
      }
      return true;
    }
    if (choix === 'open' && typeof options.onOpen === 'function') options.onOpen(art);
    return true;
  }

  global.NoticeExemplaires = { init, setMode, collectPayload, badgeDispo, creerAvecDoublon, checkLocal, entrerEnStock, STATUT_LABELS, STATUT_COLORS };
})(window);
