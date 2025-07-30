// ========================================================================================
// src/rewards/rewards.service.ts - SERVICE PRINCIPAL D'ORCHESTRATION
// ========================================================================================

import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PointsService } from './services/points.service';
import { XpService } from './services/xp.service';
import { BadgesService } from './services/badges.service';
import { AuditService } from '../audit/audit.service';
import { RewardSource } from './enums/reward.enums';

export interface RewardResult {
  xpAwarded: number;
  pointsAwarded: number;
  fcfaAwarded: number; // 1:1 avec points
  leveledUp: boolean;
  newLevel?: number;
  badgesUnlocked: any[];
  bonusApplied: boolean;
  multiplier: number;
}

export interface UserRewardProfile {
  user: {
    id: number;
    name: string;
    level: number;
    xp: number;
    nextLevelXp: number;
    progressPercent: number;
  };
  points: {
    total: number;
    available: number;
    spent: number;
    valueInFCFA: number; // Direct 1:1
  };
  badges: {
    total: number;
    byRarity: any;
    recent: any[];
    progress: any[];
  };
  stats: {
    surveysCompleted: number;
    totalEarnings: number;
    joinDate: Date;
    lastActivity: Date;
  };
}

@Injectable()
export class RewardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pointsService: PointsService,
    private readonly xpService: XpService,
    private readonly badgesService: BadgesService,
    private readonly auditService: AuditService,
  ) {}

  // ========================================
  // ATTRIBUTION AUTOMATIQUE SELON VOS RÈGLES
  // ========================================

  /**
   * Récompenser un utilisateur pour un sondage terminé
   * Selon votre logique migrée : XP = mark * 10, Points = mark * 100
   */
  async rewardSurveyCompletion(
    userId: number,
    surveyId: number,
    surveyMark: number,
    metadata: any = {}
  ): Promise<RewardResult> {
    // Validation
    if (surveyMark < 0 || surveyMark > 10) {
      throw new BadRequestException('La note du sondage doit être entre 0 et 10');
    }

    // Transaction atomique pour toutes les récompenses
    return await this.prisma.$transaction(async (tx) => {
      // 1. Attribution XP avec bonus potentiels
      const xpMultiplier = await this.xpService.calculateXpMultiplier(userId);
      const baseXp = Math.round(surveyMark * 10); // Votre logique migrée
      const finalXp = Math.round(baseXp * xpMultiplier);

      const xpTransaction = await this.xpService.awardXp(
        userId,
        finalXp,
        RewardSource.SURVEY_COMPLETION,
        `Sondage terminé (note: ${surveyMark}/10)`,
        { survey_id: surveyId, survey_mark: surveyMark, base_xp: baseXp, multiplier: xpMultiplier }
      );

      // 2. Attribution Points (1 point = 1 FCFA)
      const pointsAmount = Math.round(surveyMark * 100); // Votre logique migrée
      const pointsTransaction = await this.pointsService.awardPoints(
        userId,
        pointsAmount,
        RewardSource.SURVEY_COMPLETION,
        `Sondage terminé - ${pointsAmount} FCFA`,
        { survey_id: surveyId, survey_mark: surveyMark }
      );

      // 3. Vérification et déblocage automatique des badges
      const newBadges = await this.badgesService.checkAndUnlockBadges(userId);

      // 4. Calculer bonus streak (connexions consécutives)
      const streakBonus = await this.calculateStreakBonus(userId);
      if (streakBonus.xp > 0) {
        await this.xpService.awardXp(
          userId,
          streakBonus.xp,
          RewardSource.STREAK_BONUS,
          `Bonus streak ${streakBonus.days} jours`,
          { streak_days: streakBonus.days }
        );
      }

      // Log audit complet
      await this.auditService.log(userId, 'survey_reward_completed', {
        survey_id: surveyId,
        survey_mark: surveyMark,
        xp_awarded: finalXp,
        points_awarded: pointsAmount,
        badges_unlocked: newBadges.length,
        multiplier: xpMultiplier,
        streak_bonus: streakBonus
      });

      return {
        xpAwarded: finalXp + streakBonus.xp,
        pointsAwarded: pointsAmount,
        fcfaAwarded: pointsAmount, // 1:1 avec points
        leveledUp: xpTransaction.leveledUp,
        newLevel: xpTransaction.leveledUp ? xpTransaction.currentLevel : undefined,
        badgesUnlocked: newBadges,
        bonusApplied: xpMultiplier > 1.0 || streakBonus.xp > 0,
        multiplier: xpMultiplier
      };
    });
  }

  /**
   * Récompense de connexion quotidienne
   */
  async rewardDailyLogin(userId: number): Promise<RewardResult | null> {
    // Vérifier XP quotidien
    const xpTransaction = await this.xpService.awardDailyLoginXp(userId);

    if (!xpTransaction) {
      return null; // Déjà récompensé aujourd'hui
    }

    // Points bonus pour connexion quotidienne (selon vos app_settings)
    const dailyPointsSetting = await this.prisma.appSetting.findUnique({
      where: { key: 'points_daily_login' }
    });

    const dailyPoints = dailyPointsSetting ? parseInt(dailyPointsSetting.value) : 10;

    const pointsTransaction = await this.pointsService.awardPoints(
      userId,
      dailyPoints,
      RewardSource.DAILY_LOGIN,
      `Connexion quotidienne - ${dailyPoints} FCFA`
    );

    // Vérifier badges potentiels
    const newBadges = await this.badgesService.checkAndUnlockBadges(userId);

    return {
      xpAwarded: xpTransaction.amount,
      pointsAwarded: dailyPoints,
      fcfaAwarded: dailyPoints,
      leveledUp: xpTransaction.leveledUp,
      newLevel: xpTransaction.leveledUp ? xpTransaction.currentLevel : undefined,
      badgesUnlocked: newBadges,
      bonusApplied: false,
      multiplier: 1.0
    };
  }

  /**
   * Récompense de parrainage
   */
  async rewardReferral(referrerId: number, newUserId: number): Promise<RewardResult> {
    // XP parrainage (selon vos app_settings)
    const referralXpSetting = await this.prisma.appSetting.findUnique({
      where: { key: 'xp_referral' }
    });
    const referralXp = referralXpSetting ? parseInt(referralXpSetting.value) : 30;

    // Points parrainage
    const referralPoints = referralXp * 10; // 10x plus de points que XP

    const [xpTransaction, pointsTransaction] = await Promise.all([
      this.xpService.awardXp(
        referrerId,
        referralXp,
        RewardSource.REFERRAL,
        `Parrainage réussi (+${referralXp} XP)`,
        { referred_user: newUserId }
      ),
      this.pointsService.awardPoints(
        referrerId,
        referralPoints,
        RewardSource.REFERRAL,
        `Parrainage réussi - ${referralPoints} FCFA`,
        { referred_user: newUserId }
      )
    ]);

    // Vérifier badges
    const newBadges = await this.badgesService.checkAndUnlockBadges(referrerId);

    return {
      xpAwarded: referralXp,
      pointsAwarded: referralPoints,
      fcfaAwarded: referralPoints,
      leveledUp: xpTransaction.leveledUp,
      newLevel: xpTransaction.leveledUp ? xpTransaction.currentLevel : undefined,
      badgesUnlocked: newBadges,
      bonusApplied: false,
      multiplier: 1.0
    };
  }

  // ========================================
  // PROFIL UTILISATEUR COMPLET
  // ========================================

  /**
   * Obtenir le profil complet de récompenses d'un utilisateur
   */
  async getUserRewardProfile(userId: number): Promise<UserRewardProfile> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        user_badges: {
          include: { badge: true },
          orderBy: { earned_at: 'desc' }
        },
        user_surveys: {
          where: { status: 'completed' },
          select: { points_awarded: true, completed_at: true }
        }
      }
    });

    if (!user) {
      throw new BadRequestException('Utilisateur non trouvé');
    }

    // Informations niveau et progression
    const levelInfo = this.xpService.calculateLevel(user.xp);

    // Statistiques badges par rareté
    const badgesByRarity = user.user_badges.reduce((acc, ub) => {
      const rarity = ub.badge.rarity;
      acc[rarity] = (acc[rarity] || 0) + 1;
      return acc;
    }, {} as any);

    // Progression badges
    const badgeProgress = await this.badgesService.getUserBadgeProgress(userId);

    // Points calculés (spent = total - available)
    const pointsSpent = user.total_points - user.available_points;

    // Gains totaux
    const totalEarnings = user.user_surveys.reduce((sum, us) => sum + (us.points_awarded || 0), 0);

    // Dernière activité
    const lastActivity = user.user_surveys.length > 0 ?
      user.user_surveys[0].completed_at : user.created_at;

    return {
      user: {
        id: user.id,
        name: `${user.firstname} ${user.lastname}`,
        level: user.level,
        xp: user.xp,
        nextLevelXp: levelInfo.nextLevelXp,
        progressPercent: levelInfo.progressPercent
      },
      points: {
        total: user.total_points,
        available: user.available_points,
        spent: pointsSpent,
        valueInFCFA: user.available_points // 1:1 direct
      },
      badges: {
        total: user.user_badges.length,
        byRarity: badgesByRarity,
        recent: user.user_badges.slice(0, 5),
        progress: badgeProgress.filter(bp => !bp.isUnlocked).slice(0, 3)
      },
      stats: {
        surveysCompleted: user.user_surveys.length,
        totalEarnings: totalEarnings,
        joinDate: user.created_at,
        lastActivity: lastActivity
      }
    };
  }

  // ========================================
  // LEADERBOARDS ET STATISTIQUES
  // ========================================

  /**
   * Leaderboard XP
   */
  async getXpLeaderboard(limit: number = 10): Promise<any[]> {
    return await this.prisma.user.findMany({
      where: { status: 'active' },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        xp: true,
        level: true,
        total_points: true,
        user_badges: {
          include: { badge: true },
          where: { badge: { rarity: { in: ['epic', 'legendary'] } } }
        }
      },
      orderBy: [
        { xp: 'desc' },
        { level: 'desc' }
      ],
      take: limit
    });
  }

  /**
   * Leaderboard Points/FCFA
   */
  async getPointsLeaderboard(limit: number = 10): Promise<any[]> {
    const users = await this.prisma.user.findMany({
      where: { status: 'active' },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        level: true,
        total_points: true,
        available_points: true
      },
      orderBy: { total_points: 'desc' },
      take: limit
    });

    return users.map(user => ({
      ...user,
      valueInFCFA: user.available_points, // 1:1
      totalEarnedFCFA: user.total_points // 1:1
    }));
  }

  /**
   * Statistiques système globales
   */
  async getSystemRewardStats(): Promise<any> {
    const [
      totalUsers,
      xpStats,
      pointsStats,
      badgeStats,
      surveyStats
    ] = await Promise.all([
      this.prisma.user.count({ where: { status: 'active' } }),
      this.xpService.getSystemXpStats(),
      this.getSystemPointsStats(),
      this.badgesService.getBadgeStats(),
      this.getSurveyRewardStats()
    ]);

    return {
      users: {
        total: totalUsers,
        avgLevel: Math.round(xpStats.avgXpPerUser / 100) + 1,
        avgXp: xpStats.avgXpPerUser
      },
      xp: xpStats,
      points: pointsStats,
      badges: badgeStats,
      surveys: surveyStats,
      economy: {
        totalFCFAInCirculation: pointsStats.totalPointsAwarded, // 1:1
        avgFCFAPerUser: Math.round(pointsStats.totalPointsAwarded / totalUsers),
        conversionRate: '1 Point = 1 FCFA'
      }
    };
  }

  // ========================================
  // MÉTHODES PRIVÉES UTILITAIRES
  // ========================================

  /**
   * Calculer bonus streak de connexion
   */
  private async calculateStreakBonus(userId: number): Promise<{days: number, xp: number}> {
    // Calculer les jours de connexion consécutifs
    const loginStreak = await this.calculateLoginStreak(userId);

    // Bonus tous les 7 jours
    const streakBonus = Math.floor(loginStreak / 7) * 10;

    return {
      days: loginStreak,
      xp: streakBonus
    };
  }

  /**
   * Calculer la streak de connexion
   */
  private async calculateLoginStreak(userId: number): Promise<number> {
    // Récupérer les connexions récentes depuis XP transactions
    const recentLogins = await this.prisma.xpTransaction.findMany({
      where: {
        user_id: userId,
        action_type: RewardSource.DAILY_LOGIN
      },
      orderBy: { created_at: 'desc' },
      take: 30 // Derniers 30 jours max
    });

    let streak = 0;
    let currentDate = new Date();
    currentDate.setHours(0, 0, 0, 0);

    for (const login of recentLogins) {
      const loginDate = new Date(login.created_at);
      loginDate.setHours(0, 0, 0, 0);

      const diffDays = Math.floor((currentDate.getTime() - loginDate.getTime()) / (1000 * 60 * 60 * 24));

      if (diffDays === streak) {
        streak++;
        currentDate.setDate(currentDate.getDate() - 1);
      } else {
        break;
      }
    }

    return streak;
  }

  /**
   * Statistiques système points
   */
  private async getSystemPointsStats(): Promise<any> {
    const [totalPoints, avgPoints, pendingWithdrawal] = await Promise.all([
      this.prisma.user.aggregate({
        _sum: { total_points: true },
        where: { status: 'active' }
      }),
      this.prisma.user.aggregate({
        _avg: { available_points: true },
        where: { status: 'active' }
      }),
      this.prisma.paymentRequest.aggregate({
        _sum: { amount_requested: true },
        where: { status: { in: ['pending', 'processing'] } }
      })
    ]);

    return {
      totalPointsAwarded: totalPoints._sum.total_points || 0,
      avgPointsPerUser: Math.round(avgPoints._avg.available_points || 0),
      pendingWithdrawalFCFA: Math.round((pendingWithdrawal._sum.amount_requested || 0) / 100)
    };
  }

  /**
   * Statistiques récompenses sondages
   */
  private async getSurveyRewardStats(): Promise<any> {
    const stats = await this.prisma.userSurvey.aggregate({
      _sum: { xp_awarded: true, points_awarded: true },
      _count: true,
      where: { status: 'completed' }
    });

    return {
      totalSurveysCompleted: stats._count,
      totalXpFromSurveys: stats._sum.xp_awarded || 0,
      totalPointsFromSurveys: stats._sum.points_awarded || 0,
      totalFCFAFromSurveys: stats._sum.points_awarded || 0, // 1:1
      avgRewardPerSurvey: stats._count > 0 ?
        Math.round((stats._sum.points_awarded || 0) / stats._count) : 0
    };
  }
}
