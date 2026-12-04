export type DocumentType = 'piece' | 'bon_affectation' | 'bon_transfert';

// Un document rattaché à un bien (sans son contenu)
export interface DocumentItem {
	id: number;
	fileName: string;
	type: DocumentType;
	size: number; // octets
	createdAt: string; // ISO
	assignmentId: number | null; // mouvement qui a produit le bon (bons seulement)
	uploadedByName: string;
}

// Règles du cahier des charges : PDF uniquement, 10 Mo maximum par fichier
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
	piece: 'Pièce',
	bon_affectation: "Bon d'affectation",
	bon_transfert: 'Bon de transfert',
};
