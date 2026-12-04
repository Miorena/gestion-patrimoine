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
