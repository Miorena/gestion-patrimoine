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
import { UserHistory } from './entities/user-history.entity';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
    @InjectRepository(Role) private readonly rolesRepository: Repository<Role>,
    @InjectRepository(UserHistory)
    private readonly historyRepository: Repository<UserHistory>,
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

  async create(dto: CreateUserDto, authorId: number) {
    const email = dto.email.trim().toLowerCase();
    if (await this.usersRepository.existsBy({ email })) {
      throw new ConflictException(
        'Un utilisateur avec cette adresse e-mail existe déjà.',
      );
    }
    await this.assertNameAvailable(dto.name);
    const role = await this.findRole(dto.roleId);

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
    await this.historyRepository.insert({
      userId: user.id,
      authorId,
      action: 'USER_CREATED',
      details: `Compte créé avec le rôle « ${role.label} »`,
    });
    return this.findOne(user.id);
  }

  // Journal des modifications d'un compte, du plus récent au plus ancien
  async history(id: number) {
    if (!(await this.usersRepository.existsBy({ id }))) {
      throw new NotFoundException(`Utilisateur ${id} introuvable`);
    }
    const rows = await this.historyRepository.find({
      where: { userId: id },
      relations: { author: true },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      action: row.action,
      details: row.details,
      authorName: row.author.name,
    }));
  }

  async update(id: number, dto: UpdateUserDto, currentUserId: number) {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: { role: true },
    });
    if (!user) throw new NotFoundException(`Utilisateur ${id} introuvable`);

    // Lignes écrites dans le journal à la fin, dans la même transaction que la modification
    const journal: { action: string; details: string }[] = [];

    if (dto.roleId !== undefined && dto.roleId !== user.roleId) {
      // Évite qu'un administrateur se retire lui-même ses droits et verrouille l'administration
      if (id === currentUserId) {
        throw new ForbiddenException(
          'Vous ne pouvez pas modifier votre propre rôle.',
        );
      }
      const newRole = await this.findRole(dto.roleId);
      journal.push({
        action: 'USER_ROLE_CHANGED',
        details: `Rôle : ${user.role.label} → ${newRole.label}`,
      });
      user.roleId = dto.roleId;
    }
    if (dto.active !== undefined && dto.active !== user.active) {
      // Évite qu'un administrateur se désactive lui-même et se coupe l'accès
      if (id === currentUserId) {
        throw new ForbiddenException(
          'Vous ne pouvez pas désactiver votre propre compte.',
        );
      }
      journal.push({
        action: dto.active ? 'USER_REACTIVATED' : 'USER_DEACTIVATED',
        details: dto.active ? 'Compte réactivé' : 'Compte désactivé',
      });
      user.active = dto.active;
    }
    if (dto.name !== undefined) {
      // Le nom sert aussi d'identifiant de connexion : il doit rester unique
      if (dto.name.toLowerCase() !== user.name.toLowerCase()) {
        await this.assertNameAvailable(dto.name, id);
      }
      if (dto.name !== user.name) {
        journal.push({
          action: 'USER_UPDATED',
          details: `Nom : ${user.name} → ${dto.name}`,
        });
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
      journal.push({
        action: 'USER_UPDATED',
        details: `Adresse e-mail : ${user.email} → ${email}`,
      });
      user.email = email;
    }
    if (dto.password !== undefined) {
      user.passwordHash = await bcrypt.hash(dto.password, 10);
      // Le mot de passe lui-même n'est jamais écrit dans le journal
      journal.push({
        action: 'USER_PASSWORD_RESET',
        details: 'Mot de passe réinitialisé par un administrateur',
      });
    }

    // Mise à jour ciblée des seules colonnes modifiables, avec le journal, en une seule transaction
    await this.usersRepository.manager.transaction(async (manager) => {
      await manager
        .update(User, id, {
          name: user.name,
          email: user.email,
          roleId: user.roleId,
          active: user.active,
          passwordHash: user.passwordHash,
        })
        .catch((error) => this.rethrowIfDuplicate(error));
      // Les liens de réinitialisation déjà envoyés à l'ancienne adresse ne doivent plus fonctionner
      if (emailChanged) {
        await manager.update(
          PasswordReset,
          { userId: id, usedAt: IsNull() },
          { usedAt: new Date() },
        );
      }
      for (const entry of journal) {
        await manager.insert(UserHistory, {
          userId: id,
          authorId: currentUserId,
          ...entry,
        });
      }
    });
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

  private async findRole(roleId: number) {
    const role = await this.rolesRepository.findOneBy({ id: roleId });
    if (!role) throw new BadRequestException(`Le rôle ${roleId} n'existe pas.`);
    return role;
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
      active: user.active,
      lastLoginAt: user.lastLoginAt,
    };
  }
}
