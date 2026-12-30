/**
 * Plan Editor - Logique principale
 * Gestion du canvas SVG, chargement/sauvegarde, interactions
 */

// État global de l'editeur
const PlanEditor = {
  // Données
  plan: null,
  currentEtage: null,
  elements: [],
  sites: [],
  templates: [],

  // État
  selectedElement: null,
  currentTool: 'select',
  isDrawing: false,
  drawingPoints: [],
  hasUnsavedChanges: false,

  // Auto-save
  autoSaveInterval: null,
  autoSaveDelay: 30000, // 30 secondes

  // Redimensionnement/deplacement
  resizing: null,
  movingPoint: null,
  dragging: null,

  // Historique (undo/redo)
  history: [],
  historyIndex: -1,
  maxHistory: 50,

  // Vue
  zoom: 1,
  panX: 0,
  panY: 0,
  isPanning: false,
  lastPanPoint: null,

  // Grille
  showGrid: true,
  snapToGrid: true,
  gridSize: 20,

  // DOM references
  svg: null,
  elementsGroup: null,
  selectionGroup: null,
  drawingGroup: null
};


/**
 * Configure les raccourcis clavier
 */
function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    // Ignorer si dans un champ de saisie
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

    // Ctrl+S : Sauvegarder
    if (e.ctrlKey && e.key === 's') {
      e.preventDefault();
      saveElements();
    }

    // Ctrl+Z : Undo
    if (e.ctrlKey && e.key === 'z') {
      e.preventDefault();
      undo();
    }

    // Ctrl+Y : Redo
    if (e.ctrlKey && e.key === 'y') {
      e.preventDefault();
      redo();
    }

    // V : Selection
    if (e.key === 'v') selectTool('select');

    // H : Pan
    if (e.key === 'h') selectTool('pan');

    // W : Mur
    if (e.key === 'w') selectTool('mur');

    // E : Etagere
    if (e.key === 'e') selectTool('etagere');

    // M : Meuble
    if (e.key === 'm') selectTool('meuble');

    // T : Table
    if (e.key === 't') selectTool('table');

    // Z : Zone
    if (e.key === 'z' && !e.ctrlKey) selectTool('zone');

    // Delete/Backspace : Supprimer element selectionne
    if ((e.key === 'Delete' || e.key === 'Backspace') && PlanEditor.selectedElement) {
      e.preventDefault();
      deleteSelectedElement();
    }

    // Escape : Deselectionner / Annuler dessin
    if (e.key === 'Escape') {
      if (PlanEditor.isDrawing) {
        cancelDrawing();
      } else {
        selectElement(null);
      }
    }
  });
}

/**
 * Selectionne un outil
 */
function selectTool(tool) {
  PlanEditor.currentTool = tool;

  // Mettre a jour l'UI
  document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.classList.remove('active');
  });

  const activeBtn = document.querySelector(`.tool-btn[data-tool="${tool}"]`);
  if (activeBtn) activeBtn.classList.add('active');

  // Changer le curseur
  PlanEditor.svg.classList.remove('tool-select', 'tool-pan');
  if (tool === 'select') PlanEditor.svg.classList.add('tool-select');
  if (tool === 'pan') PlanEditor.svg.classList.add('tool-pan');

  // Annuler le dessin en cours
  if (PlanEditor.isDrawing) {
    cancelDrawing();
  }
}

/**
 * Supprime l'element selectionne
 */
async function deleteSelectedElement() {
  if (!PlanEditor.selectedElement) return;

  if (PlanEditor.selectedElement.verrouille) {
    showToast('Cet element est verrouille', 'warning');
    return;
  }

  pushHistory();

  // Supprimer localement
  PlanEditor.elements = PlanEditor.elements.filter(e => e.id !== PlanEditor.selectedElement.id);

  // Supprimer sur le serveur
  try {
    await apiRequest(`/plans/elements/${PlanEditor.selectedElement.id}`, { method: 'DELETE' });
  } catch (error) {
    console.error('Erreur suppression:', error);
  }

  // Redessiner
  clearCanvas();
  renderElements();
  selectElement(null);
}

/**
 * Annule le dessin en cours
 */
function cancelDrawing() {
  PlanEditor.isDrawing = false;
  PlanEditor.drawingPoints = [];
  PlanEditor.drawingGroup.innerHTML = '';
}
