import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { AssetFamily } from '../enums/asset-family.enum';

// Table "etat" : état d'un bien
@Entity('etat')
export class State {
  @PrimaryGeneratedColumn('identity', {
    name: 'id_etat',
    generatedIdentity: 'ALWAYS',
  })
  id: number;

  @Column({ name: 'libelle', length: 50, unique: true })
  label: string;

  // Un état final (cédé, réformé, perdu) est irréversible
  @Column({ name: 'est_final', default: false })
  isFinal: boolean;

  // Famille de biens à laquelle l'état est réservé ; null = valable pour les équipements et l'immobilier
  @Column({ name: 'famille', type: 'varchar', length: 12, nullable: true })
  family: AssetFamily | null;
}
