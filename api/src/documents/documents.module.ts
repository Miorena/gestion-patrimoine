import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import {
  AssetDocumentsController,
  DocumentsController,
} from './documents.controller';
import { DocumentsService } from './documents.service';
import { AssetDocument } from './entities/document.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AssetDocument, Asset, AssetHistory])],
  controllers: [AssetDocumentsController, DocumentsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
