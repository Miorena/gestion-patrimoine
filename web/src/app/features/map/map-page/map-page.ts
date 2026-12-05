import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { errorMessage } from '../../../core/http/http-error';
import { addLocateControl, createMap, getUserPosition, pin, showUser } from '../leaflet-utils';
import { DEFAULT_CENTER, MapAsset } from '../map.models';
import { MapService } from '../map.service';

const KIND_LABELS: Record<string, string> = { batiment: 'Bâtiment', terrain: 'Terrain' };

// Carte générale : liste des biens placés à gauche, carte à droite
@Component({
	selector: 'app-map-page',
	templateUrl: './map-page.html',
})
export class MapPage {
	private readonly mapService = inject(MapService);
	private readonly mapElement = viewChild.required<ElementRef<HTMLElement>>('map');
	private map?: L.Map;
	private readonly markers = new Map<number, L.Marker>(); // un repère par bien
	private userLayer?: L.LayerGroup; // « vous êtes ici »
	private locateControl?: { setBusy: (busy: boolean) => void };

	protected readonly assets = signal<MapAsset[]>([]);
	protected readonly search = signal('');
	protected readonly selectedId = signal<number | null>(null);
	protected readonly loading = signal(true);
	protected readonly error = signal<string | null>(null);

	// Liste filtrée par la recherche (désignation, code, adresse)
	protected readonly filtered = computed(() => {
		const term = this.search().trim().toLowerCase();
		if (!term) return this.assets();
		return this.assets().filter((asset) =>
			[asset.designation, asset.code, asset.address ?? ''].some((text) => text.toLowerCase().includes(term)),
		);
	});

	constructor() {
		afterNextRender(() => {
			this.map = createMap(this.mapElement().nativeElement, DEFAULT_CENTER, 6);
			this.locateControl = addLocateControl(this.map, () => this.locate());
			this.mapService.assets().subscribe({
				next: (assets) => {
					this.assets.set(assets);
					this.draw(assets);
					this.loading.set(false);
				},
				error: (error) => {
					this.error.set(errorMessage(error));
					this.loading.set(false);
				},
			});
		});
		inject(DestroyRef).onDestroy(() => this.map?.remove());
	}

	// Bouton « Ma position » : affiche l'utilisateur sur la carte
	private async locate() {
		if (!this.map) return;
		this.locateControl?.setBusy(true);
		this.error.set(null);
		try {
			this.userLayer = showUser(this.map, await getUserPosition(), this.userLayer);
		} catch (error) {
			this.error.set(error instanceof Error ? error.message : 'Localisation impossible.');
		} finally {
			this.locateControl?.setBusy(false);
		}
	}

	protected kindLabel(asset: MapAsset) {
		return asset.kind ? KIND_LABELS[asset.kind] : 'Immobilier';
	}

	// Clic dans la liste : la carte se centre sur le bien et ouvre son infobulle
	protected select(asset: MapAsset) {
		this.selectedId.set(asset.assetId);
		const marker = this.markers.get(asset.assetId);
		if (!this.map || !marker) return;
		this.map.flyTo([asset.latitude, asset.longitude], Math.max(this.map.getZoom(), 16), { duration: 0.8 });
		marker.openPopup();
	}

	private draw(assets: MapAsset[]) {
		const map = this.map;
		if (!map) return;
		const points: L.LatLngTuple[] = [];
		for (const asset of assets) {
			const point: L.LatLngTuple = [asset.latitude, asset.longitude];
			points.push(point);
			const marker = L.marker(point, { icon: pin(), title: asset.designation }).addTo(map).bindPopup(this.popup(asset));
			// Un clic sur un repère surligne le bien dans la liste
			marker.on('click', () => this.selectedId.set(asset.assetId));
			this.markers.set(asset.assetId, marker);
		}
		// Cadre la carte sur l'ensemble des biens (un seul bien : zoom rapproché)
		if (points.length === 1) map.setView(points[0], 15);
		else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16 });
	}

	// Contenu de l'infobulle construit avec textContent : aucun texte venant de la base n'est interprété comme du HTML
	private popup(asset: MapAsset): HTMLElement {
		const box = document.createElement('div');
		const title = document.createElement('strong');
		title.textContent = asset.designation;
		box.appendChild(title);
		const lines = [
			asset.code,
			[this.kindLabel(asset), asset.stateLabel].filter(Boolean).join(' · '),
			asset.address ?? '',
			`${asset.latitude}, ${asset.longitude}`,
		];
		for (const text of lines) {
			if (!text) continue;
			const line = document.createElement('div');
			line.textContent = text;
			box.appendChild(line);
		}
		return box;
	}
}
