import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/http/api-url';
import { DocumentItem } from './document.model';

@Injectable({ providedIn: 'root' })
export class DocumentsService {
	private readonly http = inject(HttpClient);

	list(assetId: number) {
		return this.http.get<DocumentItem[]>(`${API_URL}/assets/${assetId}/documents`);
	}

	// Envoi de plusieurs PDF en une requête (champ « files »)
	upload(assetId: number, files: File[]) {
		const body = new FormData();
		for (const file of files) body.append('files', file, file.name);
		return this.http.post<DocumentItem[]>(`${API_URL}/assets/${assetId}/documents`, body);
	}

	remove(id: number) {
		return this.http.delete<DocumentItem[]>(`${API_URL}/documents/${id}`);
	}

	// Contenu du PDF. On passe par HttpClient (et non par un simple lien) pour que l'intercepteur ajoute le jeton de connexion.
	content(id: number, download = false) {
		return this.http.get(`${API_URL}/documents/${id}/content`, {
			params: download ? { download: 1 } : {},
			responseType: 'blob',
		});
	}
}
