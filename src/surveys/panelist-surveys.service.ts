import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type ListStatus = 'all' | 'available' | 'in_progress' | 'completed';
type ListSort = 'published_at' | 'popular' | 'reward' | 'duration';
type ListOrder = 'asc' | 'desc';

@Injectable()
export class PanelistSurveysService {
  constructor(private prisma: PrismaService) {}

  // ========================================================
  // LISTING
  // ========================================================
  async listForPanelist(params: {
    userId: number;
    page: number;
    limit: number;
    search?: string;
    status?: ListStatus;
    sort?: ListSort;
    order?: ListOrder;
  }) {
    const {
      userId,
      page,
      limit,
      search,
      status = 'all',
      sort = 'published_at',
      order = 'desc',
    } = params;

    // 1) Récupérer l'utilisateur pour le ciblage
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        country_id: true,
        city: true,
        gender: true,
        birth_date: true,
        profession: true,
        education_level: true,
        profile_data: true,
      },
    });
    if (!user) throw new Error('User not found');

    // 2) Calcul âge
    const userAge = user.birth_date
      ? Math.floor((Date.now() - user.birth_date.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
      : null;

    // 3) Base where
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

    // 4) UserSurveys déjà existants
    const userSurveys = await this.prisma.userSurvey.findMany({
      where: { user_id: userId },
      select: {
        survey_id: true,
        status: true,
        completion_percent: true,
        quality_score: true,
      },
    });
    const userSurveysMap = new Map(userSurveys.map((us) => [us.survey_id, us]));

    // 5) Surfetch
    const fetchMultiplier = status === 'available' ? 5 : 2;
    const fetchLimit = limit * fetchMultiplier;
    const skip = (page - 1) * limit;

    // 6) Transaction (count + findMany)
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
          category: true,
          tags: true,
          view_count: true,
          priority: true,
          published_at: true,
          expires_at: true,
          target_criteria: true,
          current_participants: true,
          max_participants: true,
          completion_rate: true,
          _count: { select: { user_surveys: true } },
        },
      }),
    ]);

    // 7) Éligibilité + enrichissement
    const enriched = surveys
      .map((survey) => {
        const us = userSurveysMap.get(survey.id);

        if (!us && !this.checkEligibility(survey.target_criteria as any, user, userAge)) {
          return null;
        }

        if (!us && survey.max_participants && survey.current_participants >= survey.max_participants) {
          return null;
        }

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
      .filter((s): s is NonNullable<typeof s> => !!s);

    // 8) Filtrage par statut
    let filtered = enriched;
    if (status && status !== 'all') {
      filtered = enriched.filter((s) => {
        if (status === 'available') return s.my_status === 'none';
        return s.my_status === status;
      });
    }

    // 9) Pagination finale
    const totalFiltered = filtered.length;
    const paged = filtered.slice(0, limit);

    // 10) Stats
    const stats = {
      available: filtered.filter((s) => s.my_status === 'none').length,
      in_progress: filtered.filter((s) => s.my_status === 'in_progress').length,
      completed: filtered.filter((s) => s.my_status === 'completed').length,
      total_points_available: filtered
        .filter((s) => s.my_status === 'none')
        .reduce((sum, s) => sum + (s.points_reward ?? 0), 0),
    };

    return {
      data: paged,
      pagination: {
        page,
        limit,
        total: totalFiltered,
        totalPages: Math.max(1, Math.ceil(totalFiltered / limit)),
        hasMore: totalFiltered > page * limit,
        totalActive,
      },
      meta: {
        userStats: stats,
        filters_applied: { search: !!search, status, sort, order },
      },
    };
  }

  // ========================================================
  // DETAIL
  // ========================================================
  async getSurveyForPanelist(surveyId: number, userId: number) {
    const [survey, userSurvey, user, completedCount] = await this.prisma.$transaction([
      this.prisma.survey.findUnique({
        where: { id: surveyId, status: 'active' },
      }),
      this.prisma.userSurvey.findUnique({
        where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          country_id: true,
          gender: true,
          birth_date: true,
          profession: true,
          education_level: true,
          profile_data: true,
        },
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

    const raw = userSurvey?.status || 'available';
    const my_status =
      raw === 'available' || raw === 'abandoned'
        ? 'none'
        : (raw as 'in_progress' | 'completed');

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
  // ACTIONS SUR LE SONDRAGE
  // ========================================================
  async startSurvey(surveyId: number, userId: number, payload: any) {
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId, status: 'active' },
    });
    if (!survey) throw new Error('Survey not found or inactive');

    let userSurvey = await this.prisma.userSurvey.findUnique({
      where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
    });

    // ✅ CRÉATION (première fois)
    if (!userSurvey) {
      userSurvey = await this.prisma.userSurvey.create({
        data: {
          user_id: userId,
          survey_id: surveyId,
          status: 'in_progress',
          started_at: new Date(),
          completion_percent: payload.completion_rate || 0,
          response_data: payload.response_data || {},  // ✅ Clé correcte
        },
      });

      // Incrémenter les participants seulement à la création
      await this.prisma.survey.update({
        where: { id: surveyId },
        data: { current_participants: { increment: 1 } },
      });
    }
    // ✅ AUTO-SAVE (en cours)
    else if (userSurvey.status === 'in_progress') {
      userSurvey = await this.prisma.userSurvey.update({
        where: { id: userSurvey.id },
        data: {
          response_data: payload.response_data || userSurvey.response_data,
          completion_percent: payload.completion_rate || userSurvey.completion_percent,
        },
      });
    }
    // ✅ REPRISE (abandonné)
    else if (userSurvey.status === 'abandoned') {
      userSurvey = await this.prisma.userSurvey.update({
        where: { id: userSurvey.id },
        data: {
          status: 'in_progress',
          started_at: new Date(),
          response_data: payload.response_data || {},
          completion_percent: payload.completion_rate || 0,
        },
      });
    }
    // ❌ DÉJÀ COMPLÉTÉ
    else if (userSurvey.status === 'completed') {
      throw new Error('Survey already completed');
    }

    return userSurvey;
  }

  async completeSurvey(surveyId: number, userId: number, payload: any) {
    const userSurvey = await this.prisma.userSurvey.findUnique({
      where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
      include: { survey: true }
    });

    if (!userSurvey) throw new Error('Survey not started');
    if (userSurvey.status === 'completed') {
      throw new Error('Survey already completed');
    }

    // Calculer durée
    const durationSeconds = payload.time_spent ||
      Math.floor((Date.now() - userSurvey.started_at.getTime()) / 1000);

    // Mettre à jour
    const completed = await this.prisma.userSurvey.update({
      where: { id: userSurvey.id },
      data: {
        status: 'completed',
        completed_at: new Date(),
        completion_percent: 1.0,
        response_data: payload.response_data || userSurvey.response_data,
        duration_seconds: durationSeconds,
        xp_awarded: userSurvey.survey.xp_reward,
        points_awarded: userSurvey.survey.points_reward,
      },
    });

    // Attribuer récompenses à l'utilisateur
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        xp: { increment: userSurvey.survey.xp_reward },
        total_points: { increment: userSurvey.survey.points_reward },
        available_points: { increment: userSurvey.survey.points_reward },
      },
    });

    // Créer transaction XP
    await this.prisma.xpTransaction.create({
      data: {
        user_id: userId,
        amount: userSurvey.survey.xp_reward,
        action_type: 'survey_completed',
        source_type: 'survey',
        source_id: surveyId,
        description: `Sondage "${userSurvey.survey.title}" complété`,
      },
    });

    return completed;
  }

  async getMyResponse(surveyId: number, userId: number) {
    return this.prisma.userSurvey.findUnique({
      where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
    });
  }

  async getMyStats(userId: number) {
    const [inProgress, completed] = await Promise.all([
      this.prisma.userSurvey.count({ where: { user_id: userId, status: 'in_progress' } }),
      this.prisma.userSurvey.count({ where: { user_id: userId, status: 'completed' } }),
    ]);

    const totals = await this.prisma.userSurvey.aggregate({
      _sum: {
        points_awarded: true,
        xp_awarded: true,
      },
      where: { user_id: userId, status: 'completed' },
    });

    return {
      in_progress: inProgress,
      completed,
      total_points: totals._sum.points_awarded ?? 0,
      total_xp: totals._sum.xp_awarded ?? 0,
    };


  }

  // ========================================================
  // HELPERS
  // ========================================================
  private checkEligibility(targetCriteria: any, user: Partial<User>, userAge: number | null): boolean {
    if (!targetCriteria || Object.keys(targetCriteria).length === 0) return true;

    const demo = targetCriteria.demographic_filters;
    if (demo) {
      if (demo.countries?.length && user.country_id) {
        if (!demo.countries.includes(user.country_id)) return false;
      }
      if (demo.genders?.length && user.gender) {
        if (!demo.genders.includes(user.gender)) return false;
      }
      if (userAge !== null) {
        if (demo.age_min && userAge < demo.age_min) return false;
        if (demo.age_max && userAge > demo.age_max) return false;
      }
      if (demo.cities?.length && user.city) {
        if (!demo.cities.includes(user.city)) return false;
      }
      if (demo.professions?.length && user.profession) {
        if (!demo.professions.includes(user.profession)) return false;
      }
      if (demo.education_levels?.length && user.education_level) {
        if (!demo.education_levels.includes(user.education_level)) return false;
      }
    }

    return true;
  }

  private getOrderBy(sort: ListSort, order: ListOrder): Prisma.SurveyOrderByWithRelationInput {
    const dir = order as Prisma.SortOrder;
    switch (sort) {
      case 'reward': return { points_reward: dir };
      case 'duration': return { estimated_duration: dir };
      case 'popular': return { view_count: dir };
      default: return { published_at: dir };
    }
  }

  private isNewSurvey(publishedAt: Date | null | undefined): boolean {
    if (!publishedAt) return false;
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    return publishedAt > threeDaysAgo;
  }
}
