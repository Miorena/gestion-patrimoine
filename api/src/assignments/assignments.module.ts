import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import { Agent } from '../organization/entities/agent.entity';
import { Service } from '../organization/entities/service.entity';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { Assignment } from './entities/assignment.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Assignment, Asset, AssetHistory, Service, Agent]),
  ],
  controllers: [AssignmentsController],
  providers: [AssignmentsService],
})
export class AssignmentsModule {}
