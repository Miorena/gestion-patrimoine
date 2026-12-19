import { EntityManager } from 'typeorm';

// Unités d'un bien qui ne sont pas libres :
// - assigned : actuellement affectées à un service (affectations sans date de fin, hors « retour »)
// - pending  : réservées par une demande de sortie en attente
// Unités libres = quantité du bien − assigned − pending.
export async function getReservedQuantities(
  manager: EntityManager,
  assetId: number,
) {
  const [row] = await manager.query(
    `SELECT
		   COALESCE((SELECT SUM(quantite) FROM affectation
		              WHERE id_bien = $1 AND date_fin IS NULL AND type <> 'retour'), 0)::int AS assigned,
		   COALESCE((SELECT SUM(quantite) FROM sortie
		              WHERE id_bien = $1 AND statut = 'en_attente'), 0)::int AS pending`,
    [assetId],
  );
  return { assigned: row.assigned as number, pending: row.pending as number };
}
