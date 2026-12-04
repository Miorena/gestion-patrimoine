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
	protected readonly visible = signal(false);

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
