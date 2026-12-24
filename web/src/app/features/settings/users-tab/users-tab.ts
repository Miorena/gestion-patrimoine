import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { RoleOption, UserPayload, UserRow } from '../settings.models';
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
  protected readonly creating = signal(false); // la fenêtre d'ajout est ouverte
  private readonly createDialog = viewChild<ElementRef<HTMLDialogElement>>('createDialog');
  protected readonly createError = signal<string | null>(null); // erreur de l'API affichée dans la fenêtre
  protected readonly showPassword = signal(false); // bouton « œil » du mot de passe
  protected readonly saving = signal(false);

  // Recherche, filtre par rôle et menu « … » d'une ligne
  protected readonly query = signal('');
  protected readonly roleFilter = signal('');
  protected readonly menuFor = signal<number | null>(null);
  // Position du menu « … » à l'écran : il est dessiné par-dessus le tableau, qui défile et le couperait
  protected readonly menuPos = signal<{ top: number | null; bottom: number | null; right: number }>(
    {
      top: 0,
      bottom: null,
      right: 0,
    },
  );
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
    Responsable: "Valide l'enregistrement des biens et les sorties.",
    'Chef de service': 'Consulte les biens, la carte et les sorties, et peut demander une sortie.',
    Consultant: 'Consulte les biens, leurs affectations et la carte.',
    'Auditeur / Comptable':
      'Lecture seule de tout : historique, documents, sorties, export de la liste.',
  };

  // Modification d'un utilisateur : nom, adresse e-mail et rôle (fenêtre)
  protected readonly editing = signal<UserRow | null>(null);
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

  protected toggleMenu(id: number, event: Event, nearEnd: boolean) {
    event.stopPropagation(); // sinon le clic fermerait aussitôt le menu
    if (this.menuFor() === id) {
      this.menuFor.set(null);
      return;
    }
    // Le menu s'ouvre sous le bouton ; au-dessus pour les deux dernières lignes de la liste
    // ou s'il n'y a pas assez de place en bas de l'écran
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const right = document.documentElement.clientWidth - rect.right;
    const openUp = nearEnd || window.innerHeight - rect.bottom < 130;
    this.menuPos.set(
      openUp
        ? { top: null, bottom: window.innerHeight - rect.top + 4, right }
        : { top: rect.bottom + 4, bottom: null, right },
    );
    this.menuFor.set(id);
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

    // Le menu est positionné à l'écran : si la page ou le tableau défile, ou si la fenêtre change de taille, on le ferme
    const close = () => this.menuFor.set(null);
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    });
  }

  protected openForm() {
    this.form.reset();
    this.createError.set(null);
    this.showPassword.set(false);
    this.creating.set(true);
    // Ouverture en fenêtre modale, puis focus sur le premier champ
    const dialog = this.createDialog()?.nativeElement;
    dialog?.showModal();
    setTimeout(() => dialog?.querySelector<HTMLElement>('input')?.focus());
  }

  protected closeForm() {
    this.createDialog()?.nativeElement.close();
    this.creating.set(false);
    this.createError.set(null);
  }

  // Un clic sur le fond assombri ferme la fenêtre, sauf pendant l'envoi
  protected onCreateBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget && !this.saving()) this.closeForm();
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
        this.closeForm();
        this.toast.success(`Utilisateur « ${user.name} » ajouté.`);
        this.load();
      },
      error: (error) => {
        this.saving.set(false);
        this.createError.set(errorMessage(error)); // ex. nom ou adresse déjà utilisé : affiché dans la fenêtre
      },
    });
  }

  protected openEdit(user: UserRow) {
    this.editForm.reset({ name: user.name, email: user.email, roleId: user.roleId });
    // Un administrateur ne peut pas changer son propre rôle (l'API le refuse aussi)
    if (user.id === this.currentUserId()) this.editForm.controls.roleId.disable();
    else this.editForm.controls.roleId.enable();
    this.editError.set(null);
    this.editing.set(user);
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
