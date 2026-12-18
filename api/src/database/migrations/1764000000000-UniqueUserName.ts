import { MigrationInterface, QueryRunner } from 'typeorm';

// Le nom sert aussi d'identifiant de connexion : il doit être unique, sans tenir compte de la casse.
export class UniqueUserName1764000000000 implements MigrationInterface {
  name = 'UniqueUserName1764000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_utilisateur_nom_lower ON utilisateur (LOWER(nom))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS uq_utilisateur_nom_lower`);
  }
}
