import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import { State } from '../lookups/entities/state.entity';
import { Exit } from './entities/exit.entity';
import { AssetExitsController, ExitsController } from './exits.controller';
import { ExitsService } from './exits.service';

@Module({
  imports: [TypeOrmModule.forFeature([Exit, Asset, AssetHistory, State])],
  controllers: [AssetExitsController, ExitsController],
  providers: [ExitsService],
})
export class ExitsModule {}
