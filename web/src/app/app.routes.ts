import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth/auth.guard';
import { ROLE } from './core/auth/auth.models';
import { AUDIT_ROLES, EXIT_READ_ROLES } from './core/auth/role-groups';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/login/login').then((m) => m.Login) },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/password/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./features/password/reset-password').then((m) => m.ResetPassword),
  },

  {
    // Une seule page : la liste à gauche, le détail / modification / création à droite
    path: 'assets',
    canActivate: [authGuard],
    loadComponent: () => import('./features/assets/asset-list/asset-list').then((m) => m.AssetList),
  },
  {
    // Historique de tous les biens, avec recherche et tri
    path: 'history',
    canActivate: [authGuard, roleGuard(...AUDIT_ROLES)],
    loadComponent: () => import('./features/history/history-page').then((m) => m.HistoryPage),
  },
  {
    // Demandes de sortie du patrimoine : liste, validation et refus
    path: 'exits',
    canActivate: [authGuard, roleGuard(...EXIT_READ_ROLES)],
    loadComponent: () => import('./features/exits/exits-page').then((m) => m.ExitsPage),
  },
  {
    // Carte de tous les biens immobiliers placés
    path: 'map',
    canActivate: [authGuard],
    loadComponent: () => import('./features/map/map-page/map-page').then((m) => m.MapPage),
  },

  {
    // Paramètres : utilisateurs et organisation, réservés à l'administrateur
    path: 'settings',
    canActivate: [authGuard, roleGuard(ROLE.ADMINISTRATOR)],
    loadComponent: () => import('./features/settings/settings-page').then((m) => m.SettingsPage),
  },
  { path: '', pathMatch: 'full', redirectTo: 'assets' },
  { path: '**', redirectTo: 'assets' },
];
