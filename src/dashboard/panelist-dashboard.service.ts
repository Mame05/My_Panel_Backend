// src/dashboard/panelist-dashboard.service.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

// Centralise les statuts (évite les magic strings)
const SurveyStatus = {
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  ABANDONED: 'abandoned',
} as const;

const PaymentStatus = {
  PENDING: 'pending',
  COMPLETED: 'completed',
} as const;

@Injectable()
export class PanelistDashboardService {
  constructor(private prisma: PrismaService) {}

  // ================== DASHBOARD PRINCIPAL (existant) ==================
  async getPanelistDashboardStats(userId: number) {
    const [user, surveyStats, paymentStats, referralStats, pointsHistory] =
      await Promise.all([
        this.getUserWithStats(userId),
        this.getSurveyStats(userId),
        this.getPaymentStats(userId),
        this.getReferralStats(userId),
        this.getPointsLastThreeMonths(userId),
      ]);

    if (!user) throw new Error('User not found');

    const profileCompletion = this.calculateProfileCompletion(user);
    const daysSinceLastLogin = user.last_login_at
      ? Math.floor(
        (Date.now() - new Date(user.last_login_at).getTime()) /
        (1000 * 60 * 60 * 24),
      )
      : 0;

    return {
      profile: {
        completionRate: profileCompletion,
        daysSinceLastLogin,
      },
      surveys: surveyStats,
      earnings: {
        availablePoints: user.available_points || 0,
        totalEarned: user.total_points || 0,
        totalWithdrawn: paymentStats.totalWithdrawn,
        pendingPayment: paymentStats.pendingAmount,
      },
      gamification: {
        level: user.level || 1,
        xp: user.xp || 0,
        nextLevelXp: user.next_level_xp || 100,
        badges: await this.getUserBadgesCount(userId),
        rank: await this.getUserRank(userId),
      },
      referral: referralStats,
      chartData: {
        lastThreeMonths: pointsHistory,
      },
      eligibleSurveys: await this.getEligibleSurveys(userId),
    };
  }

  private async getUserWithStats(userId: number) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        country: true,
        user_badges: true,
      },
    });
  }

  private async getSurveyStats(userId: number) {
    const [accepted, completed, total, avgTime] = await Promise.all([
      this.prisma.userSurvey.count({
        where: { user_id: userId, status: SurveyStatus.IN_PROGRESS },
      }),
      this.prisma.userSurvey.count({
        where: { user_id: userId, status: SurveyStatus.COMPLETED },
      }),
      this.prisma.userSurvey.count({
        where: { user_id: userId },
      }),
      this.prisma.userSurvey.aggregate({
        where: { user_id: userId, status: SurveyStatus.COMPLETED },
        _avg: { duration_seconds: true },
      }),
    ]);

    const eligible = await this.getEligibleSurveysCount(userId);

    return {
      available: eligible,
      accepted,
      completed,
      pending: accepted, // parité avec ancien “pending=accepted”
      completionPercentage:
        total > 0 ? Math.round((completed / total) * 100) : 0,
      averageTimeMinutes: Math.round((avgTime._avg.duration_seconds || 0) / 60),
    };
  }

  private async getPaymentStats(userId: number) {
    const [withdrawn, pending] = await Promise.all([
      this.prisma.paymentRequest.aggregate({
        where: { user_id: userId, status: PaymentStatus.COMPLETED },
        _sum: { amount_final: true },
      }),
      this.prisma.paymentRequest.aggregate({
        where: { user_id: userId, status: PaymentStatus.PENDING },
        _sum: { amount_requested: true },
      }),
    ]);

    return {
      totalWithdrawn: withdrawn._sum.amount_final || 0,
      pendingAmount: pending._sum.amount_requested || 0,
    };
  }

  private async getReferralStats(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referral_code: true },
    });

    const affiliatesCount = await this.prisma.user.count({
      where: { parent_user_id: userId, status: 'active' },
    });

    return {
      code: user?.referral_code || `REF${userId}`,
      affiliatesCount,
      bonusEarned: affiliatesCount * 500, // 500 points par filleul
    };
  }

  private async getPointsLastThreeMonths(userId: number) {
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const surveys = await this.prisma.userSurvey.findMany({
      where: {
        user_id: userId,
        status: SurveyStatus.COMPLETED,
        completed_at: { gte: threeMonthsAgo },
      },
      select: {
        completed_at: true,
        points_awarded: true,
      },
      orderBy: { completed_at: 'asc' },
    });

    const monthlyPoints = surveys.reduce(
      (acc: Record<string, number>, survey) => {
        if (survey.completed_at) {
          const month = new Date(survey.completed_at).toLocaleDateString(
            'fr-FR',
            { month: 'short', year: 'numeric' },
          );
          acc[month] = (acc[month] || 0) + survey.points_awarded;
        }
        return acc;
      },
      {},
    );

    return Object.entries(monthlyPoints).map(([month, points]) => ({
      month,
      points,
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
    return this.prisma.userBadge.count({ where: { user_id: userId } });
  }

  private async getUserRank(userId: number): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true },
    });
    const rank = await this.prisma.user.count({
      where: { xp: { gt: user?.xp || 0 } },
    });
    return rank + 1;
  }

  private async getEligibleSurveysCount(userId: number): Promise<number> {
    const takenIds = (
      await this.prisma.userSurvey.findMany({
        where: { user_id: userId },
        select: { survey_id: true },
      })
    ).map((s) => s.survey_id);

    const where: any = { status: 'active' as const };
    if (takenIds.length) where.id = { notIn: takenIds };

    return this.prisma.survey.count({ where });
  }

  private async getEligibleSurveys(userId: number) {
    const takenIds = (
      await this.prisma.userSurvey.findMany({
        where: { user_id: userId },
        select: { survey_id: true },
      })
    ).map((s) => s.survey_id);

    const where: any = { status: 'active' as const };
    if (takenIds.length) where.id = { notIn: takenIds };

    return this.prisma.survey.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        points_reward: true,
        xp_reward: true,
        estimated_duration: true,
      },
      take: 5,
    });
  }

  async getRecentActivity(userId: number) {
    return this.prisma.userSurvey.findMany({
      where: { user_id: userId },
      include: { survey: true },
      orderBy: { started_at: 'desc' },
      take: 5,
    });
  }

  async getPointsHistory(userId: number) {
    return this.getPointsLastThreeMonths(userId);
  }

  // ================== AJOUTS POUR PARITÉ AVEC YII2 ==================

  /** Vue d’ensemble (surveys, paiements, profil.daysSinceLastLogin) */
  async getOverview(userId: number) {
    const [accepted, completed, total, avgCompleted, withdrawn, pending, user] =
      await Promise.all([
        this.prisma.userSurvey.count({
          where: { user_id: userId, status: SurveyStatus.IN_PROGRESS },
        }),
        this.prisma.userSurvey.count({
          where: { user_id: userId, status: SurveyStatus.COMPLETED },
        }),
        this.prisma.userSurvey.count({ where: { user_id: userId } }),
        this.prisma.userSurvey.aggregate({
          where: { user_id: userId, status: SurveyStatus.COMPLETED },
          _avg: { duration_seconds: true },
        }),
        this.prisma.paymentRequest.aggregate({
          where: { user_id: userId, status: PaymentStatus.COMPLETED },
          _sum: { amount_final: true },
        }),
        this.prisma.paymentRequest.aggregate({
          where: { user_id: userId, status: PaymentStatus.PENDING },
          _sum: { amount_requested: true },
        }),
        this.prisma.user.findUnique({
          where: { id: userId },
          select: { last_login_at: true },
        }),
      ]);

    const completionPercentage =
      total > 0 ? Math.round((completed / total) * 100) : 0;
    const averageTimeMinutes = Math.round(
      (avgCompleted._avg.duration_seconds || 0) / 60,
    );
    const daysSinceLastLogin = user?.last_login_at
      ? Math.floor(
        (Date.now() - new Date(user.last_login_at).getTime()) / 86400000,
      )
      : 0;

    return {
      surveys: {
        accepted,
        completed,
        total,
        pending: accepted,
        completionPercentage,
        averageTimeMinutes,
      },
      payments: {
        totalWithdrawn: withdrawn._sum.amount_final || 0,
        pendingAmount: pending._sum.amount_requested || 0,
      },
      profile: { daysSinceLastLogin },
    };
  }

  /** Listes de sondages par statut */
  async getSurveyLists(userId: number) {
    const [waiting, declined, finished, all] = await Promise.all([
      this.prisma.userSurvey.findMany({
        where: { user_id: userId, status: SurveyStatus.IN_PROGRESS },
        include: { survey: true },
        orderBy: { started_at: 'desc' },
        take: 10,
      }),
      this.prisma.userSurvey.findMany({
        where: { user_id: userId, status: SurveyStatus.ABANDONED },
        include: { survey: true },
        orderBy: { completed_at: 'desc' },
        take: 10,
      }),
      this.prisma.userSurvey.findMany({
        where: { user_id: userId, status: SurveyStatus.COMPLETED },
        include: { survey: true },
        orderBy: { completed_at: 'desc' },
        take: 10,
      }),
      this.prisma.userSurvey.findMany({
        where: { user_id: userId },
        include: { survey: true },
        orderBy: [{ started_at: 'desc' }, { id: 'desc' }],
        take: 20,
      }),
    ]);

    // Compat: "accepted" == in_progress
    return { waiting, accepted: waiting, declined, finished, all };
  }

  /** Accepter un sondage */
  async acceptSurvey(userSurveyId: number) {
    return this.prisma.userSurvey.update({
      where: { id: userSurveyId },
      data: {
        status: SurveyStatus.IN_PROGRESS,
        started_at: new Date(),
      },
    });
  }

  /** Décliner un sondage */
  async declineSurvey(userSurveyId: number) {
    return this.prisma.userSurvey.update({
      where: { id: userSurveyId },
      data: {
        status: SurveyStatus.ABANDONED,
        completed_at: new Date(),
        duration_seconds: 0,
      },
    });
  }

  /** Bannière Profil (points dispo, actifs, valeur point, retraits) */
  async getBannerProfile(userId: number) {
    const [activeCount, pointSetting, withdrawn, user] = await Promise.all([
      this.prisma.userSurvey.count({
        where: { user_id: userId, status: SurveyStatus.IN_PROGRESS },
      }),
      this.prisma.appSetting.findUnique({ where: { key: 'POINT_VALUE_CFA' } }),
      this.prisma.paymentRequest.aggregate({
        where: { user_id: userId, status: PaymentStatus.COMPLETED },
        _sum: { amount_final: true },
      }),
      this.prisma.user.findUnique({ where: { id: userId } }),
    ]);

    return {
      user: {
        id: user?.id,
        firstname: user?.firstname,
        lastname: user?.lastname,
        available_points: user?.available_points ?? 0,
      },
      active_surveys: activeCount,
      point_value_cfa: Number(pointSetting?.value ?? '1'),
      total_withdrawn_cfa: withdrawn._sum.amount_final || 0,
    };
  }

  /** Bannière Info (retraits complétés + demandes en attente) */
  async getBannerInfo(userId: number) {
    const [activeCount, pointSetting, withdrawn, pending, user] =
      await Promise.all([
        this.prisma.userSurvey.count({
          where: { user_id: userId, status: SurveyStatus.IN_PROGRESS },
        }),
        this.prisma.appSetting.findUnique({ where: { key: 'POINT_VALUE_CFA' } }),
        this.prisma.paymentRequest.aggregate({
          where: { user_id: userId, status: PaymentStatus.COMPLETED },
          _sum: { amount_final: true },
        }),
        this.prisma.paymentRequest.aggregate({
          where: { user_id: userId, status: PaymentStatus.PENDING },
          _sum: { amount_requested: true },
        }),
        this.prisma.user.findUnique({ where: { id: userId } }),
      ]);

    return {
      user: {
        id: user?.id,
        firstname: user?.firstname,
        lastname: user?.lastname,
      },
      active_surveys: activeCount,
      point_value_cfa: Number(pointSetting?.value ?? '1'),
      withdrawn_cfa: withdrawn._sum.amount_final || 0,
      pending_cfa: pending._sum.amount_requested || 0,
    };
  }

  /** Profiling check (taux + flags de vérification) */
  async getProfilingCheck(userId: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    return {
      completionRate: this.calculateProfileCompletion(user),
      phoneVerified: !!user?.phone_verified,
      emailVerified: !!user?.email_verified,
    };
  }

  /** Mise à jour pays / genre */
  async setCountryAndGender(
    userId: number,
    country_id?: number,
    gender?: string,
  ) {
    const data: Record<string, any> = {};
    if (country_id) data.country_id = country_id;
    if (gender) data.gender = gender;
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
    });
    return { status: '000', message: 'updated', user: updated };
  }

  /** Filleuls actifs */
  async getReferred(userId: number) {
    const referred = await this.prisma.user.findMany({
      where: { parent_user_id: userId, status: 'active' },
      select: { id: true, firstname: true, lastname: true, created_at: true },
    });
    return { total: referred.length, referred };
  }

  /** Infos publiques (surveys populaires + analyses publiées) */
  async getPublicInformation(userId: number) {
    const completedIds = (
      await this.prisma.userSurvey.findMany({
        where: { user_id: userId, status: SurveyStatus.COMPLETED },
        select: { survey_id: true },
      })
    ).map((x) => x.survey_id);

    const surveyWhere: any = { status: 'active' as const };
    if (completedIds.length) surveyWhere.id = { notIn: completedIds };

    const [popularSurveys, publicAnalyses] = await Promise.all([
      this.prisma.survey.findMany({
        where: surveyWhere,
        orderBy: [{ view_count: 'desc' }, { completion_rate: 'desc' }],
        select: {
          id: true,
          title: true,
          description: true,
          points_reward: true,
          xp_reward: true,
          estimated_duration: true,
        },
        take: 3,
      }),
      this.prisma.surveyAnalysis.findMany({
        where: { is_published: true },
        orderBy: { popularity_score: 'desc' },
        select: {
          id: true,
          survey_id: true,
          title: true,
          content: true,
          like_count: true,
          view_count: true,
        },
        take: 10,
      }),
    ]);

    return { popular_surveys: popularSurveys, public_results: publicAnalyses };
  }
}
