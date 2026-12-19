import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

// Échappe le texte venant de la base avant de l'insérer dans un e-mail HTML
function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Envoi d'e-mails par SMTP (Gmail, Brevo, serveur de l'organisation...), réglé par variables d'environnement :
// SMTP_HOST, SMTP_PORT (587 par défaut), SMTP_USER, SMTP_PASSWORD, MAIL_FROM
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: Transporter;

  constructor(private readonly config: ConfigService) {}

  // Le transporteur est créé à la première utilisation seulement
  private getTransporter(host: string): Transporter {
    if (!this.transporter) {
      const port = Number(this.config.get('SMTP_PORT', 587));
      const user = this.config.get<string>('SMTP_USER');
      this.transporter = createTransport({
        host,
        port,
        secure: port === 465, // 465 : TLS direct ; 587 : STARTTLS (automatique)
        auth: user
          ? { user, pass: this.config.get<string>('SMTP_PASSWORD') }
          : undefined,
      });
    }
    return this.transporter;
  }

  async sendPasswordReset(to: string, name: string, link: string) {
    const host = this.config.get<string>('SMTP_HOST');
    if (!host) {
      // Pas de SMTP configuré (développement) : le lien est écrit dans les logs de l'API
      this.logger.warn(
        `SMTP non configuré. Lien de réinitialisation pour ${to} : ${link}`,
      );
      return;
    }
    const from =
      this.config.get<string>('MAIL_FROM') ??
      this.config.get<string>('SMTP_USER');
    await this.getTransporter(host).sendMail({
      from,
      to,
      subject: 'Réinitialisation de votre mot de passe',
      text:
        `Bonjour ${name},\n\n` +
        `Vous avez demandé la réinitialisation de votre mot de passe (application Gestion du patrimoine).\n` +
        `Cliquez sur le lien ci-dessous pour choisir un nouveau mot de passe. Il est valable 30 minutes et ne peut servir qu'une fois :\n\n` +
        `${link}\n\n` +
        `Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.`,
      html:
        `<p>Bonjour ${escapeHtml(name)},</p>` +
        `<p>Vous avez demandé la réinitialisation de votre mot de passe (application Gestion du patrimoine).</p>` +
        `<p><a href="${escapeHtml(link)}">Choisir un nouveau mot de passe</a></p>` +
        `<p>Ce lien est valable <strong>30 minutes</strong> et ne peut servir qu'une fois.</p>` +
        `<p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.</p>`,
    });
  }
}
