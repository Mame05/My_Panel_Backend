// ===== 2. src/rewards/middleware/daily-login.middleware.ts =====
import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { RewardsService } from '../services/rewards.service';
import { PrismaService } from '../../../prisma/prisma.service';


@Injectable()
export class DailyLoginMiddleware implements NestMiddleware {
  private readonly logger = new Logger(DailyLoginMiddleware.name);
  private processedUsers = new Set<string>(); // Cache temporaire pour éviter les doublons

  constructor(
    private readonly rewardsService: RewardsService,
    private readonly prisma: PrismaService,
  ) {
    // Nettoyer le cache toutes les heures
    setInterval(() => {
      this.processedUsers.clear();
    }, 60 * 60 * 1000);
  }

  async use(req: Request, res: Response, next: NextFunction) {
    try {
      const user = (req as any).user;

      if (user && user.id) {
        const userId = user.id || user.sub;
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
        const userKey = `${userId}-${today}`;

        // Éviter les attributions multiples dans la même journée
        if (!this.processedUsers.has(userKey)) {
          // Vérifier si l'utilisateur a déjà reçu son bonus aujourd'hui
          const existingBonus = await this.prisma.xpTransaction.findFirst({
            where: {
              user_id: userId,
              action_type: 'daily_login',
              created_at: {
                gte: new Date(today + 'T00:00:00.000Z'),
                lt: new Date(today + 'T23:59:59.999Z')
              }
            }
          });

          if (!existingBonus) {
            // Calculer le streak (approximation simple)
            const recentLogins = await this.prisma.xpTransaction.count({
              where: {
                user_id: userId,
                action_type: 'daily_login',
                created_at: {
                  gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 7 derniers jours
                }
              }
            });

            const currentStreak = recentLogins + 1;

            // Attribution asynchrone pour ne pas ralentir la requête
            setImmediate(async () => {
              try {
                await this.rewardsService.awardDailyLogin(userId, currentStreak);
                this.logger.log(`Daily login XP awarded to user ${userId} (streak: ${currentStreak})`);
              } catch (error) {
                this.logger.error(`Error awarding daily login XP to user ${userId}:`, error);
              }
            });
          }

          this.processedUsers.add(userKey);
        }
      }
    } catch (error) {
      this.logger.error('Error in daily login middleware:', error);
    }

    next();
  }
}
