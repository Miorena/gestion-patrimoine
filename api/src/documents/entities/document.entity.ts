import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Asset } from '../../assets/entities/asset.entity';
import { User } from '../../users/entities/user.entity';

export const DOCUMENT_TYPES = [
  'piece',
  'bon_affectation',
  'bon_transfert',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

// Limite fixée par le cahier des charges : 10 Mo par fichier, PDF uniquement
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

@Entity('document')
export class AssetDocument {
  @PrimaryGeneratedColumn('identity', {
    name: 'id_document',
    generatedIdentity: 'ALWAYS',
  })
  id: number;

  @Column({ name: 'nom_fichier', length: 255 })
  fileName: string;

  @Column({ name: 'type_document', length: 20, default: 'piece' })
  type: DocumentType;

  @Column({ name: 'taille' })
  size: number;

  // Contenu du PDF : jamais chargé par défaut (listes rapides), on l'ajoute explicitement à la lecture
  @Column({ name: 'contenu', type: 'bytea', select: false })
  content: Buffer;

  @CreateDateColumn({ name: 'date_depot', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'id_bien' })
  assetId: number;

  @ManyToOne(() => Asset, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_bien' })
  asset: Asset;

  // Mouvement (affectation ou transfert) qui a produit le bon ; vide pour une pièce déposée
  @Column({ name: 'id_affectation', type: 'int', nullable: true })
  assignmentId: number | null;

  @Column({ name: 'depose_par' })
  uploadedById: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'depose_par' })
  uploadedBy: User;
}
