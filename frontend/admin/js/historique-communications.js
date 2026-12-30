/**
 * Historique Communications - Gestion unifiee des logs Emails et SMS
 */

// State
const currentPage = 1;
const currentType = 'tous'; // 'tous', 'email', 'sms'
const logsPerPage = 50;

// Cache pour les stats
const emailStats = null;
const smsStats = null;

// Filtre structure local (independant du selecteur global)
const localStructureFilter = null;

