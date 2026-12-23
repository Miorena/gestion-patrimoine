import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { OrganizationService } from '../../settings/organization.service';
import { Direction } from '../../settings/settings.models';
import { AssetsService } from '../assets.service';
import { Asset } from '../models/asset.model';
import { AssignmentItem, AssignmentSummary, AssignmentType } from '../models/assignment.model';

// Action en cours de saisie : on affecte le bien, ou on transfère / restitue une affectation précise
type Dialog = { mode: 'assign' } | { mode: 'transfer' | 'return'; row: AssignmentItem };

const TYPE_LABELS: Record<AssignmentType, string> = {
  affectation: 'Affectation',
  transfert: 'Transfert',
  retour: 'Restitution',
};

@Component({
  selector: 'app-asset-assignments',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './asset-assignments.html',
})
export class AssetAssignments {
  private readonly assetsService = inject(AssetsService);
  private readonly organizationService = inject(OrganizationService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  // Piloté par le panneau du bien
  readonly asset = input.required<Asset>();
  readonly canManage = input(false); // Administrateur et Gestionnaire uniquement

  // Émis après chaque action réussie : le panneau recharge l'historique du bien
  readonly changed = output<void>();

  protected readonly summary = signal<AssignmentSummary | null>(null);
  protected readonly directions = signal<Direction[]>([]);
  protected readonly dialog = signal<Dialog | null>(null);
  private readonly formDialog = viewChild<ElementRef<HTMLDialogElement>>('formDialog');
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly current = computed(
    () => this.summary()?.items.filter((item) => item.active) ?? [],
  );
  protected readonly past = computed(
    () => this.summary()?.items.filter((item) => !item.active) ?? [],
  );
  protected readonly isLot = computed(() => this.asset().managedByLot);
  // Un bien immobilier est affecté à un service, jamais à un agent
  protected readonly isBuilding = computed(() => this.asset().category.family === 'immobilier');

  // Pourcentage de la barre (lots)
  protected readonly assignedPercent = computed(() => {
    const s = this.summary();
    return s && s.quantity > 0 ? Math.round((s.assigned / s.quantity) * 100) : 0;
  });

  // Raison pour laquelle on ne peut pas affecter (null = c'est possible)
  protected readonly blockedReason = computed(() => {
    const asset = this.asset();
    if (!asset.acquisitionValidated)
      return 'L’enregistrement du bien doit être validé avant de l’affecter.';
    if (asset.state.isFinal)
      return 'Ce bien est dans un état final : il ne peut plus être affecté.';
    return null;
  });
  protected readonly canAssign = computed(
    () => this.canManage() && !this.blockedReason() && (this.summary()?.available ?? 0) > 0,
  );
  protected readonly canMove = computed(() => this.canManage() && !this.blockedReason());

  protected readonly form = this.fb.group({
    serviceId: this.fb.control<number | null>(null),
    agentId: this.fb.control<number | null>(null),
    quantity: [1, [Validators.required, Validators.min(1)]],
    reason: [''],
  });

  // Agents du service choisi
  private readonly selectedServiceId = toSignal(this.form.controls.serviceId.valueChanges, {
    initialValue: null,
  });
  protected readonly agents = computed(() => {
    const id = this.selectedServiceId();
    if (id === null) return [];
    for (const direction of this.directions()) {
      const service = direction.services.find((s) => s.id === id);
      if (service) return service.agents;
    }
    return [];
  });

  // Quantité maximale acceptée par le formulaire ouvert
  protected readonly maxQuantity = computed(() => {
    const dialog = this.dialog();
    if (!dialog) return 1;
    return dialog.mode === 'assign' ? (this.summary()?.available ?? 1) : dialog.row.quantity;
  });

  protected readonly dialogTitle = computed(() => {
    const dialog = this.dialog();
    if (!dialog) return '';
    if (dialog.mode === 'assign') return 'Nouvelle affectation';
    const verb = dialog.mode === 'transfer' ? 'Transférer' : 'Restituer';
    return `${verb} depuis ${dialog.row.serviceName}`;
  });

  constructor() {
    // Changer de service remet l'agent à zéro : l'ancien agent n'appartient plus au nouveau service
    this.form.controls.serviceId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.agentId.setValue(null));

    // Recharge les affectations à chaque changement de bien
    effect(() => {
      const id = this.asset().id;
      untracked(() => {
        this.close();
        this.load(id);
      });
    });
  }

  protected typeLabel(type: AssignmentType) {
    return TYPE_LABELS[type];
  }

  protected open(mode: 'assign'): void;
  protected open(mode: 'transfer' | 'return', row: AssignmentItem): void;
  protected open(mode: 'assign' | 'transfer' | 'return', row?: AssignmentItem) {
    this.error.set(null);
    this.dialog.set(mode === 'assign' ? { mode } : { mode, row: row! });

    // Le formulaire démarre vide ; en transfert / restitution, la quantité proposée est celle de la ligne
    this.form.reset({
      serviceId: null,
      agentId: null,
      quantity: mode === 'assign' ? 1 : row!.quantity,
      reason: '',
    });
    this.form.controls.quantity.setValidators([
      Validators.required,
      Validators.min(1),
      Validators.max(this.maxQuantity()),
    ]);
    this.form.controls.quantity.updateValueAndValidity();

    // Ouverture en fenêtre modale, puis focus sur le premier champ une fois le formulaire affiché
    const dialog = this.formDialog()?.nativeElement;
    dialog?.showModal();
    setTimeout(() => dialog?.querySelector<HTMLElement>('select, input')?.focus());

    // La liste de l'organisation n'est chargée qu'à la première ouverture
    if (mode !== 'return' && this.directions().length === 0) {
      this.organizationService.tree().subscribe({
        next: (tree) => this.directions.set(tree),
        error: (error) => this.error.set(errorMessage(error)),
      });
    }
  }

  protected close() {
    this.formDialog()?.nativeElement.close();
    this.dialog.set(null);
    this.error.set(null);
  }

  // Un clic sur le fond assombri ferme la fenêtre, sauf pendant l'envoi
  protected onDialogClick(event: MouseEvent) {
    if (event.target === event.currentTarget && !this.busy()) this.close();
  }

  protected submit() {
    const dialog = this.dialog();
    if (!dialog) return;
    const needsDestination = dialog.mode !== 'return';
    const { serviceId, agentId, quantity, reason } = this.form.getRawValue();

    if (this.form.invalid || (needsDestination && serviceId === null)) {
      this.form.markAllAsTouched();
      this.error.set(needsDestination && serviceId === null ? 'Choisissez un service.' : null);
      return;
    }

    const assetId = this.asset().id;
    const common = {
      reason: reason.trim() || undefined,
      ...(this.isLot() ? { quantity: Number(quantity) } : {}),
    };
    let request: Observable<AssignmentSummary>;
    let message: string;

    if (dialog.mode === 'assign') {
      request = this.assetsService.assign(assetId, {
        serviceId: serviceId!,
        agentId: this.isBuilding() ? null : agentId,
        ...common,
      });
      message = 'Bien affecté.';
    } else if (dialog.mode === 'transfer') {
      request = this.assetsService.transfer(assetId, dialog.row.id, {
        serviceId: serviceId!,
        agentId: this.isBuilding() ? null : agentId,
        ...common,
      });
      message = 'Bien transféré.';
    } else {
      request = this.assetsService.giveBack(assetId, dialog.row.id, common);
      message = 'Bien restitué.';
    }

    this.busy.set(true);
    this.error.set(null);
    request.subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.busy.set(false);
        this.close();
        this.toast.success(message);
        this.changed.emit();
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.busy.set(false);
      },
    });
  }

  private load(assetId: number) {
    this.summary.set(null);
    this.loading.set(true);
    this.assetsService.assignments(assetId).subscribe({
      next: (summary) => {
        if (this.asset().id !== assetId) return; // un autre bien a été sélectionné entre-temps
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.loading.set(false);
      },
    });
  }
}
