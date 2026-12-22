import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime } from 'rxjs';
import { ROLE } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage } from '../../core/http/http-error';
import { ToastService } from '../../core/toast/toast.service';
import { EXIT_REASONS, EXIT_STATUSES } from '../assets/asset.constants';
import { ExitItem, ExitStatus, ExitStatusFilter } from '../assets/models/exit.model';
import { ExitsService } from './exits.service';

const PAGE_SIZE = 15;

// Décision en cours de confirmation : valider ou refuser une demande précise
interface Decision {
  mode: 'validate' | 'reject' | 'cancel';
  row: ExitItem;
}

@Component({
  selector: 'app-exits-page',
  imports: [ReactiveFormsModule, DatePipe, DecimalPipe],
  templateUrl: './exits-page.html',
})
export class ExitsPage {
  private readonly exitsService = inject(ExitsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly search = new FormControl('', { nonNullable: true });
  // Par défaut, on affiche ce qui attend une décision
  protected readonly status = new FormControl<ExitStatusFilter>('en_attente', {
    nonNullable: true,
  });
  protected readonly rejectComment = new FormControl('', { nonNullable: true });
  protected readonly statuses = EXIT_STATUSES;

  protected readonly items = signal<ExitItem[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly decision = signal<Decision | null>(null);
  private readonly decisionDialog = viewChild<ElementRef<HTMLDialogElement>>('decisionDialog');

  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));

  // Valider ou refuser : Responsable et Administrateur. Annuler : ceux qui peuvent demander.
  protected readonly canDecide = this.auth.hasRole(ROLE.ADMINISTRATOR, ROLE.SUPERVISOR);
  protected readonly canCancel = this.auth.hasRole(ROLE.ADMINISTRATOR, ROLE.MANAGER);

  // Ce qui se passera si la décision en cours est une validation
  protected readonly consequence = computed(() => {
    const d = this.decision();
    if (!d || d.mode !== 'validate') return '';
    const { row } = d;
    return row.quantity === row.assetQuantity
      ? 'Le bien sortira du patrimoine : il passera dans un état final (irréversible).'
      : `La quantité du lot passera de ${row.assetQuantity} à ${row.assetQuantity - row.quantity}.`;
  });

  constructor() {
    this.search.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => this.applyFilters());
    this.status.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.applyFilters());
    this.load();
  }

  protected reasonLabel(value: string) {
    return EXIT_REASONS.find((r) => r.value === value)?.label ?? value;
  }

  protected statusOf(value: ExitStatus) {
    return EXIT_STATUSES.find((s) => s.value === value)!;
  }

  protected goTo(page: number) {
    this.page.set(page);
    this.load();
  }

  protected ask(mode: 'validate' | 'reject' | 'cancel', row: ExitItem) {
    this.error.set(null);
    this.rejectComment.reset('');
    this.decision.set({ mode, row });
    // La fenêtre existe déjà dans la page : on l'ouvre en modal (fond assombri, Échap pour fermer)
    const dialog = this.decisionDialog()?.nativeElement;
    dialog?.showModal();
    if (mode === 'reject') setTimeout(() => dialog?.querySelector<HTMLElement>('input')?.focus());
  }

  protected closeDecision() {
    this.decisionDialog()?.nativeElement.close();
    this.decision.set(null);
  }

  // Un clic sur le fond assombri ferme la fenêtre, sauf pendant l'envoi
  protected onDialogClick(event: MouseEvent) {
    if (event.target === event.currentTarget && !this.busy()) this.closeDecision();
  }

  protected confirm() {
    const d = this.decision();
    if (!d) return;
    if (d.mode === 'cancel') {
      this.run(this.exitsService.cancel(d.row.id), 'Demande annulée.');
      return;
    }
    if (d.mode === 'reject' && !this.rejectComment.value.trim()) {
      this.rejectComment.markAsTouched();
      return;
    }
    const request =
      d.mode === 'validate'
        ? this.exitsService.validate(d.row.id)
        : this.exitsService.reject(d.row.id, this.rejectComment.value.trim());
    this.run(request, d.mode === 'validate' ? 'Sortie validée.' : 'Sortie refusée.');
  }

  private run(request: ReturnType<ExitsService['cancel']>, message: string) {
    this.busy.set(true);
    this.error.set(null);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.closeDecision();
        this.toast.success(message);
        this.load(); // la demande change de statut : la liste est rechargée
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.busy.set(false);
        this.closeDecision();
        this.load();
      },
    });
  }

  private applyFilters() {
    this.page.set(1);
    this.load();
  }

  private load() {
    this.loading.set(true);
    this.exitsService
      .list({
        page: this.page(),
        limit: PAGE_SIZE,
        search: this.search.value.trim(),
        status: this.status.value,
      })
      .subscribe({
        next: (result) => {
          this.items.set(result.items);
          this.total.set(result.total);
          this.loading.set(false);
        },
        error: (error) => {
          this.error.set(errorMessage(error));
          this.loading.set(false);
        },
      });
  }
}
