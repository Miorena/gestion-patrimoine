import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/http/api-url';
import { AssetExitSummary, ExitItem, ExitRequestPayload, ExitStatusFilter } from '../assets/models/exit.model';
import { Page } from '../../shared/models/page.model';

export interface ExitFilters {
	page: number;
	limit: number;
	search?: string;
	status?: ExitStatusFilter;
}

@Injectable({ providedIn: 'root' })
export class ExitsService {
	private readonly http = inject(HttpClient);

	// Toutes les demandes (page « Sorties »)
	list(filters: ExitFilters) {
		let params = new HttpParams().set('page', filters.page).set('limit', filters.limit);
		if (filters.search) params = params.set('search', filters.search);
		if (filters.status) params = params.set('status', filters.status);
		return this.http.get<Page<ExitItem>>(`${API_URL}/exits`, { params });
	}

	// Demandes d'un bien (onglet « Sortie »)
	forAsset(assetId: number) {
		return this.http.get<AssetExitSummary>(`${API_URL}/assets/${assetId}/exits`);
	}

	request(assetId: number, payload: ExitRequestPayload) {
		return this.http.post<AssetExitSummary>(`${API_URL}/assets/${assetId}/exits`, payload);
	}

	validate(id: number) {
		return this.http.post<AssetExitSummary>(`${API_URL}/exits/${id}/validate`, {});
	}

	reject(id: number, comment: string) {
		return this.http.post<AssetExitSummary>(`${API_URL}/exits/${id}/reject`, { comment });
	}

	cancel(id: number) {
		return this.http.post<AssetExitSummary>(`${API_URL}/exits/${id}/cancel`, {});
	}
}
