import { AcquisitionMode, RealEstateKind } from './models/asset.model';
import { ExitReason, ExitStatus } from './models/exit.model';

// Même libellé que la règle RG04 de l'API
export const IN_SERVICE_LABEL = 'En service';

// Libellés français affichés dans l'interface
export const ACQUISITION_MODES: { value: AcquisitionMode; label: string }[] = [
  { value: 'achat', label: 'Achat' },
  { value: 'don_legs', label: 'Don / legs' },
  { value: 'transfert_inter_service', label: 'Transfert inter-service' },
  { value: 'fabrication_interne', label: 'Fabrication interne' },
];

export const REAL_ESTATE_KINDS: { value: RealEstateKind; label: string }[] = [
  { value: 'batiment', label: 'Bâtiment' },
  { value: 'terrain', label: 'Terrain' },
];

export const HISTORY_ACTIONS: Record<string, string> = {
  ASSET_CREATED: 'Création',
  ASSET_UPDATED: 'Modification',
  ACQUISITION_VALIDATED: "Validation de l'enregistrement",
  ASSET_ASSIGNED: 'Affectation',
  ASSET_TRANSFERRED: 'Transfert',
  ASSET_RETURNED: 'Restitution',
  EXIT_REQUESTED: 'Demande de sortie',
  EXIT_VALIDATED: 'Sortie validée',
  EXIT_REJECTED: 'Sortie refusée',
  EXIT_CANCELLED: 'Demande annulée',
  DOCUMENT_ADDED: 'Document ajouté',
  DOCUMENT_REMOVED: 'Document supprimé',
  USER_CREATED: 'Compte créé',
  USER_ROLE_CHANGED: 'Changement de rôle',
  USER_UPDATED: 'Compte modifié',
  USER_PASSWORD_RESET: 'Mot de passe réinitialisé',
  USER_DEACTIVATED: 'Compte désactivé',
  USER_REACTIVATED: 'Compte réactivé',
  POSITION_SET: 'Position sur la carte',
  POSITION_REMOVED: 'Retrait de la carte',
};

export const EXIT_REASONS: { value: ExitReason; label: string }[] = [
  { value: 'reforme', label: 'Réforme' },
  { value: 'cession', label: 'Cession' },
  { value: 'perte_vol', label: 'Perte / vol' },
  { value: 'destruction', label: 'Destruction' },
];

// Libellé et pastille (classes .st-* de badge.css) de chaque statut de demande
export const EXIT_STATUSES: { value: ExitStatus; label: string; badge: string }[] = [
  { value: 'en_attente', label: 'En attente', badge: 'st-maintenance' },
  { value: 'validee', label: 'Validée', badge: 'st-service' },
  { value: 'refusee', label: 'Refusée', badge: 'st-perdu' },
  { value: 'annulee', label: 'Annulée', badge: 'st-reforme' },
];
