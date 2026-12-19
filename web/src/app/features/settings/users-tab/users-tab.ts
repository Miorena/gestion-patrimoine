import { DatePipe } from '@angular/common';
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { RoleOption, UserHistoryEntry, UserPayload, UserRow } from '../settings.models';
import { UsersService } from '../users.service';

@Component({
  selector: 'app-users-tab',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './users-tab.html',
})
export class UsersTab {
  private readonly usersService = inject(UsersService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly users = signal<UserRow[]>([]);
  protected readonly roles = signal<RoleOption[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly creating = signal(false); // le formulaire d'ajout est ouvert
  protected readonly saving = signal(false);

  // Libellé de chaque type d'événement du journal d'un compte
  protected readonly actionLabels: Record<string, string> = {
    USER_CREATED: 'Compte créé',
    USER_ROLE_CHANGED: 'Changement de rôle',
    USER_UPDATED: 'Informations modifiées',
    USER_PASSWORD_RESET: 'Mot de passe réinitialisé',
    USER_DEACTIVATED: 'Compte désactivé',
    USER_REACTIVATED: 'Compte réactivé',
  };

  // Recherche, filtre par rôle et menu « … » d'une ligne
  protected readonly query = signal('');
  protected readonly roleFilter = signal('');
  protected readonly menuFor = signal<number | null>(null);
  protected readonly filteredUsers = computed(() => {
    const q = this.query().trim().toLowerCase();
    const role = this.roleFilter();
    return this.users().filter(
      (u) =>
        (!role || u.roleId === Number(role)) &&
        (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)),
    );
  });

  // Ce que permet chaque rôle (légende sous le tableau)
  protected readonly roleHelp: Record<string, string> = {
    Administrateur: 'Tous les droits, dont les Paramètres.',
    Gestionnaire:
      'Crée et modifie les biens, les affecte, demande les sorties, gère documents et carte.',
    Responsable: 'Valide les acquisitions et les sorties.',
    'Chef de service': 'Lecture seule.',
    Consultant: 'Lecture seule.',
    'Auditeur / Comptable': 'Lecture seule.',
  };

  // Modification d'un utilisateur : nom, adresse e-mail et rôle (fenêtre)
  protected readonly editing = signal<UserRow | null>(null);
  protected readonly history = signal<UserHistoryEntry[]>([]);
  protected readonly editError = signal<string | null>(null);
  protected readonly editForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(150)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    roleId: new FormControl<number | null>(null, { validators: [Validators.required] }),
  });

  // Un administrateur ne peut pas changer son propre rôle (l'API le refuse aussi)
  protected readonly currentUserId = computed(() => this.auth.user()?.id ?? null);

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(150)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8), Validators.maxLength(72)],
    }),
    roleId: new FormControl<number | null>(null, { validators: [Validators.required] }),
  });

  // Échap ferme la fenêtre de modification
  @HostListener('document:keydown.escape')
  protected onEscape() {
    this.editing.set(null);
    this.menuFor.set(null);
  }

  // Un clic ailleurs referme le menu « … »
  @HostListener('document:click')
  protected onDocumentClick() {
    this.menuFor.set(null);
  }

  protected initials(name: string) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return (
      (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')
    ).toUpperCase();
  }

  protected toggleMenu(id: number, event: Event) {
    event.stopPropagation(); // sinon le clic fermerait aussitôt le menu
    this.menuFor.set(this.menuFor() === id ? null : id);
  }

  // Désactive ou réactive un compte (jamais le sien : l'API le refuse aussi)
  protected toggleActive(user: UserRow) {
    this.menuFor.set(null);
    const active = !user.active;
    this.usersService.update(user.id, { active }).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
        this.toast.success(
          active ? `Compte de « ${user.name} » réactivé.` : `Compte de « ${user.name} » désactivé.`,
        );
      },
      error: (error) => this.toast.error(errorMessage(error)),
    });
  }

  // Envoie à l'utilisateur le même e-mail que « Mot de passe oublié ? »
  protected sendReset(user: UserRow) {
    this.menuFor.set(null);
    this.usersService.sendResetLink(user.email).subscribe({
      next: () => this.toast.success(`Lien de réinitialisation envoyé à ${user.email}.`),
      error: (error) => this.toast.error(errorMessage(error)),
    });
  }

  constructor() {
    this.load();
  }

  protected openForm() {
    this.form.reset();
    this.creating.set(true);
  }

  protected closeForm() {
    this.creating.set(false);
  }

  protected submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, email, password, roleId } = this.form.getRawValue();
    this.saving.set(true);
    this.usersService.create({ name, email, password, roleId: roleId as number }).subscribe({
      next: (user) => {
        this.saving.set(false);
        this.creating.set(false);
        this.toast.success(`Utilisateur « ${user.name} » ajouté.`);
        this.load();
      },
      error: (error) => {
        this.saving.set(false);
        this.toast.error(errorMessage(error));
      },
    });
  }

  protected openEdit(user: UserRow) {
    this.editForm.reset({ name: user.name, email: user.email, roleId: user.roleId });
    // Un administrateur ne peut pas changer son propre rôle (l'API le refuse aussi)
    if (user.id === this.currentUserId()) this.editForm.controls.roleId.disable();
    else this.editForm.controls.roleId.enable();
    this.editError.set(null);
    this.history.set([]);
    this.editing.set(user);
    this.usersService.history(user.id).subscribe({
      next: (entries) => this.history.set(entries),
      error: () => this.history.set([]), // le journal est secondaire : on n'empêche pas la modification
    });
  }

  protected closeEdit() {
    this.editing.set(null);
  }

  protected saveEdit() {
    const user = this.editing();
    if (!user) return;
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }
    const { name, email, roleId } = this.editForm.getRawValue();
    const payload: Partial<Pick<UserPayload, 'name' | 'email' | 'roleId'>> = { name, email };
    // Le rôle n'est envoyé que s'il change (et jamais pour son propre compte)
    const roleChanged =
      user.id !== this.currentUserId() && roleId !== null && roleId !== user.roleId;
    if (roleChanged) payload.roleId = roleId;
    this.saving.set(true);
    this.editError.set(null);
    this.usersService.update(user.id, payload).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.editing.set(null);
        this.users.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
        this.toast.success(
          roleChanged
            ? 'Utilisateur mis à jour. Le nouveau rôle s’appliquera à sa prochaine connexion.'
            : 'Utilisateur mis à jour.',
        );
      },
      error: (error) => {
        this.saving.set(false);
        this.editError.set(errorMessage(error)); // ex. adresse déjà utilisée : affiché dans la fenêtre
      },
    });
  }

  private load() {
    this.loading.set(true);
    forkJoin({ users: this.usersService.list(), roles: this.usersService.roles() }).subscribe({
      next: ({ users, roles }) => {
        this.users.set(users);
        this.roles.set(roles);
        this.error.set(null);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.loading.set(false);
      },
    });
  }
}
