// ===== 8. src/rewards/rewards.service.ts - SERVICE PRINCIPAL =====
import { Injectable, Logger, NotFoundException } from '@nestjs/common';


import { BadgesService } from './badges.service';
import { ConfigService } from './config.service';
import { RewardCalculatorService } from './reward-calculator.service';



import { ACTIVITY_REWARD_CONFIG, XP_CONFIG_KEYS, XpActionType, XpSourceType } from '../enums/reward.enums';
import { PrismaService } from '../../../prisma/prisma.service';
import { XpService } from './xp.service';
import { UserProfileResponseDto } from '../dto/reward.dto';

@Injectable()
export class RewardsService {
  private readonly logger = new Logger(RewardsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly xpService: XpService,
    private readonly badgesService: BadgesService,
    private readonly configService: ConfigService,
    private readonly calculatorService: RewardCalculatorService,
    // private readonly auditService: AuditService,
  ) {}

  /**
   * 🎯 MÉTHODE PRINCIPALE - Attribution récompenses sondage
   * Appelée automatiquement depuis le module Surveys
   */
  async awardSurveyCompletion(
    userId: number,
    surveyId: number,
    completionQuality = 1.0
  ): Promise<{
    xpAwarded: number;
    finalXp: number;
    leveledUp: boolean;
    newLevel?: number;
    badgesUnlocked: any[];
  }> {
    try {
      // 1. Récupérer niveau utilisateur
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { level: true, xp: true }
      });

      if (!user) {
        throw new NotFoundException('Utilisateur non trouvé');
      }

      // 2. Calculer récompenses
      const rewards = await this.calculatorService.calculateSurveyRewards(
        userId,
        surveyId,
        completionQuality,
        user.level
      );

      // 3. Attribuer XP
      const xpResult = await this.xpService.awardXp(
        userId,
        rewards.finalXp,
        XpActionType.SURVEY_COMPLETION,
        XpSourceType.SURVEY,
        surveyId,
        `Sondage terminé avec qualité ${Math.round(completionQuality * 100)}%`,
        {
          surveyId,
          baseXp: rewards.xpAwarded,
          bonusMultiplier: rewards.bonusMultiplier,
          completionQuality
        }
      );

      // 4. Vérifier déblocage badges
      let badgesUnlocked: Array<{
        id: number;
        name: string;
        description: string;
        icon: string;
        rarity: string;
        xpRequired: number;
        earnedAt: Date;
      }> = []; // ✅ CORRECTION : Initialisation avec type explicite

      if (xpResult.leveledUp) {
        const badgeResult = await this.badgesService.checkAndUnlockBadges(userId);
        badgesUnlocked = badgeResult.newBadges;
      }

      this.logger.log(`Survey completion rewards: User ${userId} earned ${rewards.finalXp} XP (${xpResult.leveledUp ? 'LEVEL UP!' : 'no level up'})`);

      return {
        xpAwarded: rewards.xpAwarded,
        finalXp: rewards.finalXp,
        leveledUp: xpResult.leveledUp,
        newLevel: xpResult.newLevel,
        badgesUnlocked
      };
    } catch (error) {
      this.logger.error(`Error awarding survey completion for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 🌅 Attribution bonus connexion quotidienne
   */
  async awardDailyLogin(userId: number, currentStreak = 1): Promise<{
    xpAwarded: number;
    streakBonus: number;
    leveledUp: boolean;
    badgesUnlocked: Array<{ // ✅ CORRECTION : Type explicite
      id: number;
      name: string;
      description: string;
      icon: string;
      rarity: string;
      xpRequired: number;
      earnedAt: Date;
    }>;
  }> {
    try {
      // 1. Calculer bonus streak
      const rewards = await this.calculatorService.calculateLoginStreakBonus(currentStreak);

      // 2. Attribuer XP
      const xpResult = await this.xpService.awardXp(
        userId,
        rewards.totalXp,
        XpActionType.DAILY_LOGIN,
        XpSourceType.SYSTEM,
        undefined, // ✅ CORRECTION : undefined au lieu de null
        `Connexion quotidienne - Streak ${currentStreak} jour(s)`,
        { currentStreak, streakBonus: rewards.streakBonus }
      );

      // 3. Vérifier badges
      let badgesUnlocked: Array<{
        id: number;
        name: string;
        description: string;
        icon: string;
        rarity: string;
        xpRequired: number;
        earnedAt: Date;
      }> = []; // ✅ CORRECTION : Initialisation avec type explicite

      if (xpResult.leveledUp) {
        const badgeResult = await this.badgesService.checkAndUnlockBadges(userId);
        badgesUnlocked = badgeResult.newBadges;
      }

      return {
        xpAwarded: rewards.baseXp,
        streakBonus: rewards.streakBonus,
        leveledUp: xpResult.leveledUp,
        badgesUnlocked
      };
    } catch (error) {
      this.logger.error(`Error awarding daily login for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 👥 Attribution récompenses parrainage
   */
  async awardReferral(referrerId: number, referredId: number): Promise<{
    referrerRewards: { xpAwarded: number; leveledUp: boolean };
    referredRewards: { xpAwarded: number; leveledUp: boolean };
  }> {
    try {
      // 1. Récupérer niveau parrain
      const referrer = await this.prisma.user.findUnique({
        where: { id: referrerId },
        select: { level: true }
      });

      if (!referrer) {
        throw new NotFoundException('Utilisateur parrain non trouvé');
      }

      // 2. Calculer récompenses
      const rewards = await this.calculatorService.calculateReferralRewards(referrer.level);

      // 3. Attribuer XP au parrain
      const referrerResult = await this.xpService.awardXp(
        referrerId,
        rewards.referrerXp,
        XpActionType.REFERRAL,
        XpSourceType.USER,
        referredId,
        'Parrainage réussi',
        { referredUserId: referredId }
      );


      // 4. Attribuer XP au nouveau utilisateur
      const referredResult = await this.xpService.awardXp(
        referredId,
        rewards.referredXp,
        XpActionType.REFERRAL,
        XpSourceType.USER,
        referrerId,
        'Bonus inscription via parrainage',
        { referrerId }
      );

      // 5. Vérifier badges pour les deux
      if (referrerResult.leveledUp) {
        await this.badgesService.checkAndUnlockBadges(referrerId);
      }
      if (referredResult.leveledUp) {
        await this.badgesService.checkAndUnlockBadges(referredId);
      }

      this.logger.log(`Referral rewards: Referrer ${referrerId} earned ${rewards.referrerXp} XP, Referred ${referredId} earned ${rewards.referredXp} XP`);

      return {
        referrerRewards: {
          xpAwarded: rewards.referrerXp,
          leveledUp: referrerResult.leveledUp
        },
        referredRewards: {
          xpAwarded: rewards.referredXp,
          leveledUp: referredResult.leveledUp
        }
      };
    } catch (error) {
      this.logger.error(`Error awarding referral rewards:`, error);
      throw error;
    }
  }

  /**
   * 💬 Attribution XP actions sociales (commentaire, like)
   */
  async awardSocialAction(
    userId: number,
    actionType: 'comment' | 'like',
    targetId: number,
    targetType: string
  ): Promise<{ xpAwarded: number; leveledUp: boolean }> {
    try {
      const configKey = actionType === 'comment'
        ? XP_CONFIG_KEYS.COMMENT
        : XP_CONFIG_KEYS.LIKE;

      const xpAmount = await this.configService.getXpValue(configKey);

      if (xpAmount <= 0) {
        return { xpAwarded: 0, leveledUp: false };
      }

      const xpResult = await this.xpService.awardXp(
        userId,
        xpAmount,
        actionType === 'comment' ? XpActionType.COMMENT : XpActionType.LIKE,
        XpSourceType.USER,
        targetId,
        `${actionType} sur ${targetType}`,
        { targetId, targetType }
      );

      if (xpResult.leveledUp) {
        await this.badgesService.checkAndUnlockBadges(userId);
      }

      return {
        xpAwarded: xpAmount,
        leveledUp: xpResult.leveledUp
      };
    } catch (error) {
      this.logger.error(`Error awarding social action ${actionType} for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 👤 Profil utilisateur complet
   */
  async getUserProfile(userId: number): Promise<UserProfileResponseDto> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          firstname: true,
          lastname: true,
          xp: true,
          level: true,
          next_level_xp: true,
          total_points: true,
          available_points: true,
          created_at: true,
          user_badges: {
            include: { badge: true },
            orderBy: { earned_at: 'desc' }
          },
          user_surveys: {
            where: { status: 'completed' },
            select: { id: true }
          }
        }
      });

      if (!user) {
        throw new NotFoundException('Utilisateur non trouvé');
      }

      // Calculs XP et progression
      const xpProgress = user.xp % 100;
      const xpToNextLevel = 100 - xpProgress;
      const daysSinceJoined = Math.floor(
        (Date.now() - user.created_at.getTime()) / (1000 * 60 * 60 * 24)
      );

      // Récupérer tous les badges pour le total
      const totalBadges = await this.prisma.badge.count({
        where: { is_active: true }
      });

      // Calculer login streak (approximation)
      const recentLogins = await this.prisma.xpTransaction.count({
        where: {
          user_id: userId,
          action_type: XpActionType.DAILY_LOGIN,
          created_at: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 7 derniers jours
          }
        }
      });

      return {
        user: {
          id: user.id,
          name: `${user.firstname} ${user.lastname}`,
          level: user.level,
          xp: user.xp
        },
        xp: {
          current: user.xp,
          currentLevelProgress: xpProgress,
          nextLevelRequirement: xpToNextLevel,
          percentage: Math.round((xpProgress / 100) * 100)
        },
        points: {
          total: user.total_points,
          available: user.available_points,
          valueInFCFA: user.available_points
        },
        badges: {
          earned: user.user_badges.length,
          total: totalBadges,
          list: user.user_badges.map(ub => ({
            id: ub.badge.id,
            name: ub.badge.name,
            description: ub.badge.description || '',
            icon: ub.badge.icon || '',
            rarity: ub.badge.rarity,
            xpRequired: ub.badge.xp_required,
            earnedAt: ub.earned_at
          }))
        },
        stats: {
          surveysCompleted: user.user_surveys.length,
          daysSinceJoined,
          loginStreak: recentLogins
        }
      };
    } catch (error) {
      this.logger.error(`Error getting user profile for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 📊 Statistiques système complètes (Admin)
   */
  async getSystemStats(): Promise<{
    users: { total: number; avgLevel: number; avgXp: number };
    xp: { totalAwarded: number; avgPerUser: number; dailyAverage: number };
    badges: { available: number; totalEarned: number; avgPerUser: number };
    activity: { today: number; week: number; month: number };
  }> {
    try {
      const [
        userStats,
        xpStats,
        badgeStats,
        activityStats
      ] = await Promise.all([
        // Stats utilisateurs
        this.prisma.user.aggregate({
          where: { status: 'active' },
          _count: { id: true },
          _avg: { level: true, xp: true }
        }),

        // Stats XP
        this.xpService.getSystemXpStats(),

        // Stats badges
        this.badgesService.getBadgeSystemStats(),

        // Stats activité
        Promise.all([
          this.prisma.xpTransaction.count({
            where: {
              created_at: {
                gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
              }
            }
          }),
          this.prisma.xpTransaction.count({
            where: {
              created_at: {
                gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
              }
            }
          }),
          this.prisma.xpTransaction.count({
            where: {
              created_at: {
                gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
              }
            }
          })
        ])
      ]);

      return {
        users: {
          total: userStats._count.id,
          avgLevel: Math.round(userStats._avg.level || 1),
          avgXp: Math.round(userStats._avg.xp || 0)
        },
        xp: {
          totalAwarded: xpStats.totalXpAwarded,
          avgPerUser: xpStats.avgXpPerUser,
          dailyAverage: Math.round(xpStats.totalXpAwarded / Math.max(userStats._count.id, 1))
        },
        badges: {
          available: badgeStats.activeBadges,
          totalEarned: badgeStats.totalEarned,
          avgPerUser: userStats._count.id > 0
            ? Math.round(badgeStats.totalEarned / userStats._count.id * 100) / 100
            : 0
        },
        activity: {
          today: activityStats[0],
          week: activityStats[1],
          month: activityStats[2]
        }
      };
    } catch (error) {
      this.logger.error('Error getting system stats:', error);
      throw error;
    }
  }

  /**
   * 🏆 Leaderboard global
   */
  async getLeaderboard(limit = 50, type: 'xp' | 'level' | 'badges' = 'xp'): Promise<any[]> {
    try {
      switch (type) {
        case 'xp':
          return await this.xpService.getXpLeaderboard(limit);

        case 'level':
          const levelUsers = await this.prisma.user.findMany({
            where: { status: 'active' },
            orderBy: [
              { level: 'desc' },
              { xp: 'desc' },
              { created_at: 'asc' }
            ],
            take: limit,
            select: {
              id: true,
              firstname: true,
              lastname: true,
              level: true,
              xp: true
            }
          });

          return levelUsers.map((user, index) => ({
            rank: index + 1,
            user: {
              id: user.id,
              name: `${user.firstname} ${user.lastname}`,
              level: user.level
            },
            xp: user.xp,
            level: user.level
          }));

        case 'badges':
          const badgeUsers = await this.prisma.user.findMany({
            where: { status: 'active' },
            include: {
              user_badges: {
                select: { id: true }
              }
            },
            orderBy: { created_at: 'asc' }
          });

          return badgeUsers
            .map(user => ({
              user,
              badgeCount: user.user_badges.length
            }))
            .sort((a, b) => b.badgeCount - a.badgeCount)
            .slice(0, limit)
            .map((item, index) => ({
              rank: index + 1,
              user: {
                id: item.user.id,
                name: `${item.user.firstname} ${item.user.lastname}`,
                level: item.user.level
              },
              xp: item.user.xp,
              badgeCount: item.badgeCount
            }));

        default:
          return [];
      }
    } catch (error) {
      this.logger.error(`Error getting ${type} leaderboard:`, error);
      throw error;
    }
  }



  /**
   * 🎮 Attribution récompenses activité (Quiz/Vote/Debate)
   * Appelée depuis le module Activity
   */
  async awardActivityCompletion(
    userId: number,
    activityId: number,
    activityType: 'quiz' | 'vote' | 'debate',
    score: number = 100,
    baseXp: number = 0,
    metadata?: Record<string, any>
  ): Promise<{
    xpAwarded: number;
    finalXp: number;
    bonusMultiplier: number;
    leveledUp: boolean;
    newLevel?: number;
    badgesUnlocked: any[];
  }> {
    try {
      // 1. Déterminer le type d'action XP
      const actionTypeMap: Record<string, XpActionType> = {
        quiz: XpActionType.QUIZ_COMPLETION,
        vote: XpActionType.VOTE_COMPLETION,
        debate: XpActionType.DEBATE_COMPLETION,
      };
      const actionType = actionTypeMap[activityType];

      // 2. Déterminer le type de source
      const sourceTypeMap: Record<string, XpSourceType> = {
        quiz: XpSourceType.QUIZ,
        vote: XpSourceType.VOTE,
        debate: XpSourceType.DEBATE,
      };
      const sourceType = sourceTypeMap[activityType];

      // 3. Récupérer XP de base depuis config ou utiliser la valeur fournie
      let xpBase = baseXp;
      if (xpBase <= 0) {
        const configKey = `xp_${activityType}_base`;
        xpBase = await this.configService.getXpValue(configKey) || ACTIVITY_REWARD_CONFIG.DEFAULT_XP[activityType.toUpperCase()];
      }

      // 4. Calculer le multiplicateur selon le score (uniquement pour quiz)
      let bonusMultiplier = 1.0;
      if (activityType === 'quiz') {
        const thresholds = ACTIVITY_REWARD_CONFIG.SCORE_THRESHOLDS;
        const multipliers = ACTIVITY_REWARD_CONFIG.SCORE_MULTIPLIERS;

        if (score >= thresholds.PERFECT) {
          bonusMultiplier = multipliers.PERFECT;
        } else if (score >= thresholds.EXCELLENT) {
          bonusMultiplier = multipliers.EXCELLENT;
        } else if (score >= thresholds.GOOD) {
          bonusMultiplier = multipliers.GOOD;
        } else if (score >= thresholds.AVERAGE) {
          bonusMultiplier = multipliers.AVERAGE;
        } else {
          bonusMultiplier = multipliers.POOR;
        }
      }

      // 5. Calculer XP final
      const finalXp = Math.round(xpBase * bonusMultiplier);

      // 6. Attribuer XP via XpService
      const xpResult = await this.xpService.awardXp(
        userId,
        finalXp,
        actionType,
        sourceType,
        activityId,
        `${activityType.charAt(0).toUpperCase() + activityType.slice(1)} terminé${score < 100 ? ` (score: ${score}%)` : ''}`,
        {
          activityId,
          activityType,
          score,
          baseXp: xpBase,
          bonusMultiplier,
          ...metadata,
        }
      );

      // 7. Vérifier déblocage badges si level up
      let badgesUnlocked: Array<{
        id: number;
        name: string;
        description: string;
        icon: string;
        rarity: string;
        xpRequired: number;
        earnedAt: Date;
      }> = [];

      if (xpResult.leveledUp) {
        const badgeResult = await this.badgesService.checkAndUnlockBadges(userId);
        badgesUnlocked = badgeResult.newBadges;
      }

      this.logger.log(
        `Activity completion: User ${userId} earned ${finalXp} XP for ${activityType} ` +
        `(score: ${score}%, multiplier: ${bonusMultiplier}x) ` +
        `${xpResult.leveledUp ? '🎉 LEVEL UP!' : ''}`
      );

      return {
        xpAwarded: xpBase,
        finalXp,
        bonusMultiplier,
        leveledUp: xpResult.leveledUp,
        newLevel: xpResult.newLevel,
        badgesUnlocked,
      };
    } catch (error) {
      this.logger.error(`Error awarding activity completion for user ${userId}:`, error);
      throw error;
    }
  }


}
