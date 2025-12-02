// ===== src/rewards/services/xp-utils.service.ts =====
// Service utilitaire pour garantir la cohérence XP/Niveau
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { LEVEL_CONFIG } from '../enums/reward.enums';

@Injectable()
export class XpUtilsService {
  private readonly logger = new Logger(XpUtilsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 🔢 Calcul du niveau basé sur l'XP total
   * Formule: level = floor(xp / 100) + 1
   */
  calculateLevel(xp: number): number {
    const level = Math.floor(xp / LEVEL_CONFIG.XP_PER_LEVEL) + 1;
    return Math.min(level, LEVEL_CONFIG.MAX_LEVEL);
  }

  /**
   * 🎯 Calcul de l'XP requis pour le niveau suivant
   * Pour niveau N, il faut N * 100 XP pour passer au niveau N+1
   */
  calculateNextLevelXp(currentLevel: number): number {
    if (currentLevel >= LEVEL_CONFIG.MAX_LEVEL) {
      return 0; // Niveau max atteint
    }
    // XP total requis pour atteindre le niveau suivant
    return currentLevel * LEVEL_CONFIG.XP_PER_LEVEL;
  }

  /**
   * 📊 Calcul de la progression vers le niveau suivant
   */
  calculateLevelProgress(xp: number): {
    currentLevel: number;
    xpInCurrentLevel: number;
    xpRequiredForNextLevel: number;
    progressPercentage: number;
    xpToNextLevel: number;
  } {
    const currentLevel = this.calculateLevel(xp);

    // XP au début du niveau actuel
    const xpAtLevelStart = (currentLevel - 1) * LEVEL_CONFIG.XP_PER_LEVEL;

    // XP accumulé dans le niveau actuel
    const xpInCurrentLevel = xp - xpAtLevelStart;

    // XP requis pour ce niveau (toujours 100)
    const xpRequiredForNextLevel = LEVEL_CONFIG.XP_PER_LEVEL;

    // Pourcentage de progression
    const progressPercentage = Math.round((xpInCurrentLevel / xpRequiredForNextLevel) * 100);

    // XP manquant pour le niveau suivant
    const xpToNextLevel = xpRequiredForNextLevel - xpInCurrentLevel;

    return {
      currentLevel,
      xpInCurrentLevel,
      xpRequiredForNextLevel,
      progressPercentage: Math.min(progressPercentage, 100),
      xpToNextLevel: Math.max(xpToNextLevel, 0),
    };
  }

  /**
   * ⚡ Incrémenter XP avec recalcul automatique du niveau
   * À UTILISER À LA PLACE de prisma.user.update({ xp: { increment: X } })
   */
  async incrementXpWithLevelUpdate(
    userId: number,
    xpAmount: number,
    additionalData?: Record<string, any>
  ): Promise<{
    newXp: number;
    newLevel: number;
    nextLevelXp: number;
    leveledUp: boolean;
    oldLevel: number;
  }> {
    // 1. Récupérer l'utilisateur actuel
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true, level: true }
    });

    if (!user) {
      throw new Error(`Utilisateur ${userId} non trouvé`);
    }

    const oldLevel = user.level;
    const newXp = user.xp + xpAmount;
    const newLevel = this.calculateLevel(newXp);
    const nextLevelXp = this.calculateNextLevelXp(newLevel);
    const leveledUp = newLevel > oldLevel;

    // 2. Mettre à jour avec les bonnes valeurs
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        xp: newXp,
        level: newLevel,
        next_level_xp: nextLevelXp,
        ...additionalData,
      }
    });

    if (leveledUp) {
      this.logger.log(`🎉 User ${userId} leveled up: ${oldLevel} → ${newLevel} (XP: ${newXp})`);
    }

    return {
      newXp,
      newLevel,
      nextLevelXp,
      leveledUp,
      oldLevel,
    };
  }

  /**
   * 🔄 Recalculer le niveau d'un utilisateur (pour correction)
   */
  async recalculateUserLevel(userId: number): Promise<{
    userId: number;
    oldLevel: number;
    newLevel: number;
    oldNextLevelXp: number;
    newNextLevelXp: number;
    xp: number;
    wasIncorrect: boolean;
  }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true, level: true, next_level_xp: true }
    });

    if (!user) {
      throw new Error(`Utilisateur ${userId} non trouvé`);
    }

    const correctLevel = this.calculateLevel(user.xp);
    const correctNextLevelXp = this.calculateNextLevelXp(correctLevel);
    const wasIncorrect = user.level !== correctLevel || user.next_level_xp !== correctNextLevelXp;

    if (wasIncorrect) {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          level: correctLevel,
          next_level_xp: correctNextLevelXp,
          updated_at: new Date(),
        }
      });

      this.logger.log(`✅ Fixed user ${userId}: Level ${user.level} → ${correctLevel}, next_level_xp ${user.next_level_xp} → ${correctNextLevelXp}`);
    }

    return {
      userId,
      oldLevel: user.level,
      newLevel: correctLevel,
      oldNextLevelXp: user.next_level_xp,
      newNextLevelXp: correctNextLevelXp,
      xp: user.xp,
      wasIncorrect,
    };
  }

  /**
   * 🔄 Recalculer TOUS les niveaux (pour correction massive)
   */
  async recalculateAllLevels(): Promise<{
    usersProcessed: number;
    usersFixed: number;
    fixes: Array<{ userId: number; oldLevel: number; newLevel: number; xp: number }>;
  }> {
    const users = await this.prisma.user.findMany({
      where: { status: 'active' },
      select: { id: true, xp: true, level: true, next_level_xp: true }
    });

    const fixes: Array<{ userId: number; oldLevel: number; newLevel: number; xp: number }> = [];

    for (const user of users) {
      const correctLevel = this.calculateLevel(user.xp);
      const correctNextLevelXp = this.calculateNextLevelXp(correctLevel);

      if (user.level !== correctLevel || user.next_level_xp !== correctNextLevelXp) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            level: correctLevel,
            next_level_xp: correctNextLevelXp,
            updated_at: new Date(),
          }
        });

        fixes.push({
          userId: user.id,
          oldLevel: user.level,
          newLevel: correctLevel,
          xp: user.xp,
        });
      }
    }

    this.logger.log(`✅ Recalculated levels: ${fixes.length}/${users.length} users fixed`);

    return {
      usersProcessed: users.length,
      usersFixed: fixes.length,
      fixes,
    };
  }
}
