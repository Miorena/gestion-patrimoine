import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { API_URL } from '../../core/http/api-url';
import { CategoryRef, LocationRef, References, StateRef } from './references.models';

@Injectable({ providedIn: 'root' })
export class ReferencesService {
	private readonly http = inject(HttpClient);
	private readonly url = `${API_URL}/references`;

	// Incrémenté après chaque modification : permet aux autres écrans (formulaires des biens)
	// de recharger leurs listes déroulantes mises en cache
	readonly version = signal(0);
	notifyChanged() {
		this.version.update((value) => value + 1);
	}

	list() {
		return this.http.get<References>(this.url);
	}

	createCategory(label: string, family: string) {
		return this.http.post<CategoryRef>(`${this.url}/categories`, { label, family });
	}
	updateCategory(id: number, label: string) {
		return this.http.patch<CategoryRef>(`${this.url}/categories/${id}`, { label });
	}
	removeCategory(id: number) {
		return this.http.delete<void>(`${this.url}/categories/${id}`);
	}

	createState(label: string) {
		return this.http.post<StateRef>(`${this.url}/states`, { label });
	}
	updateState(id: number, label: string) {
		return this.http.patch<StateRef>(`${this.url}/states/${id}`, { label });
	}
	removeState(id: number) {
		return this.http.delete<void>(`${this.url}/states/${id}`);
	}

	createLocation(body: { name: string; type: string; parentId: number | null }) {
		return this.http.post<LocationRef>(`${this.url}/locations`, body);
	}
	updateLocation(id: number, body: { name: string; type: string; parentId: number | null }) {
		return this.http.patch<LocationRef>(`${this.url}/locations/${id}`, body);
	}
	removeLocation(id: number) {
		return this.http.delete<void>(`${this.url}/locations/${id}`);
	}
}
