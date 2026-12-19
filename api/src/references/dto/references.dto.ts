import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Niveaux possibles d'une localisation
export const LOCATION_TYPES = ['site', 'batiment', 'bureau', 'salle'] as const;

export class CreateCategoryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le libellé est obligatoire.' })
  @MaxLength(100)
  label: string;

  // Famille du bien (equipement, immobilier...) : choisie parmi celles qui existent déjà
  @IsString()
  @IsNotEmpty()
  @MaxLength(12)
  family: string;
}

// Renommer une catégorie (sa famille ne change jamais : elle décide des champs de la fiche des biens)
export class UpdateCategoryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le libellé est obligatoire.' })
  @MaxLength(100)
  label: string;
}

export class StateDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le libellé est obligatoire.' })
  @MaxLength(50)
  label: string;
}

export class CreateLocationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le nom est obligatoire.' })
  @MaxLength(150)
  name: string;

  @IsIn(LOCATION_TYPES, { message: 'Type de localisation invalide.' })
  type: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parentId?: number | null;
}

export class UpdateLocationDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsIn(LOCATION_TYPES)
  type?: string;

  // null : la localisation devient de premier niveau
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parentId?: number | null;
}
