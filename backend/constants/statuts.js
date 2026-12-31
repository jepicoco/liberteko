/**
 * Statuts et états partagés entre modèles, services et interface.
 */

/** Statuts d'un exemplaire physique (ENUM des tables exemplaires_*) */
const EXEMPLAIRE_STATUTS = Object.freeze(['disponible', 'emprunte', 'reserve', 'en_controle', 'maintenance', 'perdu', 'archive', 'sorti']);

/** Statuts considérés comme « en stock » (présents dans les rayons ou en circulation) */
const EXEMPLAIRE_STATUTS_EN_STOCK = Object.freeze(['disponible', 'emprunte', 'reserve', 'en_controle', 'maintenance']);

/**
 * Statuts possibles d'une notice (Jeu, Livre, Film, Disque). Depuis la V0.9.1 le statut
 * d'une notice est DERIVE de ses exemplaires : il vaut le premier statut de cette liste
 * porte par au moins un exemplaire. Une notice sans exemplaire est 'indisponible'.
 */
const NOTICE_STATUT_PRIORITE = Object.freeze(['disponible', 'reserve', 'en_controle', 'emprunte', 'maintenance', 'perdu', 'sorti', 'archive']);
const NOTICE_STATUT_SANS_EXEMPLAIRE = 'indisponible';

/** Statuts considérés comme « hors stock » (ne comptent plus dans la valeur du fonds) */
const EXEMPLAIRE_STATUTS_HORS_STOCK = Object.freeze(['perdu', 'archive', 'sorti']);

/** États physiques d'un exemplaire */
const EXEMPLAIRE_ETATS = Object.freeze(['neuf', 'tres_bon', 'bon', 'acceptable', 'mauvais']);

/** Types de mouvements de stock (table mouvements_stock) */
const MOUVEMENT_TYPES = Object.freeze([
  'entree',          // création d'un exemplaire (achat, don…)
  'sortie',          // sortie définitive (désherbage, vente, don)
  'reintegration',   // retour d'une sortie annulée
  'perte',           // déclaré perdu (inventaire, retour non effectué)
  'retrouve',        // exemplaire perdu retrouvé
  'maintenance',     // mise en maintenance / réparation
  'retour_maintenance',
  'changement_etat', // modification de l'état physique
  'deplacement',     // changement d'emplacement
  'inventaire',      // constat d'inventaire (présent / manquant / inattendu)
  'correction',      // ajustement manuel
  'suppression'      // suppression de la fiche exemplaire
]);

/** Statuts d'une session d'inventaire */
const INVENTAIRE_STATUTS = Object.freeze(['en_cours', 'cloture', 'annule']);

/** Résultats possibles d'un scan d'inventaire */
const INVENTAIRE_SCAN_RESULTATS = Object.freeze(['trouve', 'inattendu', 'inconnu', 'doublon']);

module.exports = {
  EXEMPLAIRE_STATUTS,
  NOTICE_STATUT_PRIORITE,
  NOTICE_STATUT_SANS_EXEMPLAIRE,
  EXEMPLAIRE_STATUTS_EN_STOCK,
  EXEMPLAIRE_STATUTS_HORS_STOCK,
  EXEMPLAIRE_ETATS,
  MOUVEMENT_TYPES,
  INVENTAIRE_STATUTS,
  INVENTAIRE_SCAN_RESULTATS
};
