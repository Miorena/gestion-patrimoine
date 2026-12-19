import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import { AssetPosition } from './entities/asset-position.entity';
import { AssetPositionController, MapController } from './geo.controller';
import { GeoService } from './geo.service';

@Module({
  imports: [TypeOrmModule.forFeature([AssetPosition, Asset, AssetHistory])],
  controllers: [AssetPositionController, MapController],
  providers: [GeoService],
})
export class GeoModule {}
