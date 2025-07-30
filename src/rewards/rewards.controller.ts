// ========================================================================================
// CONTROLLERS REWARDS - API COMPLÈTE
// ========================================================================================

// ===== src/rewards/rewards.controller.ts =====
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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../auth/guards/rbac.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RewardsService } from './rewards.service';

@ApiTags('rewards')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('rewards')
export class RewardsController {
  constructor(private readonly rewardsService: RewardsService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Obtenir le profil complet de récompenses utilisateur' })
  @ApiResponse({ status: 200, description: 'Profil utilisateur avec XP, points, badges' })
  async getUserProfile(@CurrentUser() user: any) {
    return await this.rewardsService.getUserRewardProfile(user.userId);
  }

  @Get('profile/:userId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @ApiOperation({ summary: 'Obtenir le profil de récompenses d\'un utilisateur (Admin)' })
  async getUserProfileById(@Param('userId', ParseIntPipe) userId: number) {
    return await this.rewardsService.getUserRewardProfile(userId);
  }

  @Post('daily-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Réclamer la récompense de connexion quotidienne' })
  @ApiResponse({ status: 200, description: 'Récompense quotidienne attribuée' })
  async claimDailyReward(@CurrentUser() user: any) {
    const result = await this.rewardsService.rewardDailyLogin(user.userId);

    if (!result) {
      return {
        success: false,
        message: 'Récompense quotidienne déjà réclamée aujourd\'hui'
      };
    }

    return {
      success: true,
      message: 'Récompense quotidienne réclamée !',
      reward: result
    };
  }

  @Get('leaderboard/xp')
  @ApiOperation({ summary: 'Classement des utilisateurs par XP' })
  @ApiResponse({ status: 200, description: 'Top utilisateurs par XP' })
  async getXpLeaderboard(@Query('limit', ParseIntPipe) limit: number = 10) {
    return await this.rewardsService.getXpLeaderboard(Math.min(limit, 50));
  }

  @Get('leaderboard/points')
  @ApiOperation({ summary: 'Classement des utilisateurs par Points/FCFA' })
  @ApiResponse({ status: 200, description: 'Top utilisateurs par Points' })
  async getPointsLeaderboard(@Query('limit', ParseIntPipe) limit: number = 10) {
    return await this.rewardsService.getPointsLeaderboard(Math.min(limit, 50));
  }

  @Get('stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({ summary: 'Statistiques globales du système de récompenses (Admin)' })
  async getSystemStats() {
    return await this.rewardsService.getSystemRewardStats();
  }

  @Post('admin/award/:userId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Attribuer des récompenses manuellement (Admin)' })
  async adminAwardReward(
    @CurrentUser() admin: any,
    @Param('userId', ParseIntPipe) targetUserId: number,
    @Body() awardData: {
      xp?: number;
      points?: number;
      reason: string;
    }
  ) {
    // Logique d'attribution manuelle par admin
    const results = [];

    if (awardData.xp && awardData.xp > 0) {
      const xpResult = await this.rewardsService['xpService'].adminAwardXp(
        admin.userId,
        targetUserId,
        awardData.xp,
        awardData.reason
      );
      results.push({ type: 'xp', result: xpResult });
    }

    if (awardData.points && awardData.points > 0) {
      const pointsResult = await this.rewardsService['pointsService'].awardPoints(
        targetUserId,
        awardData.points,
        'ADMIN_AWARD',
        `Attribution manuelle: ${awardData.reason}`,
        { admin_id: admin.userId }
      );
      results.push({ type: 'points', result: pointsResult });
    }

    return {
      success: true,
      message: 'Récompenses attribuées avec succès',
      awards: results
    };
  }
}

// ===== src/rewards/points.controller.ts =====
@ApiTags('rewards/points')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('rewards/points')
export class PointsController {
  constructor(private readonly pointsService: PointsService) {}

  @Get('balance')
  @ApiOperation({ summary: 'Obtenir le solde de points utilisateur' })
  async getBalance(@CurrentUser() user: any) {
    return await this.pointsService.getUserBalance(user.userId);
  }

  @Get('history')
  @ApiOperation({ summary: 'Historique des transactions de points' })
  async getHistory(
    @CurrentUser() user: any,
    @Query('limit', ParseIntPipe) limit: number = 20,
    @Query('offset', ParseIntPipe) offset: number = 0
  ) {
    return await this.pointsService.getUserTransactionHistory(user.userId, limit, offset);
  }

  @Post('reserve-for-withdrawal')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Réserver des points pour retrait (interface Payments)' })
  async reserveForWithdrawal(
    @CurrentUser() user: any,
    @Body() reservationData: {
      amount: number;
      paymentMethodId: number;
    }
  ) {
    return await this.pointsService.reservePointsForWithdrawal(
      user.userId,
      reservationData.amount,
      reservationData.paymentMethodId
    );
  }

  @Post('confirm-withdrawal/:reservationId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirmer un retrait de points (appelé par module Payments)' })
  async confirmWithdrawal(
    @CurrentUser() user: any,
    @Param('reservationId') reservationId: string
  ) {
    return await this.pointsService.confirmWithdrawal(user.userId, reservationId);
  }

  @Post('cancel-withdrawal/:reservationId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Annuler une réservation de points' })
  async cancelWithdrawal(
    @CurrentUser() user: any,
    @Param('reservationId') reservationId: string
  ) {
    return await this.pointsService.cancelWithdrawal(user.userId, reservationId);
  }

  @Get('conversion-rate')
  @ApiOperation({ summary: 'Obtenir le taux de conversion points/FCFA' })
  async getConversionRate() {
    return {
      rate: '1:1',
      description: '1 Point = 1 FCFA',
      minWithdrawal: 100, // 100 FCFA minimum
      maxWithdrawal: 100000 // 100,000 FCFA maximum
    };
  }

  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({ summary: 'Statistiques des points système (Admin)' })
  async getPointsStats() {
    return await this.pointsService.getSystemPointsStats();
  }
}

// ===== src/rewards/xp.controller.ts =====
@ApiTags('rewards/xp')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('rewards/xp')
export class XpController {
  constructor(private readonly xpService: XpService) {}

  @Get('level-info')
  @ApiOperation({ summary: 'Informations de niveau utilisateur' })
  async getLevelInfo(@CurrentUser() user: any) {
    return await this.xpService.getUserLevelInfo(user.userId);
  }

  @Get('history')
  @ApiOperation({ summary: 'Historique des gains XP' })
  async getXpHistory(
    @CurrentUser() user: any,
    @Query('limit', ParseIntPipe) limit: number = 20,
    @Query('offset', ParseIntPipe) offset: number = 0
  ) {
    return await this.xpService.getUserXpHistory(user.userId, limit, offset);
  }

  @Get('multiplier')
  @ApiOperation({ summary: 'Calculer le multiplicateur XP actuel' })
  async getMultiplier(@CurrentUser() user: any) {
    const multiplier = await this.xpService.calculateXpMultiplier(user.userId);
    return {
      multiplier,
      bonusPercent: Math.round((multiplier - 1) * 100),
      description: multiplier > 1 ? 'Bonus actif grâce aux badges et niveau' : 'Aucun bonus actuel'
    };
  }

  @Post('admin/award/:userId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Attribuer XP manuellement (Admin)' })
  async adminAwardXp(
    @CurrentUser() admin: any,
    @Param('userId', ParseIntPipe) targetUserId: number,
    @Body() awardData: {
      amount: number;
      reason: string;
    }
  ) {
    return await this.xpService.adminAwardXp(
      admin.userId,
      targetUserId,
      awardData.amount,
      awardData.reason
    );
  }

  @Post('admin/adjust/:userId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ajuster XP utilisateur (Admin - peut être négatif)' })
  async adminAdjustXp(
    @CurrentUser() admin: any,
    @Param('userId', ParseIntPipe) targetUserId: number,
    @Body() adjustData: {
      adjustment: number; // Peut être négatif
      reason: string;
    }
  ) {
    return await this.xpService.adminAdjustXp(
      admin.userId,
      targetUserId,
      adjustData.adjustment,
      adjustData.reason
    );
  }

  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({ summary: 'Statistiques XP système (Admin)' })
  async getXpStats() {
    return await this.xpService.getSystemXpStats();
  }
}

// ===== src/rewards/badges.controller.ts =====
@ApiTags('rewards/badges')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('rewards/badges')
export class BadgesController {
  constructor(private readonly badgesService: BadgesService) {}

  @Get('my-badges')
  @ApiOperation({ summary: 'Mes badges débloqués' })
  async getMyBadges(@CurrentUser() user: any) {
    const userBadges = await this.prisma.userBadge.findMany({
      where: { user_id: user.userId },
      include: { badge: true },
      orderBy: { earned_at: 'desc' }
    });

    return {
      total: userBadges.length,
      badges: userBadges,
      byRarity: userBadges.reduce((acc, ub) => {
        const rarity = ub.badge.rarity;
        acc[rarity] = (acc[rarity] || 0) + 1;
        return acc;
      }, {} as any)
    };
  }

  @Get('progress')
  @ApiOperation({ summary: 'Progression vers les badges non débloqués' })
  async getBadgeProgress(@CurrentUser() user: any) {
    return await this.badgesService.getUserBadgeProgress(user.userId);
  }

  @Get('available')
  @ApiOperation({ summary: 'Tous les badges disponibles' })
  async getAvailableBadges() {
    return await this.prisma.badge.findMany({
      where: { is_active: true },
      orderBy: [
        { rarity: 'asc' },
        { xp_required: 'asc' },
        { sort_order: 'asc' }
      ]
    });
  }

  @Get('recent')
  @ApiOperation({ summary: 'Badges récemment débloqués' })
  async getRecentBadges(
    @CurrentUser() user: any,
    @Query('limit', ParseIntPipe) limit: number = 5
  ) {
    return await this.badgesService.getRecentBadges(user.userId, limit);
  }

  @Get('leaderboard')
  @ApiOperation({ summary: 'Classement par badges' })
  async getBadgeLeaderboard(@Query('limit', ParseIntPipe) limit: number = 10) {
    return await this.badgesService.getBadgeLeaderboard(Math.min(limit, 50));
  }

  @Post('admin/create')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @ApiOperation({ summary: 'Créer un nouveau badge (Admin)' })
  async adminCreateBadge(
    @CurrentUser() admin: any,
    @Body() badgeData: {
      name: string;
      description: string;
      icon?: string;
      color?: string;
      xpRequired: number;
      conditions: any;
      rarity: 'common' | 'rare' | 'epic' | 'legendary';
    }
  ) {
    return await this.badgesService.adminCreateBadge(admin.userId, badgeData);
  }

  @Post('admin/award/:userId/:badgeId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Attribuer un badge manuellement (Admin)' })
  async adminAwardBadge(
    @CurrentUser() admin: any,
    @Param('userId', ParseIntPipe) targetUserId: number,
    @Param('badgeId', ParseIntPipe) badgeId: number,
    @Body() awardData: { reason?: string }
  ) {
    return await this.badgesService.adminAwardBadge(
      admin.userId,
      targetUserId,
      badgeId,
      awardData.reason
    );
  }

  @Delete('admin/remove/:userId/:badgeId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['delete'])
  @ApiOperation({ summary: 'Retirer un badge (Admin)' })
  async adminRemoveBadge(
    @CurrentUser() admin: any,
    @Param('userId', ParseIntPipe) targetUserId: number,
    @Param('badgeId', ParseIntPipe) badgeId: number,
    @Body() removeData: { reason?: string }
  ) {
    return await this.badgesService.adminRemoveBadge(
      admin.userId,
      targetUserId,
      badgeId,
      removeData.reason
    );
  }

  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({ summary: 'Statistiques badges système (Admin)' })
  async getBadgeStats() {
    return await this.badgesService.getBadgeStats();
  }
}
