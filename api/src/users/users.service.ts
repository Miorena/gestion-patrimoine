import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { IsNull, Repository } from 'typeorm';
import { PasswordReset } from '../auth/entities/password-reset.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Role } from './entities/role.entity';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
    @InjectRepository(Role) private readonly rolesRepository: Repository<Role>,
  ) {}

  async findAll() {
    const users = await this.usersRepository.find({
      relations: { role: true },
      order: { name: 'ASC' },
    });
    return users.map((user) => this.toView(user));
  }

  findRoles() {
    return this.rolesRepository.find({ order: { id: 'ASC' } });
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();
    if (await this.usersRepository.existsBy({ email })) {
      throw new ConflictException(
        'Un utilisateur avec cette adresse e-mail existe déjà.',
      );
    }
    await this.assertNameAvailable(dto.name);
    await this.assertRoleExists(dto.roleId);

    const user = await this.usersRepository
      .save(
        this.usersRepository.create({
          name: dto.name,
          email,
          passwordHash: await bcrypt.hash(dto.password, 10),
          roleId: dto.roleId,
        }),
      )
      .catch((error) => this.rethrowIfDuplicate(error));
    return this.findOne(user.id);
  }

  async update(id: number, dto: UpdateUserDto, currentUserId: number) {
    const user = await this.usersRepository.findOneBy({ id });
    if (!user) throw new NotFoundException(`Utilisateur ${id} introuvable`);

    if (dto.roleId !== undefined && dto.roleId !== user.roleId) {
      // Évite qu'un administrateur se retire lui-même ses droits et verrouille l'administration
      if (id === currentUserId) {
        throw new ForbiddenException(
          'Vous ne pouvez pas modifier votre propre rôle.',
        );
      }
      await this.assertRoleExists(dto.roleId);
      user.roleId = dto.roleId;
    }
    if (dto.name !== undefined) {
      // Le nom sert aussi d'identifiant de connexion : il doit rester unique
      if (dto.name.toLowerCase() !== user.name.toLowerCase()) {
        await this.assertNameAvailable(dto.name, id);
      }
      user.name = dto.name;
    }

    // Changement d'adresse e-mail (identifiant de connexion) : unique, sans tenir compte de la casse
    const emailChanged =
      dto.email !== undefined && dto.email.trim().toLowerCase() !== user.email;
    if (emailChanged) {
      const email = (dto.email as string).trim().toLowerCase();
      const taken = await this.usersRepository.findOneBy({ email });
      if (taken && taken.id !== id) {
        throw new ConflictException(
          'Un utilisateur avec cette adresse e-mail existe déjà.',
        );
      }
      user.email = email;
    }
    if (dto.password !== undefined)
      user.passwordHash = await bcrypt.hash(dto.password, 10);

    // Mise à jour ciblée des seules colonnes modifiables
    await this.usersRepository
      .update(id, {
        name: user.name,
        email: user.email,
        roleId: user.roleId,
        passwordHash: user.passwordHash,
      })
      .catch((error) => this.rethrowIfDuplicate(error));
    // Les liens de réinitialisation déjà envoyés à l'ancienne adresse ne doivent plus fonctionner
    if (emailChanged) {
      await this.usersRepository.manager.update(
        PasswordReset,
        { userId: id, usedAt: IsNull() },
        { usedAt: new Date() },
      );
    }
    return this.findOne(id);
  }

  private async findOne(id: number) {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: { role: true },
    });
    if (!user) throw new NotFoundException(`Utilisateur ${id} introuvable`);
    return this.toView(user);
  }

  private async assertRoleExists(roleId: number) {
    if (!(await this.rolesRepository.existsBy({ id: roleId }))) {
      throw new BadRequestException(`Le rôle ${roleId} n'existe pas.`);
    }
  }

  // Le nom sert aussi d'identifiant de connexion : il doit être unique, sans tenir compte de la casse
  private async assertNameAvailable(name: string, exceptId?: number) {
    const query = this.usersRepository
      .createQueryBuilder('u')
      .where('LOWER(u.name) = LOWER(:name)', { name });
    if (exceptId !== undefined)
      query.andWhere('u.id != :exceptId', { exceptId });
    if (await query.getExists()) {
      throw new ConflictException('Un utilisateur portant ce nom existe déjà.');
    }
  }

  // Filet de sécurité : si deux demandes passent le contrôle en même temps, la base refuse la seconde
  // (code PostgreSQL 23505 = violation d'unicité)
  private rethrowIfDuplicate(error: unknown): never {
    if ((error as { code?: string }).code === '23505') {
      throw new ConflictException(
        'Un utilisateur avec ce nom ou cette adresse e-mail existe déjà.',
      );
    }
    throw error;
  }

  // N'expose jamais le hash du mot de passe
  private toView(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roleId: user.roleId,
      role: user.role.label,
    };
  }
}
