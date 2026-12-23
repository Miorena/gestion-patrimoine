import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Not, Repository } from 'typeorm';
import { AssetHistory } from '../assets/entities/asset-history.entity';
import { Asset } from '../assets/entities/asset.entity';
import { getReservedQuantities } from '../common/stock';
import { createVoucher, VoucherPlace } from '../documents/voucher';
import { Category } from '../lookups/entities/category.entity';
import { State } from '../lookups/entities/state.entity';
import { Agent } from '../organization/entities/agent.entity';
import { Service } from '../organization/entities/service.entity';
import { AssignDto, GiveBackDto, TransferDto } from './dto/assignment.dto';
import { Assignment } from './entities/assignment.entity';

// Destination choisie : service (avec sa direction) et agent facultatif
interface Destination {
  service: Service;
  agent: Agent | null;
}

@Injectable()
export class AssignmentsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Assignment)
    private readonly assignments: Repository<Assignment>,
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
  ) {}

  // ---------- Lecture ----------

  // Situation d'un bien : quantités (totale / affectée / disponible) + tous les mouvements, du plus récent au plus ancien
  async list(assetId: number) {
    const asset = await this.assets.findOneBy({ id: assetId });
    if (!asset) throw new NotFoundException(`Bien ${assetId} introuvable`);

    const rows = await this.assignments
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.service', 'service')
      .innerJoinAndSelect('service.direction', 'direction')
      .leftJoinAndSelect('assignment.agent', 'agent')
      .where('assignment.assetId = :assetId', { assetId })
      .orderBy('assignment.id', 'DESC') // l'identifiant suit l'ordre réel des mouvements, même le même jour
      .getMany();

    const items = rows.map((row) => ({
      id: row.id,
      type: row.type,
      // « en cours » : encore chez ce service (un retour est un simple événement, jamais en cours)
      active: row.endDate === null && row.type !== 'retour',
      startDate: row.startDate,
      endDate: row.endDate,
      reason: row.reason,
      quantity: row.quantity,
      serviceId: row.serviceId,
      serviceName: row.service.name,
      directionName: row.service.direction.name,
      agentId: row.agentId,
      agentName: row.agent
        ? `${row.agent.firstName} ${row.agent.lastName}`
        : null,
    }));

    const assigned = items
      .filter((item) => item.active)
      .reduce((sum, item) => sum + item.quantity, 0);
    // Les unités d'une demande de sortie en attente sont réservées : elles ne peuvent plus être affectées
    const { pending } = await getReservedQuantities(
      this.assignments.manager,
      assetId,
    );
    return {
      quantity: asset.quantity,
      assigned,
      pending,
      available: Math.max(0, asset.quantity - assigned - pending),
      items,
    };
  }

  // ---------- Écriture ----------

  // Affecte un bien (ou une partie d'un lot) à un service / agent
  async assign(assetId: number, dto: AssignDto, userId: number) {
    await this.dataSource.transaction(async (manager) => {
      const asset = await this.lockAssignableAsset(manager, assetId);
      const destination = await this.resolveDestination(manager, dto);
      await this.assertAgentAllowed(manager, asset, destination);

      // Unités libres = quantité − affectées − réservées par une demande de sortie en attente
      const { assigned, pending } = await getReservedQuantities(
        manager,
        assetId,
      );
      const available = asset.quantity - assigned - pending;
      if (available <= 0) {
        if (pending > 0 && assigned === 0) {
          throw new ConflictException(
            'Une demande de sortie est en attente pour ce bien : il ne peut pas être affecté.',
          );
        }
        throw new ConflictException(
          asset.managedByLot
            ? 'Toutes les unités disponibles de ce lot sont déjà affectées.'
            : 'Ce bien est déjà affecté : utilisez le transfert ou la restitution.',
        );
      }

      // Hors lot, la quantité vaut toujours 1
      const quantity = asset.managedByLot ? (dto.quantity ?? 1) : 1;
      if (quantity > available) {
        throw new BadRequestException(
          `Quantité insuffisante : ${available} unité(s) disponible(s).`,
        );
      }

      const startDate = await this.today(manager);
      const inserted = await manager.insert(Assignment, {
        type: 'affectation',
        startDate,
        endDate: null,
        reason: dto.reason || null,
        quantity,
        assetId,
        serviceId: destination.service.id,
        agentId: destination.agent?.id ?? null,
        recordedById: userId,
      });
      await this.addHistory(
        manager,
        assetId,
        userId,
        'ASSET_ASSIGNED',
        `Affecté à ${this.describe(destination)}${this.lotSuffix(asset, quantity)}${this.reasonSuffix(dto.reason)}`,
      );
      // Bon d'affectation à faire signer, généré dans la même transaction que le mouvement
      await createVoucher(manager, {
        kind: 'bon_affectation',
        assignmentId: inserted.identifiers[0].id as number,
        assetId,
        quantity,
        date: startDate,
        to: this.place(destination),
        reason: dto.reason,
        userId,
      });
    });
    return this.list(assetId);
  }

  // Transfère une affectation en cours vers un autre service / agent
  async transfer(
    assetId: number,
    assignmentId: number,
    dto: TransferDto,
    userId: number,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const asset = await this.lockAssignableAsset(manager, assetId);
      const source = await this.findActive(manager, assetId, assignmentId);
      const destination = await this.resolveDestination(manager, dto);
      await this.assertAgentAllowed(manager, asset, destination);

      const quantity = asset.managedByLot
        ? (dto.quantity ?? source.quantity)
        : source.quantity;
      if (quantity > source.quantity) {
        throw new BadRequestException(
          `Cette affectation ne compte que ${source.quantity} unité(s).`,
        );
      }
      if (
        source.serviceId === destination.service.id &&
        source.agentId === (destination.agent?.id ?? null)
      ) {
        throw new BadRequestException(
          'La destination est identique à l’affectation actuelle.',
        );
      }

      const today = await this.today(manager);
      const from = await this.describeRow(manager, source);
      const fromPlace = await this.placeOfRow(manager, source);
      await this.closeKeepingRemainder(
        manager,
        source,
        quantity,
        today,
        userId,
      );
      const inserted = await manager.insert(Assignment, {
        type: 'transfert',
        startDate: today,
        endDate: null,
        reason: dto.reason || null,
        quantity,
        assetId,
        serviceId: destination.service.id,
        agentId: destination.agent?.id ?? null,
        recordedById: userId,
      });
      await this.addHistory(
        manager,
        assetId,
        userId,
        'ASSET_TRANSFERRED',
        `Transféré de ${from} vers ${this.describe(destination)}${this.lotSuffix(asset, quantity)}${this.reasonSuffix(dto.reason)}`,
      );
      // Bon de transfert à faire signer (cédant, receveur, responsable)
      await createVoucher(manager, {
        kind: 'bon_transfert',
        assignmentId: inserted.identifiers[0].id as number,
        assetId,
        quantity,
        date: today,
        from: fromPlace,
        to: this.place(destination),
        reason: dto.reason,
        userId,
      });
    });
    return this.list(assetId);
  }

  // Restitue une affectation en cours (en entier, ou en partie pour un lot)
  async giveBack(
    assetId: number,
    assignmentId: number,
    dto: GiveBackDto,
    userId: number,
  ) {
    await this.dataSource.transaction(async (manager) => {
      // La restitution reste possible même si le bien n'est plus affectable (ex. état final)
      const asset = await this.lockAsset(manager, assetId);
      const source = await this.findActive(manager, assetId, assignmentId);

      const quantity = asset.managedByLot
        ? (dto.quantity ?? source.quantity)
        : source.quantity;
      if (quantity > source.quantity) {
        throw new BadRequestException(
          `Cette affectation ne compte que ${source.quantity} unité(s).`,
        );
      }

      const today = await this.today(manager);
      const from = await this.describeRow(manager, source);
      await this.closeKeepingRemainder(
        manager,
        source,
        quantity,
        today,
        userId,
      );
      // Trace de la restitution : un événement daté du jour (début = fin)
      await manager.insert(Assignment, {
        type: 'retour',
        startDate: today,
        endDate: today,
        reason: dto.reason || null,
        quantity,
        assetId,
        serviceId: source.serviceId,
        agentId: source.agentId,
        recordedById: userId,
      });
      await this.addHistory(
        manager,
        assetId,
        userId,
        'ASSET_RETURNED',
        `Restitué par ${from}${this.lotSuffix(asset, quantity)}${this.reasonSuffix(dto.reason)}`,
      );
    });
    return this.list(assetId);
  }

  // ---------- Utilitaires ----------

  // Verrouille le bien : deux opérations simultanées sur le même bien passent l'une après l'autre
  private async lockAsset(manager: EntityManager, assetId: number) {
    const asset = await manager.findOne(Asset, {
      where: { id: assetId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!asset) throw new NotFoundException(`Bien ${assetId} introuvable`);
    return asset;
  }

  // Affecter / transférer exige : acquisition validée (RG04) et bien pas dans un état final
  private async lockAssignableAsset(manager: EntityManager, assetId: number) {
    const asset = await this.lockAsset(manager, assetId);
    if (!asset.acquisitionValidated) {
      throw new ConflictException(
        'L’enregistrement du bien doit être validé avant de l’affecter.',
      );
    }
    const state = await manager.findOneBy(State, { id: asset.stateId });
    if (state?.isFinal) {
      throw new ConflictException(
        'Ce bien est dans un état final : il ne peut plus être affecté.',
      );
    }
    return asset;
  }

  private async findActive(
    manager: EntityManager,
    assetId: number,
    assignmentId: number,
  ) {
    const row = await manager.findOne(Assignment, {
      where: {
        id: assignmentId,
        assetId,
        endDate: IsNull(),
        type: Not('retour'),
      },
    });
    if (!row)
      throw new NotFoundException(
        'Affectation en cours introuvable pour ce bien.',
      );
    return row;
  }

  // Un bien immobilier est affecté à un service, jamais à un agent en particulier
  private async assertAgentAllowed(
    manager: EntityManager,
    asset: Asset,
    destination: Destination,
  ) {
    if (!destination.agent) return;
    const category = await manager.findOneByOrFail(Category, {
      id: asset.categoryId,
    });
    if (category.family === 'immobilier') {
      throw new BadRequestException(
        'Un bien immobilier est affecté à un service, pas à un agent.',
      );
    }
  }

  // Le service doit exister et l'agent (facultatif) doit appartenir à ce service
  private async resolveDestination(
    manager: EntityManager,
    dto: AssignDto,
  ): Promise<Destination> {
    const service = await manager.findOne(Service, {
      where: { id: dto.serviceId },
      relations: { direction: true },
    });
    if (!service)
      throw new BadRequestException(
        `Le service ${dto.serviceId} n’existe pas.`,
      );

    let agent: Agent | null = null;
    if (dto.agentId) {
      agent = await manager.findOneBy(Agent, { id: dto.agentId });
      if (!agent)
        throw new BadRequestException(`L’agent ${dto.agentId} n’existe pas.`);
      if (agent.serviceId !== service.id) {
        throw new BadRequestException(
          'Cet agent n’appartient pas au service choisi.',
        );
      }
    }
    return { service, agent };
  }

  // Clôture l'affectation d'origine. Si seule une partie du lot bouge, le reste est recréé tel quel
  // (même service, même agent, même date de début) pour que le reliquat reste affecté.
  private async closeKeepingRemainder(
    manager: EntityManager,
    source: Assignment,
    movedQuantity: number,
    today: string,
    userId: number,
  ) {
    await manager.update(Assignment, { id: source.id }, { endDate: today });
    const remainder = source.quantity - movedQuantity;
    if (remainder > 0) {
      await manager.insert(Assignment, {
        type: source.type,
        startDate: source.startDate,
        endDate: null,
        reason: source.reason,
        quantity: remainder,
        assetId: source.assetId,
        serviceId: source.serviceId,
        agentId: source.agentId,
        recordedById: userId,
      });
    }
  }

  // Date du jour selon la base (la même horloge que CURRENT_DATE du schéma)
  private async today(manager: EntityManager): Promise<string> {
    const [row] = await manager.query('SELECT CURRENT_DATE::text AS today');
    return row.today;
  }

  private describe({ service, agent }: Destination) {
    const agentText = agent
      ? `, agent ${agent.firstName} ${agent.lastName}`
      : '';
    return `${service.name} (${service.direction.name})${agentText}`;
  }

  // Lieu tel qu'imprimé sur un bon
  private place({ service, agent }: Destination): VoucherPlace {
    return {
      service: service.name,
      direction: service.direction.name,
      agent: agent ? `${agent.firstName} ${agent.lastName}` : null,
    };
  }

  private async placeOfRow(
    manager: EntityManager,
    row: Assignment,
  ): Promise<VoucherPlace> {
    const service = await manager.findOneOrFail(Service, {
      where: { id: row.serviceId },
      relations: { direction: true },
    });
    const agent = row.agentId
      ? await manager.findOneBy(Agent, { id: row.agentId })
      : null;
    return this.place({ service, agent });
  }

  private async describeRow(manager: EntityManager, row: Assignment) {
    const service = await manager.findOneOrFail(Service, {
      where: { id: row.serviceId },
      relations: { direction: true },
    });
    const agent = row.agentId
      ? await manager.findOneBy(Agent, { id: row.agentId })
      : null;
    return this.describe({ service, agent });
  }

  private lotSuffix(asset: Asset, quantity: number) {
    return asset.managedByLot
      ? ` ${quantity} unité(s) sur ${asset.quantity}`
      : '';
  }

  private reasonSuffix(reason?: string) {
    return reason ? ` Motif : ${reason}` : '';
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
