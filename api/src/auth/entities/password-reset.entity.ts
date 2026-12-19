import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Demande de réinitialisation de mot de passe (une ligne par e-mail envoyé)
@Entity('reinitialisation_mdp')
export class PasswordReset {
  @PrimaryGeneratedColumn('identity', {
    name: 'id_reinit',
    generatedIdentity: 'ALWAYS',
  })
  id: number;

  @Column({ name: 'id_utilisateur' })
  userId: number;

  // Empreinte SHA-256 du jeton : la base ne permet pas de retrouver le lien envoyé
  @Column({ name: 'jeton_hash', length: 64 })
  tokenHash: string;

  @Column({ name: 'expire_le', type: 'timestamptz' })
  expiresAt: Date;

  // Renseigné dès que le jeton a servi (ou a été remplacé par une demande plus récente)
  @Column({ name: 'utilise_le', type: 'timestamptz', nullable: true })
  usedAt: Date | null;

  @CreateDateColumn({ name: 'cree_le', type: 'timestamptz' })
  createdAt: Date;
}
