import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { LOCATION_TYPE_LABELS, References } from '../references.models';
import { ReferencesService } from '../references.service';

type Section = 'categories' | 'states' | 'locations';

// Élément en cours de suppression (fenêtre de confirmation)
interface PendingDelete {
	section: Section;
	id: number;
	name: string;
}

@Component({
	selector: 'app-references-tab',
	imports: [FormsModule],
	templateUrl: './references-tab.html',
})
export class ReferencesTab implements OnInit {
	private readonly api = inject(ReferencesService);
	private readonly toast = inject(ToastService);

	protected readonly typeLabels = LOCATION_TYPE_LABELS;
	protected readonly typeKeys = Object.keys(LOCATION_TYPE_LABELS);

	protected readonly section = signal<Section>('categories');
	protected readonly data = signal<References | null>(null);
	protected readonly loading = signal(false);
	protected readonly busy = signal(false);
	protected readonly error = signal<string | null>(null);
	protected readonly pending = signal<PendingDelete | null>(null);

	// Formulaire d'ajout (une seule ligne, adaptée à la section affichée)
	protected newLabel = '';
	protected newFamily = '';
	protected newType = 'site';
	protected newParent: number | null = null;

	// Ligne en cours de modification
	protected readonly editingId = signal<number | null>(null);
	protected editLabel = '';
	protected editType = 'site';
	protected editParent: number | null = null;

	// Nom du parent affiché dans la liste des localisations
	protected readonly locationNames = computed(
		() => new Map((this.data()?.locations ?? []).map((location) => [location.id, location.name])),
	);

	ngOnInit() {
		this.load();
	}

	private load() {
		this.loading.set(true);
		this.api.list().subscribe({
			next: (data) => {
				this.data.set(data);
				if (!this.newFamily) this.newFamily = data.families[0] ?? '';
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
		this.cancelEdit();
		this.newLabel = '';
	}

	// Exécute une modification, puis recharge les listes (déjà triées par le serveur)
	private run(action: Observable<unknown>, success: string, done?: () => void) {
		this.busy.set(true);
		this.error.set(null);
		action.subscribe({
			next: () => {
				this.busy.set(false);
				this.toast.success(success);
				this.api.notifyChanged();
				done?.();
				this.load();
			},
			error: (error) => {
				this.busy.set(false);
				this.error.set(errorMessage(error));
			},
		});
	}

	// ----- Ajout -----
	protected add() {
		const label = this.newLabel.trim();
		if (!label) return;
		const reset = () => (this.newLabel = '');
		switch (this.section()) {
			case 'categories':
				return this.run(this.api.createCategory(label, this.newFamily), 'Catégorie ajoutée.', reset);
			case 'states':
				return this.run(this.api.createState(label), 'État ajouté.', reset);
			case 'locations':
				return this.run(
					this.api.createLocation({ name: label, type: this.newType, parentId: this.newParent }),
					'Localisation ajoutée.',
					reset,
				);
		}
	}

	// ----- Modification -----
	protected startEdit(id: number, label: string, type = 'site', parentId: number | null = null) {
		this.editingId.set(id);
		this.editLabel = label;
		this.editType = type;
		this.editParent = parentId;
		this.error.set(null);
	}

	protected cancelEdit() {
		this.editingId.set(null);
	}

	protected saveEdit() {
		const id = this.editingId();
		const label = this.editLabel.trim();
		if (id === null || !label) return;
		const done = () => this.cancelEdit();
		switch (this.section()) {
			case 'categories':
				return this.run(this.api.updateCategory(id, label), 'Catégorie modifiée.', done);
			case 'states':
				return this.run(this.api.updateState(id, label), 'État modifié.', done);
			case 'locations':
				return this.run(
					this.api.updateLocation(id, { name: label, type: this.editType, parentId: this.editParent }),
					'Localisation modifiée.',
					done,
				);
		}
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
		this.run(action, 'Valeur supprimée.');
	}

	// Un lieu ne peut pas devenir son propre parent : on l'écarte de la liste des parents possibles
	protected parentChoices(exceptId: number | null) {
		return (this.data()?.locations ?? []).filter((location) => location.id !== exceptId);
	}
}
