import { AUDIT_ROLES } from '../../../core/auth/role-groups';
import { DecimalPipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, merge } from 'rxjs';
import { AssetSortKey, AssetsService } from '../assets.service';
import { AuthService } from '../../../core/auth/auth.service';
import { errorMessage } from '../../../core/http/http-error';
import { Asset } from '../models/asset.model';
import { Lookups } from '../models/lookup.model';
import { ROLE } from '../../../core/auth/auth.models';
import { stateClass } from '../utils/state-style';
import { ToastService } from '../../../core/toast/toast.service';
import { AssetPanel, PanelMode } from '../asset-panel/asset-panel';

// Hauteur d'une ligne de la liste (56 px) et espace entre deux lignes (2 px) : voir .asset-item dans styles.css
const ROW_HEIGHT = 56;
const ROW_GAP = 2;
const MIN_ROWS = 3;

@Component({
  selector: 'app-asset-list',
  imports: [ReactiveFormsModule, DecimalPipe, AssetPanel],
  templateUrl: './asset-list.html',
})
export class AssetList {
  private readonly assetsService = inject(AssetsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  private readonly destroyRef = inject(DestroyRef);
  private readonly listScroll = viewChild<ElementRef<HTMLElement>>('listScroll');
  private sized = false; // la taille de page n'est connue qu'après la première mesure de la liste

  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly categoryId = new FormControl<number | null>(null);
  protected readonly stateId = new FormControl<number | null>(null);
  protected readonly sort = new FormControl<AssetSortKey>('recent', {
    nonNullable: true,
  });
  protected readonly sortOptions: { value: AssetSortKey; label: string }[] = [
    { value: 'recent', label: "Plus récents d'abord" },
    { value: 'oldest', label: "Plus anciens d'abord" },
    { value: 'value_desc', label: 'Valeur décroissante' },
    { value: 'value_asc', label: 'Valeur croissante' },
    { value: 'name', label: 'Désignation (A → Z)' },
  ];
  protected readonly totalValue = signal(0);
  protected readonly exporting = signal(false);

  protected readonly lookups = signal<Lookups | null>(null);
  protected readonly assets = signal<Asset[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10); // nombre de lignes qui tiennent dans la fenêtre
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  // Ce que montre le panneau de droite : le bien sélectionné (lecture / modification) ou un formulaire vide
  protected readonly selectedId = signal<number | null>(null);
  protected readonly mode = signal<PanelMode>('view');

  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );
  protected readonly canExport = this.auth.hasRole(...AUDIT_ROLES); // l'export CSV est réservé comme l'historique
  protected readonly canCreate = this.auth.hasRole(ROLE.ADMINISTRATOR, ROLE.MANAGER);
  protected readonly stateClass = stateClass;

  constructor() {
    this.assetsService.lookups().subscribe({
      next: (lookups) => this.lookups.set(lookups),
      error: (error) => this.error.set(errorMessage(error)),
    });

    // La saisie dans la recherche recharge après une courte pause ; les deux listes rechargent aussitôt
    this.search.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => this.applyFilters());
    merge(this.categoryId.valueChanges, this.stateId.valueChanges, this.sort.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.applyFilters());

    // Le premier chargement attend la mesure de la liste, pour demander juste ce qui tient à l'écran
    afterNextRender(() => this.watchListHeight());
  }

  protected select(id: number) {
    if (this.mode() !== 'view') {
      this.toast.info('Terminez ou annulez la saisie en cours avant de changer de bien.');
      return;
    }
    this.selectedId.set(id);
  }

  protected startCreate() {
    this.selectedId.set(null);
    this.mode.set('create');
  }

  protected cancel() {
    // Annuler une création réaffiche la première ligne de la liste
    if (this.mode() === 'create') this.selectedId.set(this.assets()[0]?.id ?? null);
    this.mode.set('view');
  }

  protected onSaved(asset: Asset) {
    const created = this.mode() === 'create';
    this.mode.set('view');
    this.selectedId.set(asset.id);
    if (created) this.page.set(1); // le nouveau bien est tout en haut de la liste
    this.load();
  }

  protected applyFilters() {
    this.page.set(1);
    this.load();
  }

  // Télécharge la liste filtrée et triée en CSV
  protected exportCsv() {
    this.exporting.set(true);
    this.assetsService.exportCsv(this.currentFilters()).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'biens.csv';
        link.click();
        URL.revokeObjectURL(url);
        this.exporting.set(false);
      },
      error: (error) => {
        this.toast.error(errorMessage(error));
        this.exporting.set(false);
      },
    });
  }

  private currentFilters() {
    return {
      search: this.search.value.trim(),
      categoryId: this.categoryId.value,
      stateId: this.stateId.value,
      sort: this.sort.value,
    };
  }

  protected goTo(page: number) {
    this.page.set(page);
    this.load();
  }

  // Adapte le nombre de lignes par page à la hauteur de la fenêtre : la liste ne défile jamais
  private watchListHeight() {
    const element = this.listScroll()?.nativeElement;
    if (!element) {
      this.load();
      return;
    }
    const observer = new ResizeObserver(() => this.fitPageSize(element));
    observer.observe(element);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  private fitPageSize(element: HTMLElement) {
    const style = getComputedStyle(element);
    const inner =
      element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const rows = Math.max(MIN_ROWS, Math.floor((inner + ROW_GAP) / (ROW_HEIGHT + ROW_GAP)));

    if (!this.sized) {
      this.sized = true;
      this.pageSize.set(rows);
      this.load();
      return;
    }
    if (rows === this.pageSize()) return;

    // On garde le même premier bien à l'écran quand la fenêtre est redimensionnée
    const firstIndex = (this.page() - 1) * this.pageSize();
    this.pageSize.set(rows);
    this.page.set(Math.floor(firstIndex / rows) + 1);
    this.load();
  }

  private load() {
    const filters = {
      page: this.page(),
      limit: this.pageSize(),
      ...this.currentFilters(),
    };

    // Données déjà vues : on les affiche tout de suite, puis on les rafraîchit en arrière-plan
    const cached = this.assetsService.cachedList(filters);
    if (cached) {
      this.assets.set(cached.items);
      this.total.set(cached.total);
      this.totalValue.set(cached.totalValue);
      this.error.set(null);
      this.loading.set(false);
      if (this.selectedId() === null && this.mode() === 'view' && cached.items.length > 0) {
        this.selectedId.set(cached.items[0].id);
      }
    } else {
      this.loading.set(true);
    }

    this.assetsService.list(filters).subscribe({
      next: (result) => {
        this.assets.set(result.items);
        this.total.set(result.total);
        this.totalValue.set(result.totalValue);
        this.error.set(null);
        this.loading.set(false);
        // À l'arrivée, la première ligne est affichée dans le panneau
        if (this.selectedId() === null && this.mode() === 'view' && result.items.length > 0) {
          this.selectedId.set(result.items[0].id);
        }
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.loading.set(false);
      },
    });
  }
}
