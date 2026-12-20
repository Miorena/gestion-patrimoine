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
import { AssetFamily } from '../lookups/enums/asset-family.enum';
import { Category } from '../lookups/entities/category.entity';
import { Location } from '../lookups/entities/location.entity';
import { State } from '../lookups/entities/state.entity';
import {
  CreateAssetDto,
  EquipmentDto,
  RealEstateDto,
} from './dto/create-asset.dto';
import { AssetSort, ListAssetsQueryDto } from './dto/list-assets-query.dto';
import { ListHistoryQueryDto } from './dto/list-history-query.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';
import { AssetEquipment } from './entities/asset-equipment.entity';
import { getReservedQuantities } from '../common/stock';
import { AssetHistory } from './entities/asset-history.entity';
import { AssetRealEstate } from './entities/asset-real-estate.entity';
import { Asset } from './entities/asset.entity';
import {
  assertDateNotInFuture,
  assertExtensionMatchesFamily,
  assertLocationMatchesFamily,
  assertLotConsistency,
  assertStateMatchesFamily,
  IN_SERVICE_LABEL,
  TRACKED_FIELDS,
} from './asset.rules';

@Injectable()
export class AssetsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Asset)
    private readonly assetsRepository: Repository<Asset>,
    @InjectRepository(AssetHistory)
    private readonly historyRepository: Repository<AssetHistory>,
  ) {}

  // ---------- Lectures ----------
  // Chaque lecture coûte le moins d'allers-retours possible vers la base : la base est distante,
  // donc chaque requête séquentielle ajoute toute la latence réseau au temps de réponse.

  // Mêmes filtres pour la page de résultats, le décompte, le total et l'export
  private applyFilters(
    qb: SelectQueryBuilder<Asset>,
    { search, categoryId, stateId }: ListAssetsQueryDto,
  ) {
    if (search?.trim()) {
      // Échappe les jokers LIKE saisis par l'utilisateur
      const term = `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`;
      qb.andWhere('(asset.designation ILIKE :term OR asset.code ILIKE :term)', {
        term,
      });
    }
    if (categoryId)
      qb.andWhere('asset.categoryId = :categoryId', { categoryId });
    if (stateId) qb.andWhere('asset.stateId = :stateId', { stateId });
    return qb;
  }

  // Liste blanche : la clé de tri venant du client n'entre jamais telle quelle dans le SQL
  private applySort(qb: SelectQueryBuilder<Asset>, sort: AssetSort) {
    switch (sort) {
      case 'oldest':
        return qb.orderBy('asset.id', 'ASC');
      case 'value_desc':
        return qb
          .orderBy('asset.acquisitionValue', 'DESC')
          .addOrderBy('asset.id', 'DESC');
      case 'value_asc':
        return qb
          .orderBy('asset.acquisitionValue', 'ASC')
          .addOrderBy('asset.id', 'DESC');
      case 'name':
        return qb
          .orderBy('asset.designation', 'ASC')
          .addOrderBy('asset.id', 'ASC');
      default:
        return qb.orderBy('asset.id', 'DESC');
    }
  }

  async findAll(query: ListAssetsQueryDto) {
    const { page, limit, sort } = query;

    // offset/limit (et non skip/take) : les jointures sont toutes de type many-to-one, donc les lignes ne sont jamais dupliquées
    // et TypeORM n'a pas besoin de sa requête supplémentaire « sélection des ids d'abord »
    const itemsQuery = this.applySort(
      this.applyFilters(
        this.assetsRepository
          .createQueryBuilder('asset')
          .leftJoinAndSelect('asset.category', 'category')
          .leftJoinAndSelect('asset.state', 'state')
          .leftJoinAndSelect('asset.location', 'location'),
        query,
      ),
      sort,
    )
      .offset((page - 1) * limit)
      .limit(limit);
    const countQuery = this.applyFilters(
      this.assetsRepository.createQueryBuilder('asset'),
      query,
    );
    // Valeur totale des biens qui correspondent aux filtres (affichée en tête de la liste)
    const sumQuery = this.applyFilters(
      this.assetsRepository
        .createQueryBuilder('asset')
        .select('COALESCE(SUM(asset.acquisitionValue), 0)', 'total'),
      query,
    );

    // Les trois requêtes s'exécutent en parallèle : un seul aller-retour d'attente
    const [items, total, sum] = await Promise.all([
      itemsQuery.getMany(),
      countQuery.getCount(),
      sumQuery.getRawOne<{ total: string }>(),
    ]);
    return { items, total, totalValue: Number(sum?.total ?? 0), page, limit };
  }

  // Export CSV de la liste filtrée (séparateur « ; » et BOM : Excel en français l'ouvre correctement)
  async exportCsv(query: ListAssetsQueryDto) {
    const rows = await this.applySort(
      this.applyFilters(
        this.assetsRepository
          .createQueryBuilder('asset')
          .leftJoinAndSelect('asset.category', 'category')
          .leftJoinAndSelect('asset.state', 'state')
          .leftJoinAndSelect('asset.location', 'location'),
        query,
      ),
      query.sort,
    ).getMany();

    const modes: Record<string, string> = {
      achat: 'Achat',
      don_legs: 'Don / legs',
      transfert_inter_service: 'Transfert inter-service',
      fabrication_interne: 'Fabrication interne',
    };
    // Une cellule qui commence par = + - @ serait lue comme une formule par le tableur : on la neutralise
    const cell = (value: unknown) => {
      let text = value === null || value === undefined ? '' : String(value);
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const header = [
      'Code',
      'Désignation',
      'Catégorie',
      'État',
      'Localisation',
      "Date d'acquisition",
      "Valeur d'acquisition (Ar)",
      "Mode d'acquisition",
      'Quantité',
    ];
    const lines = rows.map((a) =>
      [
        a.code,
        a.designation,
        a.category.label,
        a.state.label,
        a.location?.name ?? '',
        a.acquisitionDate,
        a.acquisitionValue,
        modes[a.acquisitionMode] ?? a.acquisitionMode,
        a.quantity,
      ]
        .map(cell)
        .join(';'),
    );
    return (
      '\uFEFF' + [header.map(cell).join(';'), ...lines].join('\r\n') + '\r\n'
    );
  }

  async findOne(id: number) {
    // Une seule requête avec toutes les jointures (findOne + relations la scinderait en deux)
    const asset = await this.assetsRepository
      .createQueryBuilder('asset')
      .leftJoinAndSelect('asset.category', 'category')
      .leftJoinAndSelect('asset.state', 'state')
      .leftJoinAndSelect('asset.location', 'location')
      .leftJoinAndSelect('asset.equipment', 'equipment')
      .leftJoinAndSelect('asset.realEstate', 'realEstate')
      .where('asset.id = :id', { id })
      .getOne();
    if (!asset) throw new NotFoundException(`Asset ${id} not found`);
    return asset;
  }

  async findHistory(id: number) {
    // La vérification d'existence (404) et l'historique sont récupérés en même temps
    const [exists, rows] = await Promise.all([
      this.assetsRepository.existsBy({ id }),
      this.historyRepository.find({
        where: { assetId: id },
        relations: { user: true },
        order: { createdAt: 'DESC', id: 'DESC' },
      }),
    ]);
    if (!exists) throw new NotFoundException(`Asset ${id} not found`);
    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      action: row.action,
      details: row.details,
      userName: row.user.name,
    }));
  }

  // Historique global : tous les événements de tous les biens, avec recherche, filtre, tri et pagination
  async findAllHistory(query: ListHistoryQueryDto, includeUsers = false) {
    if (includeUsers) return this.findAllHistoryWithUsers(query);
    const { page, limit, search, action, sort, order } = query;

    // Liste blanche : la clé de tri venant du client n'entre jamais telle quelle dans le SQL
    const sortColumns = {
      date: 'history.createdAt',
      action: 'history.action',
      asset: 'asset.code',
      user: 'user.name',
    } as const;

    const applyFilters = (qb: SelectQueryBuilder<AssetHistory>) => {
      if (search?.trim()) {
        const term = `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`;
        qb.andWhere(
          '(asset.designation ILIKE :term OR asset.code ILIKE :term OR user.name ILIKE :term OR history.details ILIKE :term)',
          { term },
        );
      }
      if (action) qb.andWhere('history.action = :action', { action });
      return qb;
    };

    const base = () =>
      this.historyRepository
        .createQueryBuilder('history')
        .innerJoinAndSelect('history.asset', 'asset')
        .innerJoinAndSelect('history.user', 'user');

    const itemsQuery = applyFilters(base())
      .orderBy(sortColumns[sort], order)
      .addOrderBy('history.id', order)
      .offset((page - 1) * limit)
      .limit(limit);
    const countQuery = applyFilters(base());

    const [rows, total] = await Promise.all([
      itemsQuery.getMany(),
      countQuery.getCount(),
    ]);
    const items = rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      action: row.action,
      details: row.details,
      userName: row.user.name,
      assetId: row.assetId,
      assetCode: row.asset.code,
      assetDesignation: row.asset.designation,
    }));
    return { items, total, page, limit };
  }

  // Historique global pour un administrateur : événements des biens ET des comptes utilisateurs, réunis par UNION
  private async findAllHistoryWithUsers(query: ListHistoryQueryDto) {
    const { page, limit, search, action, sort, order } = query;

    const events = `
      SELECT 'a-' || h.id_historique AS key, h.date_heure AS created_at, h.action, h.details,
             u.nom AS user_name, h.id_bien AS asset_id, b.code AS asset_code,
             b.designation AS asset_designation, NULL::varchar AS target_name
        FROM historique h
        JOIN bien b ON b.id_bien = h.id_bien
        JOIN utilisateur u ON u.id_utilisateur = h.id_utilisateur
      UNION ALL
      SELECT 'u-' || hu.id_historique, hu.date_heure, hu.action, hu.details,
             a.nom, NULL::integer, NULL::varchar, NULL::varchar, c.nom
        FROM historique_utilisateur hu
        JOIN utilisateur a ON a.id_utilisateur = hu.id_auteur
        JOIN utilisateur c ON c.id_utilisateur = hu.id_utilisateur_cible`;

    // Les valeurs viennent toujours des paramètres ($1, $2…) ; seules des colonnes d'une liste blanche entrent dans le SQL
    const params: unknown[] = [];
    const where: string[] = [];
    if (search?.trim()) {
      params.push(`%${search.trim().replace(/[\\%_]/g, '\\$&')}%`);
      const p = `$${params.length}`;
      where.push(
        `(asset_designation ILIKE ${p} OR asset_code ILIKE ${p} OR user_name ILIKE ${p} OR details ILIKE ${p} OR target_name ILIKE ${p})`,
      );
    }
    if (action) {
      params.push(action);
      where.push(`action = $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const sortColumns = {
      date: 'created_at',
      action: 'action',
      asset: 'COALESCE(asset_code, target_name)',
      user: 'user_name',
    } as const;
    const direction = order === 'ASC' ? 'ASC' : 'DESC';

    const [rows, count] = await Promise.all([
      this.dataSource.query(
        `SELECT * FROM (${events}) ev ${whereSql}
         ORDER BY ${sortColumns[sort]} ${direction}, key ${direction}
         LIMIT ${Number(limit)} OFFSET ${(Number(page) - 1) * Number(limit)}`,
        params,
      ),
      this.dataSource.query(
        `SELECT COUNT(*)::int AS total FROM (${events}) ev ${whereSql}`,
        params,
      ),
    ]);

    const items = (rows as Record<string, unknown>[]).map((row) => ({
      id: row.key,
      createdAt: row.created_at,
      action: row.action,
      details: row.details,
      userName: row.user_name,
      assetId: row.asset_id,
      assetCode: row.asset_code,
      assetDesignation: row.asset_designation,
      targetName: row.target_name,
    }));
    return {
      items,
      total: (count as { total: number }[])[0].total,
      page,
      limit,
    };
  }

  // ---------- Écritures ----------

  async create(dto: CreateAssetDto, userId: number) {
    assertDateNotInFuture(dto.acquisitionDate);

    const id = await this.dataSource.transaction(async (manager) => {
      const category = await this.getCategory(manager, dto.categoryId);
      const state = await this.getState(manager, dto.stateId);
      assertLocationMatchesFamily(category.family, dto.locationId);
      if (dto.locationId)
        await this.assertLocationExists(manager, dto.locationId);
      assertExtensionMatchesFamily(
        category.family,
        dto.equipment,
        dto.realEstate,
        true,
      );
      assertStateMatchesFamily(state, category.family);

      // Les nouveaux biens ne sont pas encore validés et ne peuvent pas démarrer dans un état final
      if (state.isFinal) {
        throw new BadRequestException(
          'A new asset cannot be created in a final state',
        );
      }
      if (state.label === IN_SERVICE_LABEL) {
        throw new BadRequestException(
          'L’enregistrement du bien doit être validé avant de le mettre en service.',
        );
      }

      const managedByLot = dto.managedByLot ?? false;
      const quantity = dto.quantity ?? 1;
      assertLotConsistency(category.family, managedByLot, quantity);

      const asset = await manager.save(
        manager.create(Asset, {
          designation: dto.designation,
          acquisitionDate: dto.acquisitionDate,
          acquisitionValue: dto.acquisitionValue,
          acquisitionMode: dto.acquisitionMode,
          managedByLot,
          quantity,
          notes: dto.notes ?? null,
          categoryId: dto.categoryId,
          stateId: dto.stateId,
          locationId: dto.locationId ?? null,
        }),
      );

      await this.saveExtension(
        manager,
        asset.id,
        category.family,
        dto.equipment,
        dto.realEstate,
      );

      // Le code est généré par le trigger : on le relit pour l'historique
      const { code } = await manager.findOneByOrFail(Asset, { id: asset.id });
      await this.addHistory(
        manager,
        asset.id,
        userId,
        'ASSET_CREATED',
        `Code ${code}`,
      );
      return asset.id;
    });

    return this.findOne(id);
  }

  async update(id: number, dto: UpdateAssetDto, userId: number) {
    if (dto.acquisitionDate) assertDateNotInFuture(dto.acquisitionDate);

    await this.dataSource.transaction(async (manager) => {
      // Verrouille la ligne pour que deux modifications concurrentes ne se chevauchent pas
      const asset = await manager.findOne(Asset, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!asset) throw new NotFoundException(`Asset ${id} not found`);

      const currentState = await this.getState(manager, asset.stateId);
      if (currentState.isFinal) {
        throw new ConflictException(
          'An asset in a final state can no longer be modified',
        );
      }
      const currentCategory = await this.getCategory(manager, asset.categoryId);

      // Catégorie : un changement n'est autorisé qu'à l'intérieur de la même famille
      if (dto.categoryId && dto.categoryId !== asset.categoryId) {
        const newCategory = await this.getCategory(manager, dto.categoryId);
        if (newCategory.family !== currentCategory.family) {
          throw new BadRequestException(
            'The category must belong to the same family as the current one',
          );
        }
      }

      // État : pas d'état final ici (géré par le processus de sortie), RG04 pour « en service »
      if (dto.stateId && dto.stateId !== asset.stateId) {
        const newState = await this.getState(manager, dto.stateId);
        assertStateMatchesFamily(newState, currentCategory.family);
        if (newState.isFinal) {
          throw new BadRequestException(
            'A final state can only be set through the exit process',
          );
        }
        if (
          newState.label === IN_SERVICE_LABEL &&
          !asset.acquisitionValidated
        ) {
          throw new BadRequestException(
            'L’enregistrement du bien doit être validé avant de le mettre en service.',
          );
        }
      }

      // Équipement : la localisation ne peut pas être retirée. Immobilier : elle n'existe pas.
      if (currentCategory.family === AssetFamily.REAL_ESTATE) {
        assertLocationMatchesFamily(currentCategory.family, dto.locationId);
      } else if (dto.locationId !== undefined) {
        assertLocationMatchesFamily(currentCategory.family, dto.locationId);
        if (dto.locationId !== asset.locationId) {
          await this.assertLocationExists(manager, dto.locationId);
        }
      }
      assertExtensionMatchesFamily(
        currentCategory.family,
        dto.equipment,
        dto.realEstate,
        false,
      );

      // Applique les changements et enregistre les champs modifiés
      const changes: Record<string, [unknown, unknown]> = {};
      for (const field of TRACKED_FIELDS) {
        const newValue = dto[field];
        if (newValue !== undefined && newValue !== asset[field]) {
          changes[field] = [asset[field], newValue];
          (asset as any)[field] = newValue;
        }
      }
      assertLotConsistency(
        currentCategory.family,
        asset.managedByLot,
        asset.quantity,
      );
      // Un lot ne peut pas descendre sous les unités affectées ou réservées par une demande de sortie
      const { assigned, pending } = await getReservedQuantities(manager, id);
      if (asset.quantity < assigned + pending) {
        throw new BadRequestException(
          `La quantité ne peut pas être inférieure aux ${assigned + pending} unité(s) déjà affectée(s) ou en demande de sortie.`,
        );
      }

      await manager.save(asset);
      // Enregistré dans l'historique uniquement si les détails équipement / immobilier ont réellement changé
      const extensionChanged = await this.saveExtension(
        manager,
        id,
        currentCategory.family,
        dto.equipment,
        dto.realEstate,
      );
      if (extensionChanged) changes['extension'] = [null, 'updated'];

      if (Object.keys(changes).length > 0) {
        await this.addHistory(
          manager,
          id,
          userId,
          'ASSET_UPDATED',
          JSON.stringify(changes),
        );
      }
    });

    return this.findOne(id);
  }

  async validateAcquisition(id: number, userId: number) {
    await this.dataSource.transaction(async (manager) => {
      const asset = await manager.findOne(Asset, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!asset) throw new NotFoundException(`Asset ${id} not found`);
      if (asset.acquisitionValidated) {
        throw new ConflictException(
          'L’enregistrement de ce bien est déjà validé.',
        );
      }
      asset.acquisitionValidated = true;
      await manager.save(asset);
      await this.addHistory(manager, id, userId, 'ACQUISITION_VALIDATED', null);
    });
    return this.findOne(id);
  }

  // ---------- Utilitaires ----------

  // Insère ou met à jour la ligne d'extension correspondant à la famille.
  // Renvoie true si une ligne existante a été modifiée (l'historique ne consigne ainsi que les vrais changements).
  private async saveExtension(
    manager: EntityManager,
    assetId: number,
    family: AssetFamily,
    equipment?: EquipmentDto,
    realEstate?: RealEstateDto,
  ): Promise<boolean> {
    if (family === AssetFamily.EQUIPMENT) {
      // La ligne équipement existe toujours ; un objet fourni remplace tous ses champs
      const current = await manager.findOneBy(AssetEquipment, { assetId });
      const next = {
        brand: equipment?.brand ?? null,
        model: equipment?.model ?? null,
        serialNumber: equipment?.serialNumber ?? null,
      };
      if (!current) {
        await manager.save(AssetEquipment, { assetId, ...next });
        return false; // création, pas une modification
      }
      if (!equipment) return false;
      const changed =
        current.brand !== next.brand ||
        current.model !== next.model ||
        current.serialNumber !== next.serialNumber;
      if (changed) await manager.save(AssetEquipment, { assetId, ...next });
      return changed;
    }

    if (!realEstate) return false;
    const current = await manager.findOneBy(AssetRealEstate, { assetId });
    const next = {
      address: realEstate.address,
      area: realEstate.area,
      cadastralReference: realEstate.cadastralReference ?? null,
      kind: realEstate.kind,
    };
    if (!current) {
      await manager.save(AssetRealEstate, { assetId, ...next });
      return false;
    }
    const changed =
      current.address !== next.address ||
      Number(current.area) !== Number(next.area) ||
      current.cadastralReference !== next.cadastralReference ||
      current.kind !== next.kind;
    if (changed) await manager.save(AssetRealEstate, { assetId, ...next });
    return changed;
  }

  private addHistory(
    manager: EntityManager,
    assetId: number,
    userId: number,
    action: string,
    details: string | null,
  ) {
    return manager.insert(AssetHistory, { assetId, userId, action, details });
  }

  private async getCategory(manager: EntityManager, id: number) {
    const category = await manager.findOneBy(Category, { id });
    if (!category)
      throw new BadRequestException(`Category ${id} does not exist`);
    return category;
  }

  private async getState(manager: EntityManager, id: number) {
    const state = await manager.findOneBy(State, { id });
    if (!state) throw new BadRequestException(`State ${id} does not exist`);
    return state;
  }

  private async assertLocationExists(manager: EntityManager, id: number) {
    if (!(await manager.existsBy(Location, { id }))) {
      throw new BadRequestException(`Location ${id} does not exist`);
    }
  }
}
