import { MigrationInterface, QueryRunner } from 'typeorm';

// Un état peut être réservé à une famille de biens : « En stock », « En maintenance » et « Perdu » n'ont pas
// de sens pour un bâtiment ou un terrain. Une famille NULL veut dire « valable pour les deux ».
export class StatesByFamily1764100000000 implements MigrationInterface {
  name = 'StatesByFamily1764100000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE etat
        ADD COLUMN famille VARCHAR(12) CHECK (famille IS NULL OR famille IN ('equipement', 'immobilier'))
    `);
    await queryRunner.query(
      `UPDATE etat SET famille = 'equipement' WHERE libelle IN ('En stock', 'En maintenance', 'Perdu')`,
    );
    await queryRunner.query(`
      INSERT INTO etat (libelle, est_final, famille) VALUES ('Inoccupé', FALSE, 'immobilier')
      ON CONFLICT (libelle) DO NOTHING
    `);

    // Les biens immobiliers déjà enregistrés avec un état réservé aux équipements sont déplacés :
    // « En stock » -> « Inoccupé » ; « En maintenance » -> « En service » si l'acquisition est validée, sinon « Inoccupé »
    await queryRunner.query(`
      UPDATE bien b
         SET id_etat = CASE
               WHEN e.libelle = 'En maintenance' AND b.acquisition_validee
                 THEN (SELECT id_etat FROM etat WHERE libelle = 'En service')
               ELSE (SELECT id_etat FROM etat WHERE libelle = 'Inoccupé')
             END
        FROM categorie c, etat e
       WHERE c.id_categorie = b.id_categorie
         AND c.famille = 'immobilier'
         AND e.id_etat = b.id_etat
         AND e.libelle IN ('En stock', 'En maintenance')
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE bien SET id_etat = (SELECT id_etat FROM etat WHERE libelle = 'En stock')
       WHERE id_etat = (SELECT id_etat FROM etat WHERE libelle = 'Inoccupé')
    `);
    await queryRunner.query(`DELETE FROM etat WHERE libelle = 'Inoccupé'`);
    await queryRunner.query(`ALTER TABLE etat DROP COLUMN famille`);
  }
}
