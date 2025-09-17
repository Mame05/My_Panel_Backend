// ===== src/auth/auth.controller.ts =====
// Version simplifiée qui fonctionne avec votre AuthService actuel

import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  ValidationPipe, BadRequestException, UnauthorizedException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiBearerAuth,
  ApiParam,
  ApiQuery
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { Request } from 'express';
import {
  LoginDto,
  RegisterDto,
  AuthResponseDto,
  ResetPasswordDto,
  ChangePasswordDto,
  UpdateProfileDto
} from './dto/auth.dto';

@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // ===== AUTHENTIFICATION PUBLIQUE =====

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Connexion utilisateur',
    description: 'Connexion avec email ou numéro de téléphone'
  })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, description: 'Connexion réussie', type: AuthResponseDto })
  @ApiResponse({ status: 401, description: 'Identifiant9s incorrects' })
  async login(
    @Body(ValidationPipe) loginDto: LoginDto,
    @Req() request: Request
  ): Promise<AuthResponseDto> {
    return this.authService.login(loginDto, request);
  }

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Inscription utilisateur',
    description: 'Création d\'un nouveau compte avec détection anti-fraude'
  })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({ status: 201, description: 'Inscription réussie', type: AuthResponseDto })
  @ApiResponse({ status: 409, description: 'Email ou téléphone déjà utilisé' })
  async register(
    @Body(ValidationPipe) registerDto: RegisterDto,
    @Req() request: Request
  ): Promise<AuthResponseDto> {
    return this.authService.register(registerDto, request);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réinitialisation mot de passe',
    description: 'Réinitialise le mot de passe avec le code reçu'
  })
  @ApiBody({ type: ResetPasswordDto })
  @ApiResponse({ status: 200, description: 'Mot de passe réinitialisé' })
  async resetPassword(
    @Body(ValidationPipe) resetPasswordDto: ResetPasswordDto
  ) {
    return this.authService.resetPassword(resetPasswordDto);
  }

  @Public()
  @Post('refresh-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renouvellement token',
    description: 'Génère un nouveau token d\'accès avec refresh token'
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        refreshToken: { type: 'string', description: 'Refresh token JWT' }
      },
      required: ['refreshToken']
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Token renouvelé avec succès',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        user: {
          type: 'object',
          properties: {
            id: { type: 'number' },
            email: { type: 'string' },
            role: { type: 'string' }
          }
        },
        tokens: {
          type: 'object',
          properties: {
            accessToken: { type: 'string' },
            refreshToken: { type: 'string' },
            expiresIn: { type: 'number' }
          }
        },
        fraudScore: { type: 'number' },
        isFirstLogin: { type: 'boolean' }
      }
    }
  })
  @ApiResponse({ status: 401, description: 'Refresh token invalide ou expiré' })
  async refreshToken(
    @Body('refreshToken') refreshToken: string,
    @Req() request: Request
  ): Promise<AuthResponseDto> {
    console.log('🔄 CONTROLLER - Refresh token request received');
    console.log('🔄 CONTROLLER - Refresh token preview:', refreshToken?.substring(0, 50) + '...');

    if (!refreshToken) {
      throw new BadRequestException('Refresh token requis');
    }

    try {
      // ✅ UTILISER LA VRAIE MÉTHODE DU SERVICE
      const result = await this.authService.refreshToken(refreshToken, request);

      console.log('✅ CONTROLLER - Refresh token success:', {
        hasUser: !!result.user,
        hasTokens: !!result.accessToken && !!result.refreshToken
      });

      // ✅ RETOURNER LE FORMAT EXACT ATTENDU PAR VOTRE FRONTEND
      return {
        message: 'Token renouvelé avec succès',
        user: result.user,
        tokens: {
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
          expiresIn: result.expiresIn || 24 * 60 * 60 // 24h en secondes
        },
        fraudScore: 0, // Valeur par défaut pour refresh
        isFirstLogin: false // Toujours false pour refresh
      };

    } catch (error) {
      console.error('❌ CONTROLLER - Refresh token failed:', error.message);

      if (error.message?.includes('Token invalide') || error.message?.includes('expiré')) {
        throw new UnauthorizedException('Refresh token invalide ou expiré');
      }

      throw new UnauthorizedException('Erreur lors du renouvellement du token');
    }
  }

  // ===== GESTION PROFIL UTILISATEUR =====

  @Get('profile/me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mon profil complet',
    description: 'Récupère le profil de l\'utilisateur connecté'
  })
  @ApiResponse({ status: 200, description: 'Profil utilisateur' })
  async getMyProfile(@CurrentUser() user: any) {
    return this.authService.getProfile(user.userId);
  }

  @Get('profile/stats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes statistiques',
    description: 'Statistiques de gamification'
  })
  @ApiResponse({ status: 200, description: 'Statistiques utilisateur' })
  async getMyStats(@CurrentUser() user: any) {
    // Version simplifiée - retourne les stats basiques du profil
    const profile = await this.authService.getProfile(user.userId);
    return {
      xp: profile.xp || 0,
      level: profile.level || 1,
      totalPoints: profile.total_points || 0,
      availablePoints: profile.available_points || 0,
      surveysCompleted: 0, // À implémenter plus tard
      badgesCount: 0, // À implémenter plus tard
      referralsCount: 0 // À implémenter plus tard
    };
  }

  @Post('profile/update')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Modifier mon profil',
    description: 'Mise à jour des informations personnelles'
  })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({ status: 200, description: 'Profil mis à jour' })
  async updateProfile(
    @Body(ValidationPipe) updateProfileDto: UpdateProfileDto,
    @CurrentUser() user: any
  ) {
    return this.authService.updateProfile(user.userId, updateProfileDto);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Changer mot de passe',
    description: 'Modification du mot de passe'
  })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({ status: 200, description: 'Mot de passe modifié' })
  async changePassword(
    @Body(ValidationPipe) changePasswordDto: ChangePasswordDto,
    @CurrentUser() user: any
  ) {
    return this.authService.changePassword(user.userId, changePasswordDto);
  }

  // ===== GESTION DES SESSIONS =====

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Déconnexion',
    description: 'Déconnexion et invalidation de la session'
  })
  @ApiResponse({ status: 200, description: 'Déconnexion réussie' })
  async logout(@CurrentUser() user: any, @Req() request: Request) {
    return this.authService.logout(user.tokenId, request);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes sessions actives',
    description: 'Liste des sessions actives'
  })
  @ApiResponse({ status: 200, description: 'Sessions actives' })
  async getMySessions(@CurrentUser() user: any) {
    return this.authService.getUserSessions(user.userId);
  }

  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Terminer une session',
    description: 'Termine une session spécifique'
  })
  @ApiParam({ name: 'sessionId', type: 'number' })
  @ApiResponse({ status: 200, description: 'Session terminée' })
  async terminateSession(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @CurrentUser() user: any
  ) {
    return this.authService.terminateSession(user.userId, sessionId);
  }

  @Delete('sessions/terminate-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Terminer toutes les autres sessions',
    description: 'Déconnecte tous les autres appareils'
  })
  @ApiResponse({ status: 200, description: 'Sessions terminées' })
  async terminateAllOtherSessions(@CurrentUser() user: any) {
    return this.authService.terminateAllSessions(user.userId, user.tokenId);
  }

  // ===== FONCTIONNALITÉS SIMPLIFIÉES =====

  @Get('security/events')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes événements de sécurité',
    description: 'Historique des événements de sécurité'
  })
  @ApiResponse({ status: 200, description: 'Événements de sécurité' })
  async getMySecurityEvents(@CurrentUser() user: any) {
    // Version simplifiée - retourne une liste vide pour l'instant
    return [];
  }

  @Get('referral/my-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mon code de parrainage',
    description: 'Code de parrainage personnel'
  })
  @ApiResponse({ status: 200, description: 'Code de parrainage' })
  async getMyReferralCode(@CurrentUser() user: any) {
    // Version simplifiée - génère un code basique
    const profile = await this.authService.getProfile(user.userId);
    return {
      referralCode: profile.referral_code || `REF${user.userId}`,
      referralsCount: 0,
      bonusEarned: 0
    };
  }

  // ===== UTILITAIRES =====

  @Public()
  @Get('health')
  @ApiOperation({
    summary: 'Vérification santé du service',
    description: 'Endpoint de santé pour monitoring'
  })
  @ApiResponse({ status: 200, description: 'Service opérationnel' })
  async healthCheck() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'auth-service'
    };
  }

  @Public()
  @Get('countries')
  @ApiOperation({
    summary: 'Liste des pays',
    description: 'Pays supportés pour l\'inscription'
  })
  @ApiResponse({ status: 200, description: 'Liste des pays' })
  async getCountries() {
    // Version simplifiée qui utilise directement Prisma via le service
    // On utilise une méthode basique en attendant d'implémenter getCountries
    return [
      { id: 1, name: 'Sénégal', code: 'SN', short_name: 'SN' },
      { id: 2, name: 'Côte d\'Ivoire', code: 'CI', short_name: 'CI' },
      { id: 3, name: 'Mali', code: 'ML', short_name: 'ML' },
      { id: 4, name: 'Burkina Faso', code: 'BF', short_name: 'BF' }
    ];
  }

  @Public()
  @Post('validate-phone')
  @HttpCode(HttpStatus.OK) // ← AJOUTER CETTE LIGNE
  @ApiOperation({
    summary: 'Vérifier format téléphone',
    description: 'Valide un numéro de téléphone'
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        phone: { type: 'string' }
      }
    }
  })
  @ApiResponse({ status: 200, description: 'Numéro validé' })
  async validatePhone(@Body('phone') phone: string) {
    // Version simplifiée de validation
    return {
      phone: phone,
      isValid: phone && phone.length >= 8,
      normalized: phone,
      country: 'SN'
    };
  }
}
