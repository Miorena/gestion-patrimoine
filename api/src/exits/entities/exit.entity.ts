import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Asset } from '../../assets/entities/asset.entity';
import { numericTransformer } from '../../common/transformers/numeric.transformer';
import { User } from '../../users/entities/user.entity';

export const EXIT_REASONS = [
  'reforme',
  'cession',
  'perte_vol',
  'destruction',
] as const;
export type ExitReason = (typeof EXIT_REASONS)[number];

export const EXIT_STATUSES = [
  'en_attente',
  'validee',
  'refusee',
  'annulee',
] as const;
export type ExitStatus = (typeof EXIT_STATUSES)[number];

// Une demande de sortie (table « sortie ») : un bien entier, ou une partie d'un lot
@Entity('sortie')
export class Exit {
  @PrimaryGeneratedColumn('identity', {
    name: 'id_sortie',
    generatedIdentity: 'ALWAYS',
  })
  id: number;

  @Column({ name: 'motif_sortie', length: 20 })
  reason: ExitReason;

  // Nombre d'unités qui sortent (toujours 1 hors lot)
  @Column({ name: 'quantite', default: 1 })
  quantity: number;

  // Colonnes DATE : conservées sous forme de chaîne 'YYYY-MM-DD'
  @Column({ name: 'date_demande', type: 'date' })
  requestDate: string;

  @Column({
    name: 'valeur_residuelle',
    type: 'numeric',
    precision: 14,
    scale: 2,
    transformer: numericTransformer,
  })
  residualValue: number;

  @Column({ name: 'commentaire', type: 'text', nullable: true })
  comment: string | null;

  @Column({ name: 'statut', length: 12, default: 'en_attente' })
  status: ExitStatus;

  @Column({ name: 'date_decision', type: 'date', nullable: true })
  decisionDate: string | null;

  @Column({ name: 'commentaire_decision', type: 'text', nullable: true })
  decisionComment: string | null;

  @Column({ name: 'id_bien' })
  assetId: number;
  @ManyToOne(() => Asset, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_bien' })
  asset: Asset;

  @Column({ name: 'demande_par' })
  requestedById: number;
  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'demande_par' })
  requestedBy: User;

  // Utilisateur qui a validé, refusé ou annulé
  @Column({ name: 'decide_par', type: 'int', nullable: true })
  decidedById: number | null;
  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'decide_par' })
  decidedBy: User | null;
}
