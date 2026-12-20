import { RoleName } from '../users/enums/role-name.enum';

// Qui voit quoi (la liste des biens, la fiche et la carte sont ouvertes à tous les comptes connectés)

// Historique, documents et export de la liste : le contrôle et la gestion
export const AUDIT_ROLES = [
  RoleName.ADMINISTRATOR,
  RoleName.MANAGER,
  RoleName.SUPERVISOR,
  RoleName.AUDITOR,
];

// Consulter les sorties : les mêmes, plus le chef de service
export const EXIT_READ_ROLES = [...AUDIT_ROLES, RoleName.DEPARTMENT_HEAD];

// Demander une sortie : le gestionnaire, le chef de service et l'administrateur
export const EXIT_REQUEST_ROLES = [
  RoleName.ADMINISTRATOR,
  RoleName.MANAGER,
  RoleName.DEPARTMENT_HEAD,
];
