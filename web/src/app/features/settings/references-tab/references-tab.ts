import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { LOCATION_TYPE_LABELS, LocationRef, References } from '../references.models';
import { ReferencesService } from '../references.service';

type Section = 'categories' | 'states' | 'locations';

// Fenêtre d'ajout ou de modification ouverte
interface DialogState {
  mode: 'add' | 'edit';
  id: number | null;
}

// Élément en cours de suppression (fenêtre de confirmation)
interface PendingDelete {
  section: Section;
  id: number;
  name: string;
}

// Localisation avec son niveau de profondeur (pour l'affichage en arborescence)
interface LocationRow extends LocationRef {
  depth: number;
  path: string; // chemin complet : « Siège › Bâtiment A » (affiché dans la liste « Situé dans »)
}

// Un site du plan : ses lieux directs et ses bâtiments (avec les pièces qu'ils contiennent)
interface PlanSite {
  loc: LocationRef;
  direct: LocationRef[];
  buildings: { loc: LocationRef; rooms: LocationRef[] }[];
}

// Types de lieux dans lesquels un lieu peut être placé (même règle que l'API)
const PARENT_TYPES: Record<string, string[]> = {
  site: [],
  batiment: ['site'],
  local: ['batiment'],
};

// Type proposé par défaut pour un lieu créé à l'intérieur d'un autre
const NEXT_TYPE: Record<string, string> = {
  site: 'batiment',
  batiment: 'local',
};

const FAMILY_LABELS: Record<string, string> = {
  equipement: 'Équipement',
  immobilier: 'Immobilier',
};

// Textes propres à chaque référentiel
const META = {
  categories: {
    add: 'Ajouter une catégorie',
    addTitle: 'Nouvelle catégorie',
    editTitle: 'Modifier la catégorie',
    empty: 'Aucune catégorie.',
    label: 'Libellé',
  },
  states: {
    add: 'Ajouter un état',
    addTitle: 'Nouvel état',
    editTitle: "Modifier l'état",
    empty: 'Aucun état.',
    label: 'Libellé',
  },
  locations: {
    add: 'Ajouter une localisation',
    addTitle: 'Nouvelle localisation',
    editTitle: 'Modifier la localisation',
    empty: 'Aucune localisation.',
    label: 'Nom',
  },
} as const;

@Component({
  selector: 'app-references-tab',
  imports: [FormsModule],
  templateUrl: './references-tab.html',
})
export class ReferencesTab implements OnInit {
  private readonly api = inject(ReferencesService);
  private readonly toast = inject(ToastService);

  protected readonly meta = META;
  protected readonly typeLabels = LOCATION_TYPE_LABELS;
  protected readonly typeKeys = Object.keys(LOCATION_TYPE_LABELS);

  protected readonly section = signal<Section>('categories');
  protected readonly data = signal<References | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal<PendingDelete | null>(null);

  // Fenêtre d'ajout / modification et ses champs
  protected readonly dialog = signal<DialogState | null>(null);
  protected readonly dialogError = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected fLabel = '';
  protected fFamily = '';
  protected fType = 'site';
  protected fParent: number | null = null;

  // Localisations rangées en arborescence : chaque parent est suivi de ses enfants (déjà triés par le serveur)
  protected readonly locationRows = computed<LocationRow[]>(() => {
    const all = this.data()?.locations ?? [];
    const children = new Map<number | null, LocationRef[]>();
    for (const location of all) {
      const key = location.parentId ?? null;
      children.set(key, [...(children.get(key) ?? []), location]);
    }
    const rows: LocationRow[] = [];
    const walk = (parentId: number | null, depth: number, parentPath: string) => {
      for (const location of children.get(parentId) ?? []) {
        const path = parentPath ? `${parentPath} › ${location.name}` : location.name;
        rows.push({ ...location, depth, path });
        walk(location.id, depth + 1, path);
      }
    };
    walk(null, 0, '');
    return rows;
  });

  // Plan imbriqué : chaque site contient ses bâtiments (avec leurs locaux) et ses lieux directs
  protected readonly plan = computed<PlanSite[]>(() => {
    const all = this.data()?.locations ?? [];
    const childrenOf = (id: number) => all.filter((l) => l.parentId === id);
    // Tous les lieux contenus dans un lieu, à plat (les niveaux plus profonds sont regroupés)
    const descendants = (id: number): LocationRef[] =>
      childrenOf(id).flatMap((child) => [child, ...descendants(child.id)]);
    const isContainer = (l: LocationRef) => l.type === 'site' || l.type === 'batiment';
    return all
      .filter((l) => l.parentId === null)
      .map((site) => {
        const buildings = childrenOf(site.id)
          .filter(isContainer)
          // Tout ce qui est dans un bâtiment est affiché, quel que soit son type : une donnée incohérente
          // (une salle dans un bureau, un bâtiment dans un bâtiment) reste ainsi visible et corrigeable
          .map((b) => ({ loc: b, rooms: descendants(b.id) }));
        const inBuildings = new Set<number>(
          buildings.flatMap((b) => [b.loc.id, ...b.rooms.map((r) => r.id)]),
        );
        return {
          loc: site,
          // Le reste du site (lieux placés directement dans le site, et leurs propres enfants)
          direct: descendants(site.id).filter((l) => !inBuildings.has(l.id)),
          buildings,
        };
      });
  });

  // Parents proposés : toutes les localisations, sauf celle qu'on modifie et ses descendants (pas de boucle)
  protected readonly parentChoices = computed<LocationRow[]>(() => {
    const current = this.dialog();
    const rows = this.locationRows();
    if (!current || current.mode !== 'edit' || current.id === null) return rows;
    const excluded = new Set<number>([current.id]);
    for (const row of rows) {
      if (row.parentId !== null && excluded.has(row.parentId)) excluded.add(row.id);
    }
    return rows.filter((row) => !excluded.has(row.id));
  });

  // Lieux dans lesquels on peut placer un lieu du type choisi (un bureau : les bâtiments seulement...)
  protected parentOptions(): LocationRow[] {
    const allowed = PARENT_TYPES[this.fType] ?? [];
    return this.parentChoices().filter((row) => allowed.includes(row.type));
  }

  protected needsParent() {
    return (PARENT_TYPES[this.fType] ?? []).length > 0;
  }

  // Quand on change de type, le lieu parent n'est gardé que s'il convient encore
  protected onTypeChange() {
    if (!this.needsParent()) {
      this.fParent = null;
    } else if (!this.parentOptions().some((row) => row.id === this.fParent)) {
      this.fParent = null;
    }
  }

  // Chemin complet du lieu parent choisi (« Siège › Bâtiment A1 »), affiché à l'ajout
  protected parentPath() {
    return this.locationRows().find((row) => row.id === this.fParent)?.path ?? '';
  }

  protected readonly count = computed(() => {
    const d = this.data();
    if (!d) return 0;
    return this.section() === 'categories'
      ? d.categories.length
      : this.section() === 'states'
        ? d.states.length
        : d.locations.length;
  });

  ngOnInit() {
    this.load();
  }

  @HostListener('document:keydown.escape')
  protected onEscape() {
    this.dialog.set(null);
    this.pending.set(null);
  }

  protected plural(n: number) {
    return `${n} bien${n > 1 ? 's' : ''}`;
  }

  protected familyLabel(family: string) {
    return FAMILY_LABELS[family] ?? family.charAt(0).toUpperCase() + family.slice(1);
  }

  private load() {
    this.loading.set(true);
    this.api.list().subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected show(section: Section) {
    this.section.set(section);
    this.error.set(null);
    this.dialog.set(null);
  }

  // ----- Fenêtre d'ajout / de modification -----
  // parentId : lieu dans lequel on crée (bouton « + » d'une ligne) ; sinon on part d'un lieu de premier niveau
  protected openAdd(parentId: number | null = null) {
    this.fLabel = '';
    this.fFamily = this.data()?.families[0] ?? '';
    const parent =
      parentId === null ? null : (this.data()?.locations.find((l) => l.id === parentId) ?? null);
    this.fParent = parent ? parent.id : null;
    this.fType = parent ? (NEXT_TYPE[parent.type] ?? 'local') : 'site';
    this.onTypeChange();
    this.openDialog({ mode: 'add', id: null });
  }

  // Ajout depuis le plan : le lieu parent et le type sont déjà connus (« + Local », « + Ajouter un bâtiment »)
  protected openAddIn(parentId: number | null, type: string) {
    this.fLabel = '';
    this.fParent = parentId;
    this.fType = type;
    this.openDialog({ mode: 'add', id: null });
  }

  protected openEdit(id: number) {
    const d = this.data();
    if (!d) return;
    if (this.section() === 'categories') {
      const item = d.categories.find((c) => c.id === id);
      if (!item) return;
      this.fLabel = item.label;
      this.fFamily = item.family;
    } else if (this.section() === 'states') {
      const item = d.states.find((s) => s.id === id);
      if (!item) return;
      this.fLabel = item.label;
    } else {
      const item = d.locations.find((l) => l.id === id);
      if (!item) return;
      this.fLabel = item.name;
      this.fType = item.type;
      this.fParent = item.parentId;
    }
    this.openDialog({ mode: 'edit', id });
  }

  private openDialog(state: DialogState) {
    this.dialogError.set(null);
    this.submitted.set(false);
    this.dialog.set(state);
  }

  protected closeDialog() {
    this.dialog.set(null);
  }

  protected save() {
    const current = this.dialog();
    if (!current) return;
    this.submitted.set(true);
    const label = this.fLabel.trim();
    if (!label) return;
    if (this.section() === 'locations' && this.needsParent() && this.fParent === null) {
      this.dialogError.set(
        'Choisissez où placer ce lieu (un site pour un bâtiment, un bâtiment pour un local).',
      );
      return;
    }

    const id = current.id;
    const adding = current.mode === 'add';
    let action: Observable<unknown>;
    switch (this.section()) {
      case 'categories':
        action = adding
          ? this.api.createCategory(label, this.fFamily)
          : this.api.updateCategory(id as number, label);
        break;
      case 'states':
        action = adding ? this.api.createState(label) : this.api.updateState(id as number, label);
        break;
      default: {
        const body = { name: label, type: this.fType, parentId: this.fParent };
        action = adding
          ? this.api.createLocation(body)
          : this.api.updateLocation(id as number, body);
      }
    }
    this.busy.set(true);
    this.dialogError.set(null);
    action.subscribe({
      next: () => {
        this.busy.set(false);
        this.dialog.set(null);
        this.toast.success(adding ? 'Valeur ajoutée.' : 'Valeur modifiée.');
        this.api.notifyChanged();
        this.load();
      },
      error: (error) => {
        this.busy.set(false);
        this.dialogError.set(errorMessage(error)); // affiché dans la fenêtre : doublon, hiérarchie invalide...
      },
    });
  }

  // ----- Suppression avec confirmation -----
  // Suppression d'un local depuis sa fenêtre de modification : on ferme la fenêtre puis on demande confirmation
  protected deleteFromDialog() {
    const current = this.dialog();
    const location = this.data()?.locations.find((l) => l.id === current?.id);
    if (!current || !location) return;
    this.dialog.set(null);
    this.askDelete('locations', location.id, location.name);
  }

  protected askDelete(section: Section, id: number, name: string) {
    this.pending.set({ section, id, name });
  }

  protected cancelDelete() {
    this.pending.set(null);
  }

  protected confirmDelete() {
    const target = this.pending();
    if (!target) return;
    const action =
      target.section === 'categories'
        ? this.api.removeCategory(target.id)
        : target.section === 'states'
          ? this.api.removeState(target.id)
          : this.api.removeLocation(target.id);
    this.pending.set(null);
    this.busy.set(true);
    this.error.set(null);
    action.subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Valeur supprimée.');
        this.api.notifyChanged();
        this.load();
      },
      error: (error) => {
        this.busy.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
