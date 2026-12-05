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
}

const FAMILY_LABELS: Record<string, string> = { equipement: 'Équipement', immobilier: 'Immobilier' };

// Textes propres à chaque référentiel
const META = {
	categories: { add: 'Ajouter une catégorie', addTitle: 'Nouvelle catégorie', editTitle: 'Modifier la catégorie', empty: 'Aucune catégorie.', label: 'Libellé' },
	states: { add: 'Ajouter un état', addTitle: 'Nouvel état', editTitle: 'Modifier l\'état', empty: 'Aucun état.', label: 'Libellé' },
	locations: { add: 'Ajouter une localisation', addTitle: 'Nouvelle localisation', editTitle: 'Modifier la localisation', empty: 'Aucune localisation.', label: 'Nom' },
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
		const walk = (parentId: number | null, depth: number) => {
			for (const location of children.get(parentId) ?? []) {
				rows.push({ ...location, depth });
				walk(location.id, depth + 1);
			}
		};
		walk(null, 0);
		return rows;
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

	protected readonly count = computed(() => {
		const d = this.data();
		if (!d) return 0;
		return this.section() === 'categories' ? d.categories.length : this.section() === 'states' ? d.states.length : d.locations.length;
	});

	ngOnInit() {
		this.load();
	}

	@HostListener('document:keydown.escape')
	protected onEscape() {
		this.dialog.set(null);
		this.pending.set(null);
	}

	// Retrait (espaces insécables) pour montrer le niveau dans la liste « Situé dans »
	protected indent(depth: number) {
		return '\u00A0\u00A0'.repeat(depth);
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
	protected openAdd() {
		this.fLabel = '';
		this.fFamily = this.data()?.families[0] ?? '';
		this.fType = 'site';
		this.fParent = null;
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

		const id = current.id;
		const adding = current.mode === 'add';
		let action: Observable<unknown>;
		switch (this.section()) {
			case 'categories':
				action = adding ? this.api.createCategory(label, this.fFamily) : this.api.updateCategory(id as number, label);
				break;
			case 'states':
				action = adding ? this.api.createState(label) : this.api.updateState(id as number, label);
				break;
			default: {
				const body = { name: label, type: this.fType, parentId: this.fParent };
				action = adding ? this.api.createLocation(body) : this.api.updateLocation(id as number, body);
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
