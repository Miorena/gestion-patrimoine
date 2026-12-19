import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Tous les champs sont facultatifs. Seul l'administrateur appelle cette route (voir le contrôleur),
// donc seul lui peut changer l'adresse e-mail, qui sert d'identifiant de connexion.
export class UpdateUserDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  roleId?: number;

  // Désactivation / réactivation du compte
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  // Réinitialisation du mot de passe par l'administrateur
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;
}
