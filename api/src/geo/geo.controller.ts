import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.interface';
import { RoleName } from '../users/enums/role-name.enum';
import { SetPositionDto } from './dto/position.dto';
import { GeoService } from './geo.service';

// Position d'un bien : /api/assets/:assetId/position
@Controller('assets/:assetId/position')
export class AssetPositionController {
  constructor(private readonly geoService: GeoService) {}

  // Lecture ouverte à tout utilisateur connecté
  @Get()
  get(@Param('assetId', ParseIntPipe) assetId: number) {
    return this.geoService.get(assetId);
  }

  // Placer ou déplacer : Administrateur et Gestionnaire
  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Put()
  set(
    @Param('assetId', ParseIntPipe) assetId: number,
    @Body() dto: SetPositionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.geoService.set(assetId, dto, user.sub);
  }

  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Delete()
  remove(
    @Param('assetId', ParseIntPipe) assetId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.geoService.remove(assetId, user.sub);
  }
}

// Carte de tous les biens positionnés : /api/map/assets
@Controller('map')
export class MapController {
  constructor(private readonly geoService: GeoService) {}

  @Get('assets')
  assets() {
    return this.geoService.listForMap();
  }
}
