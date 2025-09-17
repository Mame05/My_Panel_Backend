// src/surveys/surveys.service.ts
// SERVICE COMPLET CORRIGÉ AVEC TOUTES LES ACCOLADES

import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { CreateSurveyDto, UpdateSurveyDto, CreateSurveyResponseDto, SurveyFilterDto } from './dto';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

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
      }),
      this.prisma.survey.count({ where })
    ]);

    // ✅ IMPORTANT: Enrichir chaque sondage avec les vraies stats
    const enrichedSurveys = await Promise.all(
      surveys.map(async (survey) => {
        // Compter les participations par statut
        const [completedCount, inProgressCount, abandonedCount] = await Promise.all([
          this.prisma.userSurvey.count({
            where: {
              survey_id: survey.id,
              status: 'completed'
            }
          }),
          this.prisma.userSurvey.count({
            where: {
              survey_id: survey.id,
              status: 'in_progress'
            }
          }),
          this.prisma.userSurvey.count({
            where: {
              survey_id: survey.id,
              status: 'abandoned'
            }
          })
        ]);

        const totalParticipants = survey._count.user_surveys;

        // Calculer le vrai taux de completion
        const completionRate = totalParticipants > 0
          ? completedCount / totalParticipants
          : 0;

        // Compter les interactions sociales (optionnel mais utile)
        const [likeCount, commentCount] = await Promise.all([
          this.prisma.like.count({
            where: {
              target_type: 'survey',
              target_id: survey.id
            }
          }),
          this.prisma.comment.count({
            where: {
              target_type: 'survey',
              target_id: survey.id
            }
          })
        ]);

        return {
          ...survey,
          // ✅ Participants réels
          current_participants: totalParticipants,
          completed_participants: completedCount,
          in_progress_participants: inProgressCount,
          abandoned_participants: abandonedCount,

          // ✅ Taux de completion réel
          completion_rate: completionRate,

          // ✅ Interactions sociales
          like_count: likeCount,
          comment_count: commentCount,

          // Garder le _count pour compatibilité
          _count: {
            ...survey._count,
            user_surveys: totalParticipants,
            likes: likeCount,
            comments: commentCount
          }
        };
      })
    );

    return {
      data: enrichedSurveys,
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
        // Créateur
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true
          }
        },
        // Compter les participants
        _count: {
          select: {
            user_surveys: true
          }
        }
      }
    });

    if (!survey) {
      throw new NotFoundException(`Survey #${id} not found`);
    }

    // Récupérer les stats détaillées des participants
    const participantStats = await this.prisma.userSurvey.groupBy({
      by: ['status'],
      where: { survey_id: id },
      _count: true
    });

    // Calculer les métriques sociales
    const socialStats = await this.prisma.$transaction([
      // Likes
      this.prisma.like.count({
        where: {
          target_type: 'survey',
          target_id: id
        }
      }),
      // Comments
      this.prisma.comment.count({
        where: {
          target_type: 'survey',
          target_id: id
        }
      }),
      // Shares
      this.prisma.share.count({
        where: {
          target_type: 'survey',
          target_id: id
        }
      })
    ]);

    // Calculer les métriques de qualité
    const qualityMetrics = await this.prisma.userSurvey.aggregate({
      where: {
        survey_id: id,
        status: 'completed'
      },
      _avg: {
        quality_score: true,
        duration_seconds: true
      },
      _count: true
    });

    // Formater la réponse avec toutes les données
    const stats = {
      completed: 0,
      in_progress: 0,
      abandoned: 0
    };

    participantStats.forEach(stat => {
      stats[stat.status] = stat._count;
    });

    return {
      ...survey,
      // Participants détaillés
      current_participants: survey._count.user_surveys,
      completed_participants: stats.completed,
      in_progress_participants: stats.in_progress,
      abandoned_participants: stats.abandoned,

      // Taux de completion réel
      completion_rate: survey._count.user_surveys > 0
        ? stats.completed / survey._count.user_surveys
        : 0,

      // Durée moyenne réelle
      avg_duration: qualityMetrics._avg.duration_seconds
        ? Math.round(qualityMetrics._avg.duration_seconds / 60)
        : survey.estimated_duration,

      // Score de qualité moyen
      avg_quality_score: qualityMetrics._avg.quality_score || 0,

      // Stats sociales
      like_count: socialStats[0],
      comment_count: socialStats[1],
      share_count: socialStats[2],

      // Enrichissement _count
      _count: {
        user_surveys: survey._count.user_surveys,
        likes: socialStats[0],
        comments: socialStats[1],
        shares: socialStats[2]
      }
    };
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
        status: 'active',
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

    const eligibleSurveys: Array<typeof activeSurveys[0]> = [];

    for (const survey of activeSurveys) {
      const isEligible = await this.checkUserEligibility(survey.id, userId);
      if (isEligible) {
        eligibleSurveys.push(survey);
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
          target_type: 'survey',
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

  async getSurveyComments(surveyId: number, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;

    const [comments, total] = await this.prisma.$transaction([
      this.prisma.comment.findMany({
        where: {
          target_type: 'survey',
          target_id: surveyId,
          parent_id: null
        },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true
            }
          },
          replies: {
            include: {
              user: {
                select: {
                  id: true,
                  firstname: true,
                  lastname: true
                }
              }
            }
          }
        },
        orderBy: { created_at: 'desc' },
        skip,
        take: limit
      }),
      this.prisma.comment.count({
        where: {
          target_type: 'survey',
          target_id: surveyId
        }
      })
    ]);

    return {
      comments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async shareSurvey(surveyId: number, userId: number, platform: string): Promise<{ shareUrl: string; shareCount: number }> {
    try {
      await this.prisma.share.create({
        data: {
          user_id: userId,
          target_type: 'survey',
          target_id: surveyId,
          platform: platform,
          utm_source: platform
        }
      });

      const baseUrl = process.env.FRONTEND_URL || 'https://afriksurveypanel.com';
      const shareUrl = `${baseUrl}/surveys/${surveyId}?utm_source=${platform}&utm_medium=social&utm_campaign=survey_share&utm_content=survey_${surveyId}`;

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

  async getSurveyAnalytics(surveyId: number) {
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId }
    });

    if (!survey) {
      throw new NotFoundException(`Survey #${surveyId} not found`);
    }

    const [totalViews, responses, demographics] = await this.prisma.$transaction([
      this.prisma.survey.findUnique({
        where: { id: surveyId },
        select: { view_count: true }
      }),

      this.prisma.userSurvey.findMany({
        where: { survey_id: surveyId },
        include: {
          user: {
            select: {
              gender: true,
              birth_date: true,
              country: {
                select: { name: true, code: true }
              }
            }
          }
        }
      }),

      // ✅ CORRECTION: Ajout de orderBy obligatoire pour groupBy
      this.prisma.user.groupBy({
        by: ['gender'],
        where: {
          user_surveys: {
            some: { survey_id: surveyId }
          }
        },
        orderBy: {
          gender: 'asc'  // Ajout requis par Prisma
        },
        _count: true
      })
    ]);

    const totalStarted = responses.length;
    const totalCompleted = responses.filter(r => r.status === 'completed').length;
    const totalAbandoned = responses.filter(r => r.status === 'abandoned').length;

    const completedResponses = responses.filter(r => r.status === 'completed' && r.duration_seconds);
    const avgCompletionTime = completedResponses.length > 0
      ? completedResponses.reduce((sum, r) => sum + (r.duration_seconds || 0), 0) / completedResponses.length / 60
      : 0;

    // ✅ CORRECTION: Gestion correcte du type _count
    const genderStats = demographics.map(d => {
      // _count peut être un objet avec _all ou directement un nombre selon la version Prisma
      const count = typeof d._count === 'object' && '_all' in d._count
        ? d._count._all
        : typeof d._count === 'number'
          ? d._count
          : 0;

      return {
        category: d.gender || 'Non spécifié',
        count: count,
        percentage: totalStarted > 0 ? Math.round((count! / totalStarted) * 100) : 0
      };
    });

    const ageGroups = this.calculateAgeGroups(responses);

    const qualityScores = responses
      .filter(r => r.quality_score !== null)
      .map(r => r.quality_score);

    const avgQualityScore = qualityScores.length > 0
      ? qualityScores.reduce((sum: any, score) => sum + (score || 0), 0) / qualityScores.length
      : 0;

    const last7Days = await this.getTemporalData(surveyId, 7);

    return {
      survey_id: surveyId,
      overview: {
        total_views: totalViews?.view_count || 0,
        total_started: totalStarted,
        total_completed: totalCompleted,
        total_abandoned: totalAbandoned,
        completion_rate: totalStarted > 0 ? Math.round((totalCompleted / totalStarted) * 100) : 0,
        avg_completion_time: Math.round(avgCompletionTime),
        bounce_rate: totalStarted > 0 ? Math.round((totalAbandoned / totalStarted) * 100) : 0
      },
      demographics: {
        gender: genderStats,
        age_groups: ageGroups,
        countries: await this.getCountryStats(surveyId)
      },
      quality_metrics: {
        avg_quality_score: avgQualityScore,
        quality_distribution: this.getQualityDistribution(qualityScores),
        validation_issues: []
      },
      temporal_data: {
        responses_by_day: last7Days,
        responses_by_hour: await this.getResponsesByHour(surveyId)
      }
    };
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

  async getGeneralStatistics(): Promise<any> {
    try {
      const [
        totalSurveys,
        activeSurveys,
        draftSurveys,
        completedSurveys,
        pausedSurveys
      ] = await Promise.all([
        this.prisma.survey.count(),
        this.prisma.survey.count({ where: { status: 'active' } }),
        this.prisma.survey.count({ where: { status: 'draft' } }),
        this.prisma.survey.count({ where: { status: 'completed' } }),
        this.prisma.survey.count({ where: { status: 'paused' } })
      ]);

      const [
        totalResponses,
        completedResponses,
        inProgressResponses,
        abandonedResponses
      ] = await Promise.all([
        this.prisma.userSurvey.count(),
        this.prisma.userSurvey.count({ where: { status: 'completed' } }),
        this.prisma.userSurvey.count({ where: { status: 'in_progress' } }),
        this.prisma.userSurvey.count({ where: { status: 'abandoned' } })
      ]);

      const surveysWithStats = await this.prisma.survey.findMany({
        include: {
          _count: {
            select: {
              user_surveys: true
            }
          }
        }
      });

      const completionRates = await Promise.all(
        surveysWithStats.map(async (survey) => {
          if (survey._count.user_surveys === 0) return 0;

          const completed = await this.prisma.userSurvey.count({
            where: {
              survey_id: survey.id,
              status: 'completed'
            }
          });

          return completed / survey._count.user_surveys;
        })
      );

      const avgCompletionRate = completionRates.length > 0
        ? completionRates.reduce((sum, rate) => sum + rate, 0) / completionRates.length
        : 0;

      const statusStats = await this.prisma.survey.groupBy({
        by: ['status'],
        _count: true
      });

      const byStatus = {
        draft: 0,
        active: 0,
        paused: 0,
        completed: 0,
        archived: 0
      };

      statusStats.forEach(stat => {
        byStatus[stat.status] = stat._count;
      });

      const categoryStats = await this.prisma.survey.groupBy({
        by: ['category'],
        where: { category: { not: null } },
        _count: true
      });

      const byCategory = categoryStats.map(stat => ({
        category: stat.category || 'Autre',
        count: stat._count
      }));

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);

      const monthAgo = new Date();
      monthAgo.setMonth(monthAgo.getMonth() - 1);

      const [
        surveysToday,
        surveysWeek,
        surveysMonth,
        responsesToday,
        responsesWeek
      ] = await Promise.all([
        this.prisma.survey.count({
          where: { created_at: { gte: today } }
        }),
        this.prisma.survey.count({
          where: { created_at: { gte: weekAgo } }
        }),
        this.prisma.survey.count({
          where: { created_at: { gte: monthAgo } }
        }),
        this.prisma.userSurvey.count({
          where: { started_at: { gte: today } }
        }),
        this.prisma.userSurvey.count({
          where: { started_at: { gte: weekAgo } }
        })
      ]);

      return {
        total_surveys: totalSurveys,
        active_surveys: activeSurveys,
        draft_surveys: draftSurveys,
        completed_surveys: completedSurveys,
        paused_surveys: pausedSurveys,
        total_responses: totalResponses,
        completed_responses: completedResponses,
        in_progress_responses: inProgressResponses,
        abandoned_responses: abandonedResponses,
        avg_completion_rate: avgCompletionRate,
        by_status: byStatus,
        by_category: byCategory,
        recent_activity: {
          surveys_created_today: surveysToday,
          surveys_created_week: surveysWeek,
          surveys_created_month: surveysMonth,
          responses_today: responsesToday,
          responses_week: responsesWeek
        }
      };
    } catch (error) {
      console.error('Erreur lors de la récupération des statistiques:', error);
      throw new BadRequestException('Erreur lors de la récupération des statistiques');
    }
  }

  async syncParticipantsCounts(): Promise<void> {
    console.log('🔄 Début de la synchronisation des compteurs de participants...');

    const surveys = await this.prisma.survey.findMany({
      select: { id: true }
    });

    for (const survey of surveys) {
      const actualCount = await this.prisma.userSurvey.count({
        where: { survey_id: survey.id }
      });

      await this.prisma.survey.update({
        where: { id: survey.id },
        data: { current_participants: actualCount }
      });
    }

    console.log('✅ Synchronisation terminée pour', surveys.length, 'sondages');
  }

  // ========================================================================================
  // 🎯 MÉTHODES UTILITAIRES PRIVÉES (Corrigées)
  // ========================================================================================

  private calculateQualityScore(responseData: any, timeSpent: number, estimatedDuration: number): number {
    let score = 1.0;

    const estimatedSeconds = estimatedDuration * 60;
    const timeRatio = timeSpent / estimatedSeconds;

    if (timeRatio < 0.3) {
      score -= 0.4;
    } else if (timeRatio > 5) {
      score -= 0.2;
    }

    if (responseData && typeof responseData === 'object') {
      const responses = Object.values(responseData);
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
      const availableBadges = await this.prisma.badge.findMany({
        where: { is_active: true }
      });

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

      for (const badge of availableBadges) {
        if (existingBadgeIds.includes(badge.id)) continue;

        let shouldAward = false;
        const conditions = badge.conditions as any;

        if (conditions.surveys_completed && completedSurveys >= conditions.surveys_completed) {
          shouldAward = true;
        }

        if (badge.xp_required && user.xp >= badge.xp_required) {
          shouldAward = true;
        }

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

  private calculateAgeGroups(responses: any[]): any[] {
    const now = new Date();
    const ageGroups = {
      '18-24': 0,
      '25-34': 0,
      '35-44': 0,
      '45-54': 0,
      '55+': 0
    };

    responses.forEach(response => {
      if (response.user?.birth_date) {
        const birthDate = new Date(response.user.birth_date);
        const age = Math.floor((now.getTime() - birthDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000));

        if (age >= 18 && age <= 24) ageGroups['18-24']++;
        else if (age >= 25 && age <= 34) ageGroups['25-34']++;
        else if (age >= 35 && age <= 44) ageGroups['35-44']++;
        else if (age >= 45 && age <= 54) ageGroups['45-54']++;
        else if (age >= 55) ageGroups['55+']++;
      }
    });

    const total = Object.values(ageGroups).reduce((sum, count) => sum + count, 0);

    return Object.entries(ageGroups).map(([category, count]) => ({
      category,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0
    }));
  }

  private async getCountryStats(surveyId: number): Promise<any[]> {
    const stats = await this.prisma.user.groupBy({
      by: ['country_id'],
      where: {
        user_surveys: {
          some: { survey_id: surveyId }
        }
      },
      _count: true
    });

    const countries = await this.prisma.country.findMany({
      where: {
        id: { in: stats.map(s => s.country_id).filter(Boolean) as number[] }
      }
    });

    const countryMap = new Map(countries.map(c => [c.id, c.name]));
    const total = stats.reduce((sum, s) => sum + s._count, 0);

    return stats
      .map(s => ({
        category: s.country_id ? (countryMap.get(s.country_id) || 'Inconnu') : 'Non spécifié',
        count: s._count,
        percentage: total > 0 ? Math.round((s._count / total) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }

  private getQualityDistribution(scores: (number | null)[]): any[] {
    const distribution = {
      'Excellent (90-100%)': 0,
      'Bon (70-89%)': 0,
      'Moyen (50-69%)': 0,
      'Faible (<50%)': 0
    };

    scores.forEach(score => {
      if (score === null) return;
      const percentage = score * 100;

      if (percentage >= 90) distribution['Excellent (90-100%)']++;
      else if (percentage >= 70) distribution['Bon (70-89%)']++;
      else if (percentage >= 50) distribution['Moyen (50-69%)']++;
      else distribution['Faible (<50%)']++;
    });

    const total = scores.length;

    return Object.entries(distribution).map(([score_range, count]) => ({
      score_range,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0
    }));
  }

  private async getTemporalData(surveyId: number, days: number): Promise<any[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const responses = await this.prisma.userSurvey.groupBy({
      by: ['started_at'],
      where: {
        survey_id: surveyId,
        started_at: { gte: startDate }
      },
      _count: {
        _all: true
      }
    });

    const dailyData = new Map<string, { started: number; completed: number }>();

    for (let i = 0; i < days; i++) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      dailyData.set(dateStr, { started: 0, completed: 0 });
    }

    const completed = await this.prisma.userSurvey.groupBy({
      by: ['completed_at'],
      where: {
        survey_id: surveyId,
        status: 'completed',
        completed_at: {
          gte: startDate,
          not: null
        }
      },
      _count: true
    });

    responses.forEach(r => {
      const dateStr = new Date(r.started_at).toISOString().split('T')[0];
      const data = dailyData.get(dateStr);
      if (data) {
        data.started += r._count._all;
      }
    });

    completed.forEach(c => {
      if (c.completed_at) {
        const dateStr = new Date(c.completed_at).toISOString().split('T')[0];
        const data = dailyData.get(dateStr);
        if (data) {
          data.completed += c._count;
        }
      }
    });

    return Array.from(dailyData.entries())
      .map(([date, data]) => ({
        date,
        started: data.started,
        completed: data.completed
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  private async getResponsesByHour(surveyId: number): Promise<any[]> {
    const responses = await this.prisma.$queryRaw`
      SELECT 
        EXTRACT(HOUR FROM started_at) as hour,
        COUNT(*) as count
      FROM user_surveys
      WHERE survey_id = ${surveyId}
      GROUP BY hour
      ORDER BY hour
    `;

    const hourlyData = Array.from({ length: 24 }, (_, i) => ({
      hour: i,
      count: 0
    }));

    (responses as any[]).forEach(r => {
      const hour = parseInt(r.hour);
      if (hourlyData[hour]) {
        hourlyData[hour].count = parseInt(r.count);
      }
    });

    return hourlyData;
  }

  async getSurveyResponses(
    surveyId: number,
    page: number = 1,
    limit: number = 10,
    status?: 'completed' | 'in_progress' | 'abandoned',
    search?: string, // ← Nouveau paramètre
    includeUser: boolean = true
  ) {
    // Vérifier que le sondage existe
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId }
    });

    if (!survey) {
      throw new NotFoundException(`Survey #${surveyId} not found`);
    }

    const skip = (page - 1) * limit;

    // Construire les conditions de filtrage
    const whereConditions: any = {
      survey_id: surveyId
    };

    if (status) {
      whereConditions.status = status;
    }

    // Ajouter la recherche si présente
    if (search && includeUser) {
      whereConditions.user = {
        OR: [
          { firstname: { contains: search, mode: 'insensitive' } },
          { lastname: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } }
        ]
      };
    }

    // Récupérer les réponses avec ou sans user selon le paramètre
    let responses: any[];
    let total: number;

    if (includeUser) {
      // Avec les informations utilisateur
      const result = await this.prisma.$transaction([
        this.prisma.userSurvey.findMany({
          where: whereConditions,
          include: {
            user: {
              select: {
                id: true,
                firstname: true,
                lastname: true,
                email: true,
                gender: true,
                birth_date: true,
                city: true,
                country: {
                  select: {
                    name: true,
                    code: true
                  }
                },
                profession: true
              }
            }
          },
          skip,
          take: limit,
          orderBy: [
            { completed_at: 'desc' },
            { started_at: 'desc' }
          ]
        }),
        this.prisma.userSurvey.count({
          where: whereConditions
        })
      ]);

      responses = result[0];
      total = result[1];

      // Enrichir avec l'âge calculé
      responses = responses.map(response => {
        const responseWithAge = { ...response };
        if (response.user && response.user.birth_date) {
          const age = this.calculateAge(response.user.birth_date);
          responseWithAge.user = {
            ...response.user,
            age
          };
        }
        return responseWithAge;
      });
    } else {
      // Sans les informations utilisateur
      const result = await this.prisma.$transaction([
        this.prisma.userSurvey.findMany({
          where: whereConditions,
          skip,
          take: limit,
          orderBy: [
            { completed_at: 'desc' },
            { started_at: 'desc' }
          ]
        }),
        this.prisma.userSurvey.count({
          where: whereConditions
        })
      ]);

      responses = result[0];
      total = result[1];
    }

    // Calculer les statistiques supplémentaires
    const stats = await this.prisma.userSurvey.aggregate({
      where: { survey_id: surveyId },
      _avg: {
        quality_score: true,
        duration_seconds: true,
        completion_percent: true
      },
      _count: {
        _all: true
      }
    });

    // Compter par statut
    const statusCounts = await this.prisma.userSurvey.groupBy({
      by: ['status'],
      where: { survey_id: surveyId },
      _count: {
        _all: true
      },
      orderBy: {
        status: 'asc'
      }
    });

    const statusBreakdown: Record<string, number> = {
      completed: 0,
      in_progress: 0,
      abandoned: 0
    };

    statusCounts.forEach(item => {
      statusBreakdown[item.status] = item._count._all;
    });

    return {
      data: responses,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      },
      stats: {
        totalResponses: stats._count._all,
        avgQualityScore: stats._avg.quality_score || 0,
        avgDurationMinutes: stats._avg.duration_seconds ? Math.round(stats._avg.duration_seconds / 60) : 0,
        avgCompletion: stats._avg.completion_percent || 0,
        statusBreakdown
      }
    };
  }


  async getSingleResponse(surveyId: number, responseId: number) {
    const response = await this.prisma.userSurvey.findFirst({
      where: {
        id: responseId,
        survey_id: surveyId
      },
      include: {
        survey: {
          select: {
            title: true,
            definition: true,
            xp_reward: true,
            points_reward: true
          }
        },
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
            gender: true,
            birth_date: true,
            city: true,
            country: {
              select: {
                name: true,
                code: true
              }
            },
            profession: true,
            xp: true,
            level: true,
            total_points: true
          }
        }
      }
    });

    if (!response) {
      throw new NotFoundException(`Response #${responseId} not found for survey #${surveyId}`);
    }

    // Calculer l'âge si birth_date existe
    if (response.user?.birth_date) {
      const age = this.calculateAge(response.user.birth_date);
      response.user = {
        ...response.user,
        age
      } as any;
    }

    return response;
  }


  private calculateAge(birthDate: Date | string): number {
    const birth = new Date(birthDate);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }

    return age;
  }


  // ================================================================
// AJOUTER CETTE MÉTHODE DANS surveys.service.ts (BACKEND)
// Après la méthode getSurveyResponses
// ================================================================

  async getAllResponses(params: {
    page: number;
    limit: number;
    surveyIds?: number[];
    status?: string;
    qualityMin?: number;
    validation?: 'valid' | 'invalid' | 'pending';
    deviceType?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    sort?: string;
    order?: 'asc' | 'desc';
    includeUser?: boolean;
    includeSurvey?: boolean;
  }) {
    const {
      page,
      limit,
      surveyIds,
      status,
      qualityMin,
      validation,
      deviceType,
      dateFrom,
      dateTo,
      search,
      sort = 'started_at',
      order = 'desc',
      includeUser = true,
      includeSurvey = true
    } = params;

    const skip = (page - 1) * limit;

    // Construire la clause WHERE
    const where: any = {};

    // Filtre par sondages
    if (surveyIds && surveyIds.length > 0) {
      where.survey_id = { in: surveyIds };
    }

    // Filtre par statut
    if (status) {
      where.status = status;
    }

    // Filtre par score qualité
    if (qualityMin !== undefined && qualityMin !== null) {
      where.quality_score = { gte: qualityMin / 100 }; // Convertir en décimal si nécessaire
    }

    // Filtre par validation
    if (validation) {
      switch (validation) {
        case 'valid':
          where.is_valid = true;
          break;
        case 'invalid':
          where.is_valid = false;
          break;
        case 'pending':
          where.AND = [
            { status: 'completed' },
            { is_valid: null }
          ];
          break;
      }
    }

    // Filtre par type d'appareil
    if (deviceType) {
      where.device_info = {
        path: ['type'],
        equals: deviceType
      };
    }

    // Filtre par dates
    if (dateFrom || dateTo) {
      where.started_at = {};
      if (dateFrom) {
        where.started_at.gte = new Date(dateFrom);
      }
      if (dateTo) {
        where.started_at.lte = new Date(dateTo);
      }
    }

    // Recherche utilisateur
    if (search && includeUser) {
      where.user = {
        OR: [
          { firstname: { contains: search, mode: 'insensitive' } },
          { lastname: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } }
        ]
      };
    }

    // Configuration du tri
    const orderBy: any = {};
    switch (sort) {
      case 'quality_score':
      case 'duration_seconds':
      case 'points_awarded':
      case 'started_at':
      case 'completed_at':
        orderBy[sort] = order;
        break;
      default:
        orderBy.started_at = 'desc';
    }

    // Configuration des includes
    const include: any = {};

    if (includeUser) {
      include.user = {
        select: {
          id: true,
          firstname: true,
          lastname: true,
          email: true,
          phone: true,
          gender: true,
          birth_date: true,
          city: true,
          country: {
            select: {
              name: true,
              code: true
            }
          },
          level: true,
          xp: true,
          total_points: true
        }
      };
    }

    if (includeSurvey) {
      include.survey = {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          xp_reward: true,
          points_reward: true,
          creator: {
            select: {
              id: true,
              firstname: true,
              lastname: true
            }
          }
        }
      };
    }

    // Requêtes parallèles
    const [data, total] = await this.prisma.$transaction([
      this.prisma.userSurvey.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include
      }),
      this.prisma.userSurvey.count({ where })
    ]);

    // Calculer les statistiques globales
    const stats = await this.calculateGlobalResponseStats(where);

    return {
      success: true,
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1
      },
      stats,
      filters: {
        surveyIds,
        status,
        qualityMin,
        validation,
        deviceType,
        dateFrom,
        dateTo,
        search
      }
    };
  }

  async validateSurveyResponse(surveyId: number, responseId: number, isValid: boolean) {
    // Vérifier que la réponse existe
    const response = await this.prisma.userSurvey.findFirst({
      where: {
        id: responseId,
        survey_id: surveyId
      }
    });

    if (!response) {
      throw new NotFoundException(`Response #${responseId} not found for survey #${surveyId}`);
    }

    // Mettre à jour le statut de validation
    const updatedResponse = await this.prisma.userSurvey.update({
      where: { id: responseId },
      data: {
        is_valid: isValid,
        validation_notes: isValid ? 'Validé par admin' : 'Invalidé par admin'
      },
      include: {
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true
          }
        },
        survey: {
          select: {
            id: true,
            title: true
          }
        }
      }
    });

    // Si invalidé, on pourrait retirer les points/XP
    if (!isValid && response.is_valid !== false) {
      // Retirer les récompenses si elles ont été attribuées
      if (response.xp_awarded > 0 || response.points_awarded > 0) {
        await this.prisma.user.update({
          where: { id: response.user_id },
          data: {
            xp: { decrement: response.xp_awarded },
            total_points: { decrement: response.points_awarded },
            available_points: { decrement: response.points_awarded }
          }
        });

        // Créer une transaction XP négative
        await this.prisma.xpTransaction.create({
          data: {
            user_id: response.user_id,
            amount: -response.xp_awarded,
            action_type: 'survey_invalidated',
            source_type: 'survey',
            source_id: surveyId,
            description: `Réponse invalidée pour le sondage "${updatedResponse.survey.title}"`,
            metadata: {
              response_id: responseId,
              reason: 'admin_invalidation'
            }
          }
        });
      }
    }

    return {
      success: true,
      message: isValid ? 'Réponse validée' : 'Réponse invalidée',
      data: updatedResponse
    };
  }

// Méthode helper pour calculer les stats globales
  private async calculateGlobalResponseStats(where: any) {
    // Créer une copie du where pour le pendingValidation
    const pendingValidationWhere = { ...where };

    // Pour pendingValidation, on doit gérer le null différemment
    if (!where.is_valid) {
      pendingValidationWhere.status = 'completed';
      // Ne pas ajouter is_valid car on veut ceux où c'est null
    }

    const [
      total,
      completed,
      inProgress,
      abandoned,
      avgQuality,
      avgDuration,
      totalPoints,
      pendingValidation
    ] = await Promise.all([
      this.prisma.userSurvey.count({ where }),
      this.prisma.userSurvey.count({
        where: { ...where, status: 'completed' }
      }),
      this.prisma.userSurvey.count({
        where: { ...where, status: 'in_progress' }
      }),
      this.prisma.userSurvey.count({
        where: { ...where, status: 'abandoned' }
      }),
      this.prisma.userSurvey.aggregate({
        where: { ...where, quality_score: { not: null } },
        _avg: { quality_score: true }
      }),
      this.prisma.userSurvey.aggregate({
        where: { ...where, duration_seconds: { not: null } },
        _avg: { duration_seconds: true }
      }),
      this.prisma.userSurvey.aggregate({
        where,
        _sum: { points_awarded: true }
      }),
      // Requête corrigée pour pendingValidation
      this.prisma.$queryRaw<{ count: BigInt }[]>`
      SELECT COUNT(*) as count 
      FROM user_surveys 
      WHERE status = 'completed' 
        AND is_valid IS NULL
        ${where.survey_id?.in ? Prisma.sql`AND survey_id IN (${Prisma.join(where.survey_id.in)})` : Prisma.sql``}
    `
    ]);

    // Convertir BigInt en number
    const pendingCount = pendingValidation[0] ? Number(pendingValidation[0].count) : 0;

    return {
      total,
      completed,
      inProgress,
      abandoned,
      avgQuality: avgQuality._avg.quality_score ? avgQuality._avg.quality_score * 100 : 0,
      avgDuration: avgDuration._avg.duration_seconds || 0,
      totalPoints: totalPoints._sum.points_awarded || 0,
      pendingValidation: pendingCount
    };
  }


}