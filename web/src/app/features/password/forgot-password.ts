import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../core/http/http-error';
import { PasswordService } from './password.service';

@Component({
	selector: 'app-forgot-password',
	imports: [ReactiveFormsModule, RouterLink],
	templateUrl: './forgot-password.html',
})
export class ForgotPassword {
	private readonly passwordService = inject(PasswordService);

	protected readonly form = inject(NonNullableFormBuilder).group({
		email: ['', [Validators.required, Validators.email]],
	});
	protected readonly busy = signal(false);
	protected readonly sent = signal(false);
	protected readonly error = signal<string | null>(null);

	protected submit() {
		if (this.form.invalid) {
			this.form.markAllAsTouched();
			return;
		}
		this.busy.set(true);
		this.error.set(null);
		this.passwordService.forgot(this.form.controls.email.value.trim()).subscribe({
			next: () => {
				this.busy.set(false);
				this.sent.set(true);
			},
			error: (error) => {
				this.busy.set(false);
				this.error.set(errorMessage(error));
			},
		});
	}
}
