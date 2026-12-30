/**
 * Utilitaires partagés de l'interface d'administration Liberteko.
 *
 * Chargé sur toutes les pages admin avant api-admin.js. Expose des fonctions globales
 * (window.escapeHtml, formatDate, formatDateTime, formatMontant, debounce, showError,
 * showSuccess). Une page peut redéfinir localement l'une d'elles si elle a besoin d'un
 * rendu spécifique : la déclaration locale prend le dessus.
 */
(function (global) {
  'use strict';

  /**
   * Échappe une valeur pour insertion sûre dans du HTML.
   * @param {*} value
   * @returns {string}
   */
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(value);
    return div.innerHTML;
  }

  /**
   * Formate une date au format français (JJ/MM/AAAA).
   * @param {string|Date} dateStr
   * @param {Intl.DateTimeFormatOptions} [options]
   * @returns {string} chaîne vide si la date est absente ou invalide
   */
  function formatDate(dateStr, options) {
    if (!dateStr) return '';
    const date = dateStr instanceof Date ? dateStr : new Date(dateStr);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('fr-FR', options || { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  /**
   * Formate une date et une heure (JJ/MM/AAAA HH:MM).
   * @param {string|Date} dateStr
   * @returns {string}
   */
  function formatDateTime(dateStr) {
    if (!dateStr) return '';
    const date = dateStr instanceof Date ? dateStr : new Date(dateStr);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  /**
   * Formate un montant en devise (par défaut EUR, locale fr-FR).
   * @param {number|string} montant
   * @param {string} [currency='EUR']
   * @returns {string}
   */
  function formatMontant(montant, currency) {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: currency || 'EUR'
    }).format(Number(montant) || 0);
  }

  /**
   * Retarde l'exécution d'une fonction jusqu'à une pause dans les appels.
   * @param {Function} fn
   * @param {number} [delay=300]
   * @returns {Function}
   */
  function debounce(fn, delay) {
    let timer = null;
    return function debounced() {
      const args = arguments;
      const ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, delay || 300);
    };
  }

  /**
   * Affiche une erreur (SweetAlert2 si disponible, sinon toast, sinon alert).
   * @param {string} message
   * @param {string} [title='Erreur']
   */
  function showError(message, title) {
    if (typeof Swal !== 'undefined') {
      return Swal.fire({ icon: 'error', title: title || 'Erreur', text: message });
    }
    if (typeof global.showToast === 'function') return global.showToast(message, 'error');
    return alert(message);
  }

  /**
   * Affiche un succès (SweetAlert2 si disponible, sinon toast).
   * @param {string} message
   * @param {string} [title='Succès']
   */
  function showSuccess(message, title) {
    if (typeof Swal !== 'undefined') {
      return Swal.fire({
        icon: 'success',
        title: title || 'Succès',
        text: message,
        timer: 3000,
        timerProgressBar: true,
        showConfirmButton: false
      });
    }
    if (typeof global.showToast === 'function') return global.showToast(message, 'success');
    return alert(message);
  }

  global.escapeHtml = escapeHtml;
  global.formatDate = formatDate;
  global.formatDateTime = formatDateTime;
  global.formatMontant = formatMontant;
  global.debounce = debounce;
  global.showError = showError;
  global.showSuccess = showSuccess;
})(window);
