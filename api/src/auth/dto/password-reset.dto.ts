import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// « Mot de passe oublié ? » : l'adresse e-mail du compte
export class ForgotPasswordDto {
  @Transform(trim)
  @IsEmail({}, { message: 'Saisissez une adresse e-mail valide.' })
  @MaxLength(255)
  email: string;
}

// Page de réinitialisation : le jeton du lien et le nouveau mot de passe
export class ResetPasswordDto {
  @IsString()
  @Matches(/^[0-9a-f]{64}$/, {
    message: 'Ce lien est invalide ou a expiré. Demandez-en un nouveau.',
  })
  token: string;

  // 72 octets : limite de bcrypt (au-delà, la fin du mot de passe serait ignorée)
  @IsString()
  @MinLength(8, {
    message: 'Le mot de passe doit contenir au moins 8 caractères.',
  })
  @MaxLength(72)
  password: string;
}
