import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { Asset } from '../../assets/models/asset.model';
import { UserFix, addLocateControl, createMap, getUserPosition, pin, showUser } from '../leaflet-utils';
import { DEFAULT_CENTER, PlaceResult, Position } from '../map.models';
import { MapService } from '../map.service';

@Component({
	selector: 'app-asset-position',
	templateUrl: './asset-position.html',
})
export class AssetPosition {
	private readonly mapService = inject(MapService);
	private readonly toast = inject(ToastService);

	// Piloté par le panneau du bien
	readonly asset = input.required<Asset>();
	readonly canManage = input(false); // Administrateur et Gestionnaire : placer, déplacer, retirer
	readonly changed = output<void>(); // le panneau recharge l'historique

	private readonly mapElement = viewChild.required<ElementRef<HTMLElement>>('map');
	private map?: L.Map;
	private marker?: L.Marker;
	private userLayer?: L.LayerGroup; // « vous êtes ici »
	private locateControl?: { setBusy: (busy: boolean) => void };

	protected readonly saved = signal<Position | null>(null); // position enregistrée
	protected readonly draft = signal<{ latitude: number; longitude: number } | null>(null); // position choisie, pas encore enregistrée
	protected readonly loading = signal(true);
	protected readonly busy = signal(false);
	protected readonly error = signal<string | null>(null);

	// Deux façons de choisir l'emplacement : rechercher un lieu par son nom, ou saisir les coordonnées
	protected readonly mode = signal<'search' | 'coordinates'>('search');
	protected readonly searching = signal(false);
	protected readonly results = signal<PlaceResult[] | null>(null); // null : aucune recherche lancée
	protected readonly query = signal(''); // texte tapé dans le champ de recherche
	protected readonly userFix = signal<UserFix | null>(null); // position de l'utilisateur, une fois localisé

	// « Annuler » sert dès qu'il y a quelque chose à défaire : position modifiée, recherche en cours ou « ma position » affichée
	protected readonly canCancel = computed(() => this.dirty() || this.userFix() !== null || this.results() !== null || this.query() !== '');

	// Enregistrer n'a de sens que si la position choisie diffère de celle enregistrée
	protected readonly dirty = computed(() => {
		const draft = this.draft();
		const saved = this.saved();
		if (!draft) return false;
		return !saved || saved.latitude !== draft.latitude || saved.longitude !== draft.longitude;
	});

	constructor() {
		afterNextRender(() => {
			this.map = createMap(this.mapElement().nativeElement, DEFAULT_CENTER, 6);
			this.locateControl = addLocateControl(this.map, () => this.locate());
			// Un clic sur la carte place le repère (réservé à ceux qui peuvent modifier)
			this.map.on('click', (event: L.LeafletMouseEvent) => {
				this.results.set(null); // un clic sur la carte referme la liste de résultats
				if (this.canManage()) this.setDraft(event.latlng.lat, event.latlng.lng);
			});
			this.load(this.asset().id);
		});
		// Changement de bien : on recharge sa position
		effect(() => {
			const id = this.asset().id;
			untracked(() => {
				if (this.map) this.load(id);
			});
		});
		inject(DestroyRef).onDestroy(() => this.map?.remove());
	}

	private load(assetId: number) {
		this.loading.set(true);
		this.error.set(null);
		this.mapService.position(assetId).subscribe({
			next: (position) => {
				this.saved.set(position);
				this.draft.set(position ? { latitude: position.latitude, longitude: position.longitude } : null);
				this.drawMarker(true);
				this.loading.set(false);
			},
			error: (error) => {
				this.error.set(errorMessage(error));
				this.loading.set(false);
			},
		});
	}

	// Bouton « Ma position » : le navigateur demande l'autorisation, puis la carte se cadre sur l'utilisateur
	protected async locate() {
		if (!this.map) return;
		this.locateControl?.setBusy(true);
		this.error.set(null);
		try {
			const fix = await getUserPosition();
			this.userFix.set(fix);
			this.userLayer = showUser(this.map, fix, this.userLayer);
		} catch (error) {
			this.error.set(error instanceof Error ? error.message : 'Localisation impossible.');
		} finally {
			this.locateControl?.setBusy(false);
		}
	}

	// Place le bien là où se trouve l'utilisateur (par exemple sur place, depuis un téléphone)
	protected placeHere() {
		const fix = this.userFix();
		if (fix) this.setDraft(fix.latitude, fix.longitude);
	}

	// Remet la carte comme à l'ouverture : sur le bien enregistré, ou sur la vue générale s'il n'est pas placé
	private resetView() {
		const saved = this.saved();
		if (saved) this.map?.setView([saved.latitude, saved.longitude], 16);
		else this.map?.setView(DEFAULT_CENTER, 6);
	}

	// Nombre à 6 décimales (la précision enregistrée par la base)
	private round(value: number) {
		return Math.round(value * 1e6) / 1e6;
	}

	private setDraft(latitude: number, longitude: number) {
		this.draft.set({ latitude: this.round(latitude), longitude: this.round(longitude) });
		this.drawMarker(false);
	}

	// Recherche d'un lieu (restaurant, parc, rue, quartier...), lancée par le bouton ou la touche Entrée
	protected async search(query: string) {
		const text = query.trim();
		if (text.length < 3) {
			this.error.set('Saisissez au moins 3 caractères pour rechercher un lieu.');
			return;
		}
		this.searching.set(true);
		this.error.set(null);
		try {
			this.results.set(await this.mapService.searchPlaces(text));
		} catch (error) {
			this.results.set(null);
			this.error.set(error instanceof Error ? error.message : 'Recherche impossible.');
		} finally {
			this.searching.set(false);
		}
	}

	// Choisir un résultat : le repère se place dessus et la carte zoome
	protected pick(place: PlaceResult) {
		this.setDraft(place.latitude, place.longitude);
		this.map?.setView([place.latitude, place.longitude], 17);
		this.results.set(null);
	}

	// Saisie manuelle des coordonnées (par exemple copiées depuis Google Maps)
	protected onCoordinates(latitudeText: string, longitudeText: string) {
		this.results.set(null);
		const latitude = Number(latitudeText.replace(',', '.'));
		const longitude = Number(longitudeText.replace(',', '.'));
		if (latitudeText.trim() === '' || longitudeText.trim() === '' || Number.isNaN(latitude) || Number.isNaN(longitude)) {
			this.error.set('Saisissez deux nombres, par exemple -18.8792 et 47.5079.');
			return;
		}
		if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
			this.error.set('Latitude entre -90 et 90, longitude entre -180 et 180.');
			return;
		}
		this.error.set(null);
		this.setDraft(latitude, longitude);
	}

	// Position choisie, en texte (affichée sous la carte)
	protected readonly draftText = computed(() => {
		const draft = this.draft();
		return draft ? `${draft.latitude}, ${draft.longitude}` : null;
	});

	// Place le repère sur la position choisie ; recentre la carte si demandé
	private drawMarker(recenter: boolean) {
		const draft = this.draft();
		if (!this.map) return;
		this.marker?.remove();
		this.marker = undefined;
		if (!draft) return;
		const latlng: L.LatLngExpression = [draft.latitude, draft.longitude];
		this.marker = L.marker(latlng, { icon: pin() }).addTo(this.map);
		if (recenter) this.map.setView(latlng, 16);
		else this.map.panTo(latlng);
	}

	protected save() {
		const draft = this.draft();
		if (!draft || this.busy()) return;
		this.busy.set(true);
		this.error.set(null);
		this.mapService.setPosition(this.asset().id, draft.latitude, draft.longitude).subscribe({
			next: (position) => {
				this.saved.set(position);
				this.busy.set(false);
				this.toast.success('Position enregistrée.');
				this.changed.emit();
			},
			error: (error) => {
				this.error.set(errorMessage(error));
				this.busy.set(false);
			},
		});
	}

	// Annule tout : recherche, résultats, « ma position » et position choisie. La carte revient à son état d'origine.
	protected cancel() {
		this.results.set(null);
		this.query.set('');
		this.error.set(null);
		this.userLayer?.remove();
		this.userLayer = undefined;
		this.userFix.set(null);
		const saved = this.saved();
		this.draft.set(saved ? { latitude: saved.latitude, longitude: saved.longitude } : null);
		this.drawMarker(false);
		this.resetView();
	}

	protected remove() {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set(null);
		this.mapService.removePosition(this.asset().id).subscribe({
			next: () => {
				this.saved.set(null);
				this.draft.set(null);
				this.drawMarker(false);
				this.resetView();
				this.busy.set(false);
				this.toast.success('Bien retiré de la carte.');
				this.changed.emit();
			},
			error: (error) => {
				this.error.set(errorMessage(error));
				this.busy.set(false);
			},
		});
	}
}
