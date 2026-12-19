import { MigrationInterface, QueryRunner } from 'typeorm';

// Journal des modifications de comptes utilisateurs (création, changement de rôle, nom, e-mail, mot de passe).
// Il est en ajout seul, comme l'historique des biens : un trigger interdit UPDATE et DELETE.
export class AddUserHistory1764200000000 implements MigrationInterface {
  name = 'AddUserHistory1764200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE historique_utilisateur (
        id_historique        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        date_heure           TIMESTAMPTZ NOT NULL DEFAULT now(),
        action               VARCHAR(50) NOT NULL,
        details              TEXT,
        id_utilisateur_cible INTEGER NOT NULL REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT,
        id_auteur            INTEGER NOT NULL REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX idx_hist_utilisateur_cible ON historique_utilisateur (id_utilisateur_cible, date_heure)`,
    );
    // La fonction du trigger existe déjà (créée avec l'historique des biens)
    await queryRunner.query(`
      CREATE TRIGGER trg_historique_utilisateur_ajout_seul
        BEFORE UPDATE OR DELETE ON historique_utilisateur
        FOR EACH ROW EXECUTE FUNCTION fn_historique_ajout_seul()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS historique_utilisateur`);
  }
}
