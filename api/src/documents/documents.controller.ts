import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.interface';
import { AUDIT_ROLES } from '../auth/role-groups';
import { RoleName } from '../users/enums/role-name.enum';
import { DocumentsService } from './documents.service';
import type { UploadedPdf } from './documents.service';
import { MAX_DOCUMENT_BYTES } from './entities/document.entity';

// Documents d'un bien : /api/assets/:assetId/documents
@Controller('assets/:assetId/documents')
export class AssetDocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  // Lecture : administrateur, gestionnaire, responsable et auditeur
  @Roles(...AUDIT_ROLES)
  @Get()
  list(@Param('assetId', ParseIntPipe) assetId: number) {
    return this.documentsService.list(assetId);
  }

  // Téléversement (plusieurs fichiers possibles, champ « files ») : Administrateur et Gestionnaire
  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Post()
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      storage: memoryStorage(),
      // Au-delà de 10 Mo par fichier, multer coupe la réception et l'API répond 413
      limits: { fileSize: MAX_DOCUMENT_BYTES, files: 10 },
    }),
  )
  upload(
    @Param('assetId', ParseIntPipe) assetId: number,
    @UploadedFiles() files: UploadedPdf[],
    @CurrentUser() user: JwtPayload,
  ) {
    return this.documentsService.upload(assetId, files, user.sub);
  }
}

// Un document : /api/documents/:id
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  // Contenu du PDF. Par défaut « inline » (affichage dans la visionneuse), ?download=1 force le téléchargement.
  @Roles(...AUDIT_ROLES)
  @Get(':id/content')
  async content(
    @Param('id', ParseIntPipe) id: number,
    @Query('download') download?: string,
  ) {
    const doc = await this.documentsService.getContent(id);
    const disposition = download ? 'attachment' : 'inline';
    return new StreamableFile(doc.content, {
      type: 'application/pdf',
      disposition: `${disposition}; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      length: doc.content.length,
    });
  }

  // Suppression d'une pièce déposée : Administrateur et Gestionnaire
  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.documentsService.remove(id, user.sub);
  }
}
