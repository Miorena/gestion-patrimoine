import { MigrationInterface, QueryRunner } from 'typeorm';

// Refonte de la table « sortie » :
// - un bien peut avoir plusieurs sorties (sortie partielle d'un lot, demande refusée puis refaite) ;
// - chaque sortie porte une quantité, son demandeur, et la décision (validée, refusée ou annulée).
// L'ancienne table n'était utilisée par aucun écran ni aucune route : elle est recréée.
export class ReworkExits1763500000000 implements MigrationInterface {
  name = 'ReworkExits1763500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS sortie`);
    await queryRunner.query(`
      CREATE TABLE sortie (
        id_sortie            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        motif_sortie         VARCHAR(20) NOT NULL
                             CHECK (motif_sortie IN ('reforme', 'cession', 'perte_vol', 'destruction')),
        quantite             INTEGER NOT NULL DEFAULT 1 CHECK (quantite >= 1),
        date_demande         DATE NOT NULL DEFAULT CURRENT_DATE,
        valeur_residuelle    NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (valeur_residuelle >= 0),
        commentaire          TEXT,                        -- remarque du demandeur
        statut               VARCHAR(12) NOT NULL DEFAULT 'en_attente'
                             CHECK (statut IN ('en_attente', 'validee', 'refusee', 'annulee')),
        date_decision        DATE,
        commentaire_decision TEXT,                        -- obligatoire en cas de refus
        id_bien              INTEGER NOT NULL REFERENCES bien (id_bien) ON DELETE RESTRICT,
        demande_par          INTEGER NOT NULL REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT,
        decide_par           INTEGER REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT,
        -- toute décision (validation, refus, annulation) est datée et attribuée
        CHECK (statut = 'en_attente' OR (date_decision IS NOT NULL AND decide_par IS NOT NULL)),
        CHECK (statut <> 'refusee' OR commentaire_decision IS NOT NULL),
        CHECK (date_decision IS NULL OR date_decision >= date_demande)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_sortie_bien ON sortie (id_bien)`);
    await queryRunner.query(
      `CREATE INDEX idx_sortie_statut ON sortie (statut)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Retour à l'ancien modèle (une seule sortie par bien, sans quantité)
    await queryRunner.query(`DROP TABLE IF EXISTS sortie`);
    await queryRunner.query(`
      CREATE TABLE sortie (
        id_sortie         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        motif_sortie      VARCHAR(20) NOT NULL
                          CHECK (motif_sortie IN ('reforme', 'cession', 'perte_vol', 'destruction')),
        date_demande      DATE NOT NULL DEFAULT CURRENT_DATE,
        valeur_residuelle NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (valeur_residuelle >= 0),
        statut            VARCHAR(12) NOT NULL DEFAULT 'en_attente'
                          CHECK (statut IN ('en_attente', 'validee')),
        date_validation   DATE,
        id_bien           INTEGER NOT NULL UNIQUE REFERENCES bien (id_bien) ON DELETE RESTRICT,
        valide_par        INTEGER REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT,
        CHECK (statut <> 'validee' OR (date_validation IS NOT NULL AND valide_par IS NOT NULL))
      )
    `);
  }
}
