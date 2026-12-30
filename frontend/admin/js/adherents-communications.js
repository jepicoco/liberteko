/**
 * Gestion des communications (emails et SMS) pour les usagers
 */

let emailModalInstance = null;
let smsModalInstance = null;
const currentAdherent = null;
const emailTemplates = [];
const smsTemplates = [];

// ============================================
// Initialisation
// ============================================
document.addEventListener('DOMContentLoaded', function() {
  // Initialiser les modals
  const emailModalEl = document.getElementById('sendEmailModal');
  if (emailModalEl) {
    emailModalInstance = new bootstrap.Modal(emailModalEl);
  }

  const smsModalEl = document.getElementById('sendSmsModal');
  if (smsModalEl) {
    smsModalInstance = new bootstrap.Modal(smsModalEl);
  }

  // Gestion du changement de mode email
  document.querySelectorAll('input[name="email-mode"]').forEach(radio => {
    radio.addEventListener('change', function() {
      toggleEmailMode(this.value);
    });
  });

  // Gestion du changement de mode SMS
  document.querySelectorAll('input[name="sms-mode"]').forEach(radio => {
    radio.addEventListener('change', function() {
      toggleSmsMode(this.value);
    });
  });

  // Prévisualisation template email
  const emailTemplateSelect = document.getElementById('email-template-select');
  if (emailTemplateSelect) {
    emailTemplateSelect.addEventListener('change', function() {
      previewEmailTemplate(this.value);
    });
  }

  // Prévisualisation template SMS
  const smsTemplateSelect = document.getElementById('sms-template-select');
  if (smsTemplateSelect) {
    smsTemplateSelect.addEventListener('change', function() {
      previewSmsTemplate(this.value);
    });
  }

  // Compteur de caractères SMS
  const smsBodyInput = document.getElementById('sms-body');
  if (smsBodyInput) {
    smsBodyInput.addEventListener('input', function() {
      document.getElementById('sms-char-count').textContent = this.value.length;
    });
  }
});

// ============================================
// Ouverture des modals
// ============================================


