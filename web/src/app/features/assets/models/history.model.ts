export interface HistoryEntry {
  id: number | string; // texte pour les événements de comptes (« u-12 »), pour qu'il n'y ait pas de doublon
  createdAt: string;
  action: string;
  details: string | null;
  userName: string;
}

// Entrée de l'historique global : l'événement + le bien concerné
export interface GlobalHistoryEntry extends HistoryEntry {
  // Nuls pour un événement de compte utilisateur : c'est alors targetName qui est renseigné
  assetId: number | null;
  assetCode: string | null;
  assetDesignation: string | null;
  targetName: string | null;
}

export type HistorySortKey = 'date' | 'action' | 'asset' | 'user';
