import * as L from 'leaflet';

// Fond de carte OpenStreetMap (gratuit, sans clé). Il faut un accès Internet côté navigateur.
export function createMap(element: HTMLElement, center: [number, number], zoom: number): L.Map {
	const map = L.map(element, { center, zoom });
	L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
		maxZoom: 19,
		attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
	}).addTo(map);
	// Le conteneur peut avoir sa taille définitive après le premier affichage : on force le recalcul
	setTimeout(() => map.invalidateSize(), 0);
	return map;
}

// Repère dessiné en CSS (évite les images par défaut de Leaflet, mal trouvées par les outils de compilation)
export function pin(): L.DivIcon {
	return L.divIcon({ className: 'map-pin', html: '<span></span>', iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -26] });
}

// ----- Position de l'utilisateur -----

export interface UserFix {
	latitude: number;
	longitude: number;
	accuracy: number; // précision en mètres
}

// Demande la position au navigateur (API de géolocalisation du navigateur, utilisée par Leaflet aussi).
// Le navigateur demande l'autorisation à l'utilisateur ; cela ne fonctionne qu'en HTTPS ou sur localhost.
export function getUserPosition(): Promise<UserFix> {
	return new Promise((resolve, reject) => {
		if (!('geolocation' in navigator) || !window.isSecureContext) {
			reject(new Error('La localisation n\'est pas disponible ici (elle exige une connexion HTTPS).'));
			return;
		}
		navigator.geolocation.getCurrentPosition(
			(position) =>
				resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
			(error) => {
				const messages: Record<number, string> = {
					1: 'Localisation refusée : autorisez-la pour ce site dans les réglages de votre navigateur.',
					2: 'Votre position est introuvable pour le moment.',
					3: 'La localisation a pris trop de temps. Réessayez.',
				};
				reject(new Error(messages[error.code] ?? 'Localisation impossible.'));
			},
			{ enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
		);
	});
}

// Dessine « vous êtes ici » (point bleu + cercle de précision), remplace le dessin précédent et cadre la carte dessus
export function showUser(map: L.Map, fix: UserFix, previous?: L.LayerGroup): L.LayerGroup {
	previous?.remove();
	const center: L.LatLngTuple = [fix.latitude, fix.longitude];
	const accuracy = L.circle(center, { radius: fix.accuracy, color: '#2b6cff', weight: 1, fillColor: '#2b6cff', fillOpacity: 0.12 });
	const dot = L.circleMarker(center, { radius: 8, color: '#ffffff', weight: 3, fillColor: '#2b6cff', fillOpacity: 1 });
	dot.bindPopup(`Vous êtes ici (précision d'environ ${Math.round(fix.accuracy)} m)`);
	const layer = L.layerGroup([accuracy, dot]).addTo(map);
	map.fitBounds(accuracy.getBounds(), { maxZoom: 17, padding: [30, 30] });
	return layer;
}

// Bouton « Ma position » ajouté sous les boutons de zoom
export function addLocateControl(map: L.Map, onClick: () => void): { setBusy: (busy: boolean) => void } {
	let button: HTMLAnchorElement | undefined;
	const Locate = L.Control.extend({
		options: { position: 'topleft' },
		onAdd() {
			const bar = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
			button = L.DomUtil.create('a', 'map-locate-btn', bar) as HTMLAnchorElement;
			button.href = '#';
			button.setAttribute('role', 'button');
			button.title = 'Ma position';
			button.setAttribute('aria-label', 'Afficher ma position');
			button.innerHTML =
				'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/></svg>';
			L.DomEvent.disableClickPropagation(bar);
			L.DomEvent.on(button, 'click', (event) => {
				L.DomEvent.preventDefault(event);
				onClick();
			});
			return bar;
		},
	});
	new Locate().addTo(map);
	return { setBusy: (busy) => button?.classList.toggle('busy', busy) };
}
