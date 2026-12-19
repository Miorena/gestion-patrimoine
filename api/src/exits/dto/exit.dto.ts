import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EXIT_REASONS, EXIT_STATUSES } from '../entities/exit.entity';
import type { ExitReason, ExitStatus } from '../entities/exit.entity';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Demander la sortie d'un bien (ou d'une partie d'un lot)
export class RequestExitDto {
  @IsIn(EXIT_REASONS)
  reason: ExitReason;

  // Lot uniquement : nombre d'unités qui sortent (1 par défaut)
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  residualValue?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  comment?: string;
}

// Refuser une demande : le motif du refus est obligatoire
export class RejectExitDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  comment: string;
}

export class ListExitsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  // Code ou désignation du bien, ou nom du demandeur
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(EXIT_STATUSES)
  status?: ExitStatus;
}
