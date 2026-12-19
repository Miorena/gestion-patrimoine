import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from './decorators/current-user.decorator';
import type { JwtPayload } from './types/jwt-payload.interface';
import { Public } from './decorators/public.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { PasswordResetService } from './password-reset.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordResetService: PasswordResetService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  // « Mot de passe oublié ? » : envoie un lien valable 30 minutes. Réponse identique que l'adresse existe ou non.
  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.passwordResetService.request(dto.email);
    return {
      message:
        "Si un compte existe avec cette adresse, un e-mail de réinitialisation vient d'être envoyé.",
    };
  }

  // Page du lien reçu par e-mail : enregistre le nouveau mot de passe
  @Public()
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.passwordResetService.reset(dto.token, dto.password);
    return { message: 'Votre mot de passe a été modifié.' };
  }

  @Get('me')
  me(@CurrentUser() user: JwtPayload) {
    return this.authService.getProfile(user.sub);
  }
}
