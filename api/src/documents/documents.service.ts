import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import { AssetDocument, MAX_DOCUMENT_BYTES } from './entities/document.entity';

// Fichier reçu de multer (stocké en mémoire)
export interface UploadedPdf {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class DocumentsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(AssetDocument)
    private readonly documents: Repository<AssetDocument>,
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
  ) {}

  // Documents d'un bien, du plus récent au plus ancien (sans le contenu)
  async list(assetId: number) {
    if (!(await this.assets.existsBy({ id: assetId })))
      throw new NotFoundException(`Bien ${assetId} introuvable`);
    const rows = await this.documents.find({
      where: { assetId },
      relations: { uploadedBy: true },
      order: { id: 'DESC' },
    });
    return rows.map((row) => ({
      id: row.id,
      fileName: row.fileName,
      type: row.type,
      size: row.size,
      createdAt: row.createdAt,
      assignmentId: row.assignmentId,
      uploadedByName: row.uploadedBy.name,
    }));
  }

  // Enregistre un ou plusieurs PDF : tout ou rien (si un seul fichier est refusé, aucun n'est enregistré)
  async upload(assetId: number, files: UploadedPdf[], userId: number) {
    if (!files?.length) throw new BadRequestException('Aucun fichier reçu.');
    if (!(await this.assets.existsBy({ id: assetId })))
      throw new NotFoundException(`Bien ${assetId} introuvable`);

    const checked = files.map((file) => this.check(file));

    await this.dataSource.transaction(async (manager) => {
      for (const file of checked) {
        await manager.insert(AssetDocument, {
          fileName: file.name,
          type: 'piece',
          size: file.buffer.length,
          content: file.buffer,
          assetId,
          assignmentId: null,
          uploadedById: userId,
        });
        await manager.insert(AssetHistory, {
          assetId,
          userId,
          action: 'DOCUMENT_ADDED',
          details: `Document ajouté : ${file.name}`,
        });
      }
    });
    return this.list(assetId);
  }

  // Contenu d'un document (pour la visualisation ou le téléchargement)
  async getContent(id: number) {
    const row = await this.documents
      .createQueryBuilder('doc')
      .addSelect('doc.content') // colonne exclue par défaut
      .where('doc.id = :id', { id })
      .getOne();
    if (!row) throw new NotFoundException(`Document ${id} introuvable`);
    return row;
  }

  // Supprime une pièce déposée. Les bons générés ne sont jamais supprimés : ils prouvent les mouvements.
  async remove(id: number, userId: number) {
    const row = await this.documents.findOneBy({ id });
    if (!row) throw new NotFoundException(`Document ${id} introuvable`);
    if (row.type !== 'piece') {
      throw new BadRequestException(
        'Un bon d’affectation ou de transfert ne peut pas être supprimé.',
      );
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(AssetDocument, { id });
      await manager.insert(AssetHistory, {
        assetId: row.assetId,
        userId,
        action: 'DOCUMENT_REMOVED',
        details: `Document supprimé : ${row.fileName}`,
      });
    });
    return this.list(row.assetId);
  }

  // Contrôles côté serveur (ceux de l'interface ne suffisent pas : on ne fait jamais confiance au client)
  private check(file: UploadedPdf) {
    // multer lit le nom en latin1 : on le remet en UTF-8 pour conserver les accents
    const name = Buffer.from(file.originalname, 'latin1')
      .toString('utf8')
      .replace(/[\\/\r\n]/g, '_')
      .slice(0, 255);
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new PayloadTooLargeException(
        `« ${name} » dépasse la taille maximale de 10 Mo.`,
      );
    }
    // Extension, type annoncé ET signature réelle du fichier : un .exe renommé en .pdf est refusé
    const looksLikePdf =
      file.buffer.subarray(0, 5).toString('latin1') === '%PDF-';
    if (
      !name.toLowerCase().endsWith('.pdf') ||
      file.mimetype !== 'application/pdf' ||
      !looksLikePdf
    ) {
      throw new BadRequestException(
        `« ${name} » n’est pas un fichier PDF valide : seuls les PDF sont acceptés.`,
      );
    }
    return { name, buffer: file.buffer };
  }
}
