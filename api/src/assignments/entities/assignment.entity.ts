import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Asset } from '../../assets/entities/asset.entity';
import { Agent } from '../../organization/entities/agent.entity';
import { Service } from '../../organization/entities/service.entity';

export type AssignmentType = 'affectation' | 'transfert' | 'retour';

// Une ligne = un mouvement du bien (table « affectation »).
// - affectation / transfert : date_fin vide = le bien (ou la part du lot) est encore chez ce service
// - retour : trace de la restitution (date_debut = date_fin = jour du retour)
@Entity('affectation')
export class Assignment {
  @PrimaryGeneratedColumn('identity', {
    name: 'id_affectation',
    generatedIdentity: 'ALWAYS',
  })
  id: number;

  @Column({ name: 'type', length: 12 })
  type: AssignmentType;

  // Colonnes DATE : conservées sous forme de chaîne 'YYYY-MM-DD'
  @Column({ name: 'date_debut', type: 'date' })
  startDate: string;

  @Column({ name: 'date_fin', type: 'date', nullable: true })
  endDate: string | null;

  @Column({ name: 'motif', type: 'text', nullable: true })
  reason: string | null;

  // Nombre d'unités concernées (toujours 1 hors lot)
  @Column({ name: 'quantite', default: 1 })
  quantity: number;

  @Column({ name: 'id_bien' })
  assetId: number;
  @ManyToOne(() => Asset, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_bien' })
  asset: Asset;

  @Column({ name: 'id_service' })
  serviceId: number;
  @ManyToOne(() => Service, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_service' })
  service: Service;

  @Column({ name: 'id_agent', type: 'int', nullable: true })
  agentId: number | null;
  @ManyToOne(() => Agent, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_agent' })
  agent: Agent | null;

  // Utilisateur qui a enregistré le mouvement
  @Column({ name: 'valide_par', type: 'int', nullable: true })
  recordedById: number | null;
}
