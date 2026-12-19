import { MigrationInterface, QueryRunner } from 'typeorm';

// Jetons de réinitialisation de mot de passe.
// Le jeton envoyé par e-mail n'est jamais stocké : on garde seulement son empreinte SHA-256.
// Un jeton est valable 30 minutes et ne sert qu'une fois (utilise_le).
export class AddPasswordResets1763900000000 implements MigrationInterface {
  name = 'AddPasswordResets1763900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE reinitialisation_mdp (
        id_reinit      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        id_utilisateur INTEGER NOT NULL REFERENCES utilisateur (id_utilisateur) ON DELETE CASCADE,
        jeton_hash     CHAR(64) NOT NULL UNIQUE,
        expire_le      TIMESTAMPTZ NOT NULL,
        utilise_le     TIMESTAMPTZ,
        cree_le        TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX idx_reinit_utilisateur ON reinitialisation_mdp (id_utilisateur)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS reinitialisation_mdp`);
  }
}
