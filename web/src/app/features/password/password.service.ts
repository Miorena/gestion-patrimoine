import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/http/api-url';

@Injectable({ providedIn: 'root' })
export class PasswordService {
	private readonly http = inject(HttpClient);

	// Demande d'un lien de réinitialisation (la réponse est la même que l'adresse existe ou non)
	forgot(email: string) {
		return this.http.post<{ message: string }>(`${API_URL}/auth/forgot-password`, { email });
	}

	reset(token: string, password: string) {
		return this.http.post<{ message: string }>(`${API_URL}/auth/reset-password`, { token, password });
	}
}
