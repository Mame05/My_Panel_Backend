// src/dashboard/panelist-dashboard.service.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

import { Prisma } from '@prisma/client';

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
      badgeProgress: await this.getUserBadgeProgress(userId), // ✅ AJOUTER CETTE LIGNE
    };
  }

  // ✅ CORRIGÉ - Inclure toutes les relations nécessaires
  private async getUserWithStats(userId: number) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        country: true,
        region: true,           // ✅ AJOUTÉ
        city_ref: true,         // ✅ AJOUTÉ
        profession: true,       // ✅ AJOUTÉ
        education_level: true,  // ✅ AJOUTÉ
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
      pending: accepted,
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
      bonusEarned: affiliatesCount * 500,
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

  /**
   * Calculer le pourcentage de complétion du profil
   * Total: 9 critères = 100%
   */
  private calculateProfileCompletion(user: any): number {
    if (!user) return 0;

    let completed = 0;
    const total = 9; // ✅ Passé de 8 à 9 avec l'avatar

    // ============================================
    // 1. Vérifications de compte (2 critères)
    // ============================================
    if (user.email_verified) completed++;              // 1/9 ≈ 11%
    if (user.phone_verified) completed++;              // 2/9 ≈ 22%

    // ============================================
    // 2. Informations personnelles (3 critères)
    // ============================================
    if (user.gender) completed++;                      // 3/9 ≈ 33%
    if (user.birth_date) completed++;                  // 4/9 ≈ 44%

    // ✅ NOUVEAU : Photo de profil
    if (user.avatar_url) completed++;                  // 5/9 ≈ 56%

    // ============================================
    // 3. Localisation (2 critères)
    // ============================================
    if (user.country_id) completed++;                  // 6/9 ≈ 67%
    if (user.city_id) completed++;                     // 7/9 ≈ 78%

    // ============================================
    // 4. Informations professionnelles (2 critères)
    // ============================================
    if (user.profession_id) completed++;               // 8/9 ≈ 89%
    if (user.education_level_id) completed++;          // 9/9 = 100%

    return Math.round((completed / total) * 100);
  }

  /**
   * ✅ NOUVEAU : Obtenir le détail de la complétion du profil
   * Utile pour afficher quels éléments manquent
   */
  getProfileCompletionDetails(user: any): {
    percentage: number;
    completed: number;
    total: number;
    missing: string[];
    items: Array<{ key: string; label: string; completed: boolean; icon: string }>;
  } {
    if (!user) {
      return {
        percentage: 0,
        completed: 0,
        total: 9,
        missing: [],
        items: []
      };
    }

    const items = [
      {
        key: 'email_verified',
        label: 'Email vérifié',
        completed: !!user.email_verified,
        icon: 'email'
      },
      {
        key: 'phone_verified',
        label: 'Téléphone vérifié',
        completed: !!user.phone_verified,
        icon: 'phone'
      },
      {
        key: 'gender',
        label: 'Genre',
        completed: !!user.gender,
        icon: 'wc'
      },
      {
        key: 'birth_date',
        label: 'Date de naissance',
        completed: !!user.birth_date,
        icon: 'cake'
      },
      {
        key: 'avatar_url',
        label: 'Photo de profil',
        completed: !!user.avatar_url,
        icon: 'photo_camera'
      },
      {
        key: 'country_id',
        label: 'Pays',
        completed: !!user.country_id,
        icon: 'public'
      },
      {
        key: 'city_id',
        label: 'Ville',
        completed: !!user.city_id,
        icon: 'location_city'
      },
      {
        key: 'profession_id',
        label: 'Profession',
        completed: !!user.profession_id,
        icon: 'work'
      },
      {
        key: 'education_level_id',
        label: 'Niveau d\'éducation',
        completed: !!user.education_level_id,
        icon: 'school'
      }
    ];

    const completedCount = items.filter(item => item.completed).length;
    const missing = items.filter(item => !item.completed).map(item => item.label);

    return {
      percentage: Math.round((completedCount / items.length) * 100),
      completed: completedCount,
      total: items.length,
      missing,
      items
    };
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

    const where: any = {
      status: 'active',
      OR: [
        { expires_at: null },
        { expires_at: { gte: new Date() } }
      ]
    };
    if (takenIds.length) where.id = { notIn: takenIds };

    // ✅ ÉTAPE 1 : Récupérer les sondages sans les counts sociaux
    const surveys = await this.prisma.survey.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        points_reward: true,
        xp_reward: true,
        estimated_duration: true,
        published_at: true,
        expires_at: true,
        priority: true,
        view_count: true,
        completion_rate: true,
        category: {
          select: {
            id: true,
            key: true,
            name: true,
            icon: true,
            color: true,
          },
        },
        _count: {
          select: {
            user_surveys: true,  // ✅ Seule relation valide
          },
        },
      },
      orderBy: [
        { priority: 'desc' },
        { published_at: 'desc' },
      ],
      take: 6,
    });

    // ✅ ÉTAPE 2 : Récupérer les counts sociaux via SQL brut
    let socialCounts: Array<{
      survey_id: number;
      likes_count: number;
      comments_count: number;
      shares_count: number;
    }> = [];

    const surveyIds = surveys.map(s => s.id);
    if (surveyIds.length > 0) {
      const inList = Prisma.join(surveyIds);

      socialCounts = await this.prisma.$queryRaw<Array<{
        survey_id: number;
        likes_count: bigint;
        comments_count: bigint;
        shares_count: bigint;
      }>>`
      WITH survey_comments AS (
        -- Commentaires directs sur le survey
        SELECT c.id, c.target_id AS survey_id
        FROM comments c
        WHERE c.target_type = 'survey'
          AND c.target_id IN (${inList})

        UNION ALL

        -- Commentaires sur user_survey remontés au survey
        SELECT c2.id, us.survey_id
        FROM comments c2
        JOIN user_surveys us
          ON c2.target_type = 'user_survey'
         AND c2.target_id = us.id
        WHERE us.survey_id IN (${inList})
      )
      SELECT
        s.id AS survey_id,
        COALESCE(COUNT(DISTINCT l.id), 0)::int  AS likes_count,
        COALESCE(COUNT(DISTINCT sc.id), 0)::int AS comments_count,
        COALESCE(COUNT(DISTINCT sh.id), 0)::int AS shares_count
      FROM surveys s
      LEFT JOIN likes l
        ON l.target_id = s.id
       AND l.target_type = 'survey'
      LEFT JOIN survey_comments sc
        ON sc.survey_id = s.id
      LEFT JOIN shares sh
        ON sh.target_id = s.id
       AND sh.target_type = 'survey'
      WHERE s.id IN (${inList})
      GROUP BY s.id
    `.then(rows =>
        rows.map(r => ({
          survey_id: Number(r.survey_id),
          likes_count: Number(r.likes_count),
          comments_count: Number(r.comments_count),
          shares_count: Number(r.shares_count),
        }))
      );
    }

    // ✅ ÉTAPE 3 : Mapper les counts sociaux
    const countsMap = new Map(
      socialCounts.map(sc => [
        sc.survey_id,
        {
          likes: sc.likes_count,
          comments: sc.comments_count,
          shares: sc.shares_count
        }
      ])
    );

    // ✅ ÉTAPE 4 : Enrichir les surveys avec les counts sociaux
    return surveys.map(survey => {
      const counts = countsMap.get(survey.id) || {
        likes: 0,
        comments: 0,
        shares: 0
      };

      return {
        ...survey,
        _count: {
          user_surveys: survey._count.user_surveys,
          likes: counts.likes,
          comments: counts.comments,
          shares: counts.shares,
        },
      };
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

    return { waiting, accepted: waiting, declined, finished, all };
  }

  async acceptSurvey(userSurveyId: number) {
    return this.prisma.userSurvey.update({
      where: { id: userSurveyId },
      data: {
        status: SurveyStatus.IN_PROGRESS,
        started_at: new Date(),
      },
    });
  }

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

  async getProfilingCheck(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      // ✅ Inclure les relations pour le calcul correct
      include: {
        region: true,
        city_ref: true,
        profession: true,
        education_level: true,
      }
    });

    return {
      completionRate: this.calculateProfileCompletion(user),
      phoneVerified: !!user?.phone_verified,
      emailVerified: !!user?.email_verified,
    };
  }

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

  async getReferred(userId: number) {
    const referred = await this.prisma.user.findMany({
      where: { parent_user_id: userId, status: 'active' },
      select: { id: true, firstname: true, lastname: true, created_at: true },
    });
    return { total: referred.length, referred };
  }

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




// ✅ AJOUTER ces méthodes à votre DashboardService existant

  /**
   * 📰 Récupérer les dernières nouveautés (sondages + analyses)
   */
  async getLatestUpdates(userId: number): Promise<{
    latestSurvey: any | null;
    latestAnalysis: any | null;
  }> {
    try {
      const newItemThresholdMs = 3 * 24 * 60 * 60 * 1000;

      const [latestSurvey, latestAnalysis] = await Promise.all([
        // Dernier sondage publié
        this.prisma.survey.findFirst({
          where: {
            status: 'active',
            published_at: { not: null },
          },
          orderBy: { published_at: 'desc' },
          select: {
            id: true,
            title: true,
            description: true,
            published_at: true,
            estimated_duration: true,
            points_reward: true,
            xp_reward: true,
            cover_image_url: true,          // ✅ Survey a ce champ
            cover_image_metadata: true,
            category: {
              select: {
                id: true,
                key: true,
                name: true,
                icon: true,
                color: true,
              },
            },
            view_count: true,
            completion_rate: true,
          },
        }),

        // Dernière analyse publiée
        this.prisma.surveyAnalysis.findFirst({
          where: {
            is_published: true,
            published_at: { not: null },
          },
          orderBy: { published_at: 'desc' },
          select: {
            id: true,
            title: true,
            content: true,
            published_at: true,
            view_count: true,
            like_count: true,
            comment_count: true,
            ai_generated: true,
            // ❌ PAS de cover_image_url ici - SurveyAnalysis n'a pas ce champ
            survey: {
              select: {
                id: true,
                title: true,
                cover_image_url: true,        // ✅ Prendre l'image du Survey parent
                category: {
                  select: {
                    id: true,
                    key: true,
                    name: true,
                    icon: true,
                    color: true,
                  },
                },
              },
            },
          },
        }),
      ]);

      return {
        latestSurvey: latestSurvey
          ? {
            id: latestSurvey.id,
            title: latestSurvey.title,
            description: latestSurvey.description,
            publishedAt: latestSurvey.published_at,
            estimatedDuration: latestSurvey.estimated_duration,
            rewardPoints: latestSurvey.points_reward,
            rewardXp: latestSurvey.xp_reward,
            coverImageUrl: latestSurvey.cover_image_url,
            category: latestSurvey.category,
            views: latestSurvey.view_count,
            completionRate: latestSurvey.completion_rate,
            isNew: latestSurvey.published_at
              ? (new Date().getTime() - new Date(latestSurvey.published_at).getTime()) < newItemThresholdMs
              : false,
          }
          : null,

        latestAnalysis: latestAnalysis
          ? {
            id: latestAnalysis.id,
            title: latestAnalysis.title,
            excerpt: this.createExcerpt(latestAnalysis.content, 150),
            publishedAt: latestAnalysis.published_at,
            views: latestAnalysis.view_count,
            likes: latestAnalysis.like_count,
            comments: latestAnalysis.comment_count,
            isAiGenerated: latestAnalysis.ai_generated,
            coverImageUrl: latestAnalysis.survey.cover_image_url,  // ✅ Image du Survey parent
            surveyId: latestAnalysis.survey.id,
            surveyTitle: latestAnalysis.survey.title,
            surveyCoverImage: latestAnalysis.survey.cover_image_url, // ✅ Même chose
            categoryId: latestAnalysis.survey.category?.id,
            categoryName: latestAnalysis.survey.category?.name,
            categoryKey: latestAnalysis.survey.category?.key,
            categoryIcon: latestAnalysis.survey.category?.icon,
            isNew: latestAnalysis.published_at
              ? (new Date().getTime() - new Date(latestAnalysis.published_at).getTime()) < newItemThresholdMs
              : false,
          }
          : null,
      };
    } catch (error) {
      console.error(`Error getting latest updates:`, error);
      return {
        latestSurvey: null,
        latestAnalysis: null,
      };
    }
  }

  /**
   * 🔍 Créer un extrait de texte
   */
  private createExcerpt(text: string, maxLength: number): string {
    if (!text) return '';

    // Nettoyer le markdown
    let cleaned = text
      .replace(/[#*\-_]/g, '')
      .replace(/\n/g, ' ')
      .trim();

    if (cleaned.length <= maxLength) return cleaned;

    return cleaned.substring(0, maxLength).trim() + '...';
  }



  /**
   * 🏆 Récupérer le progress des badges de l'utilisateur (pour dashboard)
   */
  async getUserBadgeProgress(userId: number): Promise<{
    unlockedCount: number;
    totalBadges: number;
    recentBadges: any[];
  }> {
    try {
      const [totalBadges, unlockedCount, recentBadges] = await Promise.all([
        // ✅ VÉRIFIER CETTE LIGNE : doit compter TOUS les badges actifs
        this.prisma.badge.count({
          where: { is_active: true }
        }),

        // Compter les badges de l'utilisateur
        this.prisma.userBadge.count({
          where: {
            user_id: userId,
            is_visible: true
          }
        }),

        // 3 derniers badges
        this.prisma.userBadge.findMany({
          where: {
            user_id: userId,
            is_visible: true
          },
          include: {
            badge: {
              select: {
                id: true,
                name: true,
                description: true,
                icon: true,
                rarity: true,
              },
            },
          },
          orderBy: { earned_at: 'desc' },
          take: 3,
        }),
      ]);

      console.log('🏆 Badge Progress Debug:', {
        totalBadges,
        unlockedCount,
        recentBadges: recentBadges.length
      });

      return {
        unlockedCount,
        totalBadges, // ✅ Devrait être 6
        recentBadges: recentBadges.map((ub) => ({
          id: ub.id,
          badge: {
            id: ub.badge.id,
            name: ub.badge.name,
            description: ub.badge.description,
            icon: ub.badge.icon,
            rarity: ub.badge.rarity,
          },
          unlockedAt: ub.earned_at,
        })),
      };
    } catch (error) {
      console.error('Error getting user badge progress:', error);
      return {
        unlockedCount: 0,
        totalBadges: 0,
        recentBadges: [],
      };
    }
  }



}
