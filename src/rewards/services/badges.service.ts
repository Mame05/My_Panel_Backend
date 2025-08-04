// ===== 6. src/rewards/services/badges.service.ts =====
import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';

import { BadgeRarity, BadgeCategory } from '../enums/reward.enums';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class BadgesService {
  private readonly logger = new Logger(BadgesService.name);

  constructor(
    private readonly prisma: PrismaService,
    // private readonly auditService: AuditService,
  ) {}

  /**
   * 🏆 Vérification et déblocage automatique des badges
   * Appelé après chaque gain d'XP ou level up
   */
  async checkAndUnlockBadges(userId: number): Promise<{
    newBadges: Array<{
      id: number;
      name: string;
      description: string;
      icon: string;
      rarity: string;
      xpRequired: number;
      earnedAt: Date;
    }>; // ✅ CORRECTION : Type explicite au lieu de any[]
    totalBadges: number;
  }> {
    try {
      // 1. Récupérer l'utilisateur avec ses stats
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          xp: true,
          level: true,
          created_at: true,
          user_badges: {
            select: { badge_id: true }
          },
          user_surveys: {
            where: { status: 'completed' },
            select: { id: true }
          },
          xpTransactions: {
            select: { action_type: true }
          }
        }
      });

      if (!user) {
        throw new NotFoundException('Utilisateur non trouvé');
      }

      // 2. IDs des badges déjà obtenus
      const earnedBadgeIds = user.user_badges.map(ub => ub.badge_id);

      // 3. Récupérer tous les badges disponibles non encore obtenus
      const availableBadges = await this.prisma.badge.findMany({
        where: {
          is_active: true,
          id: { notIn: earnedBadgeIds }
        },
        orderBy: { xp_required: 'asc' }
      });

      // 4. Calculer les stats utilisateur pour les conditions
      const userStats = this.calculateUserStats(user);

      // 5. Vérifier chaque badge
      const newBadges: Array<{
        id: number;
        name: string;
        description: string;
        icon: string;
        rarity: string;
        xpRequired: number;
        earnedAt: Date;
      }> = []; // ✅ CORRECTION : Initialisation avec type explicite

      for (const badge of availableBadges) {
        if (await this.checkBadgeConditions(badge, user, userStats)) {
          const unlockedBadge = await this.unlockBadge(userId, badge.id);
          newBadges.push(unlockedBadge);
        }
      }

      this.logger.debug(`Badge check for user ${userId}: ${newBadges.length} new badges unlocked`);

      return {
        newBadges,
        totalBadges: earnedBadgeIds.length + newBadges.length
      };
    } catch (error) {
      this.logger.error(`Error checking badges for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 🔓 Débloquer un badge spécifique
   */
  async unlockBadge(userId: number, badgeId: number): Promise<{
    id: number;
    name: string;
    description: string;
    icon: string;
    rarity: string;
    xpRequired: number;
    earnedAt: Date;
  }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // 1. Vérifier que le badge existe et n'est pas déjà obtenu
        const existingUserBadge = await tx.userBadge.findUnique({
          where: {
            user_id_badge_id: { user_id: userId, badge_id: badgeId }
          }
        });

        if (existingUserBadge) {
          throw new BadRequestException('Badge déjà obtenu');
        }

        const badge = await tx.badge.findUnique({
          where: { id: badgeId, is_active: true }
        });

        if (!badge) {
          throw new NotFoundException('Badge non trouvé ou inactif');
        }

        // 2. Créer l'association user_badge
        const userBadge = await tx.userBadge.create({
          data: {
            user_id: userId,
            badge_id: badgeId,
            progress: { earned: true }
          }
        });

        // 3. Log d'audit
        // await this.auditService.log(
        //   userId,
        //   'badge_unlocked',
        //   'user_badge',
        //   userBadge.id,
        //   {
        //     badgeId,
        //     badgeName: badge.name,
        //     badgeRarity: badge.rarity,
        //     xpRequired: badge.xp_required
        //   }
        // );

        this.logger.log(`Badge unlocked: ${badge.name} for user ${userId}`);

        return {
          id: badge.id,
          name: badge.name,
          description: badge.description || '',
          icon: badge.icon || '',
          rarity: badge.rarity,
          xpRequired: badge.xp_required,
          earnedAt: userBadge.earned_at
        };
      });
    } catch (error) {
      this.logger.error(`Error unlocking badge ${badgeId} for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 📊 Profil badges utilisateur
   */
  async getUserBadges(userId: number): Promise<{
    earned: any[];
    available: any[];
    stats: {
      totalEarned: number;
      totalAvailable: number;
      completionRate: number;
      rareityBreakdown: Record<string, number>;
    };
  }> {
    try {
      const [earnedBadges, allBadges] = await Promise.all([
        // Badges obtenus
        this.prisma.userBadge.findMany({
          where: { user_id: userId },
          include: { badge: true },
          orderBy: { earned_at: 'desc' }
        }),

        // Tous les badges disponibles
        this.prisma.badge.findMany({
          where: { is_active: true },
          orderBy: { xp_required: 'asc' }
        })
      ]);

      const earnedBadgeIds = new Set(earnedBadges.map(ub => ub.badge_id));
      const availableBadges = allBadges.filter(badge => !earnedBadgeIds.has(badge.id));

      // Récupérer l'utilisateur pour calculer la progression
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          xp: true,
          level: true,
          created_at: true,
          user_surveys: {
            where: { status: 'completed' },
            select: { id: true }
          }
        }
      });

      const userStats = user ? this.calculateUserStats(user) : null;

      // Calculer la progression pour les badges disponibles
      const availableWithProgress = await Promise.all(
        availableBadges.map(async (badge) => {
          const progress = userStats ? await this.calculateBadgeProgress(badge, user, userStats) : 0;
          return {
            id: badge.id,
            name: badge.name,
            description: badge.description,
            icon: badge.icon,
            rarity: badge.rarity,
            xpRequired: badge.xp_required,
            progress: Math.min(progress, 100),
            conditions: badge.conditions
          };
        })
      );

      // Statistiques par rareté
      const rarityBreakdown: Record<string, number> = {};
      earnedBadges.forEach(ub => {
        const rarity = ub.badge.rarity;
        rarityBreakdown[rarity] = (rarityBreakdown[rarity] || 0) + 1;
      });

      return {
        earned: earnedBadges.map(ub => ({
          id: ub.badge.id,
          name: ub.badge.name,
          description: ub.badge.description,
          icon: ub.badge.icon,
          rarity: ub.badge.rarity,
          xpRequired: ub.badge.xp_required,
          earnedAt: ub.earned_at
        })),
        available: availableWithProgress,
        stats: {
          totalEarned: earnedBadges.length,
          totalAvailable: allBadges.length,
          completionRate: allBadges.length > 0 ? Math.round((earnedBadges.length / allBadges.length) * 100) : 0,
          rareityBreakdown: rarityBreakdown
        }
      };
    } catch (error) {
      this.logger.error(`Error getting badges for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 🏆 Liste de tous les badges (admin)
   */
  async getAllBadges(includeInactive = false): Promise<any[]> {
    try {
      const badges = await this.prisma.badge.findMany({
        where: includeInactive ? {} : { is_active: true },
        include: {
          user_badges: {
            select: { id: true }
          }
        },
        orderBy: [
          { rarity: 'asc' },
          { xp_required: 'asc' }
        ]
      });

      return badges.map(badge => ({
        id: badge.id,
        name: badge.name,
        description: badge.description,
        icon: badge.icon,
        color: badge.color,
        rarity: badge.rarity,
        xpRequired: badge.xp_required,
        conditions: badge.conditions,
        isActive: badge.is_active,
        sortOrder: badge.sort_order,
        earnedCount: badge.user_badges.length,
        createdAt: badge.created_at
      }));
    } catch (error) {
      this.logger.error('Error getting all badges:', error);
      throw error;
    }
  }

  /**
   * 🔍 Vérification des conditions de badge
   */
  private async checkBadgeConditions(badge: any, user: any, userStats: any): Promise<boolean> {
    try {
      // 1. Vérification XP requis (condition de base)
      if (user.xp < badge.xp_required) {
        return false;
      }

      // 2. Vérification conditions avancées (JSON)
      if (!badge.conditions || Object.keys(badge.conditions).length === 0) {
        return true; // Seulement XP requis
      }

      const conditions = typeof badge.conditions === 'string'
        ? JSON.parse(badge.conditions)
        : badge.conditions;

      // 3. Vérifier chaque condition
      for (const [key, value] of Object.entries(conditions)) {
        if (!this.checkSingleCondition(key, value, userStats)) {
          return false;
        }
      }

      return true;
    } catch (error) {
      this.logger.error(`Error checking conditions for badge ${badge.id}:`, error);
      return false;
    }
  }

  /**
   * ✅ Vérification d'une condition individuelle
   */
  private checkSingleCondition(conditionKey: string, expectedValue: any, userStats: any): boolean {
    switch (conditionKey) {
      case 'min_level':
        return userStats.level >= expectedValue;

      case 'min_surveys_completed':
        return userStats.surveysCompleted >= expectedValue;

      case 'min_days_active':
        return userStats.daysActive >= expectedValue;

      case 'min_comments':
        return userStats.commentsCount >= expectedValue;

      case 'min_likes_given':
        return userStats.likesGiven >= expectedValue;

      case 'min_referrals':
        return userStats.referralsCount >= expectedValue;

      case 'streak_days':
        return userStats.loginStreak >= expectedValue;

      default:
        this.logger.warn(`Unknown badge condition: ${conditionKey}`);
        return false;
    }
  }

  /**
   * 📊 Calcul des statistiques utilisateur
   */
  private calculateUserStats(user: any): any {
    const now = new Date();
    const createdAt = new Date(user.created_at);
    const daysActive = Math.floor((now.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24));

    // Compter les actions par type
    const actionCounts: Record<string, number> = {};
    user.xpTransactions?.forEach((tx: any) => {
      actionCounts[tx.action_type] = (actionCounts[tx.action_type] || 0) + 1;
    });

    return {
      level: user.level,
      xp: user.xp,
      daysActive,
      surveysCompleted: user.user_surveys?.length || 0,
      commentsCount: actionCounts['comment'] || 0,
      likesGiven: actionCounts['like'] || 0,
      referralsCount: actionCounts['referral'] || 0,
      loginStreak: actionCounts['daily_login'] || 0, // Approximation
      totalActions: Object.values(actionCounts).reduce((sum: number, count: number) => sum + count, 0)
    };
  }

  /**
   * 📈 Calcul de la progression vers un badge
   */
  private async calculateBadgeProgress(badge: any, user: any, userStats: any): Promise<number> {
    try {
      // 1. Progression XP (condition de base)
      const xpProgress = Math.min((user.xp / badge.xp_required) * 100, 100);

      // 2. Si pas de conditions avancées, retourner progression XP
      if (!badge.conditions || Object.keys(badge.conditions).length === 0) {
        return xpProgress;
      }

      const conditions = typeof badge.conditions === 'string'
        ? JSON.parse(badge.conditions)
        : badge.conditions;

      // 3. Calculer la progression pour chaque condition
      const conditionProgresses: number[] = [xpProgress];

      for (const [key, value] of Object.entries(conditions)) {
        const progress = this.calculateConditionProgress(key, value as number, userStats);
        conditionProgresses.push(progress);
      }

      // 4. Retourner la progression minimale (toutes conditions doivent être remplies)
      return Math.min(...conditionProgresses);
    } catch (error) {
      this.logger.error(`Error calculating progress for badge ${badge.id}:`, error);
      return 0;
    }
  }

  /**
   * 📊 Calcul progression condition individuelle
   */
  private calculateConditionProgress(conditionKey: string, expectedValue: number, userStats: any): number {
    let currentValue = 0;

    switch (conditionKey) {
      case 'min_level':
        currentValue = userStats.level;
        break;
      case 'min_surveys_completed':
        currentValue = userStats.surveysCompleted;
        break;
      case 'min_days_active':
        currentValue = userStats.daysActive;
        break;
      case 'min_comments':
        currentValue = userStats.commentsCount;
        break;
      case 'min_likes_given':
        currentValue = userStats.likesGiven;
        break;
      case 'min_referrals':
        currentValue = userStats.referralsCount;
        break;
      case 'streak_days':
        currentValue = userStats.loginStreak;
        break;
      default:
        return 0;
    }

    return Math.min((currentValue / expectedValue) * 100, 100);
  }

  /**
   * 📊 Statistiques badges système (admin)
   */
  async getBadgeSystemStats(): Promise<{
    totalBadges: number;
    activeBadges: number;
    totalEarned: number;
    mostPopular: { name: string; earnedCount: number }[];
    rareityDistribution: Record<string, number>;
    recentUnlocks: any[];
  }> {
    try {
      const [allBadges, recentUnlocks] = await Promise.all([
        this.prisma.badge.findMany({
          include: {
            user_badges: {
              select: { id: true, earned_at: true }
            }
          }
        }),

        this.prisma.userBadge.findMany({
          take: 10,
          orderBy: { earned_at: 'desc' },
          include: {
            badge: { select: { name: true, rarity: true }},
            user: { select: { firstname: true, lastname: true }}
          }
        })
      ]);

      const activeBadges = allBadges.filter(b => b.is_active);
      const totalEarned = allBadges.reduce((sum, badge) => sum + badge.user_badges.length, 0);

      // Badges les plus populaires
      const mostPopular = allBadges
        .map(badge => ({
          name: badge.name,
          earnedCount: badge.user_badges.length
        }))
        .sort((a, b) => b.earnedCount - a.earnedCount)
        .slice(0, 5);

      // Distribution par rareté
      const rareityDistribution: Record<string, number> = {};
      activeBadges.forEach(badge => {
        rareityDistribution[badge.rarity] = (rareityDistribution[badge.rarity] || 0) + 1;
      });

      return {
        totalBadges: allBadges.length,
        activeBadges: activeBadges.length,
        totalEarned,
        mostPopular,
        rareityDistribution,
        recentUnlocks: recentUnlocks.map(unlock => ({
          badgeName: unlock.badge.name,
          badgeRarity: unlock.badge.rarity,
          userName: `${unlock.user.firstname} ${unlock.user.lastname}`,
          earnedAt: unlock.earned_at
        }))
      };
    } catch (error) {
      this.logger.error('Error getting badge system stats:', error);
      throw error;
    }
  }
}
