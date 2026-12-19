import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { PasswordReset } from './entities/password-reset.entity';
import { MailService } from './mail.service';

const TOKEN_LIFETIME_MS = 30 * 60 * 1000; // 30 minutes
const MIN_DELAY_BETWEEN_REQUESTS_MS = 60 * 1000; // un e-mail par minute et par compte au maximum

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PasswordReset)
    private readonly resets: Repository<PasswordReset>,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  // Demande de lien. Ne renvoie jamais rien : la réponse de l'API est la même que l'adresse existe ou non,
  // pour qu'on ne puisse pas deviner quels comptes existent.
  async request(rawEmail: string) {
    const user = await this.users.findOneBy({
      email: rawEmail.trim().toLowerCase(),
    });
    if (!user || !user.active) return;

    // Anti-spam : pas d'e-mail en rafale vers le même compte
    const recent = await this.resets.countBy({
      userId: user.id,
      createdAt: MoreThan(new Date(Date.now() - MIN_DELAY_BETWEEN_REQUESTS_MS)),
    });
    if (recent > 0) return;

    const token = randomBytes(32).toString('hex'); // 64 caractères, impossible à deviner
    await this.dataSource.transaction(async (manager) => {
      // Une nouvelle demande annule les liens précédents encore valables
      await manager.update(
        PasswordReset,
        { userId: user.id, usedAt: IsNull() },
        { usedAt: new Date() },
      );
      await manager.insert(PasswordReset, {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + TOKEN_LIFETIME_MS),
      });
    });

    const baseUrl = this.config
      .get<string>('FRONTEND_URL', 'http://localhost:4200')
      .replace(/\/+$/, '');
    try {
      await this.mail.sendPasswordReset(
        user.email,
        user.name,
        `${baseUrl}/reset-password?token=${token}`,
      );
    } catch (error) {
      // On ne révèle pas l'échec à l'appelant (même réponse dans tous les cas) mais on le journalise
      this.logger.error(
        `Envoi de l'e-mail de réinitialisation impossible pour ${user.email}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // Enregistre le nouveau mot de passe si le jeton est valable, non expiré et jamais utilisé
  async reset(token: string, password: string) {
    const invalid = () =>
      new BadRequestException(
        'Ce lien est invalide ou a expiré. Demandez-en un nouveau.',
      );

    const row = await this.resets.findOneBy({ tokenHash: hashToken(token) });
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now())
      throw invalid();

    const passwordHash = await bcrypt.hash(password, 10);
    await this.dataSource.transaction(async (manager) => {
      // « Réserve » le jeton : si deux requêtes arrivent en même temps, une seule passe
      const claimed = await manager.update(
        PasswordReset,
        { id: row.id, usedAt: IsNull() },
        { usedAt: new Date() },
      );
      if (!claimed.affected) throw invalid();
      await manager.update(User, { id: row.userId }, { passwordHash });
      // Les autres liens du compte deviennent inutilisables
      await manager.update(
        PasswordReset,
        { userId: row.userId, usedAt: IsNull() },
        { usedAt: new Date() },
      );
    });
  }
}
