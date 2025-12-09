// src/rewards/services/xp-tenant.service.ts
// ================================================================
// SERVICE XP MULTI-TENANT
// Utilise TenantPanelist (schéma existant)
// ================================================================

import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { LEVEL_CONFIG, XpActionType, XpSourceType } from '../enums/reward.enums';
import { PointsActionType } from '../enums/points.enums';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class XpTenantService {
  private readonly logger = new Logger(XpTenantService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ================================================================
  // CALCULS XP/NIVEAU
  // ================================================================

  calculateLevel(xp: number): number {
    const level = Math.floor(xp / LEVEL_CONFIG.XP_PER_LEVEL) + 1;
    return Math.min(level, LEVEL_CONFIG.MAX_LEVEL);
  }

  calculateNextLevelXp(currentLevel: number): number {
    if (currentLevel >= LEVEL_CONFIG.MAX_LEVEL) return 0;
    return currentLevel * LEVEL_CONFIG.XP_PER_LEVEL;
  }

  calculateLevelProgress(xp: number) {
    const currentLevel = this.calculateLevel(xp);
    const xpAtLevelStart = (currentLevel - 1) * LEVEL_CONFIG.XP_PER_LEVEL;
    const xpInCurrentLevel = xp - xpAtLevelStart;
    const xpRequiredForNextLevel = LEVEL_CONFIG.XP_PER_LEVEL;
    const progressPercentage = Math.round((xpInCurrentLevel / xpRequiredForNextLevel) * 100);
    const xpToNextLevel = xpRequiredForNextLevel - xpInCurrentLevel;

    return {
      currentLevel,
      xpInCurrentLevel,
      xpRequiredForNextLevel,
      progressPercentage: Math.min(progressPercentage, 100),
      xpToNextLevel: Math.max(xpToNextLevel, 0),
    };
  }

  // ================================================================
  // GESTION PANELIST TENANT
  // ================================================================

  async getOrCreatePanelist(tenantId: number, userId: number) {
    let panelist = await this.prisma.tenantPanelist.findUnique({
      where: {
        tenant_id_user_id: { tenant_id: tenantId, user_id: userId },
      },
    });

    if (!panelist) {
      panelist = await this.prisma.tenantPanelist.create({
        data: {
          tenant_id: tenantId,
          user_id: userId,
          status: 'active',
          total_points: 0,
          available_points: 0,
          xp: 0,
          level: 1,
          surveys_completed: 0,
          activities_completed: 0,
        },
      });
      this.logger.log(`✅ Created TenantPanelist for user ${userId} on tenant ${tenantId}`);
    }

    return panelist;
  }

  // ================================================================
  // ATTRIBUTION XP
  // ================================================================

  async awardXp(
    tenantId: number,
    userId: number,
    amount: number,
    actionType: XpActionType,
    sourceType: XpSourceType,
    sourceId?: number,
    description?: string,
    metadata?: any
  ): Promise<{
    xpAwarded: number;
    newXpTotal: number;
    leveledUp: boolean;
    oldLevel: number;
    newLevel: number;
    nextLevelXp: number;
  }> {
    if (amount <= 0) {
      throw new BadRequestException('Le montant XP doit être positif');
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Récupérer ou créer TenantPanelist
      let panelist = await tx.tenantPanelist.findUnique({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
      });

      if (!panelist) {
        panelist = await tx.tenantPanelist.create({
          data: {
            tenant_id: tenantId,
            user_id: userId,
            status: 'active',
            total_points: 0,
            available_points: 0,
            xp: 0,
            level: 1,
          },
        });
      }

      const oldLevel = panelist.level;
      const newXpTotal = panelist.xp + amount;
      const newLevel = this.calculateLevel(newXpTotal);
      const nextLevelXp = this.calculateNextLevelXp(newLevel);
      const leveledUp = newLevel > oldLevel;

      // 2. Mettre à jour TenantPanelist
      await tx.tenantPanelist.update({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
        data: {
          xp: newXpTotal,
          level: newLevel,
          last_activity_at: new Date(),
        },
      });

      // 3. Enregistrer XpTransaction
      await tx.xpTransaction.create({
        data: {
          user_id: userId,
          tenant_id: tenantId,
          amount,
          action_type: actionType,
          source_type: sourceType,
          source_id: sourceId,
          description: description || `XP pour ${actionType}`,
          metadata: metadata || {},
        },
      });

      if (leveledUp) {
        this.logger.log(`🎉 User ${userId} leveled up on tenant ${tenantId}: ${oldLevel} → ${newLevel}`);
      }

      return { xpAwarded: amount, newXpTotal, leveledUp, oldLevel, newLevel, nextLevelXp };
    });
  }

  // ================================================================
  // ATTRIBUTION POINTS
  // ================================================================

  async awardPoints(
    tenantId: number,
    userId: number,
    amount: number,
    actionType: string,
    sourceType?: string,
    sourceId?: number,
    description?: string,
    metadata?: any
  ): Promise<{
    pointsAwarded: number;
    newTotalPoints: number;
    newAvailablePoints: number;
  }> {
    if (amount <= 0) {
      throw new BadRequestException('Le montant de points doit être positif');
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Récupérer ou créer TenantPanelist
      let panelist = await tx.tenantPanelist.findUnique({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
      });

      if (!panelist) {
        panelist = await tx.tenantPanelist.create({
          data: {
            tenant_id: tenantId,
            user_id: userId,
            status: 'active',
            total_points: 0,
            available_points: 0,
            xp: 0,
            level: 1,
          },
        });
      }

      const newTotalPoints = panelist.total_points + amount;
      const newAvailablePoints = panelist.available_points + amount;

      // 2. Mettre à jour TenantPanelist
      const updated = await tx.tenantPanelist.update({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
        data: {
          total_points: newTotalPoints,
          available_points: newAvailablePoints,
          last_activity_at: new Date(),
        },
      });

      // 3. Enregistrer TenantPointTransaction
      await tx.tenantPointTransaction.create({
        data: {
          panelist_id: updated.id,
          amount,
          type: 'credit',
          action_type: actionType,
          source_type: sourceType,
          source_id: sourceId,
          balance_after: newAvailablePoints,
          description: description || `Points pour ${actionType}`,
          metadata: metadata || {},
        },
      });

      return { pointsAwarded: amount, newTotalPoints, newAvailablePoints };
    });
  }

  // ================================================================
  // RÉCUPÉRATION DONNÉES
  // ================================================================

  async getPanelistProfile(tenantId: number, userId: number) {
    const panelist = await this.getOrCreatePanelist(tenantId, userId);
    const progress = this.calculateLevelProgress(panelist.xp);

    return {
      id: panelist.id,
      status: panelist.status,
      points: {
        total: panelist.total_points,
        available: panelist.available_points,
        valueInFCFA: panelist.available_points,
      },
      xp: {
        total: panelist.xp,
        level: panelist.level,
        progress,
      },
      stats: {
        surveysCompleted: panelist.surveys_completed,
        activitiesCompleted: panelist.activities_completed,
        lastActivityAt: panelist.last_activity_at,
        joinedAt: panelist.joined_at,
      },
    };
  }

  async getXpHistory(tenantId: number, userId: number, limit = 50, offset = 0) {
    const [transactions, total, totalXp] = await Promise.all([
      this.prisma.xpTransaction.findMany({
        where: { user_id: userId, tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.xpTransaction.count({
        where: { user_id: userId, tenant_id: tenantId },
      }),
      this.prisma.xpTransaction.aggregate({
        where: { user_id: userId, tenant_id: tenantId },
        _sum: { amount: true },
      }),
    ]);

    return { transactions, total, totalXpEarned: totalXp._sum.amount || 0 };
  }

  async getLeaderboard(tenantId: number, limit = 100, type: 'xp' | 'level' | 'points' = 'xp') {
    const orderByField = type === 'points' ? 'total_points' : type === 'level' ? 'level' : 'xp';

    const panelists = await this.prisma.tenantPanelist.findMany({
      where: {
        tenant_id: tenantId,
        status: 'active',
        [orderByField]: { gt: 0 },
      },
      orderBy: [{ [orderByField]: 'desc' }, { joined_at: 'asc' }],
      take: limit,
      include: {
        user: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true },
        },
      },
    });

    return panelists.map((p, i) => ({
      rank: i + 1,
      user: {
        id: p.user.id,
        name: `${p.user.firstname} ${p.user.lastname}`.trim(),
        avatar: p.user.avatar_url,
      },
      xp: p.xp,
      level: p.level,
      points: p.total_points,
    }));
  }

  // ================================================================
  // INCRÉMENTS STATS
  // ================================================================

  async incrementSurveysCompleted(tenantId: number, userId: number) {
    await this.prisma.tenantPanelist.update({
      where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
      data: { surveys_completed: { increment: 1 }, last_activity_at: new Date() },
    });
  }

  async incrementActivitiesCompleted(tenantId: number, userId: number) {
    await this.prisma.tenantPanelist.update({
      where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
      data: { activities_completed: { increment: 1 }, last_activity_at: new Date() },
    });
  }

  // ================================================================
  // RECALCUL NIVEAU (Admin)
  // ================================================================

  async recalculateLevel(tenantId: number, userId: number) {
    const panelist = await this.prisma.tenantPanelist.findUnique({
      where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
    });

    if (!panelist) {
      throw new BadRequestException('Panéliste non trouvé');
    }

    const correctLevel = this.calculateLevel(panelist.xp);

    if (correctLevel !== panelist.level) {
      await this.prisma.tenantPanelist.update({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
        data: { level: correctLevel },
      });

      this.logger.log(`🔄 Recalculated level for user ${userId}: ${panelist.level} → ${correctLevel}`);
    }

    return { oldLevel: panelist.level, newLevel: correctLevel, xp: panelist.xp };
  }

  async recalculateAllLevels(tenantId: number) {
    const panelists = await this.prisma.tenantPanelist.findMany({
      where: { tenant_id: tenantId },
    });

    let updated = 0;
    for (const panelist of panelists) {
      const correctLevel = this.calculateLevel(panelist.xp);
      if (correctLevel !== panelist.level) {
        await this.prisma.tenantPanelist.update({
          where: { id: panelist.id },
          data: { level: correctLevel },
        });
        updated++;
      }
    }

    this.logger.log(`🔄 Recalculated ${updated}/${panelists.length} panelists on tenant ${tenantId}`);
    return { total: panelists.length, updated };
  }

  // ================================================================
  // AJUSTEMENT ADMIN
  // ================================================================

  async adminAdjustXp(
    tenantId: number,
    userId: number,
    amount: number, // Peut être négatif
    reason: string,
    adminId: number
  ) {
    return await this.prisma.$transaction(async (tx) => {
      const panelist = await tx.tenantPanelist.findUnique({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
      });

      if (!panelist) {
        throw new BadRequestException('Panéliste non trouvé');
      }

      const newXp = Math.max(0, panelist.xp + amount);
      const newLevel = this.calculateLevel(newXp);

      await tx.tenantPanelist.update({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
        data: { xp: newXp, level: newLevel },
      });

      await tx.xpTransaction.create({
        data: {
          user_id: userId,
          tenant_id: tenantId,
          amount,
          action_type: 'ADMIN_ADJUSTMENT',
          source_type: 'ADMIN',
          source_id: adminId,
          description: `Ajustement admin: ${reason}`,
          metadata: { admin_id: adminId, reason },
        },
      });

      this.logger.log(`🔧 Admin ${adminId} adjusted XP for user ${userId}: ${amount > 0 ? '+' : ''}${amount}`);

      return {
        oldXp: panelist.xp,
        newXp,
        oldLevel: panelist.level,
        newLevel,
        adjustment: amount,
      };
    });
  }

  async adminAdjustPoints(
    tenantId: number,
    userId: number,
    amount: number, // Peut être négatif
    reason: string,
    adminId: number
  ) {
    return await this.prisma.$transaction(async (tx) => {
      const panelist = await tx.tenantPanelist.findUnique({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
      });

      if (!panelist) {
        throw new BadRequestException('Panéliste non trouvé');
      }

      const type = amount >= 0 ? 'credit' : 'debit';
      const actionType = amount >= 0 ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT';

      // Pour les débits, vérifier qu'on ne passe pas en négatif
      const newTotalPoints = panelist.total_points + amount;
      const newAvailablePoints = Math.max(0, panelist.available_points + amount);

      await tx.tenantPanelist.update({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
        data: {
          total_points: newTotalPoints,
          available_points: newAvailablePoints,
        },
      });

      await tx.tenantPointTransaction.create({
        data: {
          panelist_id: panelist.id,
          amount: Math.abs(amount),
          type,
          action_type: actionType,
          source_type: 'ADMIN',
          source_id: adminId,
          balance_after: newAvailablePoints,
          description: `Ajustement admin: ${reason}`,
          metadata: { admin_id: adminId, reason },
        },
      });

      this.logger.log(`🔧 Admin ${adminId} adjusted points for user ${userId}: ${amount > 0 ? '+' : ''}${amount}`);

      return {
        oldTotalPoints: panelist.total_points,
        newTotalPoints,
        oldAvailablePoints: panelist.available_points,
        newAvailablePoints,
        adjustment: amount,
      };
    });
  }
}
