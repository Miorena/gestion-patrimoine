import { MigrationInterface, QueryRunner } from 'typeorm';

// 1) La localisation interne (siège, bureau…) n'a pas de sens pour un bien immobilier : la colonne devient facultative.
// 2) Comptes utilisateurs : état actif / désactivé et date de dernière connexion.
export class MockupsEvolutions1764300000000 implements MigrationInterface {
  name = 'MockupsEvolutions1764300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE bien ALTER COLUMN id_localisation DROP NOT NULL`,
    );
    // Les biens immobiliers existants perdent leur localisation interne (la position se règle sur la carte)
    await queryRunner.query(`
      UPDATE bien SET id_localisation = NULL
      WHERE id_categorie IN (SELECT id_categorie FROM categorie WHERE famille = 'immobilier')
    `);

    await queryRunner.query(
      `ALTER TABLE utilisateur ADD COLUMN actif BOOLEAN NOT NULL DEFAULT TRUE`,
    );
    await queryRunner.query(
      `ALTER TABLE utilisateur ADD COLUMN derniere_connexion TIMESTAMPTZ`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE utilisateur DROP COLUMN derniere_connexion`,
    );
    await queryRunner.query(`ALTER TABLE utilisateur DROP COLUMN actif`);
    // Le retour arrière échoue s'il reste des biens sans localisation : à corriger à la main avant
    await queryRunner.query(
      `ALTER TABLE bien ALTER COLUMN id_localisation SET NOT NULL`,
    );
  }
}
