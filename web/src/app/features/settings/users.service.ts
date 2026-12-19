import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/http/api-url';
import { RoleOption, UserHistoryEntry, UserPayload, UserRow } from './settings.models';

@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/users`;

  list() {
    return this.http.get<UserRow[]>(this.url);
  }

  history(id: number) {
    return this.http.get<UserHistoryEntry[]>(`${this.url}/${id}/history`);
  }

  roles() {
    return this.http.get<RoleOption[]>(`${this.url}/roles`);
  }

  create(payload: UserPayload) {
    return this.http.post<UserRow>(this.url, payload);
  }

  // Même route que « Mot de passe oublié ? » (publique) : l'utilisateur reçoit un lien valable 30 minutes
  sendResetLink(email: string) {
    return this.http.post<{ message: string }>(`${API_URL}/auth/forgot-password`, { email });
  }

  update(
    id: number,
    payload: Partial<
      Pick<UserPayload, 'name' | 'email' | 'roleId' | 'password'> & { active: boolean }
    >,
  ) {
    return this.http.patch<UserRow>(`${this.url}/${id}`, payload);
  }
}
