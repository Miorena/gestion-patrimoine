export type ExitReason = 'reforme' | 'cession' | 'perte_vol' | 'destruction';
export type ExitStatus = 'en_attente' | 'validee' | 'refusee' | 'annulee';

// Une demande de sortie (avec le bien concerné)
export interface ExitItem {
	id: number;
	assetId: number;
	assetCode: string;
	assetDesignation: string;
	managedByLot: boolean;
	assetQuantity: number; // unités actuellement au patrimoine
	reason: ExitReason;
	quantity: number;
	residualValue: number;
	comment: string | null;
	status: ExitStatus;
	requestDate: string; // YYYY-MM-DD
	decisionDate: string | null;
	decisionComment: string | null;
	requestedByName: string;
	decidedByName: string | null;
}

// Réponse de GET /assets/:id/exits (et des actions)
export interface AssetExitSummary {
	quantity: number; // quantité du bien
	assigned: number; // unités affectées (à restituer avant de sortir)
	pending: number; // unités déjà demandées en sortie
	available: number; // unités qui peuvent encore sortir
	items: ExitItem[];
}

export interface ExitRequestPayload {
	reason: ExitReason;
	quantity?: number;
	residualValue?: number;
	comment?: string;
}

export type ExitStatusFilter = ExitStatus | '';
