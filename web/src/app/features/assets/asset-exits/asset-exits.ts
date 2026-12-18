import { DatePipe, DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { ExitsService } from '../../exits/exits.service';
import { EXIT_REASONS, EXIT_STATUSES } from '../asset.constants';
import { Asset } from '../models/asset.model';
import { AssetExitSummary, ExitItem, ExitReason, ExitStatus } from '../models/exit.model';

@Component({
  selector: 'app-asset-exits',
  imports: [ReactiveFormsModule, DatePipe, DecimalPipe],
  templateUrl: './asset-exits.html',
})
export class AssetExits {
  private readonly exitsService = inject(ExitsService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  // Piloté par le panneau du bien
  readonly asset = input.required<Asset>();
  readonly canRequest = input(false); // Administrateur et Gestionnaire : demander et annuler

  // Émis après chaque action réussie : le panneau recharge l'historique du bien
  readonly changed = output<void>();

  // « Perte / vol » n'a pas de sens pour un bien immobilier
  protected readonly reasons = computed(() =>
    EXIT_REASONS.filter(
      (r) => r.value !== 'perte_vol' || this.asset().category.family !== 'immobilier',
    ),
  );
  protected readonly summary = signal<AssetExitSummary | null>(null);
  protected readonly requesting = signal(false); // formulaire de demande ouvert
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly isLot = computed(() => this.asset().managedByLot);
  protected readonly alreadyOut = computed(() => this.asset().state.isFinal);
  protected readonly canOpenForm = computed(
    () => this.canRequest() && !this.alreadyOut() && (this.summary()?.available ?? 0) > 0,
  );

  // Pourquoi on ne peut pas demander la sortie (affiché sous le bouton)
  protected readonly hint = computed(() => {
    const s = this.summary();
    if (!this.canRequest() || !s || this.alreadyOut() || s.available > 0) return null;
    if (s.assigned > 0) {
      return this.isLot()
        ? 'Les unités restantes sont affectées : restituez-les avant de demander leur sortie.'
        : 'Ce bien est encore affecté : restituez-le avant de demander sa sortie.';
    }
    return 'Toutes les unités sont déjà dans une demande de sortie en attente.';
  });

  protected readonly form = this.fb.group({
    reason: this.fb.control<ExitReason>('reforme', Validators.required),
    quantity: [1, [Validators.required, Validators.min(1)]],
    residualValue: this.fb.control<number | null>(0, Validators.min(0)),
    comment: [''],
  });

  constructor() {
    // Recharge à chaque changement de bien
    effect(() => {
      const id = this.asset().id;
      untracked(() => {
        this.requesting.set(false);
        this.load(id);
      });
    });
  }

  protected reasonLabel(value: ExitReason) {
    return EXIT_REASONS.find((r) => r.value === value)?.label ?? value;
  }

  protected statusOf(value: ExitStatus) {
    return EXIT_STATUSES.find((s) => s.value === value)!;
  }

  protected open() {
    const available = this.summary()?.available ?? 1;
    this.error.set(null);
    this.form.reset({
      reason: 'reforme',
      quantity: this.isLot() ? available : 1,
      residualValue: 0,
      comment: '',
    });
    this.form.controls.quantity.setValidators([
      Validators.required,
      Validators.min(1),
      Validators.max(available),
    ]);
    this.form.controls.quantity.updateValueAndValidity();
    this.requesting.set(true);
  }

  protected close() {
    this.requesting.set(false);
    this.error.set(null);
  }

  protected submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.run(
      this.exitsService.request(this.asset().id, {
        reason: v.reason,
        ...(this.isLot() ? { quantity: Number(v.quantity) } : {}),
        residualValue: Number(v.residualValue ?? 0),
        comment: v.comment.trim() || undefined,
      }),
      'Demande de sortie enregistrée : elle attend la validation d’un Responsable.',
    );
  }

  protected cancel(row: ExitItem) {
    this.run(this.exitsService.cancel(row.id), 'Demande annulée.');
  }

  private run(request: Observable<AssetExitSummary>, message: string) {
    this.busy.set(true);
    this.error.set(null);
    request.subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.busy.set(false);
        this.requesting.set(false);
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
    this.exitsService.forAsset(assetId).subscribe({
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
