// src/surveys/surveys.service.ts
// CORRIGÉ pour correspondre exactement à votre schéma Prisma

import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';

import { CreateSurveyDto, UpdateSurveyDto, CreateSurveyResponseDto, SurveyFilterDto } from './dto';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SurveysService {
  constructor(private prisma: PrismaService) {}

  // ========================================================================================
  // 📋 GESTION DES SONDAGES (CRUD)
  // ========================================================================================

  async create(createSurveyDto: CreateSurveyDto, createdBy: number) {
    return this.prisma.survey.create({
      data: {
        title: createSurveyDto.title,
        description: createSurveyDto.description,
        definition: createSurveyDto.definition,
        target_criteria: createSurveyDto.target_criteria || {},
        max_participants: createSurveyDto.max_participants || 1000,
        xp_reward: createSurveyDto.xp_reward || 10,
        points_reward: createSurveyDto.points_reward || 50,
        estimated_duration: createSurveyDto.estimated_duration,
        category: createSurveyDto.category,
        tags: createSurveyDto.tags || [],
        created_by: createdBy,
        status: 'draft'
      },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true
          }
        }
      }
    });
  }

  async findAll(filterDto: SurveyFilterDto) {
    const {
      page = 1,
      limit = 10,
      status,
      category,
      created_by,
      search
    } = filterDto;

    const skip = (page - 1) * limit;

    const where: any = {};

    if (status) where.status = status;
    if (category) where.category = category;
    if (created_by) where.created_by = created_by;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    const [surveys, total] = await Promise.all([
      this.prisma.survey.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          creator: {
            select: {
              id: true,
              firstname: true,
              lastname: true
            }
          },
          _count: {
            select: {
              user_surveys: true
            }
          }
        }
      }),
      this.prisma.survey.count({ where })
    ]);

    return {
      data: surveys,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async findOne(id: number) {
    const survey = await this.prisma.survey.findUnique({
      where: { id },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true
          }
        },
        _count: {
          select: {
            user_surveys: true
          }
        }
      }
    });

    if (!survey) {
      throw new NotFoundException(`Sondage avec l'ID ${id} non trouvé`);
    }

    return survey;
  }

  async update(id: number, updateSurveyDto: UpdateSurveyDto) {
    await this.findOne(id); // Vérifier l'existence

    return this.prisma.survey.update({
      where: { id },
      data: {
        ...updateSurveyDto,
        updated_at: new Date()
      },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true
          }
        }
      }
    });
  }

  async remove(id: number) {
    await this.findOne(id); // Vérifier l'existence

    // Soft delete en changeant le statut
    return this.prisma.survey.update({
      where: { id },
      data: {
        status: 'archived',
        updated_at: new Date()
      }
    });
  }

  // ========================================================================================
  // 🎯 ÉLIGIBILITÉ ET CIBLAGE (Basé sur votre schéma)
  // ========================================================================================

  async checkUserEligibility(surveyId: number, userId: number): Promise<boolean> {
    const survey = await this.findOne(surveyId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        country: true,
        user_surveys: {
          select: {
            survey_id: true,
            status: true,
            response_data: true
          }
        }
      }
    });

    if (!user) return false;

    // Vérifier si déjà participé
    const existingParticipation = user.user_surveys.find(
      us => us.survey_id === surveyId && us.status === 'completed'
    );
    if (existingParticipation) return false;

    // Vérifier les critères de ciblage
    const targetCriteria = survey.target_criteria as any;

    if (targetCriteria.demographic_filters) {
      const filters = targetCriteria.demographic_filters;

      // Filtres pays
      if (filters.countries && user.country) {
        if (!filters.countries.includes(user.country.code)) return false;
      }

      // Filtres genre
      if (filters.gender && user.gender) {
        if (!filters.gender.includes(user.gender)) return false;
      }

      // Filtres âge
      if (filters.age_min || filters.age_max) {
        const today = new Date();
        const birthDate = new Date(user.birth_date || today);
        const age = today.getFullYear() - birthDate.getFullYear();

        if (filters.age_min && age < filters.age_min) return false;
        if (filters.age_max && age > filters.age_max) return false;
      }

      // Filtres profession
      if (filters.professions && user.profession) {
        if (!filters.professions.includes(user.profession)) return false;
      }
    }

    // Vérifier les réponses précédentes
    if (targetCriteria.previous_responses) {
      for (const condition of targetCriteria.previous_responses) {
        const previousSurvey = user.user_surveys.find(
          us => us.survey_id === condition.survey_id && us.status === 'completed'
        );

        if (!previousSurvey) return false;

        const responseData = previousSurvey.response_data as any;
        const questionValue = responseData?.[condition.question_key];

        switch (condition.operator) {
          case 'equals':
            if (questionValue !== condition.value) return false;
            break;
          case 'contains':
            if (!questionValue?.toString().includes(condition.value)) return false;
            break;
          case 'in':
            if (!Array.isArray(condition.value) || !condition.value.includes(questionValue)) return false;
            break;
        }
      }
    }

    return true;
  }

  async getEligibleSurveys(userId: number) {
    const activeSurveys = await this.prisma.survey.findMany({
      where: {
        status: 'active',  // ✅ Peut rester en string dans Prisma
        expires_at: {
          gte: new Date()
        }
      },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true
          }
        }
      }
    });

    // ✅ TYPAGE EXPLICITE pour éviter l'erreur TypeScript
    const eligibleSurveys: Array<typeof activeSurveys[0]> = [];

    for (const survey of activeSurveys) {
      const isEligible = await this.checkUserEligibility(survey.id, userId);
      if (isEligible) {
        eligibleSurveys.push(survey);  // ✅ Plus d'erreur TypeScript
      }
    }

    return eligibleSurveys;
  }

  // ========================================================================================
  // 📝 GESTION DES RÉPONSES (Compatible avec votre schéma)
  // ========================================================================================

  async startSurveyResponse(
    surveyId: number,
    userId: number,
    responseDto: CreateSurveyResponseDto,
    ipAddress?: string,
    userAgent?: string
  ) {
    // Vérifier l'éligibilité
    const isEligible = await this.checkUserEligibility(surveyId, userId);
    if (!isEligible) {
      throw new ForbiddenException('Vous n\'êtes pas éligible pour ce sondage');
    }

    // Vérifier si une réponse existe déjà
    let existingResponse = await this.prisma.userSurvey.findUnique({
      where: {
        user_id_survey_id: {
          user_id: userId,
          survey_id: surveyId
        }
      }
    });

    if (existingResponse) {
      if (existingResponse.status === 'completed') {
        throw new BadRequestException('Vous avez déjà complété ce sondage');
      }

      // Mettre à jour la réponse existante
      existingResponse = await this.prisma.userSurvey.update({
        where: { id: existingResponse.id },
        data: {
          response_data: responseDto.response_data,
          completion_percent: responseDto.completion_rate || 0,
          status: responseDto.status || 'in_progress',
          session_data: {
            ...existingResponse.session_data as any,
            last_update: new Date().toISOString()
          }
        }
      });
    } else {
      // Créer une nouvelle réponse
      existingResponse = await this.prisma.userSurvey.create({
        data: {
          user_id: userId,
          survey_id: surveyId,
          response_data: responseDto.response_data,
          completion_percent: responseDto.completion_rate || 0,
          status: responseDto.status || 'in_progress',
          ip_address: ipAddress,
          user_agent: userAgent,
          session_data: {
            started_at: new Date().toISOString(),
            device_info: {}
          }
        }
      });

      // Incrémenter le compteur de participants
      await this.prisma.survey.update({
        where: { id: surveyId },
        data: {
          current_participants: { increment: 1 }
        }
      });
    }

    return existingResponse;
  }

  async completeSurveyResponse(surveyId: number, userId: number, responseDto: CreateSurveyResponseDto) {
    const userSurvey = await this.prisma.userSurvey.findUnique({
      where: {
        user_id_survey_id: {
          user_id: userId,
          survey_id: surveyId
        }
      },
      include: {
        survey: true,
        user: true
      }
    });

    if (!userSurvey) {
      throw new NotFoundException('Réponse au sondage non trouvée');
    }

    if (userSurvey.status === 'completed') {
      throw new BadRequestException('Ce sondage a déjà été complété');
    }

    // Calculer le temps passé
    const timeSpent = responseDto.time_spent ||
      Math.floor((Date.now() - userSurvey.started_at.getTime()) / 1000);

    // Calculer le score de qualité
    const qualityScore = this.calculateQualityScore(
      responseDto.response_data,
      timeSpent,
      userSurvey.survey.estimated_duration || 5
    );

    // Mettre à jour la réponse
    const completedResponse = await this.prisma.userSurvey.update({
      where: { id: userSurvey.id },
      data: {
        response_data: responseDto.response_data,
        status: 'completed',
        completion_percent: 1.0,
        completed_at: new Date(),
        duration_seconds: timeSpent,
        quality_score: qualityScore,
        xp_awarded: userSurvey.survey.xp_reward,
        points_awarded: userSurvey.survey.points_reward
      }
    });

    // Attribuer les récompenses à l'utilisateur avec XpTransaction
    await Promise.all([
      // XP Transaction (selon votre schéma)
      this.prisma.xpTransaction.create({
        data: {
          user_id: userId,
          amount: userSurvey.survey.xp_reward,
          action_type: 'survey_completed',
          source_type: 'survey',
          source_id: surveyId,
          description: `Sondage "${userSurvey.survey.title}" complété`,
          metadata: {
            survey_id: surveyId,
            quality_score: qualityScore,
            time_spent: timeSpent
          }
        }
      }),

      // Mettre à jour les points et XP de l'utilisateur
      this.prisma.user.update({
        where: { id: userId },
        data: {
          total_points: { increment: userSurvey.survey.points_reward },
          available_points: { increment: userSurvey.survey.points_reward },
          xp: { increment: userSurvey.survey.xp_reward }
        }
      })
    ]);

    // Vérifier et attribuer les badges (basé sur votre table Badge)
    await this.checkAndAwardBadges(userId);

    return {
      ...completedResponse,
      rewards: {
        xp: userSurvey.survey.xp_reward,
        points: userSurvey.survey.points_reward
      },
      quality_score: qualityScore
    };
  }

  // ========================================================================================
  // 💬 INTERACTIONS SOCIALES (Corrigé selon votre schéma)
  // ========================================================================================

  async likeSurvey(surveyId: number, userId: number): Promise<{ liked: boolean; totalLikes: number }> {
    try {
      // Utiliser target_type/target_id selon votre schéma
      const existingLike = await this.prisma.like.findUnique({
        where: {
          user_id_target_type_target_id: {
            user_id: userId,
            target_type: 'survey',
            target_id: surveyId
          }
        }
      });

      if (existingLike) {
        // Unlike
        await this.prisma.like.delete({
          where: { id: existingLike.id }
        });

        const totalLikes = await this.prisma.like.count({
          where: {
            target_type: 'survey',
            target_id: surveyId
          }
        });

        return { liked: false, totalLikes };
      } else {
        // Like
        await this.prisma.like.create({
          data: {
            user_id: userId,
            target_type: 'survey',
            target_id: surveyId
          }
        });

        const totalLikes = await this.prisma.like.count({
          where: {
            target_type: 'survey',
            target_id: surveyId
          }
        });

        return { liked: true, totalLikes };
      }
    } catch (error) {
      throw new BadRequestException('Erreur lors du like/unlike');
    }
  }

  async addComment(surveyId: number, userId: number, content: string): Promise<any> {
    try {
      const comment = await this.prisma.comment.create({
        data: {
          user_id: userId,
          target_type: 'survey',  // Selon votre schéma
          target_id: surveyId,
          content: content
        },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true
            }
          }
        }
      });

      return comment;
    } catch (error) {
      throw new BadRequestException('Erreur lors de l\'ajout du commentaire');
    }
  }

  // ========================================================================================
  // 🎯 MÉTHODES UTILITAIRES PRIVÉES (Corrigées)
  // ========================================================================================

  private calculateQualityScore(responseData: any, timeSpent: number, estimatedDuration: number): number {
    let score = 1.0;

    // Vérifier le temps passé (ni trop rapide, ni trop lent)
    const estimatedSeconds = estimatedDuration * 60;
    const timeRatio = timeSpent / estimatedSeconds;

    // Pénalité pour réponse trop rapide
    if (timeRatio < 0.3) {
      score -= 0.4;
    }
    // Pénalité pour réponse trop lente
    else if (timeRatio > 5) {
      score -= 0.2;
    }

    // Vérifier la cohérence des réponses
    if (responseData && typeof responseData === 'object') {
      const responses = Object.values(responseData);

      // Pénalité pour réponses identiques répétitives
      const uniqueResponses = new Set(responses.map(r => JSON.stringify(r)));
      const repetitionRate = 1 - (uniqueResponses.size / responses.length);
      if (repetitionRate > 0.7) {
        score -= 0.3;
      }
    }

    return Math.max(0, Math.min(1, score));
  }

  private async checkAndAwardBadges(userId: number): Promise<void> {
    try {
      // Récupérer les badges disponibles selon votre schéma
      const availableBadges = await this.prisma.badge.findMany({
        where: { is_active: true }
      });

      // Récupérer les stats utilisateur
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: {
          user_surveys: {
            where: { status: 'completed' }
          },
          user_badges: true
        }
      });

      if (!user) return;

      const completedSurveys = user.user_surveys.length;
      const existingBadgeIds = user.user_badges.map(ub => ub.badge_id);

      // Vérifier chaque badge
      for (const badge of availableBadges) {
        if (existingBadgeIds.includes(badge.id)) continue;

        let shouldAward = false;

        // Logique d'attribution basée sur les conditions du badge
        const conditions = badge.conditions as any;

        if (conditions.surveys_completed && completedSurveys >= conditions.surveys_completed) {
          shouldAward = true;
        }

        if (badge.xp_required && user.xp >= badge.xp_required) {
          shouldAward = true;
        }

        // Attribuer le badge si les conditions sont remplies
        if (shouldAward) {
          await this.prisma.userBadge.create({
            data: {
              user_id: userId,
              badge_id: badge.id,
              progress: {}
            }
          });
        }
      }
    } catch (error) {
      console.error('Erreur lors de la vérification des badges:', error);
    }
  }

  async getUserResponse(surveyId: number, userId: number) {
    const userSurvey = await this.prisma.userSurvey.findUnique({
      where: {
        user_id_survey_id: {
          user_id: userId,
          survey_id: surveyId
        }
      },
      include: {
        survey: {
          select: { title: true, definition: true }
        }
      }
    });

    if (!userSurvey) {
      throw new NotFoundException('Aucune réponse trouvée pour ce sondage');
    }

    return userSurvey;
  }

  async getSurveyComments(surveyId: number, page: number = 1, limit: number = 10): Promise<any> {
    try {
      const comments = await this.prisma.comment.findMany({
        where: {
          target_type: 'survey',
          target_id: surveyId
        },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true
            }
          },
          _count: {
            select: {
              replies: true
            }
          }
        },
        orderBy: {
          created_at: 'desc'
        },
        skip: (page - 1) * limit,
        take: limit
      });

      const total = await this.prisma.comment.count({
        where: {
          target_type: 'survey',
          target_id: surveyId
        }
      });

      return {
        comments,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      };
    } catch (error) {
      throw new BadRequestException('Erreur lors de la récupération des commentaires');
    }
  }

  async shareSurvey(surveyId: number, userId: number, platform: string): Promise<{ shareUrl: string; shareCount: number }> {
    try {
      // Enregistrer le partage selon votre schéma
      await this.prisma.share.create({
        data: {
          user_id: userId,
          target_type: 'survey',
          target_id: surveyId,
          platform: platform,
          utm_source: platform
        }
      });

      // Générer URL de partage avec UTM
      const baseUrl = process.env.FRONTEND_URL || 'https://afriksurveypanel.com';
      const shareUrl = `${baseUrl}/surveys/${surveyId}?utm_source=${platform}&utm_medium=social&utm_campaign=survey_share&utm_content=survey_${surveyId}`;

      // Compter les partages
      const shareCount = await this.prisma.share.count({
        where: {
          target_type: 'survey',
          target_id: surveyId
        }
      });

      return { shareUrl, shareCount };
    } catch (error) {
      throw new BadRequestException('Erreur lors du partage');
    }
  }

  // ========================================================================================
  // 📊 ANALYTICS ET STATISTIQUES
  // ========================================================================================

  async getSurveyAnalytics(surveyId: number): Promise<any> {
    try {
      const survey = await this.prisma.survey.findUniqueOrThrow({
        where: { id: surveyId }
      });

      // Statistiques de base selon votre schéma
      const totalStarted = await this.prisma.userSurvey.count({
        where: { survey_id: surveyId }
      });

      const totalCompleted = await this.prisma.userSurvey.count({
        where: {
          survey_id: surveyId,
          status: 'completed'
        }
      });

      const completionRate = totalStarted > 0 ? (totalCompleted / totalStarted) * 100 : 0;

      // Analyse démographique basée sur vos relations
      const completedResponses = await this.prisma.userSurvey.findMany({
        where: {
          survey_id: surveyId,
          status: 'completed'
        },
        include: {
          user: {
            select: {
              gender: true,
              birth_date: true,
              country: {
                select: {
                  name: true,
                  code: true
                }
              },
              profession: true
            }
          }
        }
      });

      // Répartition par genre
      const genderStats = completedResponses.reduce((acc, response) => {
        const gender = response.user.gender || 'Non spécifié';
        acc[gender] = (acc[gender] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      // Répartition par tranche d'âge
      const ageGroups = completedResponses.reduce((acc, response) => {
        const birthDate = response.user.birth_date;
        let group = 'Non spécifié';

        if (birthDate) {
          const age = new Date().getFullYear() - new Date(birthDate).getFullYear();
          if (age >= 18 && age <= 24) group = '18-24';
          else if (age >= 25 && age <= 34) group = '25-34';
          else if (age >= 35 && age <= 44) group = '35-44';
          else if (age >= 45 && age <= 54) group = '45-54';
          else if (age >= 55) group = '55+';
        }

        acc[group] = (acc[group] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      // Répartition par pays
      const countryStats = completedResponses.reduce((acc, response) => {
        const country = response.user.country?.name || 'Non spécifié';
        acc[country] = (acc[country] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      // Temps moyen de completion
      const avgCompletionTime = completedResponses.length > 0
        ? completedResponses
        .filter(r => r.duration_seconds)
        .reduce((acc, r) => acc + (r.duration_seconds || 0), 0) / completedResponses.length / 60
        : 0;

      return {
        overview: {
          totalViews: survey.view_count,
          totalStarted,
          totalCompleted,
          completionRate: Math.round(completionRate * 100) / 100,
          avgCompletionTime: Math.round(avgCompletionTime * 100) / 100
        },
        demographics: {
          gender: Object.entries(genderStats).map(([category, count]) => ({
            category,
            count,
            percentage: Math.round((count / totalCompleted) * 100 * 100) / 100
          })),
          ageGroups: Object.entries(ageGroups).map(([category, count]) => ({
            category,
            count,
            percentage: Math.round((count / totalCompleted) * 100 * 100) / 100
          })),
          countries: Object.entries(countryStats).map(([category, count]) => ({
            category,
            count,
            percentage: Math.round((count / totalCompleted) * 100 * 100) / 100
          }))
        }
      };
    } catch (error) {
      throw new BadRequestException('Erreur lors de la récupération des analytics');
    }
  }

  async exportSurveyData(surveyId: number, format: 'json' | 'csv' = 'json'): Promise<any> {
    try {
      const responses = await this.prisma.userSurvey.findMany({
        where: {
          survey_id: surveyId,
          status: 'completed'
        },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
              gender: true,
              birth_date: true,
              country: {
                select: {
                  name: true,
                  code: true
                }
              },
              city: true,
              profession: true
            }
          }
        }
      });

      if (format === 'csv') {
        const headers = ['user_id', 'firstname', 'lastname', 'email', 'gender', 'age', 'country', 'city', 'profession', 'completed_at', 'duration_minutes', 'quality_score', 'response_data'];
        const csvData = responses.map(response => {
          const age = response.user.birth_date
            ? new Date().getFullYear() - new Date(response.user.birth_date).getFullYear()
            : null;

          return [
            response.user.id,
            response.user.firstname,
            response.user.lastname,
            response.user.email,
            response.user.gender,
            age,
            response.user.country?.name,
            response.user.city,
            response.user.profession,
            response.completed_at,
            response.duration_seconds ? Math.round(response.duration_seconds / 60) : null,
            response.quality_score,
            JSON.stringify(response.response_data)
          ];
        });

        return {
          format: 'csv',
          headers,
          data: csvData
        };
      }

      return {
        format: 'json',
        data: responses
      };
    } catch (error) {
      throw new BadRequestException('Erreur lors de l\'export des données');
    }
  }

  async getUserResponseStats(userId: number) {
    const stats = await this.prisma.userSurvey.groupBy({
      by: ['status'],
      where: { user_id: userId },
      _count: { status: true }
    });

    const totalStarted = await this.prisma.userSurvey.count({
      where: { user_id: userId }
    });

    const totalCompleted = await this.prisma.userSurvey.count({
      where: {
        user_id: userId,
        status: 'completed'
      }
    });

    const avgQualityScore = await this.prisma.userSurvey.aggregate({
      where: {
        user_id: userId,
        status: 'completed',
        quality_score: { not: null }
      },
      _avg: { quality_score: true }
    });

    const totalPointsEarned = await this.prisma.userSurvey.aggregate({
      where: {
        user_id: userId,
        status: 'completed'
      },
      _sum: { points_awarded: true }
    });

    const totalXpEarned = await this.prisma.userSurvey.aggregate({
      where: {
        user_id: userId,
        status: 'completed'
      },
      _sum: { xp_awarded: true }
    });

    return {
      totalStarted,
      totalCompleted,
      completionRate: totalStarted > 0 ? (totalCompleted / totalStarted) * 100 : 0,
      averageQualityScore: avgQualityScore._avg.quality_score || 0,
      totalPointsEarned: totalPointsEarned._sum.points_awarded || 0,
      totalXpEarned: totalXpEarned._sum.xp_awarded || 0,
      statusBreakdown: stats.reduce((acc, stat) => {
        acc[stat.status] = stat._count.status;
        return acc;
      }, {} as Record<string, number>)
    };
  }

  async estimateTargetAudience(targetCriteria: any): Promise<number> {
    try {
      let whereConditions: any = {
        status: 'active'
      };

      if (targetCriteria.demographic_filters) {
        const filters = targetCriteria.demographic_filters;

        if (filters.countries) {
          whereConditions.country = {
            code: { in: filters.countries }
          };
        }

        if (filters.gender) {
          whereConditions.gender = { in: filters.gender };
        }

        if (filters.age_min || filters.age_max) {
          const today = new Date();
          if (filters.age_min) {
            const maxBirthDate = new Date(today.getFullYear() - filters.age_min, today.getMonth(), today.getDate());
            whereConditions.birth_date = { lte: maxBirthDate };
          }
          if (filters.age_max) {
            const minBirthDate = new Date(today.getFullYear() - filters.age_max, today.getMonth(), today.getDate());
            whereConditions.birth_date = {
              ...whereConditions.birth_date,
              gte: minBirthDate
            };
          }
        }

        if (filters.professions) {
          whereConditions.profession = { in: filters.professions };
        }
      }

      const count = await this.prisma.user.count({
        where: whereConditions
      });

      return count;
    } catch (error) {
      console.error('Erreur lors de l\'estimation de l\'audience:', error);
      return 0;
    }
  }
}
