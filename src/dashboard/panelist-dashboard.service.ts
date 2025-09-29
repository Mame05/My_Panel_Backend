// src/dashboard/panelist-dashboard.service.ts - CORRIGÉ

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PanelistDashboardService {
  constructor(private prisma: PrismaService) {}

  async getPanelistDashboardStats(userId: number) {
    const [
      user,
      surveyStats,
      paymentStats,
      referralStats,
      pointsHistory
    ] = await Promise.all([
      this.getUserWithStats(userId),
      this.getSurveyStats(userId),
      this.getPaymentStats(userId),
      this.getReferralStats(userId),
      this.getPointsLastThreeMonths(userId)
    ]);

    // Vérifier que l'utilisateur existe
    if (!user) {
      throw new Error('User not found');
    }

    // Calcul du taux de complétion du profil
    const profileCompletion = this.calculateProfileCompletion(user);

    // Calcul des jours depuis la dernière connexion - avec vérification null
    const daysSinceLastLogin = user.last_login_at
      ? Math.floor((Date.now() - new Date(user.last_login_at).getTime()) / (1000 * 60 * 60 * 24))
      : 0;

    return {
      profile: {
        completionRate: profileCompletion,
        daysSinceLastLogin
      },
      surveys: surveyStats,
      earnings: {
        availablePoints: user.available_points || 0,
        totalEarned: user.total_points || 0,
        totalWithdrawn: paymentStats.totalWithdrawn,
        pendingPayment: paymentStats.pendingAmount
      },
      gamification: {
        level: user.level || 1,
        xp: user.xp || 0,
        nextLevelXp: user.next_level_xp || 100,
        badges: await this.getUserBadgesCount(userId),
        rank: await this.getUserRank(userId)
      },
      referral: referralStats,
      chartData: {
        lastThreeMonths: pointsHistory
      },
      eligibleSurveys: await this.getEligibleSurveys(userId)
    };
  }

  private async getUserWithStats(userId: number) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        country: true,
        user_badges: true
      }
    });
  }

  private async getSurveyStats(userId: number) {
    const [accepted, completed, total, avgTime] = await Promise.all([
      this.prisma.userSurvey.count({
        where: { user_id: userId, status: 'in_progress' }
      }),
      this.prisma.userSurvey.count({
        where: { user_id: userId, status: 'completed' }
      }),
      this.prisma.userSurvey.count({
        where: { user_id: userId }
      }),
      this.prisma.userSurvey.aggregate({
        where: { user_id: userId, status: 'completed' },
        _avg: { duration_seconds: true }
      })
    ]);

    const eligible = await this.getEligibleSurveysCount(userId);

    return {
      available: eligible,
      accepted,
      completed,
      pending: accepted,
      completionPercentage: total > 0 ? Math.round((completed / total) * 100) : 0,
      averageTimeMinutes: Math.round((avgTime._avg.duration_seconds || 0) / 60)
    };
  }

  private async getPaymentStats(userId: number) {
    const [withdrawn, pending] = await Promise.all([
      this.prisma.paymentRequest.aggregate({
        where: { user_id: userId, status: 'completed' },
        _sum: { amount_final: true }
      }),
      this.prisma.paymentRequest.aggregate({
        where: { user_id: userId, status: 'pending' },
        _sum: { amount_requested: true }
      })
    ]);

    return {
      totalWithdrawn: withdrawn._sum.amount_final || 0,
      pendingAmount: pending._sum.amount_requested || 0
    };
  }

  private async getReferralStats(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referral_code: true }
    });

    const affiliatesCount = await this.prisma.user.count({
      where: { parent_user_id: userId, status: 'active' }
    });

    return {
      code: user?.referral_code || `REF${userId}`,
      affiliatesCount,
      bonusEarned: affiliatesCount * 500 // 500 points par filleul
    };
  }

  private async getPointsLastThreeMonths(userId: number) {
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const surveys = await this.prisma.userSurvey.findMany({
      where: {
        user_id: userId,
        status: 'completed',
        completed_at: { gte: threeMonthsAgo }
      },
      select: {
        completed_at: true,
        points_awarded: true
      },
      orderBy: { completed_at: 'asc' }
    });

    // Grouper par mois - avec vérification null
    const monthlyPoints = surveys.reduce((acc: Record<string, number>, survey) => {
      if (survey.completed_at) {
        const month = new Date(survey.completed_at).toLocaleDateString('fr-FR', {
          month: 'short',
          year: 'numeric'
        });
        acc[month] = (acc[month] || 0) + survey.points_awarded;
      }
      return acc;
    }, {});

    return Object.entries(monthlyPoints).map(([month, points]) => ({
      month,
      points
    }));
  }

  private calculateProfileCompletion(user: any): number {
    if (!user) return 0;

    let completed = 0;
    const total = 8;

    if (user.email_verified) completed++;
    if (user.phone_verified) completed++;
    if (user.gender) completed++;
    if (user.birth_date) completed++;
    if (user.country_id) completed++;
    if (user.city) completed++;
    if (user.profession) completed++;
    if (user.education_level) completed++;

    return Math.round((completed / total) * 100);
  }

  private async getUserBadgesCount(userId: number): Promise<number> {
    return this.prisma.userBadge.count({
      where: { user_id: userId }
    });
  }

  private async getUserRank(userId: number): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true }
    });

    const rank = await this.prisma.user.count({
      where: { xp: { gt: user?.xp || 0 } }
    });

    return rank + 1;
  }

  private async getEligibleSurveysCount(userId: number): Promise<number> {
    // Vérifier les sondages non encore pris
    const takenSurveys = await this.prisma.userSurvey.findMany({
      where: { user_id: userId },
      select: { survey_id: true }
    });

    const takenIds = takenSurveys.map(s => s.survey_id);

    return this.prisma.survey.count({
      where: {
        status: 'active',
        id: { notIn: takenIds }
      }
    });
  }

  private async getEligibleSurveys(userId: number) {
    const takenSurveys = await this.prisma.userSurvey.findMany({
      where: { user_id: userId },
      select: { survey_id: true }
    });

    const takenIds = takenSurveys.map(s => s.survey_id);

    return this.prisma.survey.findMany({
      where: {
        status: 'active',
        id: { notIn: takenIds }
      },
      select: {
        id: true,
        title: true,
        description: true,
        points_reward: true,
        xp_reward: true,
        estimated_duration: true
      },
      take: 5
    });
  }

  async getRecentActivity(userId: number) {
    // Récupérer les dernières activités
    const recentSurveys = await this.prisma.userSurvey.findMany({
      where: { user_id: userId },
      include: { survey: true },
      orderBy: { started_at: 'desc' },
      take: 5
    });

    return recentSurveys;
  }

  async getPointsHistory(userId: number) {
    return this.getPointsLastThreeMonths(userId);
  }
}