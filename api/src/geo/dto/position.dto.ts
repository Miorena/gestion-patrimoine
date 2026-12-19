import { IsNumber, Max, Min } from 'class-validator';

// Corps de PUT /assets/:id/position : degrés décimaux, six décimales au plus (précision d'environ 10 cm)
export class SetPositionDto {
  @IsNumber(
    { maxDecimalPlaces: 6 },
    { message: 'La latitude doit être un nombre (6 décimales au plus).' },
  )
  @Min(-90, { message: 'La latitude doit être comprise entre -90 et 90.' })
  @Max(90, { message: 'La latitude doit être comprise entre -90 et 90.' })
  latitude: number;

  @IsNumber(
    { maxDecimalPlaces: 6 },
    { message: 'La longitude doit être un nombre (6 décimales au plus).' },
  )
  @Min(-180, { message: 'La longitude doit être comprise entre -180 et 180.' })
  @Max(180, { message: 'La longitude doit être comprise entre -180 et 180.' })
  longitude: number;
}
