// ========================================================================================
// src/rewards/services/xp.service.ts - SYSTÈME XP SELON VOS DONNÉES MIGRÉES
// ========================================================================================

import { Injectable, BadRequestException } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import {
  TransactionType,
  RewardSource,
  XP_CONFIG
} from '../enums/reward.enums';
import { PrismaService } from '../../../prisma/prisma.service';

export interface XpTransaction {
  id: string;
  userId: number;
  amount: number;
  currentXp: number;
  currentLevel: number;
  leveledUp: boolean;
  source: RewardSource;
  description: string;
  metadata?: any;
  createdAt: Date;
}

export interface LevelInfo {
  currentLevel: number;
  currentXp: number;
  nextLevelXp: number;
  xpToNextLevel: number;
  progressPercent: number;
}

@Injectable()
export class XpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ========================================
  // ATTRIBUTION XP SELON VOS RÈGLES MIGRÉES
  // ========================================

  /**
   * Attribuer XP à un utilisateur selon vos règles métier
   * XP = mark * 10 (selon votre migration)
   */
  async awardXp(
    userId: number,
    amount: number,
    source: RewardSource,
    description: string,
    metadata: any = {}
  ): Promise<XpTransaction> {
    // Validation
    if (amount <= 0) {
      throw new BadRequestException('Le montant XP doit être positif');
    }

    if (amount > XP_CONFIG.MAX_SINGLE_AWARD) {
      throw new BadRequestException(`XP maximum dépassé: ${XP_CONFIG.MAX_SINGLE_AWARD}`);
    }

    // Transaction atomique pour XP + niveaux
    return await this.prisma.$transaction(async (tx) => {
      // Récupérer utilisateur actuel
      const currentUser = await tx.user.findUnique({
        where: { id: userId },
        select: { xp: true, level: true, next_level_xp: true }
      });

      if (!currentUser) {
        throw new BadRequestException('Utilisateur non trouvé');
      }

      // Calculer nouveaux XP et niveau
      const newXp = currentUser.xp + amount;
      const levelInfo = this.calculateLevel(newXp);
      const leveledUp = levelInfo.currentLevel > currentUser.level;

      // Mettre à jour utilisateur avec votre logique de niveaux
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          xp: newXp,
          level: levelInfo.currentLevel,
          next_level_xp: levelInfo.nextLevelXp,
        },
      });

      // Créer transaction XP
      const xpTransaction = await tx.xpTransaction.create({
        data: {
          user_id: userId,
          amount,
          action_type: source,
          source_type: source,
          description,
          metadata,
        },
      });

      // Log audit
      await this.auditService.log(userId, 'xp_awarded', {
        amount,
        source,
        new_xp: newXp,
        new_level: levelInfo.currentLevel,
        leveled_up: leveledUp,
      });

      return {
        id: xpTransaction.id.toString(),
        userId: xpTransaction.user_id,
        amount: xpTransaction.amount,
        currentXp: newXp,
        currentLevel: levelInfo.currentLevel,
        leveledUp,
        source: source,
        description: xpTransaction.description,
        metadata: xpTransaction.metadata,
        createdAt: xpTransaction.created_at,
      };
    });
  }

  /**
   * Attribution automatique XP pour sondage selon vos règles
   * XP = mark * 10 (logique de votre migration)
   */
  async awardSurveyXp(userId: number, surveyMark: number): Promise<XpTransaction> {
    const xpAmount = Math.round(surveyMark * 10); // Votre logique migrée

    return await this.awardXp(
      userId,
      xpAmount,
      RewardSource.SURVEY_COMPLETION,
      `Sondage terminé - ${xpAmount} XP`,
      { survey_mark: surveyMark }
    );
  }

  /**
   * Attribution XP quotidienne (selon vos app_settings)
   */
  async awardDailyLoginXp(userId: number): Promise<XpTransaction | null> {
    // Vérifier si déjà connecté aujourd'hui
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const todayXp = await this.prisma.xpTransaction.findFirst({
      where: {
        user_id: userId,
        action_type: RewardSource.DAILY_LOGIN,
        created_at: { gte: today }
      }
    });

    if (todayXp) {
      return null; // Déjà récompensé aujourd'hui
    }

    // Récupérer la valeur depuis app_settings (comme votre ancien système)
    const dailyXpSetting = await this.prisma.appSetting.findUnique({
      where: { key: 'xp_daily_login' }
    });

    const dailyXpAmount = dailyXpSetting ? parseInt(dailyXpSetting.value) : XP_CONFIG.DAILY_LOGIN;

    return await this.awardXp(
      userId,
      dailyXpAmount,
      RewardSource.DAILY_LOGIN,
      `Connexion quotidienne - ${dailyXpAmount} XP`
    );
  }

  // ========================================
  // CALCULS DE NIVEAUX (SELON VOS DONNÉES)
  // ========================================

  /**
   * Calculer niveau selon votre logique migrée
   * Level = Math.floor(xp / 100) + 1
   * Next Level XP = level * 100
   */
  calculateLevel(xp: number): LevelInfo {
    // Votre logique exacte de la migration
    const currentLevel = Math.floor(xp / 100) + 1;
    const nextLevelXp = currentLevel * 100;
    const xpToNextLevel = Math.max(0, nextLevelXp - xp);
    const progressPercent = xpToNextLevel > 0 ?
      Math.round(((xp - ((currentLevel - 1) * 100)) / 100) * 100) : 100;

    return {
      currentLevel,
      currentXp: xp,
      nextLevelXp,
      xpToNextLevel,
      progressPercent: Math.min(100, Math.max(0, progressPercent))
    };
  }

  /**
   * Obtenir informations de niveau utilisateur
   */
  async getUserLevelInfo(userId: number): Promise<LevelInfo> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true }
    });

    if (!user) {
      throw new BadRequestException('Utilisateur non trouvé');
    }

    return this.calculateLevel(user.xp);
  }

  // ========================================
  // MULTIPLICATEURS ET BONUS
  // ========================================

  /**
   * Calculer multiplicateur XP selon badges et niveau
   */
  async calculateXpMultiplier(userId: number): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        level: true,
        user_badges: {
          include: { badge: true },
          where: { badge: { is_active: true } }
        }
      }
    });

    if (!user) return 1.0;

    let multiplier = 1.0;

    // Bonus par niveau (5% par tranche de 10 niveaux)
    multiplier += Math.floor(user.level / 10) * 0.05;

    // Bonus badges premium
    const premiumBadges = user.user_badges.filter(ub =>
      ub.badge.rarity === 'epic' || ub.badge.rarity === 'legendary'
    );
    multiplier += premiumBadges.length * 0.1;

    return Math.min(3.0, multiplier); // Cap à 300%
  }

  /**
   * Attribution XP avec multiplicateurs
   */
  async awardXpWithBonus(
    userId: number,
    baseAmount: number,
    source: RewardSource,
    description: string,
    metadata: any = {}
  ): Promise<XpTransaction> {
    const multiplier = await this.calculateXpMultiplier(userId);
    const finalAmount = Math.round(baseAmount * multiplier);

    const enrichedMetadata = {
      ...metadata,
      base_amount: baseAmount,
      multiplier,
      bonus_applied: multiplier > 1.0
    };

    return await this.awardXp(userId, finalAmount, source, description, enrichedMetadata);
  }

  // ========================================
  // HISTORIQUE ET STATISTIQUES
  // ========================================

  /**
   * Historique XP utilisateur
   */
  async getUserXpHistory(
    userId: number,
    limit: number = 20,
    offset: number = 0
  ): Promise<{transactions: any[], total: number}> {
    const [transactions, total] = await Promise.all([
      this.prisma.xpTransaction.findMany({
        where: { user_id: userId },
        orderBy: { created_at: 'desc' },
        take: limit,
        skip: offset,
        select: {
          id: true,
          amount: true,
          action_type: true,
          source_type: true,
          description: true,
          metadata: true,
          created_at: true
        }
      }),
      this.prisma.xpTransaction.count({
        where: { user_id: userId }
      })
    ]);

    return { transactions, total };
  }

  /**
   * Statistiques XP système
   */
  async getSystemXpStats(): Promise<any> {
    const [
      totalXpAwarded,
      avgXpPerUser,
      topUser,
      xpBySource
    ] = await Promise.all([
      // Total XP distribué
      this.prisma.xpTransaction.aggregate({
        _sum: { amount: true }
      }),

      // Moyenne XP par utilisateur actif
      this.prisma.user.aggregate({
        _avg: { xp: true },
        where: { status: 'active' }
      }),

      // Utilisateur avec le plus d'XP
      this.prisma.user.findFirst({
        where: { status: 'active' },
        orderBy: { xp: 'desc' },
        select: {
          id: true,
          firstname: true,
          lastname: true,
          xp: true,
          level: true
        }
      }),

      // Répartition XP par source
      this.prisma.xpTransaction.groupBy({
        by: ['source_type'],
        _sum: { amount: true },
        _count: true
      })
    ]);

    return {
      totalXpAwarded: totalXpAwarded._sum.amount || 0,
      avgXpPerUser: Math.round(avgXpPerUser._avg.xp || 0),
      topUser,
      distributionBySource: xpBySource.map(item => ({
        source: item.source_type,
        totalXp: item._sum.amount,
        transactionCount: item._count
      }))
    };
  }

  // ========================================
  // GESTION ADMIN
  // ========================================

  /**
   * Attribution manuelle XP par admin
   */
  async adminAwardXp(
    adminId: number,
    targetUserId: number,
    amount: number,
    reason: string
  ): Promise<XpTransaction> {
    return await this.awardXp(
      targetUserId,
      amount,
      RewardSource.ADMIN_AWARD,
      `Attribution manuelle: ${reason}`,
      { admin_id: adminId, manual_award: true }
    );
  }

  /**
   * Ajustement XP par admin (peut être négatif)
   */
  async adminAdjustXp(
    adminId: number,
    targetUserId: number,
    adjustment: number,
    reason: string
  ): Promise<XpTransaction> {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { xp: true, level: true }
    });

    if (!user) {
      throw new BadRequestException('Utilisateur non trouvé');
    }

    const newXp = Math.max(0, user.xp + adjustment);
    const levelInfo = this.calculateLevel(newXp);

    // Transaction atomique pour ajustement
    return await this.prisma.$transaction(async (tx) => {
      // Mettre à jour XP et niveau
      await tx.user.update({
        where: { id: targetUserId },
        data: {
          xp: newXp,
          level: levelInfo.currentLevel,
          next_level_xp: levelInfo.nextLevelXp,
        },
      });

      // Créer transaction d'ajustement
      const xpTransaction = await tx.xpTransaction.create({
        data: {
          user_id: targetUserId,
          amount: adjustment,
          action_type: RewardSource.ADMIN_ADJUSTMENT,
          source_type: RewardSource.ADMIN_ADJUSTMENT,
          description: `Ajustement admin: ${reason}`,
          metadata: {
            admin_id: adminId,
            previous_xp: user.xp,
            adjustment_type: adjustment > 0 ? 'increase' : 'decrease'
          },
        },
      });

      // Log audit
      await this.auditService.log(adminId, 'xp_adjusted', {
        target_user: targetUserId,
        adjustment,
        reason,
        previous_xp: user.xp,
        new_xp: newXp
      });

      return {
        id: xpTransaction.id.toString(),
        userId: xpTransaction.user_id,
        amount: xpTransaction.amount,
        currentXp: newXp,
        currentLevel: levelInfo.currentLevel,
        leveledUp: levelInfo.currentLevel > user.level,
        source: RewardSource.ADMIN_ADJUSTMENT,
        description: xpTransaction.description,
        metadata: xpTransaction.metadata,
        createdAt: xpTransaction.created_at,
      };
    });
  }
}
