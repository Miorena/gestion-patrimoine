import { MigrationInterface, QueryRunner } from 'typeorm';

// Les types de lieux « bureau » et « salle » sont fusionnés en « local » : trois niveaux seulement
// (site > bâtiment > local). Le nom du lieu suffit à préciser : « Bureau 1 », « Salle de réunion ».
export class MergeRoomTypes1764400000000 implements MigrationInterface {
  name = 'MergeRoomTypes1764400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Supprime la contrainte qui limite les types (quel que soit son nom), puis convertit les lieux existants
    await queryRunner.query(`
      DO $$
      DECLARE c text;
      BEGIN
        FOR c IN
          SELECT conname FROM pg_constraint
          WHERE conrelid = 'localisation'::regclass AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%bureau%'
        LOOP
          EXECUTE format('ALTER TABLE localisation DROP CONSTRAINT %I', c);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(
      `ALTER TABLE localisation DROP CONSTRAINT IF EXISTS localisation_type_check`,
    );
    await queryRunner.query(
      `UPDATE localisation SET type = 'local' WHERE type IN ('bureau', 'salle')`,
    );
    await queryRunner.query(
      `ALTER TABLE localisation ADD CONSTRAINT localisation_type_check CHECK (type IN ('site', 'batiment', 'local'))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Retour arrière avec perte d'information : tous les locaux redeviennent des bureaux
    await queryRunner.query(
      `ALTER TABLE localisation DROP CONSTRAINT IF EXISTS localisation_type_check`,
    );
    await queryRunner.query(
      `UPDATE localisation SET type = 'bureau' WHERE type = 'local'`,
    );
    await queryRunner.query(
      `ALTER TABLE localisation ADD CONSTRAINT localisation_type_check CHECK (type IN ('site', 'batiment', 'bureau', 'salle'))`,
    );
  }
}
