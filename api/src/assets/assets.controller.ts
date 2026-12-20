import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.interface';
import { Roles } from '../auth/decorators/roles.decorator';
import { AUDIT_ROLES } from '../auth/role-groups';
import { RoleName } from '../users/enums/role-name.enum';
import { AssetsService } from './assets.service';
import { CreateAssetDto } from './dto/create-asset.dto';
import { ListAssetsQueryDto } from './dto/list-assets-query.dto';
import { ListHistoryQueryDto } from './dto/list-history-query.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';

@Controller('assets')
export class AssetsController {
  constructor(private readonly assetsService: AssetsService) {}

  // La lecture est ouverte à tout utilisateur authentifié
  @Get()
  findAll(@Query() query: ListAssetsQueryDto) {
    return this.assetsService.findAll(query);
  }

  // Export CSV de la liste (mêmes filtres que la liste) : déclaré avant ':id'
  @Roles(...AUDIT_ROLES)
  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="biens.csv"')
  exportCsv(@Query() query: ListAssetsQueryDto) {
    return this.assetsService.exportCsv(query);
  }

  // Historique global (tous les biens) : déclaré avant ':id' pour que "history" ne soit pas lu comme un identifiant
  @Roles(...AUDIT_ROLES)
  @Get('history')
  findAllHistory(
    @Query() query: ListHistoryQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    // Les événements des comptes (changements de rôle…) ne sont montrés qu'aux administrateurs
    return this.assetsService.findAllHistory(
      query,
      user.role === RoleName.ADMINISTRATOR,
    );
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.assetsService.findOne(id);
  }

  @Roles(...AUDIT_ROLES)
  @Get(':id/history')
  findHistory(@Param('id', ParseIntPipe) id: number) {
    return this.assetsService.findHistory(id);
  }

  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Post()
  create(@Body() dto: CreateAssetDto, @CurrentUser() user: JwtPayload) {
    return this.assetsService.create(dto, user.sub);
  }

  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAssetDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assetsService.update(id, dto, user.sub);
  }

  // Hypothèse : la validation revient au superviseur (et à l'administrateur)
  @Roles(RoleName.ADMINISTRATOR, RoleName.SUPERVISOR)
  @Post(':id/validate-acquisition')
  @HttpCode(200)
  validateAcquisition(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assetsService.validateAcquisition(id, user.sub);
  }
}
