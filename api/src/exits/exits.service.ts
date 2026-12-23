import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import { getReservedQuantities } from '../common/stock';
import { Category } from '../lookups/entities/category.entity';
import { State } from '../lookups/entities/state.entity';
import {
  ListExitsQueryDto,
  RejectExitDto,
  RequestExitDto,
} from './dto/exit.dto';
import { Exit, ExitReason } from './entities/exit.entity';

// Libellés (messages et historique) et état final atteint quand le bien sort en entier
const REASON_LABELS: Record<ExitReason, string> = {
  reforme: 'Réforme',
  cession: 'Cession',
  perte_vol: 'Perte / vol',
  destruction: 'Destruction',
};
const FINAL_STATE: Record<ExitReason, string> = {
  reforme: 'Réformé',
  cession: 'Cédé',
  perte_vol: 'Perdu',
  destruction: 'Réformé', // la destruction n'a pas d'état propre : le bien est réformé
};

@Injectable()
export class ExitsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Exit) private readonly exits: Repository<Exit>,
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
  ) {}

  // ---------- Lecture ----------

  // Toutes les demandes, avec recherche, filtre par statut et pagination (page « Sorties »)
  async findAll(query: ListExitsQueryDto) {
    const { page, limit, search, status } = query;

    const applyFilters = (qb: SelectQueryBuilder<Exit>) => {
      if (search?.trim()) {
        const term = `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`;
        qb.andWhere(
          '(asset.designation ILIKE :term OR asset.code ILIKE :term OR requester.name ILIKE :term)',
          { term },
        );
      }
      if (status) qb.andWhere('exit.status = :status', { status });
      return qb;
    };
    const base = () =>
      this.exits
        .createQueryBuilder('exit')
        .innerJoinAndSelect('exit.asset', 'asset')
        .innerJoinAndSelect('exit.requestedBy', 'requester')
        .leftJoinAndSelect('exit.decidedBy', 'decider');

    const [rows, total] = await Promise.all([
      applyFilters(base())
        .orderBy('exit.id', 'DESC') // les plus récentes d'abord
        .offset((page - 1) * limit)
        .limit(limit)
        .getMany(),
      applyFilters(base()).getCount(),
    ]);
    return { items: rows.map((row) => this.toView(row)), total, page, limit };
  }

  // Situation d'un bien : unités libres et demandes de ce bien (onglet « Sortie » de sa fiche)
  async findForAsset(assetId: number) {
    const asset = await this.assets.findOneBy({ id: assetId });
    if (!asset) throw new NotFoundException(`Bien ${assetId} introuvable`);

    const [rows, { assigned, pending }] = await Promise.all([
      this.exits
        .createQueryBuilder('exit')
        .innerJoinAndSelect('exit.asset', 'asset')
        .innerJoinAndSelect('exit.requestedBy', 'requester')
        .leftJoinAndSelect('exit.decidedBy', 'decider')
        .where('exit.assetId = :assetId', { assetId })
        .orderBy('exit.id', 'DESC')
        .getMany(),
      getReservedQuantities(this.dataSource.manager, assetId),
    ]);
    return {
      quantity: asset.quantity,
      assigned,
      pending,
      available: Math.max(0, asset.quantity - assigned - pending),
      items: rows.map((row) => this.toView(row)),
    };
  }

  // ---------- Écriture ----------

  async request(assetId: number, dto: RequestExitDto, userId: number) {
    await this.dataSource.transaction(async (manager) => {
      const asset = await this.lockAsset(manager, assetId);
      if (!asset.acquisitionValidated) {
        throw new ConflictException(
          'L’enregistrement du bien doit être validé avant de demander sa sortie.',
        );
      }
      const state = await manager.findOneBy(State, { id: asset.stateId });
      if (state?.isFinal)
        throw new ConflictException('Ce bien est déjà sorti du patrimoine.');

      // Le motif doit mener à un état qui convient à ce type de bien (pas de « Perte / vol » pour un bâtiment)
      const category = await manager.findOneByOrFail(Category, {
        id: asset.categoryId,
      });
      const targetState = await manager.findOneBy(State, {
        label: FINAL_STATE[dto.reason],
      });
      if (targetState?.family && targetState.family !== category.family) {
        throw new BadRequestException(
          `Le motif « ${REASON_LABELS[dto.reason]} » ne convient pas à ce type de bien.`,
        );
      }

      const { assigned, pending } = await getReservedQuantities(
        manager,
        assetId,
      );
      const available = asset.quantity - assigned - pending;
      // Hors lot, la quantité vaut toujours 1
      const quantity = asset.managedByLot ? (dto.quantity ?? 1) : 1;

      if (quantity > available) {
        throw new ConflictException(
          this.insufficientMessage(asset, assigned, pending, available),
        );
      }

      const [{ today }] = await manager.query(
        'SELECT CURRENT_DATE::text AS today',
      );
      await manager.insert(Exit, {
        reason: dto.reason,
        quantity,
        requestDate: today,
        residualValue: dto.residualValue ?? 0,
        comment: dto.comment || null,
        status: 'en_attente',
        assetId,
        requestedById: userId,
      });
      await this.addHistory(
        manager,
        assetId,
        userId,
        'EXIT_REQUESTED',
        `Demande de sortie : ${REASON_LABELS[dto.reason]}${this.lotSuffix(asset, quantity)}${this.commentSuffix(dto.comment)}`,
      );
    });
    return this.findForAsset(assetId);
  }

  // Valide la demande : le bien passe dans un état final, ou la quantité du lot diminue
  async validate(id: number, userId: number) {
    const assetId = await this.decide(
      id,
      async (manager, exit, asset, today) => {
        // Les unités ont pu être affectées entre la demande et la validation
        const { assigned } = await getReservedQuantities(manager, asset.id);
        if (asset.quantity - assigned < exit.quantity) {
          throw new ConflictException(
            'Des unités concernées sont encore affectées à un service : restituez-les avant de valider cette sortie.',
          );
        }

        let consequence: string;
        if (exit.quantity === asset.quantity) {
          // Toutes les unités restantes sortent : le bien passe dans l'état final correspondant au motif
          const label = FINAL_STATE[exit.reason];
          const finalState = await manager.findOneBy(State, { label });
          if (!finalState)
            throw new ConflictException(
              `L'état « ${label} » est introuvable en base.`,
            );
          await manager.update(
            Asset,
            { id: asset.id },
            { stateId: finalState.id },
          );
          consequence = `le bien passe à l'état « ${label} »`;
        } else {
          // Sortie partielle : le lot garde les unités restantes
          await manager.update(
            Asset,
            { id: asset.id },
            { quantity: asset.quantity - exit.quantity },
          );
          consequence = `quantité du lot ramenée de ${asset.quantity} à ${asset.quantity - exit.quantity}`;
        }

        await manager.update(
          Exit,
          { id },
          { status: 'validee', decisionDate: today, decidedById: userId },
        );
        await this.addHistory(
          manager,
          asset.id,
          userId,
          'EXIT_VALIDATED',
          `Sortie validée : ${REASON_LABELS[exit.reason]}${this.lotSuffix(asset, exit.quantity)} - ${consequence}`,
        );
      },
    );
    return this.findForAsset(assetId);
  }

  async reject(id: number, dto: RejectExitDto, userId: number) {
    const assetId = await this.decide(
      id,
      async (manager, exit, asset, today) => {
        await manager.update(
          Exit,
          { id },
          {
            status: 'refusee',
            decisionDate: today,
            decidedById: userId,
            decisionComment: dto.comment,
          },
        );
        await this.addHistory(
          manager,
          asset.id,
          userId,
          'EXIT_REJECTED',
          `Sortie refusée : ${REASON_LABELS[exit.reason]}${this.lotSuffix(asset, exit.quantity)} - Motif : ${dto.comment}`,
        );
      },
    );
    return this.findForAsset(assetId);
  }

  // Annule une demande en attente : les unités réservées redeviennent libres
  async cancel(id: number, userId: number) {
    const assetId = await this.decide(
      id,
      async (manager, exit, asset, today) => {
        await manager.update(
          Exit,
          { id },
          { status: 'annulee', decisionDate: today, decidedById: userId },
        );
        await this.addHistory(
          manager,
          asset.id,
          userId,
          'EXIT_CANCELLED',
          `Demande de sortie annulée : ${REASON_LABELS[exit.reason]}${this.lotSuffix(asset, exit.quantity)}`,
        );
      },
    );
    return this.findForAsset(assetId);
  }

  // ---------- Utilitaires ----------

  // Squelette commun à valider / refuser / annuler : verrouille le bien, vérifie que la demande est
  // encore en attente, puis exécute l'action. Renvoie l'identifiant du bien.
  private async decide(
    id: number,
    action: (
      manager: EntityManager,
      exit: Exit,
      asset: Asset,
      today: string,
    ) => Promise<void>,
  ): Promise<number> {
    const found = await this.exits.findOneBy({ id });
    if (!found)
      throw new NotFoundException(`Demande de sortie ${id} introuvable`);

    await this.dataSource.transaction(async (manager) => {
      const asset = await this.lockAsset(manager, found.assetId);
      // Relue après le verrou : une autre décision a pu passer entre-temps
      const exit = await manager.findOneByOrFail(Exit, { id });
      if (exit.status !== 'en_attente') {
        throw new ConflictException('Cette demande a déjà été traitée.');
      }
      const [{ today }] = await manager.query(
        'SELECT CURRENT_DATE::text AS today',
      );
      await action(manager, exit, asset, today);
    });
    return found.assetId;
  }

  private async lockAsset(manager: EntityManager, assetId: number) {
    const asset = await manager.findOne(Asset, {
      where: { id: assetId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!asset) throw new NotFoundException(`Bien ${assetId} introuvable`);
    return asset;
  }

  private insufficientMessage(
    asset: Asset,
    assigned: number,
    pending: number,
    available: number,
  ) {
    if (!asset.managedByLot) {
      if (assigned > 0)
        return 'Ce bien est encore affecté : restituez-le avant de demander sa sortie.';
      return 'Une demande de sortie est déjà en attente pour ce bien.';
    }
    const parts: string[] = [];
    if (assigned > 0) parts.push(`${assigned} affectée(s) à restituer d'abord`);
    if (pending > 0) parts.push(`${pending} déjà dans une demande en attente`);
    const detail = parts.length > 0 ? ` (${parts.join(', ')})` : '';
    return `Quantité insuffisante : ${Math.max(0, available)} unité(s) peuvent sortir${detail}.`;
  }

  private toView(row: Exit) {
    return {
      id: row.id,
      assetId: row.assetId,
      assetCode: row.asset.code,
      assetDesignation: row.asset.designation,
      managedByLot: row.asset.managedByLot,
      assetQuantity: row.asset.quantity, // unités actuellement au patrimoine (sert à annoncer l'effet d'une validation)
      reason: row.reason,
      quantity: row.quantity,
      residualValue: row.residualValue,
      comment: row.comment,
      status: row.status,
      requestDate: row.requestDate,
      decisionDate: row.decisionDate,
      decisionComment: row.decisionComment,
      requestedByName: row.requestedBy.name,
      decidedByName: row.decidedBy?.name ?? null,
    };
  }

  private lotSuffix(asset: Asset, quantity: number) {
    return asset.managedByLot
      ? ` - ${quantity} unité(s) sur ${asset.quantity}`
      : '';
  }

  private commentSuffix(comment?: string) {
    return comment ? ` - ${comment}` : '';
  }

  private addHistory(
    manager: EntityManager,
    assetId: number,
    userId: number,
    action: string,
    details: string,
  ) {
    return manager.insert(AssetHistory, { assetId, userId, action, details });
  }
}
