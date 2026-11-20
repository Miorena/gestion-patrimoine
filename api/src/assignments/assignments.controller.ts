import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.interface';
import { RoleName } from '../users/enums/role-name.enum';
import { AssignmentsService } from './assignments.service';
import { AssignDto, GiveBackDto, TransferDto } from './dto/assignment.dto';

// Même préfixe que les biens : /api/assets/:id/assignments...
@Controller('assets/:assetId/assignments')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  // Lecture ouverte à tout utilisateur connecté
  @Get()
  list(@Param('assetId', ParseIntPipe) assetId: number) {
    return this.assignmentsService.list(assetId);
  }

  // Affecter, transférer et restituer : Administrateur et Gestionnaire
  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Post()
  assign(
    @Param('assetId', ParseIntPipe) assetId: number,
    @Body() dto: AssignDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.assign(assetId, dto, user.sub);
  }

  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Post(':assignmentId/transfer')
  @HttpCode(200)
  transfer(
    @Param('assetId', ParseIntPipe) assetId: number,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @Body() dto: TransferDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.transfer(
      assetId,
      assignmentId,
      dto,
      user.sub,
    );
  }

  @Roles(RoleName.ADMINISTRATOR, RoleName.MANAGER)
  @Post(':assignmentId/return')
  @HttpCode(200)
  giveBack(
    @Param('assetId', ParseIntPipe) assetId: number,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @Body() dto: GiveBackDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.giveBack(
      assetId,
      assignmentId,
      dto,
      user.sub,
    );
  }
}
