import { ROLE } from './auth.models';

// Qui voit quoi (mêmes groupes que dans l'API : api/src/auth/role-groups.ts)

// Historique, documents et export de la liste
export const AUDIT_ROLES: string[] = [ROLE.ADMINISTRATOR, ROLE.MANAGER, ROLE.SUPERVISOR, ROLE.AUDITOR];

// Consulter les sorties : les mêmes, plus le chef de service
export const EXIT_READ_ROLES: string[] = [...AUDIT_ROLES, ROLE.DEPARTMENT_HEAD];

// Demander une sortie
export const EXIT_REQUEST_ROLES: string[] = [ROLE.ADMINISTRATOR, ROLE.MANAGER, ROLE.DEPARTMENT_HEAD];
