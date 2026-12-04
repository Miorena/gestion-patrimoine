import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/http/api-url';
import { MapAsset, PlaceResult, Position } from './map.models';

@Injectable({ providedIn: 'root' })
export class MapService {
	private readonly http = inject(HttpClient);

	// Biens placés sur la carte (page « Carte »)
	assets() {
		return this.http.get<MapAsset[]>(`${API_URL}/map/assets`);
	}

	position(assetId: number) {
		return this.http.get<Position | null>(`${API_URL}/assets/${assetId}/position`);
	}

	setPosition(assetId: number, latitude: number, longitude: number) {
		return this.http.put<Position>(`${API_URL}/assets/${assetId}/position`, { latitude, longitude });
	}

	removePosition(assetId: number) {
		return this.http.delete<null>(`${API_URL}/assets/${assetId}/position`);
	}

	// Recherche d'un lieu par son nom avec Nominatim (le service de recherche d'OpenStreetMap).
	// On utilise fetch et non HttpClient exprès : l'intercepteur d'authentification ajouterait notre jeton de connexion
	// à la requête, et il ne doit jamais être envoyé à un site extérieur.
	// Règles d'usage de Nominatim : une recherche à la fois, déclenchée par l'utilisateur (pas à chaque frappe).
	// La recherche porte sur le monde entier.
	async searchPlaces(query: string): Promise<PlaceResult[]> {
		const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '6', 'accept-language': 'fr' });
		const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
		if (!response.ok) throw new Error('Le service de recherche de lieux ne répond pas. Réessayez dans un instant.');
		const rows = (await response.json()) as { display_name: string; lat: string; lon: string }[];
		return rows.map((row) => ({ name: row.display_name, latitude: Number(row.lat), longitude: Number(row.lon) }));
	}
}
