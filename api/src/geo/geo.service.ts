import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import { SetPositionDto } from './dto/position.dto';
import { AssetPosition } from './entities/asset-position.entity';

@Injectable()
export class GeoService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(AssetPosition)
    private readonly positions: Repository<AssetPosition>,
  ) {}

  // Position d'un bien (null si le bien n'a pas encore été placé sur la carte)
  async get(assetId: number) {
    const position = await this.positions.findOneBy({ assetId });
    return position
      ? {
          latitude: position.latitude,
          longitude: position.longitude,
          updatedAt: position.updatedAt,
        }
      : null;
  }

  // Tous les biens placés sur la carte, avec de quoi remplir l'infobulle
  async listForMap() {
    const rows = await this.positions.find({
      relations: { asset: { state: true, realEstate: true } },
    });
    return rows.map((row) => ({
      assetId: row.assetId,
      code: row.asset.code,
      designation: row.asset.designation,
      stateLabel: row.asset.state?.label ?? null,
      kind: row.asset.realEstate?.kind ?? null,
      address: row.asset.realEstate?.address ?? null,
      latitude: row.latitude,
      longitude: row.longitude,
    }));
  }

  // Place (ou déplace) un bien sur la carte
  async set(assetId: number, dto: SetPositionDto, userId: number) {
    await this.dataSource.transaction(async (manager) => {
      const asset = await manager.findOne(Asset, {
        where: { id: assetId },
        relations: { realEstate: true },
      });
      if (!asset) throw new NotFoundException(`Bien ${assetId} introuvable`);
      // Seuls les biens immobiliers (terrain, bâtiment, entrepôt) ont un emplacement fixe à cartographier
      if (!asset.realEstate) {
        throw new BadRequestException(
          'Seuls les biens immobiliers (terrain, bâtiment, entrepôt) peuvent être placés sur la carte.',
        );
      }
      await manager.upsert(
        AssetPosition,
        {
          assetId,
          latitude: dto.latitude,
          longitude: dto.longitude,
          updatedAt: new Date(),
          updatedById: userId,
        },
        ['assetId'],
      );
      await manager.insert(AssetHistory, {
        assetId,
        userId,
        action: 'POSITION_SET',
        details: `Position sur la carte : ${dto.latitude}, ${dto.longitude}`,
      });
    });
    return this.get(assetId);
  }

  // Retire le bien de la carte
  async remove(assetId: number, userId: number) {
    await this.dataSource.transaction(async (manager) => {
      const result = await manager.delete(AssetPosition, { assetId });
      if (!result.affected)
        throw new NotFoundException('Ce bien n’a pas de position enregistrée.');
      await manager.insert(AssetHistory, {
        assetId,
        userId,
        action: 'POSITION_REMOVED',
        details: 'Bien retiré de la carte',
      });
    });
    return null;
  }
}
