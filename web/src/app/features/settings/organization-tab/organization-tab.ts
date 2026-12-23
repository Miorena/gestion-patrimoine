import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { OrganizationService } from '../organization.service';
import { Agent, AgentPayload, Direction, OrgService } from '../settings.models';

// Élément en attente de confirmation de suppression
interface PendingDelete {
  kind: 'direction' | 'service' | 'agent';
  id: number;
  label: string;
}

// Fenêtre d'ajout / de modification ouverte (une seule à la fois)
type FormDialog =
  | { kind: 'direction'; direction: Direction | null } // direction null : création
  | { kind: 'service'; direction: Direction; service: OrgService | null } // service null : création
  | { kind: 'agent'; agent: Agent | null }; // agent null : création

// Retire les accents et la casse pour que la recherche trouve « Électricien » en tapant « electricien »
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const agentFullName = (agent: Agent) => `${agent.firstName} ${agent.lastName}`;

@Component({
  selector: 'app-organization-tab',
  imports: [ReactiveFormsModule],
  templateUrl: './organization-tab.html',
})
export class OrganizationTab {
  private readonly organization = inject(OrganizationService);
  private readonly toast = inject(ToastService);

  protected readonly directions = signal<Direction[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false); // une requête est en cours : les boutons d'enregistrement sont grisés

  // Service affiché dans la colonne de droite
  protected readonly selectedId = signal<number | null>(null);

  // Recherche dans la structure (colonne de gauche) et dans les agents (colonne de droite)
  protected readonly query = signal('');
  protected readonly agentQuery = signal('');

  // Fenêtres modales : formulaire d'ajout / modification, et confirmation de suppression
  private readonly formDialog = viewChild<ElementRef<HTMLDialogElement>>('formDialog');
  private readonly deleteDialog = viewChild<ElementRef<HTMLDialogElement>>('deleteDialog');
  protected readonly dialog = signal<FormDialog | null>(null);
  protected readonly pendingDelete = signal<PendingDelete | null>(null);
  protected readonly dialogError = signal<string | null>(null); // erreur de l'API affichée dans la fenêtre (doublon, élément utilisé…)

  // Nom d'une direction ou d'un service (le même champ sert aux deux fenêtres)
  protected readonly nameControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(150)],
  });
  protected readonly agentForm = new FormGroup({
    lastName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    firstName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    position: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(150)] }),
    serviceId: new FormControl<number | null>(null, { validators: [Validators.required] }),
  });

  // Tous les services avec le nom de leur direction (liste déroulante pour déplacer un agent)
  protected readonly serviceOptions = computed(() =>
    this.directions().flatMap((direction) =>
      direction.services.map((service) => ({
        id: service.id,
        label: `${direction.name} › ${service.name}`,
      })),
    ),
  );

  // Le service choisi et sa direction
  protected readonly selected = computed(() => {
    const id = this.selectedId();
    for (const direction of this.directions()) {
      const service = direction.services.find((item) => item.id === id);
      if (service) return { direction, service };
    }
    return null;
  });

  protected readonly summary = computed(() => {
    const directions = this.directions();
    const services = directions.reduce((total, direction) => total + direction.services.length, 0);
    const agents = directions.reduce(
      (total, direction) =>
        total + direction.services.reduce((sum, service) => sum + service.agents.length, 0),
      0,
    );
    return `${directions.length} direction(s) · ${services} service(s) · ${agents} agent(s)`;
  });

  // Colonne de gauche filtrée : on garde un service si son nom ou un de ses agents correspond, une direction si son nom correspond
  protected readonly visibleDirections = computed(() => {
    const query = normalize(this.query().trim());
    if (!query) return this.directions();
    return this.directions()
      .map((direction) => {
        if (normalize(direction.name).includes(query)) return direction;
        const services = direction.services.filter(
          (service) =>
            normalize(service.name).includes(query) ||
            service.agents.some((agent) => normalize(agentFullName(agent)).includes(query)),
        );
        return { ...direction, services };
      })
      .filter(
        (direction) => direction.services.length > 0 || normalize(direction.name).includes(query),
      );
  });

  protected readonly visibleAgents = computed(() => {
    const agents = this.selected()?.service.agents ?? [];
    const query = normalize(this.agentQuery().trim());
    if (!query) return agents;
    return agents.filter((agent) =>
      normalize(`${agentFullName(agent)} ${agent.position ?? ''}`).includes(query),
    );
  });

  constructor() {
    this.load();
  }

  // ---------- Sélection et recherche ----------

  protected select(serviceId: number) {
    this.selectedId.set(serviceId);
    this.agentQuery.set('');
  }

  protected onQuery(event: Event) {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected onAgentQuery(event: Event) {
    this.agentQuery.set((event.target as HTMLInputElement).value);
  }

  // ---------- Ouverture des fenêtres d'ajout / modification ----------

  protected openDirection(direction: Direction | null) {
    this.nameControl.reset(direction?.name ?? '');
    this.show({ kind: 'direction', direction });
  }

  protected openService(direction: Direction, service: OrgService | null) {
    this.nameControl.reset(service?.name ?? '');
    this.show({ kind: 'service', direction, service });
  }

  protected openAgent(agent: Agent | null) {
    this.agentForm.reset({
      lastName: agent?.lastName ?? '',
      firstName: agent?.firstName ?? '',
      position: agent?.position ?? '',
      serviceId: agent?.serviceId ?? this.selectedId(),
    });
    this.show({ kind: 'agent', agent });
  }

  private show(state: FormDialog) {
    this.dialogError.set(null);
    this.dialog.set(state);
    const element = this.formDialog()?.nativeElement;
    element?.showModal();
    // Focus sur le premier champ une fois le formulaire affiché
    setTimeout(() => element?.querySelector<HTMLElement>('input')?.focus());
  }

  protected closeForm() {
    this.nameControl.markAsUntouched();
    this.agentForm.markAsUntouched();
    this.formDialog()?.nativeElement.close();
    this.dialog.set(null);
    this.dialogError.set(null);
  }

  // Un clic sur le fond assombri ferme la fenêtre, sauf pendant l'envoi
  protected onFormBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget && !this.busy()) this.closeForm();
  }

  protected onDeleteBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget && !this.busy()) this.closeDelete();
  }

  // Libellé du bouton d'envoi : « Ajouter » en création, « Enregistrer » en modification
  protected readonly submitLabel = computed(() => {
    const state = this.dialog();
    if (!state) return '';
    const existing =
      state.kind === 'direction'
        ? state.direction
        : state.kind === 'service'
          ? state.service
          : state.agent;
    return existing ? 'Enregistrer' : 'Ajouter';
  });

  // ---------- Enregistrement ----------

  protected save() {
    const state = this.dialog();
    if (!state) return;

    if (state.kind === 'agent') {
      if (this.agentForm.invalid) return this.agentForm.markAllAsTouched();
      const value = this.agentForm.getRawValue();
      const payload: AgentPayload = {
        lastName: value.lastName.trim(),
        firstName: value.firstName.trim(),
        position: value.position.trim(),
        serviceId: Number(value.serviceId),
      };
      const agent = state.agent;
      return this.run(
        agent
          ? this.organization.updateAgent(agent.id, payload)
          : this.organization.createAgent(payload),
        agent ? 'Agent modifié.' : 'Agent ajouté.',
      );
    }

    if (this.nameControl.invalid) return this.nameControl.markAsTouched();
    const name = this.nameControl.value.trim();

    if (state.kind === 'direction') {
      const direction = state.direction;
      return this.run(
        direction
          ? this.organization.renameDirection(direction.id, name)
          : this.organization.createDirection(name),
        direction ? 'Direction modifiée.' : 'Direction ajoutée.',
      );
    }

    const service = state.service;
    this.run(
      service
        ? this.organization.renameService(service.id, name)
        : this.organization.createService(name, state.direction.id),
      service ? 'Service modifié.' : 'Service ajouté.',
      (created) => {
        if (!service) this.selectedId.set((created as OrgService).id); // le nouveau service s'affiche à droite
      },
    );
  }

  // ---------- Suppression (avec confirmation) ----------

  protected askDelete(kind: PendingDelete['kind'], id: number, label: string) {
    this.closeForm(); // la suppression peut être demandée depuis la fenêtre de modification
    this.dialogError.set(null);
    this.pendingDelete.set({ kind, id, label });
    this.deleteDialog()?.nativeElement.showModal();
  }

  protected closeDelete() {
    this.deleteDialog()?.nativeElement.close();
    this.pendingDelete.set(null);
    this.dialogError.set(null);
  }

  protected confirmDelete() {
    const target = this.pendingDelete();
    if (!target) return;
    const request =
      target.kind === 'direction'
        ? this.organization.removeDirection(target.id)
        : target.kind === 'service'
          ? this.organization.removeService(target.id)
          : this.organization.removeAgent(target.id);
    this.run(request, 'Supprimé.');
  }

  // Titre de la fenêtre d'ajout / modification
  protected readonly dialogTitle = computed(() => {
    const state = this.dialog();
    if (!state) return '';
    switch (state.kind) {
      case 'direction':
        return state.direction ? 'Modifier la direction' : 'Nouvelle direction';
      case 'service':
        return state.service ? 'Modifier le service' : 'Nouveau service';
      default:
        return state.agent ? 'Modifier l’agent' : 'Nouvel agent';
    }
  });

  // ---------- Affichage ----------

  protected agentName(agent: Agent) {
    return agentFullName(agent);
  }

  protected initials(agent: Agent) {
    return `${agent.firstName.charAt(0)}${agent.lastName.charAt(0)}`.toUpperCase();
  }

  // ---------- Utilitaires ----------

  // Exécute une requête puis recharge l'organisation. Les erreurs de l'API (doublon, élément utilisé…)
  // sont affichées telles quelles dans la fenêtre ouverte, car un toast serait masqué derrière elle.
  private run(
    request: Observable<unknown>,
    successMessage: string,
    onSuccess?: (result: unknown) => void,
  ) {
    this.busy.set(true);
    request.subscribe({
      next: (result) => {
        this.busy.set(false);
        this.closeForm();
        this.closeDelete();
        onSuccess?.(result);
        this.toast.success(successMessage);
        this.load();
      },
      error: (error) => {
        this.busy.set(false);
        this.dialogError.set(errorMessage(error));
      },
    });
  }

  private load() {
    this.loading.set(true);
    this.organization.tree().subscribe({
      next: (directions) => {
        this.directions.set(directions);
        this.keepValidSelection(directions);
        this.error.set(null);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.loading.set(false);
      },
    });
  }

  // Si le service affiché n'existe plus (supprimé), on affiche le premier service de la liste
  private keepValidSelection(directions: Direction[]) {
    const services = directions.flatMap((direction) => direction.services);
    if (!services.some((service) => service.id === this.selectedId())) {
      this.selectedId.set(services[0]?.id ?? null);
    }
  }
}
