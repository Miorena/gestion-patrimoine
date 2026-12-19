import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { Category } from '../lookups/entities/category.entity';
import { Location } from '../lookups/entities/location.entity';
import { State } from '../lookups/entities/state.entity';
import { ReferencesController } from './references.controller';
import { ReferencesService } from './references.service';

@Module({
  imports: [TypeOrmModule.forFeature([Category, State, Location, Asset])],
  controllers: [ReferencesController],
  providers: [ReferencesService],
})
export class ReferencesModule {}
