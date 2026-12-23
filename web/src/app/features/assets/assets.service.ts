import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, effect } from '@angular/core';
import { Observable, shareReplay, tap } from 'rxjs';
import { API_URL } from '../../core/http/api-url';
import { Asset, AssetPayload } from './models/asset.model';
import { AssignmentSummary, AssignPayload, GiveBackPayload } from './models/assignment.model';
import { GlobalHistoryEntry, HistoryEntry, HistorySortKey } from './models/history.model';
import { Lookups } from './models/lookup.model';
import { Page } from '../../shared/models/page.model';

// Page de biens, avec la valeur totale des biens qui correspondent aux filtres
export type AssetPage = Page<Asset> & { totalValue: number };

export type AssetSortKey = 'recent' | 'oldest' | 'value_desc' | 'value_asc' | 'name';
import { ReferencesService } from '../settings/references.service';
import { AuthService } from '../../core/auth/auth.service';

export interface AssetFilters {
  page: number;
  limit: number;
  search?: string;
  categoryId?: number | null;
  stateId?: number | null;
  sort?: AssetSortKey;
}

export interface HistoryFilters {
  page: number;
  limit: number;
  search?: string;
  action?: string;
  sort: HistorySortKey;
  order: 'ASC' | 'DESC';
}

@Injectable({ providedIn: 'root' })
export class AssetsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/assets`;
  private readonly references = inject(ReferencesService);
  private readonly auth = inject(AuthService);

  // Dernières pages de biens reçues, gardées en mémoire (jamais sur disque) pour un affichage immédiat
  private readonly listCache = new Map<string, AssetPage>();
  // Dernières fiches et historiques reçus, pour afficher un bien aussitôt quand on y revient
  private readonly detailCache = new Map<number, Asset>();
  private readonly historyCache = new Map<number, HistoryEntry[]>();

  constructor() {
    effect(() => {
      this.references.version();
      this.resetLookups();
    });
    // À la déconnexion ou au changement de compte, on oublie tout : les droits ne sont pas les mêmes
    effect(() => {
      this.auth.user();
      this.resetLookups();
      this.clearCaches();
    });
  }
  private resetLookups() {
    this.lookups$ = undefined;
  }

  // Les listes de référence (catégories, états, localisations) changent rarement : chargées une fois, puis réutilisées
  private lookups$?: Observable<Lookups>;

  lookups() {
    return (this.lookups$ ??= this.http.get<Lookups>(`${API_URL}/lookups`).pipe(shareReplay(1)));
  }

  // Page déjà reçue pour ces filtres (undefined si jamais chargée)
  cachedList(filters: AssetFilters): AssetPage | undefined {
    return this.listCache.get(this.cacheKey(filters));
  }

  private cacheKey(filters: AssetFilters) {
    return JSON.stringify([
      filters.page,
      filters.limit,
      filters.search ?? '',
      filters.categoryId ?? 0,
      filters.stateId ?? 0,
      filters.sort ?? '',
    ]);
  }

  list(filters: AssetFilters) {
    let params = new HttpParams().set('page', filters.page).set('limit', filters.limit);
    if (filters.search) params = params.set('search', filters.search);
    if (filters.categoryId) params = params.set('categoryId', filters.categoryId);
    if (filters.stateId) params = params.set('stateId', filters.stateId);
    if (filters.sort) params = params.set('sort', filters.sort);
    return this.http
      .get<AssetPage>(this.url, { params })
      .pipe(tap((page) => this.listCache.set(this.cacheKey(filters), page)));
  }

  // Export CSV de la liste filtrée (fichier reçu en blob, puis téléchargé par la page)
  exportCsv(filters: Omit<AssetFilters, 'page' | 'limit'>) {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.categoryId) params = params.set('categoryId', filters.categoryId);
    if (filters.stateId) params = params.set('stateId', filters.stateId);
    if (filters.sort) params = params.set('sort', filters.sort);
    return this.http.get(`${this.url}/export`, { params, responseType: 'blob' });
  }

  cachedAsset(id: number): Asset | undefined {
    return this.detailCache.get(id);
  }

  cachedHistory(id: number): HistoryEntry[] | undefined {
    return this.historyCache.get(id);
  }

  get(id: number) {
    return this.http
      .get<Asset>(`${this.url}/${id}`)
      .pipe(tap((asset) => this.detailCache.set(id, asset)));
  }

  history(id: number) {
    return this.http
      .get<HistoryEntry[]>(`${this.url}/${id}/history`)
      .pipe(tap((entries) => this.historyCache.set(id, entries)));
  }

  private clearCaches() {
    this.listCache.clear();
    this.detailCache.clear();
    this.historyCache.clear();
  }

  // Historique de tous les biens (page « Historique » du menu)
  globalHistory(filters: HistoryFilters) {
    let params = new HttpParams()
      .set('page', filters.page)
      .set('limit', filters.limit)
      .set('sort', filters.sort)
      .set('order', filters.order);
    if (filters.search) params = params.set('search', filters.search);
    if (filters.action) params = params.set('action', filters.action);
    return this.http.get<Page<GlobalHistoryEntry>>(`${this.url}/history`, { params });
  }

  create(payload: AssetPayload) {
    return this.http.post<Asset>(this.url, payload).pipe(tap(() => this.clearCaches()));
  }

  update(id: number, payload: Partial<AssetPayload>) {
    return this.http.patch<Asset>(`${this.url}/${id}`, payload).pipe(tap(() => this.clearCaches()));
  }

  validateAcquisition(id: number) {
    return this.http
      .post<Asset>(`${this.url}/${id}/validate-acquisition`, {})
      .pipe(tap(() => this.clearCaches()));
  }

  // ----- Affectations -----

  assignments(assetId: number) {
    return this.http.get<AssignmentSummary>(`${this.url}/${assetId}/assignments`);
  }

  assign(assetId: number, payload: AssignPayload) {
    return this.http.post<AssignmentSummary>(`${this.url}/${assetId}/assignments`, payload);
  }

  transfer(assetId: number, assignmentId: number, payload: AssignPayload) {
    return this.http.post<AssignmentSummary>(
      `${this.url}/${assetId}/assignments/${assignmentId}/transfer`,
      payload,
    );
  }

  giveBack(assetId: number, assignmentId: number, payload: GiveBackPayload) {
    return this.http.post<AssignmentSummary>(
      `${this.url}/${assetId}/assignments/${assignmentId}/return`,
      payload,
    );
  }
}
