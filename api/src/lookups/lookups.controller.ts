import { Controller, Get } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { sortByLabel } from '../common/sort';
import { Category } from './entities/category.entity';
import { Location } from './entities/location.entity';
import { State } from './entities/state.entity';

// Listes de référence en lecture, nécessaires aux formulaires (leur gestion est dans /references).
// Toutes sont triées par ordre alphabétique pour éviter les mélanges.
@Controller('lookups')
export class LookupsController {
  constructor(
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(State) private readonly states: Repository<State>,
    @InjectRepository(Location)
    private readonly locations: Repository<Location>,
  ) {}

  @Get()
  async findAll() {
    const [categories, states, locations] = await Promise.all([
      this.categories.find(),
      this.states.find(),
      this.locations.find(),
    ]);
    return {
      categories: sortByLabel(categories, (item) => item.label),
      states: sortByLabel(states, (item) => item.label),
      locations: sortByLabel(locations, (item) => item.name),
    };
  }
}
