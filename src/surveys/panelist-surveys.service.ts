// src/panelist/panelist-surveys.service.ts
import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RewardsService } from '../rewards/services/rewards.service'; // ✅ AJOUT

type ListStatus = 'all' | 'available' | 'in_progress' | 'completed';
type ListSort = 'published_at' | 'popular' | 'reward' | 'duration';
type ListOrder = 'asc' | 'desc';

@Injectable()
export class PanelistSurveysService {
  constructor(private prisma: PrismaService, private rewardsService: RewardsService, ) {}

  // ========================================================
  // LISTING - CORRIGÉ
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

    // 1) ✅ Récupérer l'utilisateur avec TOUTES les relations nécessaires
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
        level: true,  // ✅ AJOUTER CETTE LIGNE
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

    // 6) ✅ Transaction avec counts sociaux (corrigés)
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

          // ✅ AJOUTER CES 3 LIGNES
          cover_image_url: true,
          cover_image_public_id: true,
          cover_image_metadata: true,

          _count: { select: { user_surveys: true } },
        },
      }),
    ]);

    // 6.bis) ✅ Agrégations sociales bornées aux sondages affichés
    let socialCounts: Array<{
      survey_id: number;
      likes_count: number;
      comments_count: number;
      shares_count: number;
    }> = [];

    const ids = surveys.map(s => s.id);
    if (ids.length > 0) {
      // Prisma.join pour éviter l'injection et générer (1,2,3)
      const inList = Prisma.join(ids);

      socialCounts = await this.prisma.$queryRaw<Array<{
        survey_id: number;
        likes_count: bigint;
        comments_count: bigint;
        shares_count: bigint;
      }>>`
        WITH survey_comments AS (
          -- A) commentaires au niveau survey
          SELECT c.id, c.target_id AS survey_id
          FROM comments c
          WHERE c.target_type = 'survey'

          UNION ALL

          -- B) commentaires au niveau user_survey, remontés au survey parent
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
      `.then(rows =>
        rows.map(r => ({
          survey_id: Number(r.survey_id),
          likes_count: Number(r.likes_count),
          comments_count: Number(r.comments_count),
          shares_count: Number(r.shares_count),
        }))
      );
    }

    // 7) ✅ Map des counts sociaux
    const countsMap = new Map(
      socialCounts.map(sc => [
        sc.survey_id,
        { likes: sc.likes_count, comments: sc.comments_count, shares: sc.shares_count }
      ])
    );

    // 8) ✅ Enrichir les surveys avec les counts sociaux
    const surveysWithCounts = surveys.map(survey => {
      const counts = countsMap.get(survey.id) || { likes: 0, comments: 0, shares: 0 };
      return {
        ...survey,
        _count: {
          ...survey._count,
          ...counts, // ajoute likes/comments/shares
        },
      };
    });

    // 9) ✅ Éligibilité + enrichissement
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
      .filter((s): s is NonNullable<typeof s> => !!s);

    // 10) Filtrage par statut
    let filtered = enriched;
    if (status && status !== 'all') {
      filtered = enriched.filter((s) => {
        if (status === 'available') return s.my_status === 'none';
        return s.my_status === status;
      });
    }

    // 11) Pagination finale
    const totalFiltered = filtered.length;
    const paged = filtered.slice(0, limit);

    // 12) Stats
    const stats = {
      available: filtered.filter((s) => s.my_status === 'none').length,
      in_progress: filtered.filter((s) => s.my_status === 'in_progress').length,
      completed: filtered.filter((s) => s.my_status === 'completed').length,
      total_points_available: filtered
        .filter((s) => s.my_status === 'none')
        .reduce((sum, s) => sum + (s.points_reward ?? 0), 0),
    };

    // 13) Retour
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
  // DETAIL - CORRIGÉ
  // ========================================================
  async getSurveyForPanelist(surveyId: number, userId: number) {
    const [survey, userSurvey, user, completedCount] = await this.prisma.$transaction([
      this.prisma.survey.findUnique({
        where: { id: surveyId, status: 'active' },
        include: { category: true },
      }),
      this.prisma.userSurvey.findUnique({
        where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
      }),
      // ✅ User avec toutes les relations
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
          level: true,  // ✅ AJOUTER CETTE LIGNE
          profession_id: true,
          profession: { select: { key: true } },
          education_level_id: true,
          education_level: { select: { key: true } },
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
  // ACTIONS (inchangées, déjà correctes)
  // ========================================================
  async startSurvey(surveyId: number, userId: number, payload: any) {
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId, status: 'active' },
    });
    if (!survey) throw new Error('Survey not found or inactive');

    let userSurvey = await this.prisma.userSurvey.findUnique({
      where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
    });

    if (!userSurvey) {
      userSurvey = await this.prisma.userSurvey.create({
        data: {
          user_id: userId,
          survey_id: surveyId,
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
        },
      });
    } else if (userSurvey.status === 'completed') {
      throw new Error('Survey already completed');
    }

    return userSurvey;
  }

// ========================================================
  // ✅ MÉTHODE CORRIGÉE - completeSurvey
  // ========================================================
  async completeSurvey(surveyId: number, userId: number, payload: any) {
    const userSurvey = await this.prisma.userSurvey.findUnique({
      where: { user_id_survey_id: { user_id: userId, survey_id: surveyId } },
      include: { survey: true }
    });

    if (!userSurvey) throw new Error('Survey not started');
    if (userSurvey.status === 'completed') {
      throw new Error('Survey already completed');
    }

    const durationSeconds = payload.time_spent ||
      Math.floor((Date.now() - userSurvey.started_at.getTime()) / 1000);

    // 1️⃣ Marquer le sondage comme complété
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

    // 2️⃣ ✅ UTILISER rewardsService au lieu de mettre à jour directement
    // Ceci va :
    // - Ajouter l'XP
    // - Calculer le nouveau niveau automatiquement
    // - Créer la transaction XP
    // - Débloquer les badges si level up
    const rewards = await this.rewardsService.awardSurveyCompletion(
      userId,
      surveyId,
      1.0 // completionQuality = 100%
    );

    // 3️⃣ Ajouter les points (séparément car rewards ne gère que l'XP)
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        total_points: { increment: userSurvey.survey.points_reward },
        available_points: { increment: userSurvey.survey.points_reward },
      },
    });

    // 4️⃣ Retourner la réponse complétée + les récompenses
    return {
      ...completed,
      rewards: {
        xp_awarded: rewards.xpAwarded,
        points_awarded: userSurvey.survey.points_reward,
        leveled_up: rewards.leveledUp,
        new_level: rewards.newLevel,
        badges_unlocked: rewards.badgesUnlocked,
      },
    };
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
      _sum: { points_awarded: true, xp_awarded: true },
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
  // HELPERS - CORRIGÉS
  // ========================================================
  private checkEligibility(
    targetCriteria: any,
    user: any,
    userAge: number | null
  ): boolean {
    if (!targetCriteria || Object.keys(targetCriteria).length === 0) return true;

    // ✅ FILTRES DÉMOGRAPHIQUES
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

    // ✅ CORRECTION : behavioral_filters depuis targetCriteria
    const behavioral = targetCriteria.behavioral_filters;  // ← CORRIGÉ !
    if (behavioral) {
      // Niveau minimum
      if (behavioral.min_level !== undefined && behavioral.min_level !== null) {
        if (user.level < behavioral.min_level) {
          console.log(`❌ Panelist - Niveau trop bas:`, user.level, '<', behavioral.min_level);
          return false;
        }
      }

      // Niveau maximum
      if (behavioral.max_level !== undefined && behavioral.max_level !== null) {
        if (user.level > behavioral.max_level) {
          console.log(`❌ Panelist - Niveau trop élevé:`, user.level, '>', behavioral.max_level);
          return false;
        }
      }

      console.log(`✅ Panelist - Niveau OK:`, user.level);
    }

    return true;
  }

  private getOrderBy(sort: ListSort, order: ListOrder): Prisma.SurveyOrderByWithRelationInput {
    const dir = order as Prisma.SortOrder;
    switch (sort) {
      case 'reward':   return { points_reward: dir };
      case 'duration': return { estimated_duration: dir };
      case 'popular':  return { view_count: dir };
      default:         return { published_at: dir };
    }
  }

  private isNewSurvey(publishedAt: Date | null | undefined): boolean {
    if (!publishedAt) return false;
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    return publishedAt > threeDaysAgo;
  }
}
