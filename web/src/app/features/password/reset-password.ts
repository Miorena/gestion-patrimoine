import { Component, inject, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/http/http-error';
import { ToastService } from '../../core/toast/toast.service';
import { PasswordService } from './password.service';

// Les deux champs doivent être identiques
function sameAsPassword(group: AbstractControl): ValidationErrors | null {
	return group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true };
}

@Component({
	selector: 'app-reset-password',
	imports: [ReactiveFormsModule, RouterLink],
	templateUrl: './reset-password.html',
	styles: `
		.pwd-box { position: relative; display: block; }
		.pwd-box input { width: 100%; padding-right: 2.75rem; box-sizing: border-box; }
		.pwd-eye {
			position: absolute; top: 50%; right: 0.35rem; transform: translateY(-50%);
			display: inline-flex; align-items: center; justify-content: center;
			width: 2.1rem; height: 2.1rem; padding: 0; border: 0; border-radius: 8px;
			background: transparent; color: var(--muted, #666); cursor: pointer;
		}
		.pwd-eye:hover { color: var(--text, #111); background: rgba(0, 0, 0, 0.06); }
		.pwd-eye svg { width: 1.25rem; height: 1.25rem; }
	`,
})
export class ResetPassword {
	private readonly passwordService = inject(PasswordService);
	private readonly toast = inject(ToastService);
	private readonly router = inject(Router);

	// Le jeton vient du lien reçu par e-mail : /reset-password?token=...
	protected readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';

	protected readonly form = inject(NonNullableFormBuilder).group(
		{
			password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
			confirm: ['', [Validators.required]],
		},
		{ validators: sameAsPassword },
	);
	protected readonly busy = signal(false);
	protected readonly error = signal<string | null>(null);
	// Œil de chaque champ : affiche ou masque le mot de passe saisi
	protected readonly showPassword = signal(false);
	protected readonly showConfirm = signal(false);

	protected submit() {
		if (this.form.invalid) {
			this.form.markAllAsTouched();
			return;
		}
		this.busy.set(true);
		this.error.set(null);
		this.passwordService.reset(this.token, this.form.controls.password.value).subscribe({
			next: () => {
				this.toast.success('Mot de passe modifié. Vous pouvez vous connecter.');
				this.router.navigateByUrl('/login');
			},
			error: (error) => {
				this.busy.set(false);
				this.error.set(errorMessage(error));
			},
		});
	}
}
