/**
 * Admin Template Generator
 * Génère les éléments communs du template admin (navbar, sidebar)
 * Gère le chargement et le filtrage des modules actifs et modules utilisateur
 */

// Cache des modules actifs (globaux)
const MODULES_CACHE_KEY = 'activeModules';
const MODULES_CACHE_TIMESTAMP_KEY = 'activeModulesTimestamp';
const MODULES_CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

// Variable globale pour les modules actifs (globaux)
window.ACTIVE_MODULES = null;

// Variable globale pour les modules autorisés à l'utilisateur
window.USER_ALLOWED_MODULES = null;

// Variable globale pour les structures accessibles
window.USER_STRUCTURES = null;

// Structure actuellement selectionnee
window.CURRENT_STRUCTURE_ID = null;

/**
 * Charge les structures accessibles a l'utilisateur (avec role effectif)
 * et restaure la structure selectionnee (localStorage), sinon la premiere.
 * @returns {Promise<Array>}
 */
async function loadUserStructures() {
    try {
        const token = localStorage.getItem('authToken');
        if (!token) {
            window.USER_STRUCTURES = [];
            window.IS_ADMIN_GLOBAL = false;
            return [];
        }

        const response = await fetch('/api/parametres/mes-structures', {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (response.ok) {
            const structures = await response.json();
            window.USER_STRUCTURES = Array.isArray(structures) ? structures : [];
            window.IS_ADMIN_GLOBAL = window.USER_STRUCTURES.length > 0 &&
                window.USER_STRUCTURES.every(s => s.is_admin_global === true);

            const savedStructureId = parseInt(localStorage.getItem('selectedStructureId'), 10);
            if (savedStructureId && window.USER_STRUCTURES.find(s => s.id === savedStructureId)) {
                window.CURRENT_STRUCTURE_ID = savedStructureId;
            } else if (window.USER_STRUCTURES.length > 0) {
                // Les ecritures exigent X-Structure-Id : on selectionne la premiere structure par defaut
                window.CURRENT_STRUCTURE_ID = window.USER_STRUCTURES[0].id;
                localStorage.setItem('selectedStructureId', window.CURRENT_STRUCTURE_ID);
            }
            return window.USER_STRUCTURES;
        }
    } catch (error) {
        console.error('Erreur chargement structures:', error);
    }

    window.USER_STRUCTURES = [];
    window.IS_ADMIN_GLOBAL = false;
    return [];
}

/**
 * Identifiant de la structure selectionnee (null = toutes)
 * @returns {number|null}
 */
function getCurrentStructureId() {
    return window.CURRENT_STRUCTURE_ID;
}

/**
 * Change la structure selectionnee et recharge la page pour appliquer le filtre
 * @param {number|null} structureId
 */
function setCurrentStructure(structureId) {
    window.CURRENT_STRUCTURE_ID = structureId;
    if (structureId) {
        localStorage.setItem('selectedStructureId', structureId);
    } else {
        localStorage.removeItem('selectedStructureId');
    }
    window.dispatchEvent(new CustomEvent('structureChanged', { detail: { structureId } }));
    window.location.reload();
}

// Hierarchie des roles (niveau croissant)
const ROLE_HIERARCHY = {
    'usager': 0,
    'benevole': 1,
    'agent': 2,
    'gestionnaire': 3,
    'comptable': 4,
    'administrateur': 5
};


/**
 * Variable globale pour stocker la version de l'application
 */
window.APP_VERSION = null;

/**
 * Charge la version de l'application depuis l'API
 */
async function loadAppVersion() {
    try {
        const response = await fetch('/api/system/version');
        if (response.ok) {
            const data = await response.json();
            window.APP_VERSION = data.version;
            updateVersionDisplay();
            return data;
        }
    } catch (error) {
        console.error('Erreur chargement version:', error);
    }
    return null;
}

/**
 * Met a jour l'affichage de la version dans le footer
 */
function updateVersionDisplay() {
    const versionEl = document.getElementById('app-version-footer');
    if (versionEl && window.APP_VERSION) {
        versionEl.textContent = `v${window.APP_VERSION}`;
    }
}

/**
 * Génère le bandeau de structure (affiché sous la navbar)
 */
function renderStructureBanner() {
    // Cas 0 structure : bandeau d'alerte pour les admins/gestionnaires
    if (!window.USER_STRUCTURES || window.USER_STRUCTURES.length === 0) {
        // Afficher seulement si l'utilisateur peut creer des structures
        if (!isGestionnaireOrAbove()) {
            return '';
        }
        return `
            <div class="structure-banner structure-banner-warning" style="background-color: #ffc107; color: #212529;">
                <div class="container-fluid">
                    <div class="d-flex align-items-center justify-content-between py-2">
                        <div class="d-flex align-items-center gap-2">
                            <i class="bi bi-exclamation-triangle fs-5"></i>
                            <span class="fw-semibold structure-label">Aucune structure configuree</span>
                        </div>
                        <a href="parametres-structures.html" class="btn btn-dark btn-sm">
                            <i class="bi bi-plus-circle me-1"></i>
                            <span class="d-none d-sm-inline">Creer une structure</span>
                            <span class="d-sm-none">Creer</span>
                        </a>
                    </div>
                </div>
            </div>
            <style>
                .structure-banner {
                    box-shadow: 0 2px 4px rgba(0,0,0,0.1);
                    position: relative;
                    z-index: 1000;
                }
                .structure-banner .structure-label {
                    font-size: 1.1rem;
                    letter-spacing: 0.02em;
                }
            </style>
        `;
    }

    // Cas 1 seule structure : pas de bandeau (badge dans navbar suffit)
    if (window.USER_STRUCTURES.length === 1) {
        return '';
    }

    // Cas 2+ structures : bandeau avec selecteur
    const current = window.USER_STRUCTURES.find(s => s.id === window.CURRENT_STRUCTURE_ID);
    const bgColor = current ? (current.couleur || '#6c757d') : '#6c757d';
    const textColor = current ? (current.couleur_texte || '#ffffff') : '#ffffff';
    const icon = current ? (current.icone || 'building') : 'collection';
    const label = current ? current.nom : 'Toutes les structures';

    // Générer les options du sélecteur
    const options = `
        <option value="" ${!window.CURRENT_STRUCTURE_ID ? 'selected' : ''}>
            Toutes les structures
        </option>
        ${window.USER_STRUCTURES.map(s => `
            <option value="${s.id}"
                    ${s.id === window.CURRENT_STRUCTURE_ID ? 'selected' : ''}
                    data-color="${s.couleur || '#6c757d'}"
                    data-icon="${s.icone || 'building'}">
                ${escapeHtml(s.nom)}
            </option>
        `).join('')}
    `;

    return `
        <div class="structure-banner" style="background-color: ${bgColor}; color: ${textColor};">
            <div class="container-fluid">
                <div class="d-flex align-items-center justify-content-between py-2">
                    <div class="d-flex align-items-center gap-2">
                        <i class="bi bi-${icon} fs-5"></i>
                        <span class="fw-semibold structure-label">${escapeHtml(label)}</span>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <label class="me-2 d-none d-md-inline opacity-75" style="font-size: 0.85rem;">
                            <i class="bi bi-funnel"></i> Changer :
                        </label>
                        <select class="form-select form-select-sm structure-select"
                                onchange="setCurrentStructure(this.value ? parseInt(this.value) : null)"
                                style="width: auto; min-width: 180px; background-color: rgba(255,255,255,0.9); border: none;">
                            ${options}
                        </select>
                    </div>
                </div>
            </div>
        </div>
        <style>
            .structure-banner {
                box-shadow: 0 2px 4px rgba(0,0,0,0.1);
                position: relative;
                z-index: 1000;
            }
            .structure-banner .structure-label {
                font-size: 1.1rem;
                letter-spacing: 0.02em;
            }
            .structure-banner .structure-select {
                font-weight: 500;
            }
            .structure-banner .structure-select:focus {
                box-shadow: 0 0 0 2px rgba(255,255,255,0.5);
            }
            @media (max-width: 576px) {
                .structure-banner .structure-label {
                    font-size: 0.95rem;
                }
                .structure-banner .structure-select {
                    min-width: 140px !important;
                }
            }
        </style>
    `;
}

/**
 * Génère le HTML de la navbar
 */
function renderNavbar(activePage) {
    const structureBanner = renderStructureBanner();

    // Badge structure dans la navbar (version compacte pour rappel)
    let structureBadge = '';
    if (window.USER_STRUCTURES && window.USER_STRUCTURES.length === 1) {
        const s = window.USER_STRUCTURES[0];
        structureBadge = `
            <div class="me-3 d-flex align-items-center">
                <span class="badge d-flex align-items-center gap-2"
                      style="background-color: ${s.couleur || '#6c757d'}; color: ${s.couleur_texte || '#ffffff'}; padding: 0.5rem 0.75rem;">
                    <i class="bi bi-${s.icone || 'building'}"></i>
                    <span class="d-none d-md-inline">${escapeHtml(s.nom)}</span>
                </span>
            </div>
        `;
    }

    return `
        <nav class="navbar navbar-expand-lg navbar-dark bg-primary">
            <div class="container-fluid">
                <a class="navbar-brand" href="dashboard.html">
                    <i class="bi bi-dice-5"></i> Liberteko
                    <small class="opacity-75 ms-2" id="app-version-footer" style="font-size: 0.7rem;"></small>
                </a>
                <div class="navbar-nav ms-auto d-flex align-items-center">
                    ${structureBadge}
                    <a class="nav-link position-relative me-2" href="notifications.html" title="Notifications">
                        <i class="bi bi-bell"></i>
                        <span class="notification-badge d-none position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger" id="notification-count">
                            0
                        </span>
                    </a>
                    <a class="nav-link" href="dashboard.html"><i class="bi bi-house"></i> <span class="d-none d-md-inline">Accueil</span></a>
                    <a class="nav-link" href="#" onclick="logout()"><i class="bi bi-box-arrow-right"></i> <span class="d-none d-md-inline">Déconnexion</span></a>
                </div>
            </div>
        </nav>
        ${structureBanner}
        <style>
            .notification-badge {
                font-size: 0.65rem;
                padding: 0.2rem 0.4rem;
                min-width: 1.2rem;
            }
            .nav-link .bi-bell {
                font-size: 1.1rem;
            }
        </style>
    `;
}

/**
 * Génère le bouton flottant Scanner pour mobile/tablette
 */
function renderFloatingButton() {
    const scannerItem = getMenuItems().find(item => item.floatingButton);
    if (!scannerItem) return '';

    // Vérifier si le module Scanner est actif
    if (!isModuleActive(scannerItem.module)) return '';

    // Ne pas afficher sur la page scanner elle-même
    const currentPage = window.location.pathname.split('/').pop();
    if (currentPage === scannerItem.href) return '';

    return `
        <a href="${scannerItem.href}" class="floating-scanner-btn d-md-none" title="${scannerItem.label}">
            <i class="bi bi-${scannerItem.icon}"></i>
        </a>
        <style>
            .floating-scanner-btn {
                position: fixed;
                bottom: 20px;
                right: 20px;
                width: 60px;
                height: 60px;
                border-radius: 50%;
                background: linear-gradient(135deg, #28a745, #20c997);
                color: white;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 1.8rem;
                box-shadow: 0 4px 15px rgba(40, 167, 69, 0.4);
                z-index: 1050;
                text-decoration: none;
                transition: all 0.3s ease;
                animation: pulse-scanner 2s infinite;
            }
            .floating-scanner-btn:hover {
                transform: scale(1.1);
                color: white;
                box-shadow: 0 6px 20px rgba(40, 167, 69, 0.6);
            }
            @keyframes pulse-scanner {
                0%, 100% { box-shadow: 0 4px 15px rgba(40, 167, 69, 0.4); }
                50% { box-shadow: 0 4px 25px rgba(40, 167, 69, 0.7); }
            }
            /* Masquer sur desktop (visible en sidebar) */
            @media (min-width: 768px) {
                .floating-scanner-btn { display: none !important; }
            }
        </style>
    `;
}

/**
 * Génère le HTML de la sidebar
 */
function renderSidebar(activePage) {
    // Utiliser getFilteredMenuItems() pour le filtrage par role et modules de structure
    // Puis appliquer aussi les anciens filtres (isModuleActive) pour retrocompatibilite
    const menuItems = typeof getFilteredMenuItems === 'function' ? getFilteredMenuItems() : getMenuItems();

    // Récupérer le rôle de l'utilisateur depuis le localStorage
    const userRole = localStorage.getItem('userRole') || 'usager';

    // Séparer les boutons highlight (Scanner, Caisse) des autres items
    const highlightItems = menuItems.filter(item => item.highlight && isModuleActive(item.module));
    const otherItems = menuItems.filter(item => !item.highlight);

    // Générer les boutons highlight (Scanner + Caisse) côte à côte
    let highlightHTML = '';
    if (highlightItems.length > 0) {
        const buttonsHTML = highlightItems.map(item => {
            const isActive = activePage === item.id ? 'active' : '';
            const targetAttr = item.openInNewTab ? 'target="_blank"' : '';
            const btnClass = item.id === 'caisse-rapide' ? 'caisse-standalone-btn' : 'scanner-standalone-btn';
            return `
                <a href="${item.href}" ${targetAttr} class="${btnClass} ${isActive}">
                    <i class="bi bi-${item.icon}"></i> ${item.label}
                </a>
            `;
        }).join('');

        highlightHTML = `<div class="highlight-buttons-row">${buttonsHTML}</div>`;
    }

    // Générer le menu sans Scanner
    const menuHTML = otherItems
        .filter(item => {
            // Toujours garder les séparateurs
            if (item.separator) return true;
            // Filtrer les items adminOnly si l'utilisateur n'est pas admin
            if (item.adminOnly && userRole !== 'administrateur') {
                return false;
            }
            // Filtrer par minRole si specifie
            if (item.minRole && !hasMinRole(item.minRole)) {
                return false;
            }
            // Filtrer par module actif
            if (item.module && !isModuleActive(item.module)) {
                return false;
            }
            return true;
        })
        .map(item => {
            // Rendu des séparateurs
            if (item.separator) {
                return '<div class="sidebar-separator"></div>';
            }
            const isActive = item.id === activePage ? 'active' : '';

            // Couleur dynamique ou statique
            let itemColor = item.color;
            let itemTextColor = null;
            if (item.dynamicColor && item.module) {
                itemColor = getModuleColor(item.module);
                itemTextColor = getModuleTextColor(item.module);
            }

            // Calculer le style avec la couleur
            let colorStyle = '';
            let activeStyle = '';
            if (itemColor) {
                // Créer une version pastel de la couleur pour le fond
                const pastelBg = `${itemColor}30`; // 30 = 18.75% opacity en hex
                colorStyle = `style="background-color: ${pastelBg}; border-left: 4px solid ${itemColor}; color: ${itemColor};"`;
                // Pour l'état actif, utiliser la couleur de fond pleine et la couleur de texte
                const activeTextColor = itemTextColor || '#ffffff';
                activeStyle = `style="background-color: ${itemColor}; border-left: 4px solid ${itemColor}; font-weight: bold; color: ${activeTextColor};"`;
            }

            return `
                <a href="${item.href}" class="list-group-item list-group-item-action ${isActive}" ${isActive ? activeStyle : colorStyle}>
                    <i class="bi bi-${item.icon}"></i> ${item.label}
                </a>
            `;
        }).join('');

    return `
        <style>
            #admin-sidebar {
                background-color: transparent !important;
            }
            .scanner-standalone-btn {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                background: linear-gradient(135deg, #d4edda, #c3e6cb);
                border: 2px solid #155724;
                border-radius: 8px;
                margin: 10px;
                padding: 14px 16px;
                font-size: 1.1rem;
                font-weight: bold;
                text-align: center;
                text-decoration: none;
                color: #155724;
                transition: all 0.2s ease;
            }
            .scanner-standalone-btn i {
                margin-left: -15px;
                font-size: 1.2rem;
            }
            .scanner-standalone-btn:hover {
                background: linear-gradient(135deg, #c3e6cb, #b1dfbb);
                transform: scale(1.02);
                box-shadow: 0 2px 8px rgba(21, 87, 36, 0.3);
                color: #155724;
            }
            .scanner-standalone-btn.active {
                background: linear-gradient(135deg, #28a745, #20c997);
                color: white;
                border-color: #155724;
            }
            /* Row pour boutons highlight (Scanner + Caisse) */
            .highlight-buttons-row {
                display: flex;
                gap: 8px;
                margin: 10px;
            }
            .highlight-buttons-row .scanner-standalone-btn,
            .highlight-buttons-row .caisse-standalone-btn {
                flex: 1;
                margin: 0;
            }
            /* Bouton Caisse - style doré/orange */
            .caisse-standalone-btn {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                background: linear-gradient(135deg, #fff3cd, #ffe69c);
                border: 2px solid #856404;
                border-radius: 8px;
                margin: 10px;
                padding: 14px 16px;
                font-size: 1.1rem;
                font-weight: bold;
                text-align: center;
                text-decoration: none;
                color: #856404;
                transition: all 0.2s ease;
            }
            .caisse-standalone-btn i {
                font-size: 1.2rem;
            }
            .caisse-standalone-btn:hover {
                background: linear-gradient(135deg, #ffe69c, #ffd43b);
                transform: scale(1.02);
                box-shadow: 0 2px 8px rgba(133, 100, 4, 0.3);
                color: #856404;
            }
            .caisse-standalone-btn.active {
                background: linear-gradient(135deg, #ffc107, #fd7e14);
                color: white;
                border-color: #856404;
            }
            .sidebar-menu {
                border-top: 1px solid #dee2e6;
                margin-top: 5px;
                padding-top: 5px;
            }
            .sidebar-separator {
                height: 1px;
                background-color: #dee2e6;
                margin: 8px 10px;
            }
        </style>
        ${highlightHTML}
        <div class="list-group list-group-flush sidebar-menu">
            ${menuHTML}
        </div>
    `;
}

/**
 * Initialise le template avec la page actuelle
 * @param {string} pageId - ID de la page active (dashboard, adherents, etc.)
 */
async function initTemplate(pageId) {
    // Charger les modules actifs (globaux) d'abord
    await loadActiveModules();

    // Charger les modules autorisés à l'utilisateur
    loadUserAllowedModules();

    // Charger les structures accessibles (multi-structures V0.9)
    await loadUserStructures();

    // Charger la version de l'application (en arriere-plan)
    loadAppVersion();

    // Charger les couleurs des modules depuis l'API si le cache est expiré
    if (typeof loadModuleColorsFromAPI === 'function') {
        const cachedTimestamp = localStorage.getItem('moduleColorsTimestamp');
        const cachedColors = localStorage.getItem('moduleColors');
        const age = cachedTimestamp ? Date.now() - parseInt(cachedTimestamp) : Infinity;
        // Rafraîchir si cache > 10 minutes ou inexistant
        if (age > 10 * 60 * 1000 || !cachedColors) {
            await loadModuleColorsFromAPI(); // Attendre pour avoir les bonnes couleurs au premier rendu
        }
    }

    // Déterminer la page active
    const activePage = pageId || getActivePageId();

    // Générer la navbar
    const navbarContainer = document.getElementById('admin-navbar');
    if (navbarContainer) {
        navbarContainer.outerHTML = renderNavbar(activePage);
    }

    // Générer la sidebar
    const sidebarContainer = document.getElementById('admin-sidebar');
    if (sidebarContainer) {
        sidebarContainer.innerHTML = renderSidebar(activePage);
    }

    // Ajouter le bouton flottant Scanner pour mobile
    const floatingBtn = renderFloatingButton();
    if (floatingBtn) {
        document.body.insertAdjacentHTML('beforeend', floatingBtn);
    }
}

/**
 * Initialisation automatique au chargement du DOM
 */
document.addEventListener('DOMContentLoaded', () => {
    // Le template sera initialisé par la page elle-même via initTemplate()
    // ou automatiquement si aucun pageId n'est spécifié
});

// Exports globaux pour multi-structures
window.loadUserStructures = loadUserStructures;
window.getCurrentStructureId = getCurrentStructureId;
window.setCurrentStructure = setCurrentStructure;
