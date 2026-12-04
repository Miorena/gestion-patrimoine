import { Component, signal } from '@angular/core';
import { OrganizationTab } from './organization-tab/organization-tab';
import { UsersTab } from './users-tab/users-tab';
import { ReferencesTab } from './references-tab/references-tab';

type SettingsTab = 'users' | 'organization' | 'references';

@Component({
	selector: 'app-settings-page',
	imports: [UsersTab, OrganizationTab, ReferencesTab],
	templateUrl: './settings-page.html',
})
export class SettingsPage {
	protected readonly tab = signal<SettingsTab>('users');
}
