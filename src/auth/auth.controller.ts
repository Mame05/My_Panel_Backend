// ===== src/auth/auth.controller.ts - VERSION COMPLÈTE FINALE =====
import {
  Controller, Post, Get, Delete, Body, Param, Query, Req,
  UseGuards, HttpCode, HttpStatus, ParseIntPipe, ValidationPipe,
  BadRequestException, UnauthorizedException,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiResponse, ApiBody,
  ApiBearerAuth, ApiParam, ApiQuery
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { OtpService } from './services/otp.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { Request } from 'express';
import {
  LoginDto, RegisterDto, AuthResponseDto, ChangePasswordDto,
  UpdateProfileDto, ForgotPasswordDto
} from './dto/auth.dto';
import {
  SendOtpDto, VerifyOtpDto, ResetPasswordWithOtpDto,
  VerifyPhoneDto, ResendOtpDto
} from './dto/otp.dto';

@ApiTags('Authentication & OTP')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly otpService: OtpService
  ) {}

  // ============================================================================
  // AUTHENTIFICATION PUBLIQUE
  // ============================================================================

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Connexion utilisateur',
    description: 'Authentification avec email ou numéro de téléphone. Retourne les tokens JWT et les informations utilisateur.'
  })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 200,
    description: 'Connexion réussie',
    type: AuthResponseDto
  })
  @ApiResponse({
    status: 401,
    description: 'Identifiants incorrects ou compte inactif'
  })
  @ApiResponse({
    status: 423,
    description: 'Compte temporairement verrouillé'
  })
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
    summary: 'Inscription panéliste',
    description: `Création d'un nouveau compte panéliste. Si un téléphone est fourni et que le score de fraude le requiert, 
    un code OTP sera automatiquement envoyé par SMS. Le compte restera inactif jusqu'à vérification du téléphone.
    
    Champs requis minimum: firstname, lastname, email, password, acceptTerms
    Champs optionnels: phone, countryId, gender, birthDate, referralCode
    
    Note: Les informations complémentaires (profession, niveau d'éducation, région, ville) 
    peuvent être ajoutées après activation du compte via /auth/profile/update`
  })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({
    status: 201,
    description: 'Inscription réussie. Si téléphone fourni, vérifier le SMS pour le code OTP.',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Inscription réussie. Un code de vérification a été envoyé par SMS.' },
        user: {
          type: 'object',
          properties: {
            id: { type: 'number' },
            email: { type: 'string' },
            firstname: { type: 'string' },
            lastname: { type: 'string' },
            phone: { type: 'string' },
            status: { type: 'string', example: 'inactive', description: 'inactive si vérification OTP requise' },
            phoneVerified: { type: 'boolean', example: false }
          }
        },
        tokens: {
          type: 'object',
          description: 'Tokens vides si compte inactif. Utilisez verify-phone pour activer.',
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
  @ApiResponse({
    status: 409,
    description: 'Email ou téléphone déjà utilisé'
  })
  @ApiResponse({
    status: 400,
    description: 'Données invalides (mots de passe différents, conditions non acceptées, etc.)'
  })
  async register(
    @Body(ValidationPipe) registerDto: RegisterDto,
    @Req() request: Request
  ): Promise<AuthResponseDto> {
    return this.authService.registerWithOtp(registerDto, request);
  }

  @Public()
  @Post('refresh-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renouvellement token JWT',
    description: 'Génère un nouveau token d\'accès et refresh token à partir d\'un refresh token valide'
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        refreshToken: {
          type: 'string',
          description: 'Refresh token JWT valide',
          example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
        }
      },
      required: ['refreshToken']
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Token renouvelé avec succès',
    type: AuthResponseDto
  })
  @ApiResponse({
    status: 401,
    description: 'Refresh token invalide, expiré ou révoqué'
  })
  async refreshToken(
    @Body('refreshToken') refreshToken: string,
    @Req() request: Request
  ): Promise<AuthResponseDto> {
    if (!refreshToken) {
      throw new BadRequestException('Refresh token requis');
    }

    try {
      const result = await this.authService.refreshToken(refreshToken, request);

      return {
        message: 'Token renouvelé avec succès',
        user: result.user,
        tokens: {
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
          expiresIn: result.expiresIn || 24 * 60 * 60
        },
        fraudScore: 0,
        isFirstLogin: false
      };

    } catch (error) {
      if (error.message?.includes('Token invalide') || error.message?.includes('expiré')) {
        throw new UnauthorizedException('Refresh token invalide ou expiré');
      }
      throw new UnauthorizedException('Erreur lors du renouvellement du token');
    }
  }

  // ============================================================================
  // GESTION OTP (One-Time Password)
  // ============================================================================

  @Public()
  @Post('send-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Envoyer un code OTP par SMS',
    description: `Génère et envoie un code de vérification à 6 chiffres par SMS.
    
    Limites de sécurité:
    - Maximum 5 SMS par heure par numéro
    - Maximum 3 renvois par jour
    - Code valide pendant 15 minutes
    - Maximum 5 tentatives de vérification par code`
  })
  @ApiBody({ type: SendOtpDto })
  @ApiResponse({
    status: 200,
    description: 'Code OTP envoyé avec succès',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        expiresAt: { type: 'string', format: 'date-time' }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Limite d\'envoi dépassée ou données invalides'
  })
  @ApiResponse({
    status: 429,
    description: 'Trop de tentatives - limite de rate dépassée'
  })
  async sendOtp(@Body(ValidationPipe) sendOtpDto: SendOtpDto) {
    return this.otpService.sendPhoneOtp(
      sendOtpDto.phone,
      sendOtpDto.type
    );
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Vérifier un code OTP',
    description: `Valide un code OTP reçu par SMS. 
    Attention: Maximum 5 tentatives par code. Après 5 échecs, demander un nouveau code.`
  })
  @ApiBody({ type: VerifyOtpDto })
  @ApiResponse({
    status: 200,
    description: 'Code vérifié avec succès',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Code invalide, expiré ou trop de tentatives'
  })
  async verifyOtp(@Body(ValidationPipe) verifyOtpDto: VerifyOtpDto) {
    return this.otpService.verifyOtp(
      verifyOtpDto.phone,
      verifyOtpDto.code,
      verifyOtpDto.type
    );
  }

  @Public()
  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renvoyer un code OTP',
    description: `Génère et renvoie un nouveau code OTP. L'ancien code sera invalidé.
    
    Limite: Maximum 3 renvois par jour par numéro.`
  })
  @ApiBody({ type: ResendOtpDto })
  @ApiResponse({
    status: 200,
    description: 'Nouveau code envoyé avec succès',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        success: { type: 'boolean' },
        expiresAt: { type: 'string', format: 'date-time' }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Limite de renvoi quotidienne dépassée (3 max)'
  })
  async resendOtp(@Body(ValidationPipe) resendOtpDto: ResendOtpDto) {
    return this.authService.resendOtp(resendOtpDto.phone, resendOtpDto.type);
  }

  // ============================================================================
  // RÉINITIALISATION MOT DE PASSE AVEC OTP
  // ============================================================================

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mot de passe oublié - Demander code OTP',
    description: `Envoie un code OTP par SMS pour réinitialiser le mot de passe.
    
    Accepte: email ou numéro de téléphone
    
    Note de sécurité: La réponse ne révèle pas si l'utilisateur existe pour des raisons de sécurité.
    Un message générique est toujours retourné.`
  })
  @ApiBody({ type: ForgotPasswordDto })
  @ApiResponse({
    status: 200,
    description: 'Code OTP envoyé par SMS (si compte existe)',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Un code de vérification a été envoyé par SMS'
        },
        sent: { type: 'boolean' },
        phone: {
          type: 'string',
          description: 'Numéro de téléphone masqué (ex: +221****4567)',
          example: '+221****4567'
        },
        expiresIn: {
          type: 'number',
          description: 'Durée de validité en minutes',
          example: 15
        }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Aucun téléphone associé au compte ou format invalide'
  })
  async forgotPassword(
    @Body(ValidationPipe) forgotPasswordDto: ForgotPasswordDto,
    @Req() request: Request
  ) {
    return this.authService.forgotPasswordWithOtp(forgotPasswordDto, request);
  }

  @Public()
  @Post('reset-password-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réinitialiser mot de passe avec OTP',
    description: `Réinitialise le mot de passe en utilisant le code OTP reçu par SMS.
    
    Important:
    - Toutes les sessions actives seront terminées après la réinitialisation
    - L'utilisateur devra se reconnecter avec le nouveau mot de passe
    - Les tentatives de connexion échouées seront réinitialisées
    - Le compte sera déverrouillé si verrouillé`
  })
  @ApiBody({ type: ResetPasswordWithOtpDto })
  @ApiResponse({
    status: 200,
    description: 'Mot de passe réinitialisé avec succès',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Mot de passe réinitialisé avec succès. Veuillez vous reconnecter.'
        },
        success: { type: 'boolean' }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Code OTP invalide, expiré ou mots de passe non correspondants'
  })
  @ApiResponse({
    status: 404,
    description: 'Aucun compte associé à ce numéro de téléphone'
  })
  async resetPasswordWithOtp(@Body(ValidationPipe) resetDto: ResetPasswordWithOtpDto) {
    // Vérifier que les mots de passe correspondent
    if (resetDto.newPassword !== resetDto.confirmPassword) {
      throw new BadRequestException('Les mots de passe ne correspondent pas');
    }

    return this.authService.resetPasswordWithOtp({
      phone: resetDto.phone,
      code: resetDto.code,
      newPassword: resetDto.newPassword,
      confirmPassword: resetDto.confirmPassword
    });
  }

  // ============================================================================
  // VÉRIFICATION TÉLÉPHONE (UTILISATEUR CONNECTÉ)
  // ============================================================================

  @Post('verify-phone')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Vérifier son numéro de téléphone',
    description: `Vérifie le numéro de téléphone avec le code OTP reçu par SMS.
    
    Effets de la vérification:
    - Téléphone marqué comme vérifié
    - Si compte inactif: activation automatique du compte
    - Bonus: +20 XP et +100 points
    
    Prérequis: Utilisateur connecté avec token JWT valide`
  })
  @ApiBody({ type: VerifyPhoneDto })
  @ApiResponse({
    status: 200,
    description: 'Téléphone vérifié avec succès',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        verified: { type: 'boolean' },
        accountActivated: {
          type: 'boolean',
          description: 'true si le compte était inactif et vient d\'être activé'
        },
        bonusXp: { type: 'number', example: 20 },
        bonusPoints: { type: 'number', example: 100 }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Code OTP invalide ou téléphone déjà vérifié'
  })
  @ApiResponse({
    status: 401,
    description: 'Token JWT invalide ou expiré'
  })
  async verifyMyPhone(
    @Body(ValidationPipe) verifyPhoneDto: VerifyPhoneDto,
    @CurrentUser() user: any
  ) {
    return this.authService.verifyUserPhone(user.userId, verifyPhoneDto.code);
  }

  @Post('request-phone-verification')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Demander code vérification téléphone',
    description: `Envoie un code OTP pour vérifier le téléphone de l'utilisateur connecté.
    
    Cas d'usage:
    - Première vérification après inscription
    - Re-vérification après changement de numéro
    - Code expiré ou perdu
    
    Prérequis: 
    - Utilisateur connecté
    - Numéro de téléphone associé au compte`
  })
  @ApiResponse({
    status: 200,
    description: 'Code OTP envoyé par SMS',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        expiresAt: { type: 'string', format: 'date-time' }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Aucun numéro de téléphone associé ou téléphone déjà vérifié'
  })
  @ApiResponse({
    status: 401,
    description: 'Token JWT invalide ou expiré'
  })
  async requestPhoneVerification(@CurrentUser() user: any) {
    const userProfile = await this.authService.getProfile(user.userId);

    if (!userProfile.phone) {
      throw new BadRequestException('Aucun numéro de téléphone associé au compte');
    }

    if (userProfile.phone_verified) {
      return {
        message: 'Téléphone déjà vérifié',
        verified: true,
        success: false
      };
    }

    return this.otpService.sendPhoneOtp(
      userProfile.phone,
      'phone_verification',
      user.userId
    );
  }

  // ============================================================================
  // GESTION PROFIL UTILISATEUR
  // ============================================================================

  @Get('profile/me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mon profil complet',
    description: 'Récupère toutes les informations du profil de l\'utilisateur connecté incluant rôle, permissions, statistiques'
  })
  @ApiResponse({
    status: 200,
    description: 'Profil utilisateur complet',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'number' },
        firstname: { type: 'string' },
        lastname: { type: 'string' },
        email: { type: 'string' },
        phone: { type: 'string' },
        status: { type: 'string' },
        phoneVerified: { type: 'boolean' },
        emailVerified: { type: 'boolean' },
        xp: { type: 'number' },
        level: { type: 'number' },
        availablePoints: { type: 'number' },
        role: { type: 'object' },
        permissions: { type: 'array' },
        stats: { type: 'object' }
      }
    }
  })
  @ApiResponse({
    status: 401,
    description: 'Token JWT invalide ou expiré'
  })
  async getMyProfile(@CurrentUser() user: any) {
    return this.authService.getProfile(user.userId);
  }

  @Get('profile/stats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes statistiques de gamification',
    description: 'Statistiques XP, niveau, badges, points, sondages complétés, parrainages'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques utilisateur',
    schema: {
      type: 'object',
      properties: {
        xp: { type: 'number' },
        level: { type: 'number' },
        totalPoints: { type: 'number' },
        availablePoints: { type: 'number' },
        surveysCompleted: { type: 'number' },
        badgesCount: { type: 'number' },
        referralsCount: { type: 'number' }
      }
    }
  })
  async getMyStats(@CurrentUser() user: any) {
    return this.authService.getUserStats(user.userId);
  }

  @Post('profile/update')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Modifier mon profil',
    description: `Mise à jour des informations personnelles et complémentaires.
    
    Champs modifiables:
    - Informations de base: firstname, lastname, email, phone
    - Démographie: gender, birthDate
    - Localisation: countryId, region_id, city_id
    - Professionnel: profession_id, education_level_id
    - Préférences: language
    
    Note: Si le téléphone est modifié, il devra être re-vérifié par OTP`
  })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({
    status: 200,
    description: 'Profil mis à jour avec succès'
  })
  @ApiResponse({
    status: 400,
    description: 'Données invalides'
  })
  @ApiResponse({
    status: 409,
    description: 'Email ou téléphone déjà utilisé par un autre compte'
  })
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
    summary: 'Changer mon mot de passe',
    description: `Modification du mot de passe pour un utilisateur connecté.
    
    Exigences mot de passe:
    - Minimum 8 caractères
    - Au moins 1 majuscule
    - Au moins 1 minuscule
    - Au moins 1 chiffre
    
    Sécurité: Le mot de passe actuel doit être fourni pour validation`
  })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({
    status: 200,
    description: 'Mot de passe modifié avec succès'
  })
  @ApiResponse({
    status: 400,
    description: 'Mot de passe actuel incorrect ou nouveau mot de passe invalide'
  })
  async changePassword(
    @Body(ValidationPipe) changePasswordDto: ChangePasswordDto,
    @CurrentUser() user: any
  ) {
    // Vérifier que les mots de passe correspondent
    if (changePasswordDto.newPassword !== changePasswordDto.confirmPassword) {
      throw new BadRequestException('Les mots de passe ne correspondent pas');
    }

    return this.authService.changePassword(user.userId, changePasswordDto);
  }

  // ============================================================================
  // GESTION DES SESSIONS
  // ============================================================================

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Déconnexion',
    description: 'Déconnexion et invalidation de la session actuelle'
  })
  @ApiResponse({
    status: 200,
    description: 'Déconnexion réussie',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' }
      }
    }
  })
  async logout(@CurrentUser() user: any, @Req() request: Request) {
    return this.authService.logout(user.tokenId, request);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes sessions actives',
    description: 'Liste toutes les sessions actives (appareils connectés)'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des sessions actives',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          ipAddress: { type: 'string' },
          deviceType: { type: 'string' },
          browser: { type: 'string' },
          os: { type: 'string' },
          country: { type: 'string' },
          city: { type: 'string' },
          loginAt: { type: 'string', format: 'date-time' },
          lastActivity: { type: 'string', format: 'date-time' },
          isActive: { type: 'boolean' },
          isSuspicious: { type: 'boolean' }
        }
      }
    }
  })
  async getMySessions(@CurrentUser() user: any) {
    return this.authService.getUserSessions(user.userId);
  }

  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Terminer une session spécifique',
    description: 'Déconnecte un appareil spécifique en terminant sa session'
  })
  @ApiParam({
    name: 'sessionId',
    type: 'number',
    description: 'ID de la session à terminer'
  })
  @ApiResponse({
    status: 200,
    description: 'Session terminée avec succès'
  })
  @ApiResponse({
    status: 404,
    description: 'Session non trouvée'
  })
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
    description: 'Déconnecte tous les autres appareils (sauf l\'appareil actuel)'
  })
  @ApiResponse({
    status: 200,
    description: 'Toutes les autres sessions terminées',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        terminated_count: { type: 'number' }
      }
    }
  })
  async terminateAllOtherSessions(@CurrentUser() user: any) {
    return this.authService.terminateAllSessions(user.userId, user.tokenId);
  }

  // ============================================================================
  // PARRAINAGE
  // ============================================================================

  @Get('referral/my-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mon code de parrainage',
    description: 'Récupère le code de parrainage personnel et les statistiques associées'
  })
  @ApiResponse({
    status: 200,
    description: 'Code de parrainage et statistiques',
    schema: {
      type: 'object',
      properties: {
        referralCode: { type: 'string', example: 'REF123456' },
        referralsCount: { type: 'number' },
        totalBonusEarned: { type: 'number' },
        referredUsers: { type: 'array' },
        canEarnMore: { type: 'boolean' },
        nextBonus: { type: 'number' }
      }
    }
  })
  async getMyReferralCode(@CurrentUser() user: any) {
    return this.authService.getReferralStats(user.userId);
  }

  @Public()
  @Get('referral/validate/:code')
  @ApiOperation({
    summary: 'Valider un code de parrainage',
    description: 'Vérifie si un code de parrainage existe et est valide (utile pour validation frontend en temps réel)'
  })
  @ApiParam({
    name: 'code',
    type: 'string',
    description: 'Code de parrainage à valider',
    example: 'REF123456'
  })
  @ApiResponse({
    status: 200,
    description: 'Code validé',
    schema: {
      type: 'object',
      properties: {
        valid: { type: 'boolean' },
        referrerName: { type: 'string', example: 'Jean D.' }
      }
    }
  })
  @ApiResponse({
    status: 404,
    description: 'Code invalide'
  })
  async validateReferralCode(@Param('code') code: string) {
    const referrer = await this.authService['prisma'].user.findFirst({
      where: { referral_code: code },
      select: { id: true, firstname: true, lastname: true }
    });

    if (!referrer) {
      return { valid: false };
    }

    return {
      valid: true,
      referrerName: `${referrer.firstname} ${referrer.lastname.charAt(0)}.`
    };
  }

  // ============================================================================
  // UTILITAIRES PUBLICS
  // ============================================================================

  @Public()
  @Get('health')
  @ApiOperation({
    summary: 'Health check',
    description: 'Vérification de la santé du service d\'authentification (monitoring)'
  })
  @ApiResponse({
    status: 200,
    description: 'Service opérationnel',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'ok' },
        timestamp: { type: 'string', format: 'date-time' },
        service: { type: 'string', example: 'auth-service' }
      }
    }
  })
  async healthCheck() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'auth-service',
      version: '2.0.0'
    };
  }

  @Public()
  @Get('countries')
  @ApiOperation({
    summary: 'Liste des pays supportés',
    description: 'Retourne la liste des pays disponibles pour l\'inscription'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des pays actifs',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          name: { type: 'string' },
          code: { type: 'string' },
          short_name: { type: 'string' }
        }
      }
    }
  })
  async getCountries() {
    return this.authService.getCountries();
  }

  @Public()
  @Post('validate-phone')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Valider format téléphone',
    description: 'Valide et normalise un numéro de téléphone (utile pour validation frontend)'
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        phone: { type: 'string', example: '+221771234567' }
      },
      required: ['phone']
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Résultat de validation',
    schema: {
      type: 'object',
      properties: {
        phone: { type: 'string' },
        cleaned: { type: 'string' },
        normalized: { type: 'string' },
        isValid: { type: 'boolean' },
        country: { type: 'string' },
        format: { type: 'string' }
      }
    }
  })
  async validatePhone(@Body('phone') phone: string) {
    if (!phone) {
      throw new BadRequestException('Numéro de téléphone requis');
    }
    return this.authService.verifyPhoneFormat(phone);
  }

  @Public()
  @Get('security/events')
  @ApiOperation({
    summary: 'Événements de sécurité (Admin)',
    description: 'Liste des événements de sécurité récents (accès admin uniquement)'
  })
  @ApiQuery({ name: 'page', required: false, type: 'number' })
  @ApiQuery({ name: 'limit', required: false, type: 'number' })
  async getSecurityEvents(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20
  ) {
    // TODO: Ajouter guard admin
    return this.authService.getSecurityEvents({}, page, limit);
  }
}