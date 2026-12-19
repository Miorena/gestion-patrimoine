import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { Asset } from '../../assets/entities/asset.entity';
import { numericTransformer } from '../../common/transformers/numeric.transformer';

// Position d'un bien sur la carte (une ligne au plus par bien)
@Entity('position_bien')
export class AssetPosition {
  @PrimaryColumn({ name: 'id_bien' })
  assetId: number;

  @OneToOne(() => Asset, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_bien' })
  asset: Asset;

  @Column({
    name: 'latitude',
    type: 'numeric',
    precision: 9,
    scale: 6,
    transformer: numericTransformer,
  })
  latitude: number;

  @Column({
    name: 'longitude',
    type: 'numeric',
    precision: 9,
    scale: 6,
    transformer: numericTransformer,
  })
  longitude: number;

  @Column({ name: 'date_modif', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ name: 'modifie_par' })
  updatedById: number;
}
