// ================================================================
// src/panelist/panelist-surveys.service.ts
// ✅ VERSION HYBRIDE - Préserve le code existant + Multi-Tenant
// ================================================================

import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RewardsService } from '../rewards/services/rewards.service';
// ✅ AJOUT: Import XpTenantService et Enums
import { XpTenantService } from '../rewards/services/xp-tenant.service';
import { XpActionType, XpSourceType } from '../rewards/enums/reward.enums';
import { PointsActionType } from '../rewards/enums/points.enums';

type ListStatus = 'all' | 'available' | 'in_progress' | 'completed';
type ListSort = 'published_at' | 'popular' | 'reward' | 'duration';
type ListOrder = 'asc' | 'desc';

@Injectable()
export class PanelistSurveysService {
  constructor(
    private prisma: PrismaService,
    private rewardsService: RewardsService,
    // ✅ AJOUT: XpTenantService pour le mode multi-tenant
    private xpTenantService: XpTenantService,
  ) {}

  // ========================================================
  // ✅ LISTING - AVEC COMPTEURS GLOBAUX (PRÉSERVÉ)
  // ========================================================
  async listForPanelist(params: {
    userId: number;
    tenantId?: number | null;  // ✅ AJOUT: Support multi-tenant
    page: number;
    limit: number;
    search?: string;
    status?: ListStatus;
    sort?: ListSort;
    order?: ListOrder;
  }) {
    const {
      userId,
      tenantId,  // ✅ AJOUT
      page,
      limit,
      search,
      status = 'all',
      sort = 'published_at',
      order = 'desc',
    } = params;

    // 1) Récupérer l'utilisateur avec TOUTES les relations nécessaires
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        country_id: true,
        region_id: true,
        city_id: true,
        city: true,
        gender: true,
        birth_date: true,
        level: true,
        profession_id: true,
        profession: { select: { key: true } },
        education_level_id: true,
        education_level: { select: { key: true } },
        profile_data: true,
      },
    });

    if (!user) throw new Error('User not found');

    // 2) Calcul âge
    const userAge = user.birth_date
      ? Math.floor((Date.now() - user.birth_date.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
      : null;

    // 3) Base where pour sondages actifs
    const baseWhere: Prisma.SurveyWhereInput = {
      status: 'active',
      OR: [{ expires_at: null }, { expires_at: { gte: new Date() } }],
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    // ✅ AJOUT: Filtrage par tenant si spécifié
    if (tenantId) {
      // Option 1: Sondages assignés au tenant OU sondages partageables
      const tenantAssignments = await this.prisma.tenantSurveyAssignment.findMany({
        where: { tenant_id: tenantId },
        select: { survey_id: true }
      });
      const assignedSurveyIds = tenantAssignments.map(a => a.survey_id);

      if (assignedSurveyIds.length > 0) {
        baseWhere.OR = [
          { id: { in: assignedSurveyIds } },
          { is_shareable: true }
        ];
      }
    }

    // 4) UserSurveys déjà existants
    const userSurveyWhere: any = { user_id: userId };
    if (tenantId) {
      userSurveyWhere.tenant_id = tenantId;
    }

    const userSurveys = await this.prisma.userSurvey.findMany({
      where: userSurveyWhere,
      select: {
        survey_id: true,
        status: true,
        completion_percent: true,
        quality_score: true,
      },
    });
    const userSurveysMap = new Map(userSurveys.map((us) => [us.survey_id, us]));

    // 5) Surfetch pour avoir assez de données après filtrage
    const fetchMultiplier = status === 'available' ? 5 : 2;
    const fetchLimit = limit * fetchMultiplier;
    const skip = (page - 1) * limit;

    // 6) Transaction avec counts sociaux
    const [totalActive, surveys] = await this.prisma.$transaction([
      this.prisma.survey.count({ where: baseWhere }),
      this.prisma.survey.findMany({
        where: baseWhere,
        skip,
        take: fetchLimit,
        orderBy: this.getOrderBy(sort, order),
        select: {
          id: true,
          title: true,
          description: true,
          points_reward: true,
          xp_reward: true,
          estimated_duration: true,
          category_id: true,
          category: {
            select: { id: true, key: true, name: true, icon: true, color: true },
          },
          tags: true,
          view_count: true,
          priority: true,
          published_at: true,
          expires_at: true,
          target_criteria: true,
          current_participants: true,
          max_participants: true,
          completion_rate: true,
          cover_image_url: true,
          cover_image_public_id: true,
          cover_image_metadata: true,
          _count: { select: { user_surveys: true } },
        },
      }),
    ]);

    // 6.bis) Agrégations sociales
    let socialCounts: Array<{
      survey_id: number;
      likes_count: number;
      comments_count: number;
      shares_count: number;
    }> = [];

    const ids = surveys.map((s) => s.id);
    if (ids.length > 0) {
      const inList = Prisma.join(ids);

      socialCounts = await this.prisma.$queryRaw<
        Array<{
          survey_id: number;
          likes_count: bigint;
          comments_count: bigint;
          shares_count: bigint;
        }>
      >`
        WITH survey_comments AS (
          SELECT c.id, c.target_id AS survey_id
          FROM comments c
          WHERE c.target_type = 'survey'

          UNION ALL

          SELECT c2.id, us.survey_id
          FROM comments c2
                 JOIN user_surveys us
                      ON c2.target_type = 'survey'
                        AND c2.target_id   = us.id
        )
        SELECT
          s.id AS survey_id,
          COALESCE(COUNT(DISTINCT l.id), 0)::int  AS likes_count,
          COALESCE(COUNT(DISTINCT sc.id), 0)::int AS comments_count,
          COALESCE(COUNT(DISTINCT sh.id), 0)::int AS shares_count
        FROM surveys s
               LEFT JOIN likes   l  ON l.target_id = s.id AND l.target_type = 'survey'
               LEFT JOIN survey_comments sc ON sc.survey_id = s.id
               LEFT JOIN shares  sh ON sh.target_id = s.id AND sh.target_type = 'survey'
        WHERE s.id IN (${inList})
        GROUP BY s.id
      `.then((rows) =>
        rows.map((r) => ({
          survey_id: Number(r.survey_id),
          likes_count: Number(r.likes_count),
          comments_count: Number(r.comments_count),
          shares_count: Number(r.shares_count),
        })),
      );
    }

    // 7) Map des counts sociaux
    const countsMap = new Map(
      socialCounts.map((sc) => [
        sc.survey_id,
        { likes: sc.likes_count, comments: sc.comments_count, shares: sc.shares_count },
      ]),
    );

    // 8) Enrichir les surveys avec les counts sociaux
    const surveysWithCounts = surveys.map((survey) => {
      const counts = countsMap.get(survey.id) || { likes: 0, comments: 0, shares: 0 };
      return {
        ...survey,
        _count: {
          ...survey._count,
          ...counts,
        },
      };
    });

    // 9) Éligibilité + enrichissement
    const enriched = surveysWithCounts
      .map((survey) => {
        const us = userSurveysMap.get(survey.id);

        // Vérifier éligibilité si pas encore participé
        if (!us && !this.checkEligibility(survey.target_criteria as any, user, userAge)) {
          return null;
        }

        // Vérifier si le sondage est plein
        if (!us && survey.max_participants && survey.current_participants >= survey.max_participants) {
          return null;
        }

        // Déterminer le statut
        const raw = us?.status || 'available';
        const my_status =
          raw === 'available' || raw === 'abandoned'
            ? 'none'
            : (raw as 'in_progress' | 'completed');

        return {
          ...survey,
          my_status,
          my_progress: us?.completion_percent ?? 0,
          my_quality_score: us?.quality_score ?? null,
          is_new: this.isNewSurvey(survey.published_at),
          slots_remaining: survey.max_participants
            ? Math.max(0, survey.max_participants - survey.current_participants)
            : null,
        };
      })
      .filter(Boolean);

    // 10) Filtrer par statut utilisateur
    let filtered = enriched;
    if (status === 'available') {
      filtered = enriched.filter((s) => s!.my_status === 'none');
    } else if (status === 'in_progress') {
      filtered = enriched.filter((s) => s!.my_status === 'in_progress');
    } else if (status === 'completed') {
      filtered = enriched.filter((s) => s!.my_status === 'completed');
    }

    // 11) Pagination finale
    const paginated = filtered.slice(0, limit);

    return {
      data: paginated,
      pagination: {
        page,
        limit,
        total: status === 'all' ? totalActive : filtered.length,
        totalPages: Math.ceil((status === 'all' ? totalActive : filtered.length) / limit),
      },
      filters_applied: { status, sort, order, search: search || null },
    };
  }

  // ========================================================
  // ✅ DÉTAIL (PRÉSERVÉ)
  // ========================================================
  async getSurveyForPanelist(surveyId: number, userId: number, tenantId?: number | null) {
    const [survey, user, userSurvey, completedCount] = await this.prisma.$transaction([
      this.prisma.survey.findUnique({
        where: { id: surveyId, status: 'active' },
        include: {
          category: true,
          creator: { select: { id: true, firstname: true, lastname: true } },
        },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          country_id: true,
          region_id: true,
          city_id: true,
          city: true,
          gender: true,
          birth_date: true,
          level: true,
          profession: { select: { key: true } },
          education_level: { select: { key: true } },
        },
      }),
      this.prisma.userSurvey.findUnique({
        where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
      }),
      this.prisma.userSurvey.count({
        where: { survey_id: surveyId, status: 'completed' },
      }),
    ]);

    if (!survey) throw new Error('Survey not found or not active');
    if (!user) throw new Error('User not found');

    if (!userSurvey) {
      const age = user.birth_date
        ? Math.floor((Date.now() - user.birth_date.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
        : null;

      if (!this.checkEligibility(survey.target_criteria as any, user, age)) {
        throw new Error('User not eligible for this survey');
      }
      if (survey.max_participants && survey.current_participants >= survey.max_participants) {
        throw new Error('Survey is full');
      }
    }

    // ✅ AJOUT: Vérifier éligibilité tenant si spécifié
    if (tenantId) {
      const tenantAssignment = await this.prisma.tenantSurveyAssignment.findFirst({
        where: { survey_id: surveyId, tenant_id: tenantId }
      });

      const isShareable = survey.is_shareable;

      if (!tenantAssignment && !isShareable) {
        throw new Error('Survey not available for this tenant');
      }
    }

    const raw = userSurvey?.status || 'available';
    const my_status =
      raw === 'available' || raw === 'abandoned' ? 'none' : (raw as 'in_progress' | 'completed');

    return {
      ...survey,
      my_status,
      my_progress: userSurvey?.completion_percent ?? 0,
      can_participate: !userSurvey || userSurvey.status === 'abandoned',
      completed_count: completedCount,
      slots_remaining: survey.max_participants
        ? Math.max(0, survey.max_participants - survey.current_participants)
        : null,
    };
  }

  // ========================================================
  // ✅ ACTIONS (PRÉSERVÉES + MULTI-TENANT)
  // ========================================================
  async startSurvey(surveyId: number, userId: number, payload: any, tenantId?: number | null) {
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId, status: 'active' },
    });
    if (!survey) throw new Error('Survey not found or inactive');

    // ✅ AJOUT: Inclure tenant_id dans la recherche si spécifié
    const userSurveyWhere: any = { user_id_survey_id: { user_id: userId, survey_id: surveyId } };

    let userSurvey = await this.prisma.userSurvey.findUnique({
      where: userSurveyWhere,
    });

    if (!userSurvey) {
      userSurvey = await this.prisma.userSurvey.create({
        data: {
          user_id: userId,
          survey_id: surveyId,
          tenant_id: tenantId || null,  // ✅ AJOUT: Tracer le tenant
          status: 'in_progress',
          started_at: new Date(),
          completion_percent: payload.completion_rate || 0,
          response_data: payload.response_data || {},
        },
      });

      await this.prisma.survey.update({
        where: { id: surveyId },
        data: { current_participants: { increment: 1 } },
      });
    } else if (userSurvey.status === 'in_progress') {
      userSurvey = await this.prisma.userSurvey.update({
        where: { id: userSurvey.id },
        data: {
          response_data: payload.response_data || userSurvey.response_data,
          completion_percent: payload.completion_rate || userSurvey.completion_percent,
        },
      });
    } else if (userSurvey.status === 'abandoned') {
      userSurvey = await this.prisma.userSurvey.update({
        where: { id: userSurvey.id },
        data: {
          status: 'in_progress',
          started_at: new Date(),
          response_data: payload.response_data || {},
          completion_percent: payload.completion_rate || 0,
          tenant_id: tenantId || userSurvey.tenant_id,  // ✅ AJOUT
        },
      });
    } else if (userSurvey.status === 'completed') {
      throw new Error('Survey already completed');
    }

    return userSurvey;
  }

  // ========================================================
  // ✅ COMPLETE SURVEY - HYBRIDE (Legacy + Multi-Tenant)
  // ========================================================
  async completeSurvey(surveyId: number, userId: number, payload: any, tenantId?: number | null) {
    const userSurvey = await this.prisma.userSurvey.findUnique({
      where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
      include: { survey: true },
    });

    if (!userSurvey) throw new Error('Survey not started');
    if (userSurvey.status === 'completed') {
      throw new Error('Survey already completed');
    }

    const durationSeconds =
      payload.time_spent || Math.floor((Date.now() - userSurvey.started_at.getTime()) / 1000);

    // Calculer le score de qualité
    const qualityScore = this.calculateQualityScore(
      payload.response_data,
      durationSeconds,
      userSurvey.survey.estimated_duration || 5
    );

    // 1️⃣ Marquer le sondage comme complété
    const completed = await this.prisma.userSurvey.update({
      where: { id: userSurvey.id },
      data: {
        status: 'completed',
        completed_at: new Date(),
        completion_percent: 1.0,
        response_data: payload.response_data || userSurvey.response_data,
        duration_seconds: durationSeconds,
        quality_score: qualityScore,
        xp_awarded: userSurvey.survey.xp_reward,
        points_awarded: userSurvey.survey.points_reward,
        tenant_id: tenantId || userSurvey.tenant_id,  // ✅ AJOUT
      },
    });

    // ════════════════════════════════════════════════════════════
    // ✅ HYBRIDE: Choisir le mode de récompense
    // ════════════════════════════════════════════════════════════

    let rewards: any;

    if (tenantId) {
      // ════════════════════════════════════════════════════════
      // MODE MULTI-TENANT: XpTenantService → TenantPanelist
      // ════════════════════════════════════════════════════════

      // 1. Attribuer XP au TenantPanelist
      const xpResult = await this.xpTenantService.awardXp(
        tenantId,
        userId,
        userSurvey.survey.xp_reward,
        XpActionType.SURVEY_COMPLETION,  // ✅ CORRIGÉ: Enum
        XpSourceType.SURVEY,              // ✅ CORRIGÉ: Enum
        surveyId,
        `Sondage "${userSurvey.survey.title}" complété`,
        {
          survey_id: surveyId,
          quality_score: qualityScore,
          time_spent: durationSeconds
        }
      );

      // 2. Attribuer Points au TenantPanelist
      const pointsResult = await this.xpTenantService.awardPoints(
        tenantId,
        userId,
        userSurvey.survey.points_reward,
        PointsActionType.SURVEY_COMPLETION,  // ✅ CORRIGÉ: Enum
        XpSourceType.SURVEY,                  // ✅ CORRIGÉ: Enum
        surveyId,
        `Sondage "${userSurvey.survey.title}" complété`,
        { survey_id: surveyId, quality_score: qualityScore }
      );

      // 3. Incrémenter le compteur de sondages
      await this.xpTenantService.incrementSurveysCompleted(tenantId, userId);

      rewards = {
        xp_awarded: xpResult.xpAwarded,
        points_awarded: pointsResult.pointsAwarded,
        leveled_up: xpResult.leveledUp,
        old_level: xpResult.oldLevel,
        new_level: xpResult.newLevel,
        next_level_xp: xpResult.nextLevelXp,
        new_xp_total: xpResult.newXpTotal,
        new_total_points: pointsResult.newTotalPoints,
        new_available_points: pointsResult.newAvailablePoints,
        badges_unlocked: [],  // À implémenter si besoin
        mode: 'multi-tenant',
        tenant_id: tenantId
      };

    } else {
      // ════════════════════════════════════════════════════════
      // MODE LEGACY: RewardsService → User global (PRÉSERVÉ)
      // ════════════════════════════════════════════════════════

      // 2️⃣ Utiliser rewardsService pour XP et niveau (ton code original)
      const rewardsResult = await this.rewardsService.awardSurveyCompletion(userId, surveyId, qualityScore);

      // 3️⃣ Ajouter les points (ton code original)
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          total_points: { increment: userSurvey.survey.points_reward },
          available_points: { increment: userSurvey.survey.points_reward },
        },
      });

      rewards = {
        xp_awarded: rewardsResult.xpAwarded,
        points_awarded: userSurvey.survey.points_reward,
        leveled_up: rewardsResult.leveledUp,
        new_level: rewardsResult.newLevel,
        badges_unlocked: rewardsResult.badgesUnlocked,
        mode: 'legacy'
      };
    }

    // 4️⃣ Retourner la réponse
    return {
      ...completed,
      quality_score: qualityScore,
      rewards,
    };
  }

  async getMyResponse(surveyId: number, userId: number) {
    return this.prisma.userSurvey.findUnique({
      where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
    });
  }

  // ========================================================
  // ✅ STATS - HYBRIDE (Legacy + Multi-Tenant)
  // ========================================================
  async getMyStats(userId: number, tenantId?: number | null) {
    if (tenantId) {
      // ════════════════════════════════════════════════════════
      // MODE MULTI-TENANT: Stats depuis TenantPanelist
      // ════════════════════════════════════════════════════════
      const panelist = await this.prisma.tenantPanelist.findUnique({
        where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } }
      });

      const [inProgress, completed] = await Promise.all([
        this.prisma.userSurvey.count({
          where: { user_id: userId, tenant_id: tenantId, status: 'in_progress' }
        }),
        this.prisma.userSurvey.count({
          where: { user_id: userId, tenant_id: tenantId, status: 'completed' }
        }),
      ]);

      const totals = await this.prisma.userSurvey.aggregate({
        _sum: { points_awarded: true, xp_awarded: true },
        where: { user_id: userId, tenant_id: tenantId, status: 'completed' },
      });

      return {
        in_progress: inProgress,
        completed,
        total_points: panelist?.total_points ?? totals._sum.points_awarded ?? 0,
        available_points: panelist?.available_points ?? 0,
        total_xp: panelist?.xp ?? totals._sum.xp_awarded ?? 0,
        level: panelist?.level ?? 1,
        surveys_completed: panelist?.surveys_completed ?? completed,
        activities_completed: panelist?.activities_completed ?? 0,
        mode: 'multi-tenant',
        tenant_id: tenantId
      };

    } else {
      // ════════════════════════════════════════════════════════
      // MODE LEGACY: Stats depuis User (ton code original)
      // ════════════════════════════════════════════════════════
      const [inProgress, completed] = await Promise.all([
        this.prisma.userSurvey.count({ where: { user_id: userId, status: 'in_progress' } }),
        this.prisma.userSurvey.count({ where: { user_id: userId, status: 'completed' } }),
      ]);

      const totals = await this.prisma.userSurvey.aggregate({
        _sum: { points_awarded: true, xp_awarded: true },
        where: { user_id: userId, status: 'completed' },
      });

      return {
        in_progress: inProgress,
        completed,
        total_points: totals._sum.points_awarded ?? 0,
        total_xp: totals._sum.xp_awarded ?? 0,
        mode: 'legacy'
      };
    }
  }

  // ========================================================
  // ✅ HELPERS (PRÉSERVÉS)
  // ========================================================
  private checkEligibility(targetCriteria: any, user: any, userAge: number | null): boolean {
    if (!targetCriteria || Object.keys(targetCriteria).length === 0) return true;

    const demo = targetCriteria.demographic_filters;
    if (demo) {
      if (demo.countries?.length && user.country_id) {
        if (!demo.countries.includes(user.country_id)) return false;
      }
      if (demo.regions?.length && user.region_id) {
        if (!demo.regions.includes(user.region_id)) return false;
      }
      if (demo.city_ids?.length && user.city_id) {
        if (!demo.city_ids.includes(user.city_id)) return false;
      }
      if (demo.cities?.length && user.city) {
        if (!demo.cities.includes(user.city)) return false;
      }
      if (demo.genders?.length && user.gender) {
        if (!demo.genders.includes(user.gender)) return false;
      }
      if (userAge !== null) {
        if (demo.age_min && userAge < demo.age_min) return false;
        if (demo.age_max && userAge > demo.age_max) return false;
      }
      if (demo.professions?.length && user.profession?.key) {
        if (!demo.professions.includes(user.profession.key)) return false;
      }
      if (demo.education_levels?.length && user.education_level?.key) {
        if (!demo.education_levels.includes(user.education_level.key)) return false;
      }
    }

    const behavioral = targetCriteria.behavioral_filters;
    if (behavioral) {
      if (behavioral.min_level !== undefined && behavioral.min_level !== null) {
        if (user.level < behavioral.min_level) return false;
      }
      if (behavioral.max_level !== undefined && behavioral.max_level !== null) {
        if (user.level > behavioral.max_level) return false;
      }
    }

    return true;
  }

  private getOrderBy(sort: ListSort, order: ListOrder): Prisma.SurveyOrderByWithRelationInput {
    const dir = order as Prisma.SortOrder;
    switch (sort) {
      case 'reward':
        return { points_reward: dir };
      case 'duration':
        return { estimated_duration: dir };
      case 'popular':
        return { view_count: dir };
      default:
        return { published_at: dir };
    }
  }

  private isNewSurvey(publishedAt: Date | null | undefined): boolean {
    if (!publishedAt) return false;
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    return publishedAt > threeDaysAgo;
  }

  // ✅ AJOUT: Calcul du score de qualité
  private calculateQualityScore(
    responseData: any,
    timeSpentSeconds: number,
    estimatedDurationMinutes: number
  ): number {
    let score = 1.0;
    const estimatedSeconds = estimatedDurationMinutes * 60;

    // Pénalité si trop rapide (< 30% du temps estimé)
    if (timeSpentSeconds < estimatedSeconds * 0.3) {
      score -= 0.4;
    }

    // Pénalité si trop lent (> 5x le temps estimé)
    if (timeSpentSeconds > estimatedSeconds * 5) {
      score -= 0.2;
    }

    // Pénalité pour réponses répétitives
    if (responseData && typeof responseData === 'object') {
      const values = Object.values(responseData);
      if (values.length > 3) {
        const stringValues = values.map(v => JSON.stringify(v));
        const uniqueValues = new Set(stringValues);
        const repetitionRate = 1 - (uniqueValues.size / stringValues.length);

        if (repetitionRate > 0.7) {
          score -= 0.3;
        }
      }
    }

    return Math.max(0.1, Math.min(1.0, score));
  }
}
