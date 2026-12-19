import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.interface';
import { RoleName } from '../users/enums/role-name.enum';
import {
  ListExitsQueryDto,
  RejectExitDto,
  RequestExitDto,
} from './dto/exit.dto';
import { ExitsService } from './exits.service';

// Sorties d'un bien : /api/assets/:assetId/exits
@Controller('assets/:assetId/exits')
export class AssetExitsController {
  constructor(private readonly exitsService: ExitsService) {}

  // Lecture ouverte à tout utilisateur connecté
  @Get()
  list(@Param('assetId', ParseIntPipe) assetId: number) {
    return this.exitsService.findForAsset(assetId);
  }

  // Demander une sortie : Administrateur et Gestionnaire
  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Post()
  request(
    @Param('assetId', ParseIntPipe) assetId: number,
    @Body() dto: RequestExitDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.exitsService.request(assetId, dto, user.sub);
  }
}

// Toutes les sorties : /api/exits
@Controller('exits')
export class ExitsController {
  constructor(private readonly exitsService: ExitsService) {}

  @Get()
  findAll(@Query() query: ListExitsQueryDto) {
    return this.exitsService.findAll(query);
  }

  // Valider ou refuser : Responsable et Administrateur, personne d'autre
  @Roles(RoleName.ADMINISTRATOR, RoleName.SUPERVISOR)
  @Post(':id/validate')
  @HttpCode(200)
  validate(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.exitsService.validate(id, user.sub);
  }

  @Roles(RoleName.ADMINISTRATOR, RoleName.SUPERVISOR)
  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectExitDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.exitsService.reject(id, dto, user.sub);
  }

  // Annuler une demande en attente : ceux qui peuvent la faire
  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.exitsService.cancel(id, user.sub);
  }
}
