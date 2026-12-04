import { MigrationInterface, QueryRunner } from 'typeorm';

// Position géographique d'un bien immobilier (terrain, bâtiment, entrepôt) pour l'afficher sur une carte.
// Table à part : un bien sans position n'a simplement pas de ligne, et la table « bien » reste inchangée.
// Coordonnées en degrés décimaux (WGS 84, le système des cartes OpenStreetMap et des GPS).
export class AddAssetPositions1763800000000 implements MigrationInterface {
  name = 'AddAssetPositions1763800000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE position_bien (
        id_bien     INTEGER PRIMARY KEY REFERENCES bien (id_bien) ON DELETE RESTRICT,
        latitude    NUMERIC(9, 6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
        longitude   NUMERIC(9, 6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
        date_modif  TIMESTAMPTZ NOT NULL DEFAULT now(),
        modifie_par INTEGER NOT NULL REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS position_bien`);
  }
}
