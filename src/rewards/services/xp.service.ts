// ===== 5. src/rewards/services/xp.service.ts =====
import { Injectable, Logger, BadRequestException } from '@nestjs/common';

import { XpActionType, XpSourceType, LEVEL_CONFIG } from '../enums/reward.enums';
import { LeaderboardDto } from '../dto/reward.dto';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class XpService {
  private readonly logger = new Logger(XpService.name);

  constructor(
    private readonly prisma: PrismaService,
    // private readonly auditService: AuditService,
  ) {}

  /**
   * ⚡ Attribution XP avec gestion automatique des niveaux
   */
  async awardXp(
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

    try {
      return await this.prisma.$transaction(async (tx) => {
        // 1. Récupérer l'utilisateur actuel
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, xp: true, level: true, next_level_xp: true }
        });

        if (!user) {
          throw new BadRequestException('Utilisateur non trouvé');
        }

        const oldLevel = user.level;
        const oldXp = user.xp;
        const newXpTotal = oldXp + amount;

        // 2. Calculer le nouveau niveau
        const newLevel = this.calculateLevel(newXpTotal);
        const nextLevelXp = this.calculateNextLevelXp(newLevel);
        const leveledUp = newLevel > oldLevel;

        // 3. Mettre à jour l'utilisateur
        await tx.user.update({
          where: { id: userId },
          data: {
            xp: newXpTotal,
            level: newLevel,
            next_level_xp: nextLevelXp,
          }
        });

        // 4. Enregistrer la transaction XP
        await tx.xpTransaction.create({
          data: {
            user_id: userId,
            amount,
            action_type: actionType,
            source_type: sourceType,
            source_id: sourceId,
            description: description || `XP attribué pour ${actionType}`,
            metadata: metadata || {}
          }
        });

        // 5. Log d'audit
        // await this.auditService.log(
        //   userId,
        //   'xp_awarded',
        //   'xp_transaction',
        //   null,
        //   {
        //     amount,
        //     actionType,
        //     sourceType,
        //     sourceId,
        //     oldXp,
        //     newXpTotal,
        //     oldLevel,
        //     newLevel,
        //     leveledUp
        //   }
        // );

        this.logger.debug(`XP awarded: ${amount} to user ${userId}. ${oldXp} -> ${newXpTotal} (Level ${oldLevel} -> ${newLevel})`);

        return {
          xpAwarded: amount,
          newXpTotal,
          leveledUp,
          oldLevel,
          newLevel,
          nextLevelXp
        };
      });
    } catch (error) {
      this.logger.error(`Error awarding XP to user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 📊 Récupération historique XP utilisateur
   */
  async getUserXpHistory(
    userId: number,
    limit = 50,
    offset = 0
  ): Promise<{
    transactions: any[];
    total: number;
    summary: {
      totalXpEarned: number;
      transactionCount: number;
      topActions: { action: string; count: number; totalXp: number }[];
    };
  }> {
    try {
      const [transactions, total, summary] = await Promise.all([
        // Transactions paginées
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
            source_id: true,
            description: true,
            created_at: true,
            metadata: true
          }
        }),

        // Total count
        this.prisma.xpTransaction.count({
          where: { user_id: userId }
        }),

        // Summary stats
        this.prisma.xpTransaction.groupBy({
          by: ['action_type'],
          where: { user_id: userId },
          _sum: { amount: true },
          _count: { action_type: true },
          orderBy: { _sum: { amount: 'desc' } },
          take: 5
        })
      ]);

      const totalXpEarned = await this.prisma.xpTransaction.aggregate({
        where: { user_id: userId },
        _sum: { amount: true }
      });

      return {
        transactions,
        total,
        summary: {
          totalXpEarned: totalXpEarned._sum.amount || 0,
          transactionCount: total,
          topActions: summary.map(s => ({
            action: s.action_type,
            count: s._count.action_type,
            totalXp: s._sum.amount || 0
          }))
        }
      };
    } catch (error) {
      this.logger.error(`Error getting XP history for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 🏆 Leaderboard XP
   */
  async getXpLeaderboard(limit = 100): Promise<LeaderboardDto[]> {
    try {
      const users = await this.prisma.user.findMany({
        where: {
          status: 'active',
          xp: { gt: 0 }
        },
        orderBy: [
          { xp: 'desc' },
          { level: 'desc' },
          { created_at: 'asc' }
        ],
        take: limit,
        select: {
          id: true,
          firstname: true,
          lastname: true,
          xp: true,
          level: true,
          user_badges: {
            select: { id: true }
          }
        }
      });

      return users.map((user, index) => ({
        rank: index + 1,
        user: {
          id: user.id,
          name: `${user.firstname} ${user.lastname}`,
          level: user.level
        },
        xp: user.xp,
        badgeCount: user.user_badges.length
      }));
    } catch (error) {
      this.logger.error('Error getting XP leaderboard:', error);
      throw error;
    }
  }

  /**
   * 🔢 Calcul du niveau basé sur l'XP
   * Formule: level = floor(xp / 100) + 1
   */
  private calculateLevel(xp: number): number {
    const level = Math.floor(xp / LEVEL_CONFIG.XP_PER_LEVEL) + 1;
    return Math.min(level, LEVEL_CONFIG.MAX_LEVEL);
  }

  /**
   * 🎯 Calcul XP requis pour le niveau suivant
   */
  private calculateNextLevelXp(currentLevel: number): number {
    if (currentLevel >= LEVEL_CONFIG.MAX_LEVEL) {
      return 0; // Niveau max atteint
    }
    return currentLevel * LEVEL_CONFIG.XP_PER_LEVEL;
  }

  /**
   * 📊 Statistiques XP système
   */
  async getSystemXpStats(): Promise<{
    totalXpAwarded: number;
    totalTransactions: number;
    avgXpPerUser: number;
    topActions: { action: string; count: number; totalXp: number }[];
    dailyStats: { date: string; xpAwarded: number; transactions: number }[];
  }> {
    try {
      // 1. Stats totales séparées pour éviter les conflits de types
      const totalXpAwarded = await this.prisma.xpTransaction.aggregate({
        _sum: { amount: true }
      });

      const totalCount = await this.prisma.xpTransaction.count();

      const activeUsersCount = await this.prisma.user.count({
        where: { status: 'active' }
      });

      // 2. Top actions
      const topActions = await this.prisma.xpTransaction.groupBy({
        by: ['action_type'],
        _sum: { amount: true },
        _count: { action_type: true },
        orderBy: { _sum: { amount: 'desc' } },
        take: 10
      });

      // 3. Stats quotidiennes (derniers 30 jours)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const dailyTransactions = await this.prisma.xpTransaction.findMany({
        where: {
          created_at: {
            gte: thirtyDaysAgo
          }
        },
        select: {
          amount: true,
          created_at: true
        }
      });

      // Grouper par jour
      const dailyGroups: Record<string, { xpAwarded: number; transactions: number }> = {};

      dailyTransactions.forEach(tx => {
        const date = tx.created_at.toISOString().split('T')[0]; // YYYY-MM-DD
        if (!dailyGroups[date]) {
          dailyGroups[date] = { xpAwarded: 0, transactions: 0 };
        }
        dailyGroups[date].xpAwarded += tx.amount;
        dailyGroups[date].transactions += 1;
      });

      const dailyStats = Object.entries(dailyGroups)
        .map(([date, stats]) => ({
          date,
          xpAwarded: stats.xpAwarded,
          transactions: stats.transactions
        }))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 30);

      return {
        totalXpAwarded: totalXpAwarded._sum.amount || 0,
        totalTransactions: totalCount,
        avgXpPerUser: activeUsersCount > 0
          ? Math.round((totalXpAwarded._sum.amount || 0) / activeUsersCount)
          : 0,
        topActions: topActions.map(action => ({
          action: action.action_type,
          count: action._count.action_type,
          totalXp: action._sum.amount || 0
        })),
        dailyStats
      };
    } catch (error) {
      this.logger.error('Error getting system XP stats:', error);
      throw error;
    }
  }





  /**
   * 🔄 Recalculer le niveau d'un utilisateur
   */
  async recalculateUserLevel(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, xp: true, level: true }
    });

    if (!user) {
      throw new BadRequestException(`Utilisateur ${userId} non trouvé`);
    }

    const oldLevel = user.level;
    const newLevel = this.calculateLevel(user.xp);
    const nextLevelXp = this.calculateNextLevelXp(newLevel);

    if (newLevel !== oldLevel) {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          level: newLevel,
          next_level_xp: nextLevelXp,
          updated_at: new Date()
        }
      });

      this.logger.log(`✅ User ${userId}: Level ${oldLevel} → ${newLevel} (XP: ${user.xp})`);
    }

    return {
      userId,
      oldLevel,
      newLevel,
      xp: user.xp,
      nextLevelXp,
      leveledUp: newLevel > oldLevel
    };
  }

  /**
   * 🔄 Recalculer TOUS les niveaux
   */
  async recalculateAllLevels() {
    const users = await this.prisma.user.findMany({
      where: { status: 'active' },
      select: { id: true, xp: true, level: true }
    });

    const levelUps: any[] = [];
    let updatedCount = 0;

    for (const user of users) {
      const newLevel = this.calculateLevel(user.xp);

      if (newLevel !== user.level) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            level: newLevel,
            next_level_xp: this.calculateNextLevelXp(newLevel),
            updated_at: new Date()
          }
        });

        levelUps.push({
          userId: user.id,
          oldLevel: user.level,
          newLevel,
          xp: user.xp
        });

        updatedCount++;
      }
    }

    return {
      message: 'Recalcul terminé',
      updated: updatedCount,
      usersProcessed: users.length,
      levelUps,
      timestamp: new Date().toISOString()
    };
  }














}
