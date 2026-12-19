import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RoleName } from '../users/enums/role-name.enum';
import {
  CreateCategoryDto,
  CreateLocationDto,
  StateDto,
  UpdateCategoryDto,
  UpdateLocationDto,
} from './dto/references.dto';
import { ReferencesService } from './references.service';

// Gestion des référentiels (valeurs des listes déroulantes) : réservée à l'Administrateur.
// La lecture pour les formulaires reste ouverte à tous via GET /lookups.
@Controller('references')
export class ReferencesController {
  constructor(private readonly referencesService: ReferencesService) {}

  @Roles(RoleName.ADMINISTRATOR)
  @Get()
  findAll() {
    return this.referencesService.findAll();
  }

  // ----- Catégories -----
  @Roles(RoleName.ADMINISTRATOR)
  @Post('categories')
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.referencesService.createCategory(dto);
  }

  @Roles(RoleName.ADMINISTRATOR)
  @Patch('categories/:id')
  updateCategory(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.referencesService.updateCategory(id, dto);
  }

  @Roles(RoleName.ADMINISTRATOR)
  @Delete('categories/:id')
  @HttpCode(204)
  removeCategory(@Param('id', ParseIntPipe) id: number) {
    return this.referencesService.removeCategory(id);
  }

  // ----- États -----
  @Roles(RoleName.ADMINISTRATOR)
  @Post('states')
  createState(@Body() dto: StateDto) {
    return this.referencesService.createState(dto);
  }

  @Roles(RoleName.ADMINISTRATOR)
  @Patch('states/:id')
  updateState(@Param('id', ParseIntPipe) id: number, @Body() dto: StateDto) {
    return this.referencesService.updateState(id, dto);
  }

  @Roles(RoleName.ADMINISTRATOR)
  @Delete('states/:id')
  @HttpCode(204)
  removeState(@Param('id', ParseIntPipe) id: number) {
    return this.referencesService.removeState(id);
  }

  // ----- Localisations -----
  @Roles(RoleName.ADMINISTRATOR)
  @Post('locations')
  createLocation(@Body() dto: CreateLocationDto) {
    return this.referencesService.createLocation(dto);
  }

  @Roles(RoleName.ADMINISTRATOR)
  @Patch('locations/:id')
  updateLocation(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLocationDto,
  ) {
    return this.referencesService.updateLocation(id, dto);
  }

  @Roles(RoleName.ADMINISTRATOR)
  @Delete('locations/:id')
  @HttpCode(204)
  removeLocation(@Param('id', ParseIntPipe) id: number) {
    return this.referencesService.removeLocation(id);
  }
}
