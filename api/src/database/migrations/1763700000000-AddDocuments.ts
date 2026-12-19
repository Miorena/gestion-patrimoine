import { MigrationInterface, QueryRunner } from 'typeorm';

// Documents rattachés à un bien (PDF uniquement, 10 Mo maximum par fichier).
// Le contenu est stocké dans la base (colonne bytea) : une seule sauvegarde couvre données et fichiers,
// et cela fonctionne à l'identique avec la base locale et avec Neon (aucun dossier ni volume à gérer).
// type_document :
//   - piece            : fichier déposé par un utilisateur (facture, reçu, photo en PDF...)
//   - bon_affectation  : bon généré automatiquement à chaque affectation
//   - bon_transfert    : bon généré automatiquement à chaque transfert
export class AddDocuments1763700000000 implements MigrationInterface {
  name = 'AddDocuments1763700000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE document (
        id_document   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        nom_fichier   VARCHAR(255) NOT NULL,
        type_document VARCHAR(20) NOT NULL DEFAULT 'piece'
                      CHECK (type_document IN ('piece', 'bon_affectation', 'bon_transfert')),
        taille        INTEGER NOT NULL CHECK (taille > 0 AND taille <= 10485760),
        contenu       BYTEA NOT NULL,
        date_depot    TIMESTAMPTZ NOT NULL DEFAULT now(),
        id_bien       INTEGER NOT NULL REFERENCES bien (id_bien) ON DELETE RESTRICT,
        id_affectation INTEGER REFERENCES affectation (id_affectation) ON DELETE RESTRICT,
        depose_par    INTEGER NOT NULL REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT,
        -- un bon est toujours lié au mouvement qui l'a produit
        CHECK (type_document = 'piece' OR id_affectation IS NOT NULL)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX idx_document_bien ON document (id_bien)`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_document_affectation ON document (id_affectation)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS document`);
  }
}
