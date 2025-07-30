// ========================================================================================
// src/rewards/services/badges.service.ts - EXPLOITATION DE VOS BADGES MIGRÉS
// ========================================================================================

import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { BadgeRarity, RewardSource } from '../enums/reward.enums';

export interface BadgeProgress {
  badgeId: number;
  name: string;
  description: string;
  rarity: BadgeRarity;
  xpRequired: number;
  isUnlocked: boolean;
  progress: number; // Pourcentage (0-100)
  currentValue: number;
  targetValue: number;
  earnedAt?: Date;
}

export interface BadgeUnlock {
  badge: any;
  isNewUnlock: boolean;
  progress: any;
  xpAwarded?: number;
}

@Injectable()
export class BadgesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ========================================
  // DÉBLOCAGE AUTOMATIQUE DE BADGES
  // ========================================

  /**
   * Vérifier et débloquer automatiquement les badges selon vos critères migrés
   */
  async checkAndUnlockBadges(userId: number): Promise<BadgeUnlock[]> {
    // Récupérer l'utilisateur avec ses données
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        user_badges: true,
        user_surveys: { where: { status: 'completed' } },
        xpTransactions: true,
        comments: true,
        likes: true
      }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Récupérer tous les badges disponibles
    const availableBadges = await this.prisma.badge.findMany({
      where: { is_active: true },
      orderBy: { sort_order: 'asc' }
    });

    const unlocks: BadgeUnlock[] = [];
    const unlockedBadgeIds = user.user_badges.map(ub => ub.badge_id);

    for (const badge of availableBadges) {
      // Skip si déjà débloqué
      if (unlockedBadgeIds.includes(badge.id)) {
        continue;
      }

      // Vérifier les critères de déblocage selon vos données migrées
      const meetsConditions = await this.checkBadgeConditions(user, badge);

      if (meetsConditions.isEligible) {
        const newUnlock = await this.unlockBadge(userId, badge.id, meetsConditions.progress);
        unlocks.push({
          badge: newUnlock.badge,
          isNewUnlock: true,
          progress: newUnlock.progress,
          xpAwarded: badge.xp_required * 0.1 // Bonus XP pour déblocage
        });
      }
    }

    return unlocks;
  }

  /**
   * Vérifier les conditions de badge selon vos règles métier
   */
  private async checkBadgeConditions(user: any, badge: any): Promise<{isEligible: boolean, progress: any}> {
    const conditions = badge.conditions || {};
    let progress: any = {};

    // Badges basés sur XP (comme vos badges migrés)
    if (badge.xp_required > 0) {
      progress.xp = {
        current: user.xp,
        required: badge.xp_required,
        percent: Math.min(100, Math.round((user.xp / badge.xp_required) * 100))
      };

      if (user.xp >= badge.xp_required) {
        return { isEligible: true, progress };
      }
    }

    // Badges basés sur participation (selon vos données migrées)
    if (conditions.surveys_completed) {
      const surveysCount = user.user_surveys.length;
      progress.surveys = {
        current: surveysCount,
        required: conditions.surveys_completed,
        percent: Math.min(100, Math.round((surveysCount / conditions.surveys_completed) * 100))
      };

      if (surveysCount >= conditions.surveys_completed) {
        return { isEligible: true, progress };
      }
    }

    // Badges basés sur niveau
    if (conditions.level_required) {
      progress.level = {
        current: user.level,
        required: conditions.level_required,
        percent: Math.min(100, Math.round((user.level / conditions.level_required) * 100))
      };

      if (user.level >= conditions.level_required) {
        return { isEligible: true, progress };
      }
    }

    // Badges basés sur commentaires
    if (conditions.comments_count) {
      const commentsCount = user.comments.length;
      progress.comments = {
        current: commentsCount,
        required: conditions.comments_count,
        percent: Math.min(100, Math.round((commentsCount / conditions.comments_count) * 100))
      };

      if (commentsCount >= conditions.comments_count) {
        return { isEligible: true, progress };
      }
    }

    // Badges basés sur ancienneté
    if (conditions.days_since_registration) {
      const daysSince = Math.floor((Date.now() - user.created_at.getTime()) / (1000 * 60 * 60 * 24));
      progress.days = {
        current: daysSince,
        required: conditions.days_since_registration,
        percent: Math.min(100, Math.round((daysSince / conditions.days_since_registration) * 100))
      };

      if (daysSince >= conditions.days_since_registration) {
        return { isEligible: true, progress };
      }
    }

    return { isEligible: false, progress };
  }

  /**
   * Débloquer un badge pour un utilisateur
   */
  async unlockBadge(userId: number, badgeId: number, progress: any = {}): Promise<BadgeUnlock> {
    return await this.prisma.$transaction(async (tx) => {
      // Vérifier que le badge existe et est actif
      const badge = await tx.badge.findFirst({
        where: { id: badgeId, is_active: true }
      });

      if (!badge) {
        throw new NotFoundException('Badge non trouvé ou inactif');
      }

      // Vérifier que l'utilisateur n'a pas déjà ce badge
      const existingUserBadge = await tx.userBadge.findUnique({
        where: {
          user_id_badge_id: {
            user_id: userId,
            badge_id: badgeId
          }
        }
      });

      if (existingUserBadge) {
        return {
          badge,
          isNewUnlock: false,
          progress: existingUserBadge.progress
        };
      }

      // Créer l'attribution du badge
      const userBadge = await tx.userBadge.create({
        data: {
          user_id: userId,
          badge_id: badgeId,
          earned_at: new Date(),
          progress
        },
        include: { badge: true }
      });

      // Attribution XP bonus pour le déblocage (si configuré)
      if (badge.xp_required > 0) {
        const bonusXp = Math.round(badge.xp_required * 0.1); // 10% en bonus
        await tx.xpTransaction.create({
          data: {
            user_id: userId,
            amount: bonusXp,
            action_type: RewardSource.BADGE_UNLOCK,
            source_type: RewardSource.BADGE_UNLOCK,
            source_id: badgeId,
            description: `Badge débloqué: ${badge.name} (+${bonusXp} XP)`,
            metadata: { badge_id: badgeId, badge_name: badge.name }
          }
        });

        // Mettre à jour XP utilisateur
        await tx.user.update({
          where: { id: userId },
          data: { xp: { increment: bonusXp } }
        });
      }

      // Log audit
      await this.auditService.log(userId, 'badge_unlocked', {
        badge_id: badgeId,
        badge_name: badge.name,
        badge_rarity: badge.rarity,
        progress
      });

      return {
        badge: userBadge.badge,
        isNewUnlock: true,
        progress: userBadge.progress
      };
    });
  }

  // ========================================
  // PROGRESSION DES BADGES
  // ========================================

  /**
   * Obtenir la progression de tous les badges pour un utilisateur
   */
  async getUserBadgeProgress(userId: number): Promise<BadgeProgress[]> {
    const [user, badges, userBadges] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        include: {
          user_surveys: { where: { status: 'completed' } },
          comments: true,
          likes: true
        }
      }),
      this.prisma.badge.findMany({
        where: { is_active: true },
        orderBy: [
          { rarity: 'asc' },
          { xp_required: 'asc' },
          { sort_order: 'asc' }
        ]
      }),
      this.prisma.userBadge.findMany({
        where: { user_id: userId },
        include: { badge: true }
      })
    ]);

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    const unlockedBadgeIds = userBadges.map(ub => ub.badge_id);

    return badges.map(badge => {
      const userBadge = userBadges.find(ub => ub.badge_id === badge.id);
      const isUnlocked = unlockedBadgeIds.includes(badge.id);

      let progress = 0;
      let currentValue = 0;
      let targetValue = 1;

      if (isUnlocked) {
        progress = 100;
        currentValue = targetValue;
      } else {
        // Calculer progression selon les conditions
        const conditions = badge.conditions || {};

        if (badge.xp_required > 0) {
          currentValue = user.xp;
          targetValue = badge.xp_required;
          progress = Math.min(100, Math.round((currentValue / targetValue) * 100));
        } else if (conditions.surveys_completed) {
          currentValue = user.user_surveys.length;
          targetValue = conditions.surveys_completed;
          progress = Math.min(100, Math.round((currentValue / targetValue) * 100));
        } else if (conditions.level_required) {
          currentValue = user.level;
          targetValue = conditions.level_required;
          progress = Math.min(100, Math.round((currentValue / targetValue) * 100));
        } else if (conditions.comments_count) {
          currentValue = user.comments.length;
          targetValue = conditions.comments_count;
          progress = Math.min(100, Math.round((currentValue / targetValue) * 100));
        }
      }

      return {
        badgeId: badge.id,
        name: badge.name,
        description: badge.description,
        rarity: badge.rarity as BadgeRarity,
        xpRequired: badge.xp_required,
        isUnlocked,
        progress,
        currentValue,
        targetValue,
        earnedAt: userBadge?.earned_at
      };
    });
  }

  /**
   * Obtenir les badges récemment débloqués
   */
  async getRecentBadges(userId: number, limit: number = 5): Promise<any[]> {
    return await this.prisma.userBadge.findMany({
      where: { user_id: userId },
      include: { badge: true },
      orderBy: { earned_at: 'desc' },
      take: limit
    });
  }

  // ========================================
  // GESTION ADMIN DES BADGES
  // ========================================

  /**
   * Attribution manuelle de badge par admin
   */
  async adminAwardBadge(
    adminId: number,
    targetUserId: number,
    badgeId: number,
    reason?: string
  ): Promise<BadgeUnlock> {
    const progress = {
      manual_award: true,
      admin_id: adminId,
      reason: reason || 'Attribution manuelle par admin',
      awarded_at: new Date()
    };

    const result = await this.unlockBadge(targetUserId, badgeId, progress);

    // Log audit spécifique admin
    await this.auditService.log(adminId, 'admin_badge_awarded', {
      target_user: targetUserId,
      badge_id: badgeId,
      reason,
      manual_award: true
    });

    return result;
  }

  /**
   * Retirer un badge (admin seulement)
   */
  async adminRemoveBadge(
    adminId: number,
    targetUserId: number,
    badgeId: number,
    reason?: string
  ): Promise<boolean> {
    const userBadge = await this.prisma.userBadge.findUnique({
      where: {
        user_id_badge_id: {
          user_id: targetUserId,
          badge_id: badgeId
        }
      },
      include: { badge: true }
    });

    if (!userBadge) {
      throw new NotFoundException('Badge non trouvé pour cet utilisateur');
    }

    await this.prisma.userBadge.delete({
      where: {
        user_id_badge_id: {
          user_id: targetUserId,
          badge_id: badgeId
        }
      }
    });

    // Log audit
    await this.auditService.log(adminId, 'admin_badge_removed', {
      target_user: targetUserId,
      badge_id: badgeId,
      badge_name: userBadge.badge.name,
      reason: reason || 'Retrait par admin'
    });

    return true;
  }

  /**
   * Créer un nouveau badge (admin)
   */
  async adminCreateBadge(
    adminId: number,
    badgeData: {
      name: string;
      description: string;
      icon?: string;
      color?: string;
      xpRequired: number;
      conditions: any;
      rarity: BadgeRarity;
    }
  ): Promise<any> {
    const badge = await this.prisma.badge.create({
      data: {
        name: badgeData.name,
        description: badgeData.description,
        icon: badgeData.icon,
        color: badgeData.color,
        xp_required: badgeData.xpRequired,
        conditions: badgeData.conditions,
        rarity: badgeData.rarity,
        is_active: true,
        sort_order: await this.getNextSortOrder()
      }
    });

    // Log audit
    await this.auditService.log(adminId, 'badge_created', {
      badge_id: badge.id,
      badge_name: badge.name,
      badge_data: badgeData
    });

    return badge;
  }

  /**
   * Modifier un badge existant (admin)
   */
  async adminUpdateBadge(
    adminId: number,
    badgeId: number,
    updateData: Partial<{
      name: string;
      description: string;
      icon: string;
      color: string;
      xpRequired: number;
      conditions: any;
      rarity: BadgeRarity;
      isActive: boolean;
    }>
  ): Promise<any> {
    const existingBadge = await this.prisma.badge.findUnique({
      where: { id: badgeId }
    });

    if (!existingBadge) {
      throw new NotFoundException('Badge non trouvé');
    }

    const updatedBadge = await this.prisma.badge.update({
      where: { id: badgeId },
      data: {
        ...(updateData.name && { name: updateData.name }),
        ...(updateData.description && { description: updateData.description }),
        ...(updateData.icon && { icon: updateData.icon }),
        ...(updateData.color && { color: updateData.color }),
        ...(updateData.xpRequired !== undefined && { xp_required: updateData.xpRequired }),
        ...(updateData.conditions && { conditions: updateData.conditions }),
        ...(updateData.rarity && { rarity: updateData.rarity }),
        ...(updateData.isActive !== undefined && { is_active: updateData.isActive }),
        updated_at: new Date()
      }
    });

    // Log audit
    await this.auditService.log(adminId, 'badge_updated', {
      badge_id: badgeId,
      previous_data: existingBadge,
      new_data: updateData
    });

    return updatedBadge;
  }

  // ========================================
  // STATISTIQUES ET LEADERBOARDS
  // ========================================

  /**
   * Statistiques globales des badges
   */
  async getBadgeStats(): Promise<any> {
    const [
      totalBadges,
      totalUnlocks,
      badgesByRarity,
      mostPopularBadges,
      recentUnlocks
    ] = await Promise.all([
      // Total badges actifs
      this.prisma.badge.count({ where: { is_active: true } }),

      // Total déblocages
      this.prisma.userBadge.count(),

      // Répartition par rareté
      this.prisma.badge.groupBy({
        by: ['rarity'],
        where: { is_active: true },
        _count: true
      }),

      // Badges les plus débloqués
      this.prisma.userBadge.groupBy({
        by: ['badge_id'],
        _count: true,
        orderBy: { _count: { badge_id: 'desc' } },
        take: 5
      }),

      // Déblocages récents
      this.prisma.userBadge.findMany({
        take: 10,
        orderBy: { earned_at: 'desc' },
        include: {
          badge: { select: { name: true, rarity: true } },
          user: { select: { firstname: true, lastname: true } }
        }
      })
    ]);

    // Enrichir les badges populaires avec les noms
    const enrichedPopularBadges = await Promise.all(
      mostPopularBadges.map(async (item) => {
        const badge = await this.prisma.badge.findUnique({
          where: { id: item.badge_id },
          select: { name: true, rarity: true }
        });
        return {
          badge_id: item.badge_id,
          badge_name: badge?.name,
          badge_rarity: badge?.rarity,
          unlock_count: item._count
        };
      })
    );

    return {
      totalBadges,
      totalUnlocks,
      avgBadgesPerUser: totalUnlocks > 0 ?
        Math.round((totalUnlocks / await this.prisma.user.count({ where: { status: 'active' } })) * 100) / 100 : 0,
      rarityDistribution: badgesByRarity.map(item => ({
        rarity: item.rarity,
        count: item._count
      })),
      mostPopularBadges: enrichedPopularBadges,
      recentUnlocks: recentUnlocks.map(unlock => ({
        user_name: `${unlock.user.firstname} ${unlock.user.lastname}`,
        badge_name: unlock.badge.name,
        badge_rarity: unlock.badge.rarity,
        earned_at: unlock.earned_at
      }))
    };
  }

  /**
   * Leaderboard utilisateurs avec le plus de badges
   */
  async getBadgeLeaderboard(limit: number = 10): Promise<any[]> {
    const topUsers = await this.prisma.user.findMany({
      where: { status: 'active' },
      include: {
        user_badges: {
          include: { badge: true }
        }
      },
      take: limit * 3 // Prendre plus pour filtrer ensuite
    });

    // Calculer scores et trier
    const usersWithScores = topUsers.map(user => {
      const badges = user.user_badges;
      const totalBadges = badges.length;

      // Score pondéré par rareté
      const rarityScore = badges.reduce((score, ub) => {
        switch (ub.badge.rarity) {
          case 'legendary': return score + 100;
          case 'epic': return score + 50;
          case 'rare': return score + 20;
          case 'common': return score + 5;
          default: return score + 1;
        }
      }, 0);

      return {
        user_id: user.id,
        user_name: `${user.firstname} ${user.lastname}`,
        level: user.level,
        xp: user.xp,
        total_badges: totalBadges,
        rarity_score: rarityScore,
        badges_by_rarity: {
          legendary: badges.filter(ub => ub.badge.rarity === 'legendary').length,
          epic: badges.filter(ub => ub.badge.rarity === 'epic').length,
          rare: badges.filter(ub => ub.badge.rarity === 'rare').length,
          common: badges.filter(ub => ub.badge.rarity === 'common').length
        }
      };
    });

    // Trier par score de rareté puis par nombre total
    return usersWithScores
      .sort((a, b) => {
        if (b.rarity_score !== a.rarity_score) {
          return b.rarity_score - a.rarity_score;
        }
        return b.total_badges - a.total_badges;
      })
      .slice(0, limit);
  }

  // ========================================
  // UTILITAIRES PRIVÉS
  // ========================================

  /**
   * Obtenir le prochain sort_order pour un nouveau badge
   */
  private async getNextSortOrder(): Promise<number> {
    const lastBadge = await this.prisma.badge.findFirst({
      orderBy: { sort_order: 'desc' },
      select: { sort_order: true }
    });

    return (lastBadge?.sort_order || 0) + 1;
  }

  /**
   * Valider les conditions de badge
   */
  private validateBadgeConditions(conditions: any): boolean {
    if (!conditions || typeof conditions !== 'object') return true;

    const validKeys = [
      'surveys_completed',
      'level_required',
      'comments_count',
      'days_since_registration',
      'referrals_count',
      'consecutive_days_login'
    ];

    return Object.keys(conditions).every(key => validKeys.includes(key));
  }
}
