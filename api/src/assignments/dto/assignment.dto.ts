import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Affecter un bien (ou une partie d'un lot) à un service, et éventuellement à un agent de ce service
export class AssignDto {
  @Type(() => Number)
  @IsInt()
  serviceId: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  agentId?: number | null;

  // Lot uniquement : nombre d'unités à affecter (1 par défaut)
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

// Transférer une affectation en cours vers un autre service / agent
// (lot : quantity permet de ne transférer qu'une partie, sinon tout est transféré)
export class TransferDto extends AssignDto {}

// Restituer une affectation en cours (lot : quantity permet une restitution partielle)
export class GiveBackDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}
