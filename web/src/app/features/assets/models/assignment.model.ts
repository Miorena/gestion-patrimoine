export type AssignmentType = 'affectation' | 'transfert' | 'retour';

// Un mouvement du bien (affectation, transfert ou retour)
export interface AssignmentItem {
	id: number;
	type: AssignmentType;
	active: boolean; // true : le bien (ou la part du lot) est encore chez ce service
	startDate: string; // YYYY-MM-DD
	endDate: string | null;
	reason: string | null;
	quantity: number;
	serviceId: number;
	serviceName: string;
	directionName: string;
	agentId: number | null;
	agentName: string | null;
}

// Réponse de GET /assets/:id/assignments (et des trois actions)
export interface AssignmentSummary {
	quantity: number; // quantité totale du bien
	assigned: number; // unités actuellement affectées
	pending: number; // unités réservées par une demande de sortie en attente
	available: number; // unités encore disponibles (hors affectées et réservées)
	items: AssignmentItem[]; // du plus récent au plus ancien
}

// Corps envoyé pour affecter ou transférer
export interface AssignPayload {
	serviceId: number;
	agentId?: number | null;
	quantity?: number;
	reason?: string;
}

export interface GiveBackPayload {
	quantity?: number;
	reason?: string;
}
