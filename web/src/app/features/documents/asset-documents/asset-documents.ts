import { DatePipe } from '@angular/common';
import { Component, DestroyRef, HostListener, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import { errorMessage } from '../../../core/http/http-error';
import { ToastService } from '../../../core/toast/toast.service';
import { Asset } from '../../assets/models/asset.model';
import { DOCUMENT_TYPE_LABELS, DocumentItem, MAX_DOCUMENT_BYTES } from '../document.model';
import { DocumentsService } from '../documents.service';

// Document ouvert dans la visionneuse : l'adresse « blob: » reste en mémoire, rien n'est écrit sur le disque
interface OpenedDocument {
	item: DocumentItem;
	rawUrl: string;
	safeUrl: SafeResourceUrl;
}

@Component({
	selector: 'app-asset-documents',
	imports: [DatePipe],
	templateUrl: './asset-documents.html',
})
export class AssetDocuments {
	private readonly documentsService = inject(DocumentsService);
	private readonly toast = inject(ToastService);
	private readonly sanitizer = inject(DomSanitizer);

	// Piloté par le panneau du bien
	readonly asset = input.required<Asset>();
	readonly canManage = input(false); // Administrateur et Gestionnaire : ajouter et supprimer

	// Émis après un ajout ou une suppression : le panneau recharge l'historique du bien
	readonly changed = output<void>();

	protected readonly items = signal<DocumentItem[]>([]);
	protected readonly selected = signal<File[]>([]); // fichiers choisis, pas encore envoyés
	protected readonly problems = signal<string[]>([]); // fichiers refusés avec la raison
	protected readonly loading = signal(false);
	protected readonly busy = signal(false);
	protected readonly dragging = signal(false);
	protected readonly error = signal<string | null>(null);
	protected readonly opened = signal<OpenedDocument | null>(null);
	protected readonly pendingDelete = signal<DocumentItem | null>(null); // document en attente de confirmation de suppression
	protected readonly typeLabels = DOCUMENT_TYPE_LABELS;

	constructor() {
		// Recharge la liste quand on change de bien
		effect(() => {
			const assetId = this.asset().id;
			untracked(() => {
				this.selected.set([]);
				this.problems.set([]);
				this.closeViewer();
				this.load(assetId);
			});
		});
		inject(DestroyRef).onDestroy(() => this.closeViewer());
	}

	private load(assetId: number) {
		this.loading.set(true);
		this.error.set(null);
		this.documentsService.list(assetId).subscribe({
			next: (items) => {
				this.items.set(items);
				this.loading.set(false);
			},
			error: (error) => {
				this.error.set(errorMessage(error));
				this.loading.set(false);
			},
		});
	}

	// ---------- Choix des fichiers ----------

	protected onPick(event: Event) {
		const input = event.target as HTMLInputElement;
		this.addFiles(Array.from(input.files ?? []));
		input.value = ''; // permet de rechoisir le même fichier après l'avoir retiré
	}

	protected onDragOver(event: DragEvent) {
		event.preventDefault();
		this.dragging.set(true);
	}

	protected onDrop(event: DragEvent) {
		event.preventDefault();
		this.dragging.set(false);
		this.addFiles(Array.from(event.dataTransfer?.files ?? []));
	}

	// Contrôle côté interface (l'API refait les mêmes contrôles) : PDF uniquement, 10 Mo maximum
	private addFiles(files: File[]) {
		const accepted = [...this.selected()];
		const problems: string[] = [];
		for (const file of files) {
			if (file.type !== 'application/pdf' || !file.name.toLowerCase().endsWith('.pdf')) {
				problems.push(`« ${file.name} » n'est pas un PDF.`);
			} else if (file.size > MAX_DOCUMENT_BYTES) {
				problems.push(`« ${file.name} » dépasse 10 Mo (${this.formatSize(file.size)}).`);
			} else if (accepted.some((other) => other.name === file.name && other.size === file.size)) {
				problems.push(`« ${file.name} » est déjà dans la sélection.`);
			} else {
				accepted.push(file);
			}
		}
		if (accepted.length > 10) {
			problems.push('Dix fichiers au maximum par envoi : les suivants ont été ignorés.');
			accepted.length = 10;
		}
		this.selected.set(accepted);
		this.problems.set(problems);
	}

	protected unselect(file: File) {
		this.selected.update((files) => files.filter((item) => item !== file));
	}

	protected upload() {
		const files = this.selected();
		if (files.length === 0 || this.busy()) return;
		this.busy.set(true);
		this.error.set(null);
		this.documentsService.upload(this.asset().id, files).subscribe({
			next: (items) => {
				this.items.set(items);
				this.selected.set([]);
				this.problems.set([]);
				this.busy.set(false);
				this.toast.success(files.length === 1 ? 'Document ajouté.' : `${files.length} documents ajoutés.`);
				this.changed.emit();
			},
			error: (error: HttpErrorResponse) => {
				this.error.set(error.status === 413 ? 'Un des fichiers dépasse la taille maximale de 10 Mo.' : errorMessage(error));
				this.busy.set(false);
			},
		});
	}

	// ---------- Visualisation, téléchargement, suppression ----------

	protected view(item: DocumentItem) {
		this.closeViewer();
		this.error.set(null);
		this.documentsService.content(item.id).subscribe({
			next: (blob) => {
				const rawUrl = URL.createObjectURL(blob);
				// L'adresse est fabriquée ici (blob local), pas saisie par un utilisateur : on peut l'autoriser dans l'iframe
				this.opened.set({ item, rawUrl, safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(rawUrl) });
			},
			error: (error) => this.error.set(errorMessage(error)),
		});
	}

	protected closeViewer() {
		const current = this.opened();
		if (current) URL.revokeObjectURL(current.rawUrl); // libère la mémoire
		this.opened.set(null);
	}

	protected download(item: DocumentItem) {
		this.documentsService.content(item.id, true).subscribe({
			next: (blob) => {
				const url = URL.createObjectURL(blob);
				const link = document.createElement('a');
				link.href = url;
				link.download = item.fileName;
				link.click();
				URL.revokeObjectURL(url);
			},
			error: (error) => this.error.set(errorMessage(error)),
		});
	}

	// Échap ferme la fenêtre de confirmation, puis la visionneuse
	@HostListener('document:keydown.escape')
	protected onEscape() {
		if (this.pendingDelete()) this.pendingDelete.set(null);
		else this.closeViewer();
	}

	// Ouvre la fenêtre de confirmation (aucune suppression à ce stade)
	protected askRemove(item: DocumentItem) {
		this.pendingDelete.set(item);
	}

	protected cancelRemove() {
		if (!this.busy()) this.pendingDelete.set(null);
	}

	// Suppression réelle, après clic sur « Supprimer » dans la fenêtre de confirmation
	protected confirmRemove() {
		const item = this.pendingDelete();
		if (!item) return;
		this.busy.set(true);
		this.error.set(null);
		this.documentsService.remove(item.id).subscribe({
			next: (items) => {
				this.items.set(items);
				if (this.opened()?.item.id === item.id) this.closeViewer();
				this.pendingDelete.set(null);
				this.busy.set(false);
				this.toast.success('Document supprimé.');
				this.changed.emit();
			},
			error: (error) => {
				this.pendingDelete.set(null);
				this.error.set(errorMessage(error));
				this.busy.set(false);
			},
		});
	}

	protected formatSize(bytes: number) {
		if (bytes < 1024) return `${bytes} o`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
		return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
	}
}
