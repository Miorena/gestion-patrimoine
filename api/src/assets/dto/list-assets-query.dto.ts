import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export const ASSET_SORTS = [
  'recent',
  'oldest',
  'value_desc',
  'value_asc',
  'name',
] as const;
export type AssetSort = (typeof ASSET_SORTS)[number];

export class ListAssetsQueryDto {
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

  // Correspond à la désignation ou au code inventaire
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  categoryId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  stateId?: number;

  // Tri de la liste : plus récents d'abord par défaut
  @IsOptional()
  @IsIn(ASSET_SORTS)
  sort: AssetSort = 'recent';
}
