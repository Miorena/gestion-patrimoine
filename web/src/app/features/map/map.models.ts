// Position d'un bien (null : pas encore placé sur la carte)
export interface Position {
	latitude: number;
	longitude: number;
	updatedAt: string;
}

// Un bien affiché sur la carte générale
export interface MapAsset {
	assetId: number;
	code: string;
	designation: string;
	stateLabel: string | null;
	kind: 'batiment' | 'terrain' | null;
	address: string | null;
	latitude: number;
	longitude: number;
}

// Un lieu trouvé par la recherche (restaurant, parc, rue, quartier...)
export interface PlaceResult {
	name: string; // libellé complet donné par OpenStreetMap
	latitude: number;
	longitude: number;
}

// Antananarivo : centre de la carte quand rien n'est encore placé
export const DEFAULT_CENTER: [number, number] = [-18.8792, 47.5079];
