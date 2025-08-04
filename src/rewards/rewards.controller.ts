// ===== 9. src/rewards/rewards.controller.ts - CONTROLLER PRINCIPAL =====
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

import { AwardXpDto, UserProfileResponseDto } from './dto/reward.dto';
import { RewardsService } from './services/rewards.service';
import { RBACGuard } from '../guards/rbac.guard';

@ApiTags('Rewards')
@ApiBearerAuth()
@Controller('rewards')
@UseGuards(JwtAuthGuard)
export class RewardsController {
  constructor(private readonly rewardsService: RewardsService) {}

  /**
   * 👤 Profil utilisateur complet
   */
  @Get('profile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Profil utilisateur complet',
    description: 'Récupère le profil complet avec XP, points, badges et statistiques'
  })
  @ApiResponse({
    status: 200,
    description: 'Profil utilisateur récupéré avec succès',
    type: UserProfileResponseDto
  })
  async getUserProfile(@CurrentUser() user: any): Promise<UserProfileResponseDto> {
    return this.rewardsService.getUserProfile(user.id || user.sub);
  }

  /**
   * 📊 Profil d'un autre utilisateur (public)
   */
  @Get('profile/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Profil utilisateur public',
    description: 'Récupère le profil public d\'un autre utilisateur'
  })
  @ApiParam({ name: 'userId', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Profil utilisateur récupéré' })
  async getPublicUserProfile(
    @Param('userId', ParseIntPipe) userId: number
  ): Promise<UserProfileResponseDto> {
    return this.rewardsService.getUserProfile(userId);
  }

  /**
   * 🏆 Leaderboard global
   */
  @Get('leaderboard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Classement général',
    description: 'Récupère le classement des utilisateurs par XP, niveau ou badges'
  })
  @ApiQuery({
    name: 'type',
    enum: ['xp', 'level', 'badges'],
    required: false,
    description: 'Type de classement'
  })
  @ApiQuery({
    name: 'limit',
    type: Number,
    required: false,
    description: 'Nombre d\'utilisateurs à retourner (max 100)'
  })
  @ApiResponse({ status: 200, description: 'Classement récupéré avec succès' })
  async getLeaderboard(
    @Query('type') type: 'xp' | 'level' | 'badges' = 'xp',
    @Query('limit', new ValidationPipe({ transform: true })) limit = 50
  ) {
    const maxLimit = Math.min(Number(limit) || 50, 100);
    return this.rewardsService.getLeaderboard(maxLimit, type);
  }

  /**
   * 📈 Statistiques système (Admin)
   */
  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Statistiques système (Admin)',
    description: 'Récupère les statistiques complètes du système de récompenses'
  })
  @ApiResponse({ status: 200, description: 'Statistiques récupérées avec succès' })
  async getSystemStats() {
    return this.rewardsService.getSystemStats();
  }

  /**
   * ⚡ Attribution XP manuelle (Admin)
   */
  @Post('admin/award-xp')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Attribution XP manuelle (Admin)',
    description: 'Permet à un admin d\'attribuer des XP manuellement à un utilisateur'
  })
  @ApiResponse({ status: 200, description: 'XP attribué avec succès' })
  async awardXpManual(
    @Body() awardXpDto: AwardXpDto,
    @CurrentUser() admin: any
  ) {
    // Cette méthode sera implémentée pour les ajustements admin
    return {
      message: 'Fonctionnalité d\'attribution manuelle en développement',
      data: awardXpDto
    };
  }

  /**
   * 💬 Attribution XP action sociale
   */
  @Post('social/:action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Attribution XP pour action sociale',
    description: 'Attribue des XP pour un commentaire ou un like'
  })
  @ApiParam({
    name: 'action',
    enum: ['comment', 'like'],
    description: 'Type d\'action sociale'
  })
  @ApiResponse({ status: 200, description: 'XP attribué pour action sociale' })
  async awardSocialAction(
    @Param('action') action: 'comment' | 'like',
    @Body() body: { targetId: number; targetType: string },
    @CurrentUser() user: any
  ) {
    return this.rewardsService.awardSocialAction(
      user.id || user.sub,
      action,
      body.targetId,
      body.targetType
    );
  }

  /**
   * 🌅 Attribution bonus connexion quotidienne
   */
  @Post('daily-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bonus connexion quotidienne',
    description: 'Attribue le bonus XP pour la connexion quotidienne'
  })
  @ApiResponse({ status: 200, description: 'Bonus connexion attribué' })
  async awardDailyLogin(
    @CurrentUser() user: any,
    @Body() body: { currentStreak?: number }
  ) {
    return this.rewardsService.awardDailyLogin(
      user.id || user.sub,
      body.currentStreak || 1
    );
  }

  /**
   * 👥 Attribution récompenses parrainage
   */
  @Post('referral')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Récompenses parrainage',
    description: 'Attribue les récompenses pour un parrainage réussi'
  })
  @ApiResponse({ status: 200, description: 'Récompenses parrainage attribuées' })
  async awardReferral(
    @CurrentUser() referrer: any,
    @Body() body: { referredUserId: number }
  ) {
    return this.rewardsService.awardReferral(
      referrer.id || referrer.sub,
      body.referredUserId
    );
  }
}
