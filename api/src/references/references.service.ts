import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { sortByLabel } from '../common/sort';
import { Category } from '../lookups/entities/category.entity';
import { Location } from '../lookups/entities/location.entity';
import { State } from '../lookups/entities/state.entity';
import { AssetFamily } from '../lookups/enums/asset-family.enum';
import {
  CreateCategoryDto,
  CreateLocationDto,
  StateDto,
  UpdateCategoryDto,
  UpdateLocationDto,
} from './dto/references.dto';

// Hiérarchie des localisations : un site est un lieu principal, un bâtiment est dans un site,
// un bureau ou une salle est dans un bâtiment
const PARENT_TYPES: Record<string, string[]> = {
  site: [],
  batiment: ['site'],
  bureau: ['batiment'],
  salle: ['batiment'],
};
const TYPE_LABELS: Record<string, string> = {
  site: 'un site',
  batiment: 'un bâtiment',
  bureau: 'un bureau',
  salle: 'une salle',
};

// États dont dépend le fonctionnement de l'application (mise en service, affectation, sortie...) :
// on ne peut ni les renommer ni les supprimer. Les états créés par l'administrateur sont libres.
const SYSTEM_STATES = [
  'En stock',
  'En service',
  'En maintenance',
  'Inoccupé',
  'Cédé',
  'Réformé',
  'Perdu',
];

const isSystemState = (state: State) =>
  state.isFinal || SYSTEM_STATES.includes(state.label);

// « 1 bien », « 3 biens »
const biens = (count: number) => `${count} bien${count > 1 ? 's' : ''}`;

@Injectable()
export class ReferencesService {
  constructor(
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(State) private readonly states: Repository<State>,
    @InjectRepository(Location)
    private readonly locations: Repository<Location>,
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
  ) {}

  // Nombre de biens par valeur (catégorie, état ou localisation), en une seule requête
  private async usage(column: 'categoryId' | 'stateId' | 'locationId') {
    const rows = await this.assets
      .createQueryBuilder('a')
      .select(`a.${column}`, 'id')
      .addSelect('COUNT(*)', 'n')
      .groupBy(`a.${column}`)
      .getRawMany<{ id: number | string; n: string }>();
    return new Map(rows.map((row) => [Number(row.id), Number(row.n)]));
  }

  // Tous les référentiels d'un coup, triés par ordre alphabétique, avec leur nombre d'utilisations
  async findAll() {
    const [categories, states, locations, byCategory, byState, byLocation] =
      await Promise.all([
        this.categories.find(),
        this.states.find(),
        this.locations.find(),
        this.usage('categoryId'),
        this.usage('stateId'),
        this.usage('locationId'),
      ]);
    const childCount = new Map<number, number>();
    for (const location of locations) {
      if (location.parentId)
        childCount.set(
          location.parentId,
          (childCount.get(location.parentId) ?? 0) + 1,
        );
    }
    return {
      categories: sortByLabel(categories, (c) => c.label).map((c) => ({
        id: c.id,
        label: c.label,
        family: c.family,
        usage: byCategory.get(c.id) ?? 0,
      })),
      states: sortByLabel(states, (s) => s.label).map((s) => ({
        id: s.id,
        label: s.label,
        isFinal: s.isFinal,
        family: s.family,
        locked: isSystemState(s),
        usage: byState.get(s.id) ?? 0,
      })),
      locations: sortByLabel(locations, (l) => l.name).map((l) => ({
        id: l.id,
        name: l.name,
        type: l.type,
        parentId: l.parentId,
        usage: byLocation.get(l.id) ?? 0,
        children: childCount.get(l.id) ?? 0,
      })),
      // Familles proposées à la création d'une catégorie : celles qui existent déjà
      families: sortByLabel(
        [...new Set(categories.map((c) => c.family as string))],
        (f) => f,
      ),
    };
  }

  // Un libellé est déjà pris s'il existe, sans tenir compte de la casse ni des espaces
  private async labelTaken(
    repository: Repository<Category> | Repository<State>,
    label: string,
    exceptId?: number,
  ) {
    const rows = (await (
      repository as Repository<{ id: number; label: string }>
    ).find()) as { id: number; label: string }[];
    const wanted = label.trim().toLowerCase();
    return rows.some(
      (row) => row.id !== exceptId && row.label.trim().toLowerCase() === wanted,
    );
  }

  // Une suppression bloquée par une clé étrangère devient un message clair
  private async deleteOrExplain(
    remove: () => Promise<unknown>,
    message: string,
  ) {
    try {
      await remove();
    } catch (error) {
      // 23503 : clé étrangère ; 23001 : clé étrangère déclarée ON DELETE RESTRICT
      const code = (error as { driverError?: { code?: string } })?.driverError
        ?.code;
      if (
        error instanceof QueryFailedError &&
        (code === '23503' || code === '23001')
      ) {
        throw new ConflictException(message);
      }
      throw error;
    }
  }

  // ----- Catégories -----

  async createCategory(dto: CreateCategoryDto) {
    if (await this.labelTaken(this.categories, dto.label))
      throw new ConflictException('Cette catégorie existe déjà.');
    const families = new Set(
      (await this.categories.find()).map((c) => c.family as string),
    );
    if (!families.has(dto.family))
      throw new BadRequestException('Famille inconnue.');
    const saved = await this.categories.save(
      this.categories.create({
        label: dto.label,
        family: dto.family as AssetFamily,
      }),
    );
    return { id: saved.id, label: saved.label, family: saved.family, usage: 0 };
  }

  async updateCategory(id: number, dto: UpdateCategoryDto) {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw new NotFoundException('Catégorie introuvable.');
    if (await this.labelTaken(this.categories, dto.label, id))
      throw new ConflictException('Cette catégorie existe déjà.');
    await this.categories.update(id, { label: dto.label });
    return { ...category, label: dto.label };
  }

  async removeCategory(id: number) {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw new NotFoundException('Catégorie introuvable.');
    const used = (await this.usage('categoryId')).get(id) ?? 0;
    if (used > 0)
      throw new ConflictException(
        `Cette catégorie est utilisée par ${biens(used)} : elle ne peut pas être supprimée.`,
      );
    await this.deleteOrExplain(
      () => this.categories.delete(id),
      'Cette catégorie est encore utilisée.',
    );
  }

  // ----- États -----

  async createState(dto: StateDto) {
    if (await this.labelTaken(this.states, dto.label))
      throw new ConflictException('Cet état existe déjà.');
    // Un état créé ici n'est jamais final : les états finaux (irréversibles) sont réservés au système
    const saved = await this.states.save(
      this.states.create({ label: dto.label, isFinal: false }),
    );
    return {
      id: saved.id,
      label: saved.label,
      isFinal: false,
      locked: false,
      usage: 0,
    };
  }

  private async editableState(id: number) {
    const state = await this.states.findOneBy({ id });
    if (!state) throw new NotFoundException('État introuvable.');
    if (isSystemState(state)) {
      throw new ConflictException(
        "Cet état est utilisé par le fonctionnement de l'application : il ne peut être ni renommé ni supprimé.",
      );
    }
    return state;
  }

  async updateState(id: number, dto: StateDto) {
    const state = await this.editableState(id);
    if (await this.labelTaken(this.states, dto.label, id))
      throw new ConflictException('Cet état existe déjà.');
    await this.states.update(id, { label: dto.label });
    return { ...state, label: dto.label };
  }

  async removeState(id: number) {
    await this.editableState(id);
    const used = (await this.usage('stateId')).get(id) ?? 0;
    if (used > 0)
      throw new ConflictException(
        `Cet état est utilisé par ${biens(used)} : il ne peut pas être supprimé.`,
      );
    await this.deleteOrExplain(
      () => this.states.delete(id),
      'Cet état est encore utilisé.',
    );
  }

  // ----- Localisations -----

  private async assertParent(
    parentId: number | null | undefined,
    selfId?: number,
  ) {
    if (!parentId) return;
    if (parentId === selfId)
      throw new BadRequestException(
        'Une localisation ne peut pas être son propre parent.',
      );
    let current = await this.locations.findOneBy({ id: parentId });
    if (!current)
      throw new BadRequestException('La localisation parente est introuvable.');
    // Refuse un parent qui est en fait un descendant (boucle dans la hiérarchie)
    while (current && selfId) {
      if (current.id === selfId)
        throw new BadRequestException(
          'Ce déplacement créerait une boucle dans la hiérarchie.',
        );
      current = current.parentId
        ? await this.locations.findOneBy({ id: current.parentId })
        : null;
    }
  }

  // Vérifie le type du lieu par rapport à son parent (et à ses enfants quand on le modifie)
  private async assertHierarchy(
    type: string,
    parentId: number | null,
    selfId?: number,
  ) {
    const allowed = PARENT_TYPES[type] ?? [];
    const subject = TYPE_LABELS[type] ?? type;
    const article = subject.charAt(0).toUpperCase() + subject.slice(1);
    if (parentId === null) {
      if (allowed.length > 0)
        throw new BadRequestException(
          `${article} doit être situé${type === 'salle' ? 'e' : ''} dans ${TYPE_LABELS[allowed[0]]}.`,
        );
    } else {
      const parent = await this.locations.findOneBy({ id: parentId });
      if (!parent)
        throw new BadRequestException(
          'La localisation parente est introuvable.',
        );
      if (!allowed.includes(parent.type)) {
        throw new BadRequestException(
          allowed.length === 0
            ? `${article} est un lieu principal : il ne peut pas être situé dans un autre lieu.`
            : `${article} doit être situé${type === 'salle' ? 'e' : ''} dans ${TYPE_LABELS[allowed[0]]}, et non dans ${TYPE_LABELS[parent.type]}.`,
        );
      }
    }
    if (selfId) {
      const children = await this.locations.findBy({ parentId: selfId });
      const bad = children.find(
        (child) => !(PARENT_TYPES[child.type] ?? []).includes(type),
      );
      if (bad)
        throw new BadRequestException(
          `Ce lieu contient ${TYPE_LABELS[bad.type]} (« ${bad.name} ») : il ne peut pas devenir ${TYPE_LABELS[type]}.`,
        );
    }
  }

  // Deux localisations ne portent pas le même nom sous le même parent
  private async assertNameFree(
    name: string,
    parentId: number | null,
    exceptId?: number,
  ) {
    const siblings = await this.locations.find();
    const wanted = name.trim().toLowerCase();
    const taken = siblings.some(
      (l) =>
        l.id !== exceptId &&
        (l.parentId ?? null) === parentId &&
        l.name.trim().toLowerCase() === wanted,
    );
    if (taken)
      throw new ConflictException(
        'Une localisation de ce nom existe déjà à cet endroit.',
      );
  }

  async createLocation(dto: CreateLocationDto) {
    const parentId = dto.parentId ?? null;
    await this.assertParent(parentId);
    await this.assertHierarchy(dto.type, parentId);
    await this.assertNameFree(dto.name, parentId);
    const saved = await this.locations.save(
      this.locations.create({ name: dto.name, type: dto.type, parentId }),
    );
    return {
      id: saved.id,
      name: saved.name,
      type: saved.type,
      parentId: saved.parentId,
      usage: 0,
      children: 0,
    };
  }

  async updateLocation(id: number, dto: UpdateLocationDto) {
    const location = await this.locations.findOneBy({ id });
    if (!location) throw new NotFoundException('Localisation introuvable.');
    const parentId =
      dto.parentId === undefined ? location.parentId : (dto.parentId ?? null);
    const name = dto.name ?? location.name;
    await this.assertParent(parentId, id);
    // On ne revérifie la hiérarchie que si le type ou l'emplacement change : renommer un lieu
    // déjà incohérent reste possible, le temps de le corriger
    const type = dto.type ?? location.type;
    if (type !== location.type || parentId !== location.parentId) {
      await this.assertHierarchy(type, parentId, id);
    }
    await this.assertNameFree(name, parentId, id);
    await this.locations.update(id, {
      name,
      type: dto.type ?? location.type,
      parentId,
    });
    return { ...location, name, type: dto.type ?? location.type, parentId };
  }

  async removeLocation(id: number) {
    const location = await this.locations.findOneBy({ id });
    if (!location) throw new NotFoundException('Localisation introuvable.');
    const used = (await this.usage('locationId')).get(id) ?? 0;
    if (used > 0)
      throw new ConflictException(
        `Cette localisation est utilisée par ${biens(used)} : elle ne peut pas être supprimée.`,
      );
    if (await this.locations.existsBy({ parentId: id })) {
      throw new ConflictException(
        "Cette localisation contient d'autres localisations : supprimez-les ou déplacez-les d'abord.",
      );
    }
    await this.deleteOrExplain(
      () => this.locations.delete(id),
      'Cette localisation est encore utilisée.',
    );
  }
}
