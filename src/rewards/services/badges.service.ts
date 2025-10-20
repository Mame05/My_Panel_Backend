// ===== 6. src/rewards/services/badges.service.ts - AVEC CRUD =====
import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { BadgeRarity, BadgeCategory } from '../enums/reward.enums';
import { PrismaService } from '../../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

// DTOs
export interface CreateBadgeDto {
  name: string;
  description: string;
  icon: string;
  image_url?: string;
  color: string;
  xp_required: number;
  criteria?: any;
  rarity: BadgeRarity;
  is_active: boolean;
  sort_order?: number;
}

export interface UpdateBadgeDto {
  name?: string;
  description?: string;
  icon?: string;
  image_url?: string;
  color?: string;
  xp_required?: number;
  criteria?: any;
  rarity?: BadgeRarity;
  is_active?: boolean;
  sort_order?: number;
}

@Injectable()
export class BadgesService {
  private readonly logger = new Logger(BadgesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 🏆 Récupérer tous les badges d'un utilisateur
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
      // 1. Badges obtenus
      const earnedBadges = await this.prisma.userBadge.findMany({
        where: {
          user_id: userId,
          is_visible: true
        },
        include: {
          badge: true
        },
        orderBy: {
          earned_at: 'desc'
        }
      });

      // 2. Tous les badges disponibles
      const allBadges = await this.prisma.badge.findMany({
        where: { is_active: true },
        orderBy: { sort_order: 'asc' }
      });

      // 3. Badges non obtenus
      const earnedBadgeIds = earnedBadges.map(ub => ub.badge_id);
      const availableBadges = allBadges.filter(b => !earnedBadgeIds.includes(b.id));

      // 4. Stats
      const rareityBreakdown: Record<string, number> = {};
      earnedBadges.forEach(ub => {
        const rarity = ub.badge.rarity;
        rareityBreakdown[rarity] = (rareityBreakdown[rarity] || 0) + 1;
      });

      const totalEarned = earnedBadges.length;
      const totalAvailable = allBadges.length;
      const completionRate = totalAvailable > 0 ? Math.round((totalEarned / totalAvailable) * 100) : 0;

      return {
        earned: earnedBadges.map(ub => ({
          id: ub.badge.id,
          name: ub.badge.name,
          description: ub.badge.description,
          icon: ub.badge.icon,
          image_url: ub.badge.image_url,
          color: ub.badge.color,
          rarity: ub.badge.rarity,
          xpRequired: ub.badge.xp_required,
          earnedAt: ub.earned_at,
          progress: 100
        })),
        available: availableBadges.map(b => ({
          id: b.id,
          name: b.name,
          description: b.description,
          icon: b.icon,
          image_url: b.image_url,
          color: b.color,
          rarity: b.rarity,
          xpRequired: b.xp_required,
          progress: 0
        })),
        stats: {
          totalEarned,
          totalAvailable,
          completionRate,
          rareityBreakdown
        }
      };
    } catch (error) {
      this.logger.error(`Error getting badges for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 📋 Récupérer tous les badges (Admin)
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
        orderBy: { sort_order: 'asc' }
      });

      return badges.map(badge => ({
        ...badge,
        earnedCount: badge.user_badges.length
      }));
    } catch (error) {
      this.logger.error('Error getting all badges:', error);
      throw error;
    }
  }

  /**
   * 🔍 NOUVEAU - Récupérer un badge par ID
   */
  async getBadgeById(badgeId: number): Promise<any> {
    try {
      const badge = await this.prisma.badge.findUnique({
        where: { id: badgeId },
        include: {
          user_badges: {
            select: { id: true }
          }
        }
      });

      if (!badge) {
        throw new NotFoundException(`Badge ${badgeId} non trouvé`);
      }

      return {
        ...badge,
        earnedCount: badge.user_badges.length
      };
    } catch (error) {
      this.logger.error(`Error getting badge ${badgeId}:`, error);
      throw error;
    }
  }

  /**
   * ➕ NOUVEAU - Créer un badge
   */
  async createBadge(dto: CreateBadgeDto): Promise<any> {
    try {
      // Validation
      if (!dto.name || dto.name.trim().length === 0) {
        throw new BadRequestException('Le nom du badge est requis');
      }

      if (dto.xp_required < 0) {
        throw new BadRequestException('L\'XP requis doit être positif');
      }

      // Créer le badge
      const badge = await this.prisma.badge.create({
        data: {
          name: dto.name.trim(),
          description: dto.description?.trim() || '',
          icon: dto.icon || 'military_tech',
          image_url: dto.image_url || null,
          color: dto.color || '#f97316',
          xp_required: dto.xp_required,
          criteria: dto.criteria || {},
          rarity: dto.rarity,
          is_active: dto.is_active ?? true,
          sort_order: dto.sort_order ?? 0
        }
      });

      this.logger.log(`Badge created: ${badge.name} (ID: ${badge.id})`);

      return badge;
    } catch (error) {
      this.logger.error('Error creating badge:', error);
      throw error;
    }
  }

  /**
   * ✏️ NOUVEAU - Mettre à jour un badge
   */
  async updateBadge(badgeId: number, dto: UpdateBadgeDto): Promise<any> {
    try {
      // Vérifier existence
      const existing = await this.prisma.badge.findUnique({
        where: { id: badgeId }
      });

      if (!existing) {
        throw new NotFoundException(`Badge ${badgeId} non trouvé`);
      }

      // Validation
      if (dto.xp_required !== undefined && dto.xp_required < 0) {
        throw new BadRequestException('L\'XP requis doit être positif');
      }

      // Construire les données à mettre à jour
      const updateData: any = {};
      if (dto.name !== undefined) updateData.name = dto.name.trim();
      if (dto.description !== undefined) updateData.description = dto.description.trim();
      if (dto.icon !== undefined) updateData.icon = dto.icon;
      if (dto.image_url !== undefined) updateData.image_url = dto.image_url || null;
      if (dto.color !== undefined) updateData.color = dto.color;
      if (dto.xp_required !== undefined) updateData.xp_required = dto.xp_required;
      if (dto.criteria !== undefined) updateData.criteria = dto.criteria;
      if (dto.rarity !== undefined) updateData.rarity = dto.rarity;
      if (dto.is_active !== undefined) updateData.is_active = dto.is_active;
      if (dto.sort_order !== undefined) updateData.sort_order = dto.sort_order;

      // Mettre à jour
      const badge = await this.prisma.badge.update({
        where: { id: badgeId },
        data: {
          ...updateData,
          updated_at: new Date()
        }
      });

      this.logger.log(`Badge updated: ${badge.name} (ID: ${badge.id})`);

      return badge;
    } catch (error) {
      this.logger.error(`Error updating badge ${badgeId}:`, error);
      throw error;
    }
  }

  /**
   * 🗑️ NOUVEAU - Supprimer un badge
   */
  async deleteBadge(badgeId: number): Promise<void> {
    try {
      // Vérifier existence
      const badge = await this.prisma.badge.findUnique({
        where: { id: badgeId },
        include: {
          user_badges: {
            select: { id: true }
          }
        }
      });

      if (!badge) {
        throw new NotFoundException(`Badge ${badgeId} non trouvé`);
      }

      // Vérifier si déjà attribué
      if (badge.user_badges.length > 0) {
        throw new BadRequestException(
          `Impossible de supprimer le badge "${badge.name}" car il a déjà été attribué à ${badge.user_badges.length} utilisateur(s)`
        );
      }

      // Supprimer
      await this.prisma.badge.delete({
        where: { id: badgeId }
      });

      this.logger.log(`Badge deleted: ${badge.name} (ID: ${badgeId})`);
    } catch (error) {
      this.logger.error(`Error deleting badge ${badgeId}:`, error);
      throw error;
    }
  }

  /**
   * 🔄 NOUVEAU - Toggle statut actif/inactif
   */
  async toggleBadgeActive(badgeId: number, isActive: boolean): Promise<any> {
    try {
      const badge = await this.prisma.badge.update({
        where: { id: badgeId },
        data: {
          is_active: isActive,
          updated_at: new Date()
        }
      });

      this.logger.log(`Badge ${badge.name} ${isActive ? 'activated' : 'deactivated'}`);

      return badge;
    } catch (error) {
      this.logger.error(`Error toggling badge ${badgeId}:`, error);
      throw error;
    }
  }

  /**
   * 🎁 Débloquer un badge pour un utilisateur
   */
  async unlockBadge(userId: number, badgeId: number): Promise<any> {
    try {
      // Vérifier si déjà débloqué
      const existing = await this.prisma.userBadge.findFirst({
        where: {
          user_id: userId,
          badge_id: badgeId
        }
      });

      if (existing) {
        throw new BadRequestException('Badge déjà débloqué pour cet utilisateur');
      }

      // Débloquer
      const userBadge = await this.prisma.userBadge.create({
        data: {
          user_id: userId,
          badge_id: badgeId,
          earned_at: new Date(),
          is_visible: true,
          progress_data: Prisma.JsonNull
        },
        include: {
          badge: true,
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              level: true
            }
          }
        }
      });

      this.logger.log(`Badge ${badgeId} unlocked for user ${userId}`);

      return userBadge;
    } catch (error) {
      this.logger.error(`Error unlocking badge ${badgeId} for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * ✅ Vérifier et débloquer badges automatiquement
   */
  async checkAndUnlockBadges(userId: number): Promise<{
    newBadges: any[];
    message: string;
  }> {
    try {
      // Récupérer utilisateur avec son XP
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { xp: true }
      });

      if (!user) {
        throw new NotFoundException('Utilisateur non trouvé');
      }

      // Récupérer badges déjà obtenus
      const earnedBadges = await this.prisma.userBadge.findMany({
        where: { user_id: userId },
        select: { badge_id: true }
      });

      const earnedBadgeIds = earnedBadges.map(ub => ub.badge_id);

      // Trouver badges éligibles
      const eligibleBadges = await this.prisma.badge.findMany({
        where: {
          is_active: true,
          xp_required: { lte: user.xp },
          id: { notIn: earnedBadgeIds }
        }
      });

      // Débloquer les badges éligibles
      const newBadges = [];
      for (const badge of eligibleBadges) {
        const userBadge = await this.prisma.userBadge.create({
          data: {
            user_id: userId,
            badge_id: badge.id,
            earned_at: new Date(),
            is_visible: true
          },
          include: { badge: true }
        });

        const newBadges: Array<{
          id: number;
          name: string;
          description: string | null;
          icon: string | null;
          rarity: string;
          xpRequired: number;
          earnedAt: Date;
        }> = [];
      }

      if (newBadges.length > 0) {
        this.logger.log(`${newBadges.length} new badge(s) unlocked for user ${userId}`);
      }

      return {
        newBadges,
        message: newBadges.length > 0
          ? `${newBadges.length} nouveau(x) badge(s) débloqué(s) !`
          : 'Aucun nouveau badge débloqué'
      };
    } catch (error) {
      this.logger.error(`Error checking badges for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 📊 Statistiques système badges
   */
  async getBadgeSystemStats(): Promise<any> {
    try {
      const [totalBadges, activeBadges, totalEarned, badgesWithCounts, recentUnlocks] = await Promise.all([
        // Total badges
        this.prisma.badge.count(),

        // Badges actifs
        this.prisma.badge.count({ where: { is_active: true } }),

        // Total attributions
        this.prisma.userBadge.count(),

        // Badges avec compteurs
        this.prisma.badge.findMany({
          include: {
            user_badges: {
              select: { id: true }
            }
          },
          orderBy: { xp_required: 'asc' }
        }),

        // Déblocages récents
        this.prisma.userBadge.findMany({
          take: 10,
          orderBy: { earned_at: 'desc' },
          include: {
            badge: {
              select: { name: true, rarity: true }
            },
            user: {
              select: { firstname: true, lastname: true }
            }
          }
        })
      ]);

      // Most popular badges
      const mostPopular = badgesWithCounts
        .sort((a, b) => b.user_badges.length - a.user_badges.length)
        .slice(0, 5)
        .map(b => ({
          name: b.name,
          earnedCount: b.user_badges.length
        }));

      // Rarity distribution
      const rareityDistribution: Record<string, number> = {};
      badgesWithCounts.forEach(badge => {
        const rarity = badge.rarity;
        rareityDistribution[rarity] = (rareityDistribution[rarity] || 0) + badge.user_badges.length;
      });

      return {
        totalBadges,
        activeBadges,
        totalEarned,
        mostPopular,
        rareityDistribution,
        recentUnlocks: recentUnlocks.map(ub => ({
          badgeName: ub.badge.name,
          badgeRarity: ub.badge.rarity,
          userName: `${ub.user.firstname} ${ub.user.lastname}`,
          earnedAt: ub.earned_at
        }))
      };
    } catch (error) {
      this.logger.error('Error getting badge system stats:', error);
      throw error;
    }
  }
}