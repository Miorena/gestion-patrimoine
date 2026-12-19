import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity';

// Journal des modifications de comptes. Ajout seul (un trigger de la base interdit UPDATE et DELETE)
@Entity('historique_utilisateur')
export class UserHistory {
  @PrimaryGeneratedColumn('identity', {
    name: 'id_historique',
    generatedIdentity: 'ALWAYS',
  })
  id: number;

  @CreateDateColumn({ name: 'date_heure', type: 'timestamptz' })
  createdAt: Date;

  @Column({ length: 50 })
  action: string;

  @Column({ type: 'text', nullable: true })
  details: string | null;

  // Compte modifié
  @Column({ name: 'id_utilisateur_cible' })
  userId: number;
  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_utilisateur_cible' })
  user: User;

  // Administrateur qui a fait la modification
  @Column({ name: 'id_auteur' })
  authorId: number;
  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_auteur' })
  author: User;
}
