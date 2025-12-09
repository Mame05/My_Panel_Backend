// src/surveys/surveys.service.ts
// SERVICE COMPLET CORRIGÉ AVEC TOUTES LES ACCOLADES

import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { CreateSurveyDto, UpdateSurveyDto, CreateSurveyResponseDto, SurveyFilterDto } from './dto';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { getPerformanceStatus, SurveyEnriched } from './dto/survey-enriched.dto';
import * as ExcelJS from 'exceljs';

import { XpTenantService } from '../rewards/services/xp-tenant.service';
import { XpActionType, XpSourceType } from '../rewards/enums/reward.enums';
import { PointsActionType } from '../rewards/enums/points.enums';
import { TenantId } from '../tenant/decorators/tenant.decorators';

@Injectable()
export class SurveysService {
  constructor(private prisma: PrismaService,  private cloudinaryService: CloudinaryService,  private xpTenantService: XpTenantService,) {}

// ========================================================================================
  // 📋 GESTION DES SONDAGES (CRUD) - CORRIGÉ
  // ========================================================================================

  async create(createSurveyDto: CreateSurveyDto, createdBy: number) {
    // Extraire title et description depuis definition SI non fournis
    const definition = createSurveyDto.definition || {};

    const finalTitle = createSurveyDto.title || definition.title || 'Nouveau sondage';
    const finalDescription = createSurveyDto.description || definition.description || '';

    return this.prisma.survey.create({
      data: {
        title: finalTitle,
        description: finalDescription,
        definition: createSurveyDto.definition,
        target_criteria: createSurveyDto.target_criteria || {},
        max_participants: createSurveyDto.max_participants || 1000,
        xp_reward: createSurveyDto.xp_reward || 10,
        points_reward: createSurveyDto.points_reward || 50,
        estimated_duration: createSurveyDto.estimated_duration,
        category_id: createSurveyDto.category_id,
        tags: createSurveyDto.tags || [],
        created_by: createdBy,
        status: 'draft'
      },
      include: {
        category: true,
        creator: {
          select: { id: true, firstname: true, lastname: true, email: true }
        }
      }
    });
  }

  async findAll(filterDto: SurveyFilterDto) {
    const {
      page = 1,
      limit = 10,
      status,
      category_id,
      created_by,
      search
    } = filterDto;

    const skip = (page - 1) * limit;

    const where: any = {};

    if (status) where.status = status;
    if (category_id) where.category_id = category_id;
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
          category: true,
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

    // ✅ CORRECTION : Enrichir chaque sondage avec les vraies stats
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

        // ✅ current_participants = TOTAL des participations (completed + in_progress + abandoned)
        // Cette valeur représente le nombre total de personnes qui ont démarré le sondage
        const totalParticipants = survey._count.user_surveys;

        // ✅ completion_rate = taux de complétion (completed / total)
        // Représente le pourcentage de personnes qui ont terminé parmi celles qui ont commencé
        const completionRate = totalParticipants > 0
          ? completedCount / totalParticipants
          : 0;

        // Compter les interactions sociales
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
          // ✅ CORRECTION : current_participants = TOTAL (démarrés)
          current_participants: totalParticipants,

          // ✅ Les compteurs détaillés
          completed_participants: completedCount,
          in_progress_participants: inProgressCount,
          abandoned_participants: abandonedCount,

          // ✅ Taux de complétion (completed / total démarrés)
          completion_rate: completionRate,

          // Interactions sociales
          like_count: likeCount,
          comment_count: commentCount,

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
        category: true,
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
      throw new NotFoundException(`Survey #${id} not found`);
    }

    // Récupérer les stats détaillées par statut
    const participantStats = await this.prisma.userSurvey.groupBy({
      by: ['status'],
      where: { survey_id: id },
      orderBy: { status: 'asc' },
      _count: true
    });

    // Récupérer les stats sociales
    const socialStats = await this.prisma.$transaction([
      this.prisma.like.count({
        where: {
          target_type: 'survey',
          target_id: id
        }
      }),
      this.prisma.comment.count({
        where: {
          target_type: 'survey',
          target_id: id
        }
      }),
      this.prisma.share.count({
        where: {
          target_type: 'survey',
          target_id: id
        }
      })
    ]);

    // Métriques de qualité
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

    // Construire l'objet stats
    const stats = {
      completed: 0,
      in_progress: 0,
      abandoned: 0
    };

    participantStats.forEach(stat => {
      stats[stat.status] = stat._count;
    });

    // ✅ current_participants = TOTAL (démarrés)
    const totalParticipants = survey._count.user_surveys;

    // ✅ completion_rate = completed / total démarrés
    const completionRate = totalParticipants > 0
      ? stats.completed / totalParticipants
      : 0;

    return {
      ...survey,
      // ✅ CORRECTION : current_participants = TOTAL (démarrés)
      current_participants: totalParticipants,

      // ✅ Compteurs détaillés
      completed_participants: stats.completed,
      in_progress_participants: stats.in_progress,
      abandoned_participants: stats.abandoned,

      // ✅ Taux de complétion
      completion_rate: completionRate,

      // Métriques de qualité
      avg_duration: qualityMetrics._avg.duration_seconds
        ? Math.round(qualityMetrics._avg.duration_seconds / 60)
        : survey.estimated_duration,
      avg_quality_score: qualityMetrics._avg.quality_score || 0,

      // Stats sociales
      like_count: socialStats[0],
      comment_count: socialStats[1],
      share_count: socialStats[2],

      _count: {
        user_surveys: totalParticipants,
        likes: socialStats[0],
        comments: socialStats[1],
        shares: socialStats[2]
      }
    };
  }

  async update(id: number, updateSurveyDto: UpdateSurveyDto) {
    await this.findOne(id);

    const updateData: any = {};

    // ✅ Si la définition est fournie, extraire title/description
    if (updateSurveyDto.definition) {
      const definition = updateSurveyDto.definition;
      updateData.title = definition.title || updateSurveyDto.title;
      updateData.description = definition.description || updateSurveyDto.description;
      updateData.definition = definition;
    }

    // Copier les autres champs
    Object.keys(updateSurveyDto).forEach(key => {
      if (key !== 'definition' && key !== 'title' && key !== 'description') {
        updateData[key] = updateSurveyDto[key];
      }
    });

    if ('category_id' in updateSurveyDto) {
      updateData.category_id = updateSurveyDto.category_id;
    }

    updateData.updated_at = new Date();

    if (updateSurveyDto.status === 'active' && !updateData.published_at) {
      updateData.published_at = new Date();
    }

    return this.prisma.survey.update({
      where: { id },
      data: updateData,
      include: {
        category: true,
        creator: {
          select: { id: true, firstname: true, lastname: true }
        }
      }
    });
  }

  async remove(id: number) {
    await this.findOne(id);

    return this.prisma.survey.update({
      where: { id },
      data: {
        status: 'archived',
        updated_at: new Date()
      }
    });
  }

  // ========================================================================================
  // 🎯 ÉLIGIBILITÉ ET CIBLAGE - CORRIGÉ
  // ========================================================================================

  async checkUserEligibility(surveyId: number, userId: number): Promise<boolean> {
    const survey = await this.findOne(surveyId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        country: true,
        region: true,              // ✅ AJOUTÉ
        city_ref: true,            // ✅ AJOUTÉ
        profession: true,
        education_level: true,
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

    if (targetCriteria?.demographic_filters) {
      const filters = targetCriteria.demographic_filters;

      // Filtres pays
      if (filters.countries && user.country) {
        if (!filters.countries.includes(user.country.code)) return false;
      }

      // ✅ Filtres région (par ID)
      if (filters.regions?.length && user.region_id) {
        if (!filters.regions.includes(user.region_id)) return false;
      }

      // ✅ Filtres ville (par ID)
      if (filters.city_ids?.length && user.city_id) {
        if (!filters.city_ids.includes(user.city_id)) return false;
      }

      // ✅ Filtres ville (par nom - compatibilité)
      if (filters.cities?.length && user.city) {
        if (!filters.cities.includes(user.city)) return false;
      }

      // Filtres genre
      if (filters.genders?.length && user.gender) {
        if (!filters.genders.includes(user.gender)) return false;
      }

      // Filtres âge
      if (filters.age_min || filters.age_max) {
        if (user.birth_date) {
          const today = new Date();
          const birthDate = new Date(user.birth_date);
          const age = today.getFullYear() - birthDate.getFullYear();

          if (filters.age_min && age < filters.age_min) return false;
          if (filters.age_max && age > filters.age_max) return false;
        }
      }

      // Filtres profession (par clé)
      if (filters.professions?.length && user.profession) {
        if (!filters.professions.includes(user.profession.key)) return false;
      }

      // Filtres niveau d'éducation (par clé)
      if (filters.education_levels?.length && user.education_level) {
        if (!filters.education_levels.includes(user.education_level.key)) return false;
      }
    }


    // ✅ AJOUT : Filtres comportementaux (NIVEAU)
    if (targetCriteria?.behavioral_filters) {
      const filters = targetCriteria.behavioral_filters;

      // Niveau minimum
      if (filters.min_level !== undefined && filters.min_level !== null) {
        if (user.level < filters.min_level) {
          return false;
        }
      }

      // Niveau maximum
      if (filters.max_level !== undefined && filters.max_level !== null) {
        if (user.level > filters.max_level) {
          return false;
        }
      }
    }

    // Vérifier les réponses précédentes
    if (targetCriteria?.previous_responses) {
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
        OR: [
          { expires_at: null },
          { expires_at: { gte: new Date() } }
        ]
      },
      include: {
        category: true, // ✅ Inclure la relation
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

      // ❌ SUPPRIMER COMPLÈTEMENT CE BLOC
      // NE PAS incrémenter current_participants ici car il sera calculé dynamiquement
      // await this.prisma.survey.update({
      //   where: { id: surveyId },
      //   data: {
      //     current_participants: { increment: 1 }
      //   }
      // });
    }

    return existingResponse;
  }

  async completeSurveyResponse(
    surveyId: number,
    userId: number,
    responseDto: CreateSurveyResponseDto,
    tenantId?: number  // ✅ CORRIGÉ: undefined au lieu de null
  ) {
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
        points_awarded: userSurvey.survey.points_reward,
        tenant_id: tenantId || null
      }
    });

    // ════════════════════════════════════════════════════════════
    // ✅ Attribution des récompenses avec types corrects
    // ════════════════════════════════════════════════════════════

    // ✅ CORRIGÉ: Déclarer avec le bon type au lieu de null
    let xpResult: {
      xpAwarded: number;
      newXpTotal: number;
      leveledUp: boolean;
      oldLevel: number;
      newLevel: number;
      nextLevelXp: number;
    } | undefined;

    let pointsResult: {
      pointsAwarded: number;
      newTotalPoints: number;
      newAvailablePoints: number;
    } | undefined;

    if (tenantId) {
      // ════════════════════════════════════════════════════════
      // ✅ MODE MULTI-TENANT : Utiliser XpTenantService
      // ════════════════════════════════════════════════════════

      // 1. Attribuer XP au TenantPanelist
      xpResult = await this.xpTenantService.awardXp(
        tenantId,
        userId,
        userSurvey.survey.xp_reward,
        XpActionType.SURVEY_COMPLETION,
        XpSourceType.SURVEY,
        surveyId,
        `Sondage "${userSurvey.survey.title}" complété`,
        {
          survey_id: surveyId,
          quality_score: qualityScore,
          time_spent: timeSpent
        }
      );

      // 2. Attribuer Points au TenantPanelist
      pointsResult = await this.xpTenantService.awardPoints(
        tenantId,
        userId,
        userSurvey.survey.points_reward,
        PointsActionType.SURVEY_COMPLETION,
        XpSourceType.SURVEY,
        surveyId,
        `Sondage "${userSurvey.survey.title}" complété`,
        {
          survey_id: surveyId,
          quality_score: qualityScore
        }
      );

      // 3. Incrémenter le compteur de sondages
      await this.xpTenantService.incrementSurveysCompleted(tenantId, userId);

    } else {
      // ════════════════════════════════════════════════════════
      // ⚠️ MODE LEGACY (sans tenant) : Mettre à jour User global
      // ════════════════════════════════════════════════════════

      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { xp: true, level: true, total_points: true, available_points: true }
      });

      const oldLevel = user?.level || 1;
      const oldXp = user?.xp || 0;
      const newXp = oldXp + userSurvey.survey.xp_reward;
      const newLevel = Math.floor(newXp / 100) + 1;

      await Promise.all([
        // XP Transaction (sans tenant_id)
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

        // Mettre à jour User global
        // ✅ CORRIGÉ: Supprimer surveys_completed qui n'existe pas dans le schéma
        this.prisma.user.update({
          where: { id: userId },
          data: {
            total_points: { increment: userSurvey.survey.points_reward },
            available_points: { increment: userSurvey.survey.points_reward },
            xp: { increment: userSurvey.survey.xp_reward },
            level: newLevel
          }
        })
      ]);

      // Construire le résultat legacy
      xpResult = {
        xpAwarded: userSurvey.survey.xp_reward,
        newXpTotal: newXp,
        leveledUp: newLevel > oldLevel,
        oldLevel,
        newLevel,
        nextLevelXp: newLevel * 100
      };

      pointsResult = {
        pointsAwarded: userSurvey.survey.points_reward,
        newTotalPoints: (user?.total_points || 0) + userSurvey.survey.points_reward,
        newAvailablePoints: (user?.available_points || 0) + userSurvey.survey.points_reward
      };
    }

    // Vérifier et attribuer les badges
    await this.checkAndAwardBadges(userId);

    return {
      ...completedResponse,
      rewards: {
        xp: xpResult?.xpAwarded ?? userSurvey.survey.xp_reward,
        points: pointsResult?.pointsAwarded ?? userSurvey.survey.points_reward,
        leveledUp: xpResult?.leveledUp ?? false,
        oldLevel: xpResult?.oldLevel ?? null,
        newLevel: xpResult?.newLevel ?? null,
        newXpTotal: xpResult?.newXpTotal ?? null,
        newTotalPoints: pointsResult?.newTotalPoints ?? null,
        nextLevelXp: xpResult?.nextLevelXp ?? null
      },
      quality_score: qualityScore,
      tenant_id: tenantId || null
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
  // 📊 ANALYTICS ET STATISTIQUES - CORRIGÉ
  // ========================================================================================

  async getSurveyAnalytics(surveyId: number) {
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId },
      include: { category: true }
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
              },
              region: {
                select: { name: true, code: true }
              },
              city_ref: {
                select: { name: true, code: true }
              },
              profession: {
                select: { key: true, name: true }
              },
              education_level: {
                select: { key: true, name: true }
              }
            }
          }
        }
      }),

      this.prisma.user.groupBy({
        by: ['gender'],
        where: {
          user_surveys: {
            some: { survey_id: surveyId }
          }
        },
        orderBy: { gender: 'asc' },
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

    const genderStats = demographics.map(d => {
      const count = typeof d._count === 'object'
        ? (d._count as any)._all || 0
        : typeof d._count === 'number'
          ? d._count
          : 0;

      return {
        category: d.gender || 'Non spécifié',
        count: count,
        percentage: totalStarted > 0 ? Math.round((count / totalStarted) * 100) : 0
      };
    });

    // Stats géographiques
    const [countryStats, regionStats, cityStats] = await Promise.all([
      this.getCountryStats(surveyId),
      this.getRegionStats(surveyId),     // ✅ AJOUTÉ
      this.getCityStats(surveyId)        // ✅ AJOUTÉ
    ]);

    // Stats professions et éducation
    const [professionStats, educationStats] = await Promise.all([
      this.getProfessionStats(surveyId),
      this.getEducationStats(surveyId)
    ]);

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
      survey_title: survey.title,
      category: survey.category?.name || 'Non catégorisé',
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
        countries: countryStats,
        regions: regionStats,              // ✅ AJOUTÉ
        cities: cityStats,                 // ✅ AJOUTÉ
        professions: professionStats,
        education_levels: educationStats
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
                select: { name: true, code: true }
              },
              region: {                    // ✅ AJOUTÉ
                select: { name: true, code: true }
              },
              city_ref: {                  // ✅ AJOUTÉ
                select: { name: true, code: true }
              },
              city: true,
              profession: {
                select: { key: true, name: true }
              },
              education_level: {
                select: { key: true, name: true }
              }
            }
          }
        }
      });

      if (format === 'csv') {
        const headers = [
          'user_id', 'firstname', 'lastname', 'email', 'gender', 'age',
          'country', 'country_code', 'region', 'city',
          'profession', 'education_level',
          'completed_at', 'duration_minutes', 'quality_score', 'response_data'
        ];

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
            response.user.country?.code,
            response.user.region?.name,                           // ✅ AJOUTÉ
            response.user.city_ref?.name || response.user.city,   // ✅ Priorité city_ref
            response.user.profession?.name,
            response.user.education_level?.name,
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

      if (targetCriteria?.demographic_filters) {
        const filters = targetCriteria.demographic_filters;

        // ✅ PAYS par ID
        if (filters.countries?.length) {
          whereConditions.country_id = { in: filters.countries };
          console.log('✅ Pays (IDs):', filters.countries);
        }

        // ✅ RÉGIONS par ID
        if (filters.regions?.length) {
          whereConditions.region_id = { in: filters.regions };
          console.log('✅ Régions (IDs):', filters.regions);
        }

        // ✅ VILLES par ID
        if (filters.city_ids?.length) {
          whereConditions.city_id = { in: filters.city_ids };
          console.log('✅ Villes (IDs):', filters.city_ids);
        }

        // GENRE
        if (filters.genders?.length) {
          whereConditions.gender = { in: filters.genders };
          console.log('✅ Genre:', filters.genders);
        }

        // ÂGE
        if (filters.age_min || filters.age_max) {
          const today = new Date();
          if (filters.age_min) {
            const maxBirthDate = new Date(
              today.getFullYear() - filters.age_min,
              today.getMonth(),
              today.getDate()
            );
            whereConditions.birth_date = { lte: maxBirthDate };
          }
          if (filters.age_max) {
            const minBirthDate = new Date(
              today.getFullYear() - filters.age_max,
              today.getMonth(),
              today.getDate()
            );
            whereConditions.birth_date = {
              ...(whereConditions.birth_date || {}),
              gte: minBirthDate
            };
          }
          console.log('✅ Âge:', filters.age_min, '-', filters.age_max);
        }

        // PROFESSIONS
        if (filters.professions?.length) {
          whereConditions.profession = {
            key: { in: filters.professions }
          };
          console.log('✅ Professions:', filters.professions);
        }

        // ÉDUCATION
        if (filters.education_levels?.length) {
          whereConditions.education_level = {
            key: { in: filters.education_levels }
          };
          console.log('✅ Éducation:', filters.education_levels);
        }
      }

      // NIVEAU
      if (targetCriteria?.behavioral_filters) {
        const filters = targetCriteria.behavioral_filters;

        if (filters.min_level !== undefined && filters.min_level !== null) {
          whereConditions.level = {
            ...(whereConditions.level || {}),
            gte: filters.min_level
          };
        }

        if (filters.max_level !== undefined && filters.max_level !== null) {
          whereConditions.level = {
            ...(whereConditions.level || {}),
            lte: filters.max_level
          };
        }
        console.log('✅ Niveau:', filters.min_level, '-', filters.max_level);
      }

      console.log('📋 WHERE:', JSON.stringify(whereConditions, null, 2));

      const count = await this.prisma.user.count({
        where: whereConditions
      });

      console.log('✅ COUNT:', count, 'utilisateurs');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      return count;
    } catch (error) {
      console.error('❌ ERREUR ESTIMATION:', error);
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

      // ✅ CORRECTION FINALE : Supprimer le filtre points_awarded
      // Prisma ignore automatiquement les null dans _sum
      const totalPointsDistributed = await this.prisma.userSurvey.aggregate({
        where: {
          status: 'completed'
          // ✅ Pas besoin de filtrer points_awarded
          // Prisma ignore les null automatiquement dans _sum
        },
        _sum: {
          points_awarded: true
        }
      });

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
        orderBy: { status: 'asc' },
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
        by: ['category_id'],
        where: { category_id: { not: null } },
        orderBy: { category_id: 'asc' },
        _count: true
      });

      const categoryIds = categoryStats
        .map(stat => stat.category_id)
        .filter(Boolean) as number[];

      const categories = await this.prisma.category.findMany({
        where: { id: { in: categoryIds } }
      });

      const categoryMap = new Map(categories.map(c => [c.id, c.name]));

      const byCategory = categoryStats.map(stat => ({
        category: stat.category_id ? (categoryMap.get(stat.category_id) || 'Autre') : 'Autre',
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
        },
        // ✅ Utiliser optional chaining et nullish coalescing
        total_points_distributed: totalPointsDistributed._sum?.points_awarded ?? 0
      };
    } catch (error) {
      console.error('Erreur lors de la récupération des statistiques:', error);
      throw new BadRequestException('Erreur lors de la récupération des statistiques');
    }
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
        const conditions = badge.criteria as any;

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
              progress_data: {}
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
      orderBy: { country_id: 'asc' }, // ✅ CORRIGÉ: Ajout orderBy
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
      orderBy: { started_at: 'asc' }, // ✅ CORRIGÉ: Ajout orderBy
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
      orderBy: { completed_at: 'asc' }, // ✅ CORRIGÉ: Ajout orderBy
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

  private async getProfessionStats(surveyId: number): Promise<any[]> {
    const stats = await this.prisma.user.groupBy({
      by: ['profession_id'],
      where: {
        user_surveys: {
          some: { survey_id: surveyId }
        }
      },
      orderBy: { profession_id: 'asc' },
      _count: true
    });

    const professionIds = stats
      .map(s => s.profession_id)
      .filter(Boolean) as number[];

    const professions = await this.prisma.profession.findMany({
      where: { id: { in: professionIds } }
    });

    const professionMap = new Map(professions.map(p => [p.id, p.name]));
    const total = stats.reduce((sum, s) => sum + s._count, 0);

    return stats
      .map(s => ({
        category: s.profession_id ? (professionMap.get(s.profession_id) || 'Non spécifié') : 'Non spécifié',
        count: s._count,
        percentage: total > 0 ? Math.round((s._count / total) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  private async getEducationStats(surveyId: number): Promise<any[]> {
    const stats = await this.prisma.user.groupBy({
      by: ['education_level_id'],
      where: {
        user_surveys: {
          some: { survey_id: surveyId }
        }
      },
      orderBy: { education_level_id: 'asc' },
      _count: true
    });

    const educationIds = stats
      .map(s => s.education_level_id)
      .filter(Boolean) as number[];

    const educationLevels = await this.prisma.educationLevel.findMany({
      where: { id: { in: educationIds } }
    });

    const educationMap = new Map(educationLevels.map(e => [e.id, e.name]));
    const total = stats.reduce((sum, s) => sum + s._count, 0);

    return stats
      .map(s => ({
        category: s.education_level_id ? (educationMap.get(s.education_level_id) || 'Non spécifié') : 'Non spécifié',
        count: s._count,
        percentage: total > 0 ? Math.round((s._count / total) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count);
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


// ========================================================================================
// 📊 ANALYTICS - HELPERS PRIVÉS - CORRIGÉS COMPLETS
// ========================================================================================

  private async getRegionStats(surveyId: number): Promise<any[]> {
    const stats = await this.prisma.user.groupBy({
      by: ['region_id'],
      where: {
        user_surveys: {
          some: { survey_id: surveyId }
        },
        region_id: { not: null }  // Exclure les null
      },
      orderBy: { region_id: 'asc' },
      _count: true
    });

    const regionIds = stats
      .map(s => s.region_id)
      .filter(Boolean) as number[];

    if (regionIds.length === 0) {
      return [];
    }

    const regions = await this.prisma.region.findMany({
      where: { id: { in: regionIds } },
      include: {
        country: {
          select: { name: true, code: true }
        }
      }
    });

    const regionMap = new Map(
      regions.map(r => [r.id, { name: r.name, country: r.country.name, code: r.code }])
    );

    const total = stats.reduce((sum, s) => sum + s._count, 0);

    return stats
      .map(s => {
        const info = s.region_id ? regionMap.get(s.region_id) : null;
        return {
          category: info ? `${info.name}, ${info.country}` : 'Non spécifié',
          code: info?.code,
          count: s._count,
          percentage: total > 0 ? Math.round((s._count / total) * 100) : 0
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  private async getCityStats(surveyId: number): Promise<any[]> {
    const stats = await this.prisma.user.groupBy({
      by: ['city_id'],
      where: {
        user_surveys: {
          some: { survey_id: surveyId }
        },
        city_id: { not: null }
      },
      orderBy: { city_id: 'asc' },
      _count: true
    });

    const cityIds = stats
      .map(s => s.city_id)
      .filter(Boolean) as number[];

    if (cityIds.length === 0) {
      return [];
    }

    const cities = await this.prisma.city.findMany({
      where: { id: { in: cityIds } },
      include: {
        region: {
          select: {
            name: true,
            country: { select: { name: true } }
          }
        }
      }
    });

    const cityMap = new Map(
      cities.map(c => [c.id, {
        name: c.name,
        region: c.region.name,
        country: c.region.country.name
      }])
    );

    const total = stats.reduce((sum, s) => sum + Number(s._count), 0);

    return stats
      .map(s => {
        const info = (s as any).city_id ? cityMap.get((s as any).city_id) as { name: string; region: string; country: string } : null;
        return {
          category: info ? `${info.name} (${info.region}, ${info.country})` : 'Non spécifié',
          count: s._count,
          percentage: total > 0 ? Math.round((Number(s._count) / total) * 100) : 0
        };
      })
      .sort((a, b) => Number(b.count ?? 0) - Number(a.count ?? 0))
      .slice(0, 15);
  }










  // ========================================================================================
  // 📸 GESTION DES IMAGES
  // ========================================================================================


  /**
   * 📸 UPLOAD IMAGE DE COUVERTURE
   */
  async uploadCoverImage(surveyId: number, file: Express.Multer.File) {
    // Vérifier que le survey existe
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId },
      select: { id: true, title: true, cover_image_public_id: true },
    });

    if (!survey) {
      throw new NotFoundException(`Survey #${surveyId} non trouvé`);
    }

    // Supprimer l'ancienne image si elle existe
    if (survey.cover_image_public_id) {
      try {
        await this.cloudinaryService.deleteFile(survey.cover_image_public_id); // ✅ CORRIGÉ
        console.log('✅ Ancienne cover image supprimée:', survey.cover_image_public_id);
      } catch (error) {
        console.warn('⚠️ Erreur lors de la suppression de l\'ancienne image:', error);
        // Continuer même si la suppression échoue
      }
    }

    // ✅ CORRIGÉ: Upload vers Cloudinary avec votre API
    const options = {
      folder: 'afrik-survey/surveys/covers',
      public_id: `survey-${surveyId}`,
      resource_type: 'image' as const,
      transformation: [
        { width: 1200, height: 630, crop: 'fill' },
        { quality: 'auto', fetch_format: 'auto' },
      ],
    };

    const result = await this.cloudinaryService.uploadFile(file, options);

    console.log('✅ Cover image uploadée:', result.publicId);

    // Mettre à jour la DB
    const updatedSurvey = await this.prisma.survey.update({
      where: { id: surveyId },
      data: {
        cover_image_url: result.url,
        cover_image_public_id: result.publicId,
        cover_image_metadata: {
          width: result.metadata.width,
          height: result.metadata.height,
          format: result.metadata.format,
          size: result.metadata.size,
          uploadedAt: new Date().toISOString(),
        },
      },
    });

    return {
      message: 'Image de couverture uploadée avec succès',
      survey: {
        id: updatedSurvey.id,
        title: updatedSurvey.title,
        cover_image_url: updatedSurvey.cover_image_url,
      },
      imageUrls: {
        thumbnail: this.cloudinaryService.getTransformedUrl(
          result.publicId,
          { width: 200, height: 150, crop: 'fill' } // ✅ CORRIGÉ: objet transformation
        ),
        medium: this.cloudinaryService.getTransformedUrl(
          result.publicId,
          { width: 600, height: 400, crop: 'fill' } // ✅ CORRIGÉ: objet transformation
        ),
        large: result.url,
      },
    };
  }

  /**
   * 🗑️ SUPPRIMER IMAGE DE COUVERTURE
   */
  async deleteCoverImage(surveyId: number) {
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId },
      select: { id: true, cover_image_public_id: true },
    });

    if (!survey) {
      throw new NotFoundException(`Survey #${surveyId} non trouvé`);
    }

    if (!survey.cover_image_public_id) {
      throw new BadRequestException('Aucune image de couverture à supprimer');
    }

    // Supprimer de Cloudinary
    await this.cloudinaryService.deleteFile(survey.cover_image_public_id); // ✅ CORRIGÉ
    console.log('✅ Cover image supprimée:', survey.cover_image_public_id);

    // Mettre à jour la DB
    await this.prisma.survey.update({
      where: { id: surveyId },
      data: {
        cover_image_url: null,
        cover_image_public_id: null,
        cover_image_metadata: Prisma.JsonNull,
      },
    });

    return {
      message: 'Image de couverture supprimée avec succès',
    };
  }

  /**
   * 📸 UPLOAD IMAGE POUR UNE QUESTION
   */
  async uploadQuestionImage(
    surveyId: number,
    file: Express.Multer.File,
    questionName: string,
    type: 'question' | 'choice',
    choiceName?: string,
  ) {
    // Vérifier que le survey existe
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId },
      select: { id: true, title: true },
    });

    if (!survey) {
      throw new NotFoundException(`Survey #${surveyId} non trouvé`);
    }

    // Construire le folder et publicId
    const folder = `afrik-survey/surveys/questions/${surveyId}`;
    const publicId =
      type === 'choice'
        ? `${questionName}-${choiceName}`
        : `question-${questionName}`;

    // ✅ CORRIGÉ: Upload vers Cloudinary avec votre API
    const options = {
      folder: folder,
      public_id: publicId,
      resource_type: 'image' as const,
      transformation: [
        { width: 800, height: 600, crop: 'limit' },
        { quality: 'auto', fetch_format: 'auto' },
      ],
    };

    const result = await this.cloudinaryService.uploadFile(file, options);

    console.log('✅ Question image uploadée:', result.publicId);

    return {
      message: 'Image uploadée avec succès',
      imageUrl: result.url,
      imagePublicId: result.publicId,
      imageMetadata: {
        width: result.metadata.width,
        height: result.metadata.height,
        format: result.metadata.format,
        size: result.metadata.size,
        uploadedAt: new Date().toISOString(),
      },
      imageUrls: {
        thumbnail: this.cloudinaryService.getTransformedUrl(
          result.publicId,
          { width: 200, height: 150, crop: 'fill' } // ✅ CORRIGÉ: objet transformation
        ),
        medium: this.cloudinaryService.getTransformedUrl(
          result.publicId,
          { width: 600, height: 400, crop: 'fill' } // ✅ CORRIGÉ: objet transformation
        ),
        large: result.url,
      },
    };
  }


  /**
   * 🗑️ SUPPRIMER IMAGE D'UNE QUESTION
   */
  async deleteQuestionImage(publicId: string) {
    if (!publicId) {
      throw new BadRequestException('publicId requis');
    }

    // Supprimer de Cloudinary
    await this.cloudinaryService.deleteFile(publicId); // ✅ CORRIGÉ
    console.log('✅ Question image supprimée:', publicId);

    return {
      message: 'Image supprimée avec succès',
    };
  }






  /**
   * 📊 Enrichir un sondage avec toutes les métriques calculées
   */
  async enrichSurveyData(survey: any): Promise<SurveyEnriched> {
    try {
      // ───────────────────────────────────────────────────────
      // 1️⃣ ESTIMER L'AUDIENCE ÉLIGIBLE
      // ───────────────────────────────────────────────────────
      let estimatedEligible = survey.max_participants;

      if (survey.target_criteria && Object.keys(survey.target_criteria).length > 0) {
        try {
          estimatedEligible = await this.estimateTargetAudience(survey.target_criteria);
          estimatedEligible = Math.min(estimatedEligible, survey.max_participants);
        } catch (error) {
          console.error(`⚠️ Erreur estimation pour survey #${survey.id}:`, error);
        }
      }

      if (estimatedEligible === 0 && !survey.target_criteria) {
        estimatedEligible = await this.prisma.user.count({
          where: { status: 'active' }
        });
      }

      // ───────────────────────────────────────────────────────
      // 2️⃣ CALCULER LES MÉTRIQUES DE PARTICIPATION
      // ───────────────────────────────────────────────────────

      // ✅ CORRECTION 1 : current_participants = TOTAL des participations (démarrés)
      const currentParticipants = survey.current_participants || 0;

      // ✅ CORRECTION 2 : completed_participants = Complétés uniquement
      const completedParticipants = survey.completed_participants || 0;

      // ✅ CORRECTION 3 : Taux de participation basé sur les COMPLÉTÉS / éligibles
      const participationRate = estimatedEligible > 0
        ? (completedParticipants / estimatedEligible) * 100
        : 0;

      const targetingEffectiveness = participationRate;

      // ✅ CORRECTION 4 : Taux de complétion = completed / total démarrés
      const completionRate = currentParticipants > 0
        ? (completedParticipants / currentParticipants) * 100
        : 0;

      // ───────────────────────────────────────────────────────
      // 3️⃣ CALCULER LES MÉTRIQUES BUDGÉTAIRES
      // ───────────────────────────────────────────────────────
      const pointsReward = survey.points_reward || 0;

      // ✅ CORRECTION 5 : Budget basé sur les COMPLÉTÉS (seuls récompensés)
      const budgetSpent = completedParticipants * pointsReward;
      const budgetRealisticMax = estimatedEligible * pointsReward;
      const budgetTechnicalMax = survey.max_participants * pointsReward;

      const budgetUsageRate = budgetRealisticMax > 0
        ? (budgetSpent / budgetRealisticMax) * 100
        : 0;

      const budgetEfficiency = budgetSpent > 0
        ? completedParticipants / budgetSpent
        : 0;

      // ───────────────────────────────────────────────────────
      // 4️⃣ CALCULER LES INDICATEURS DE SANTÉ
      // ───────────────────────────────────────────────────────
      const needsBoost = participationRate < 20 && survey.status === 'active';
      const isOnTrack = participationRate >= 50 || survey.status !== 'active';

      // ───────────────────────────────────────────────────────
      // 5️⃣ ESTIMER LE TEMPS POUR ATTEINDRE L'OBJECTIF
      // ───────────────────────────────────────────────────────
      let daysToTarget: number | null = null;
      let participantsPerDay = 0;

      if (survey.status === 'active' && completedParticipants > 0) {
        const daysSinceCreation = this.getDaysSinceDate(survey.created_at);

        if (daysSinceCreation > 0) {
          // ✅ CORRECTION 6 : Basé sur les complétés
          participantsPerDay = completedParticipants / daysSinceCreation;

          if (participantsPerDay > 0) {
            const remaining = estimatedEligible - completedParticipants;
            daysToTarget = remaining > 0 ? Math.ceil(remaining / participantsPerDay) : 0;
          }
        }
      }

      // ───────────────────────────────────────────────────────
      // 6️⃣ CALCULER LE TAUX D'ABANDON
      // ───────────────────────────────────────────────────────
      const abandonedCount = survey.abandoned_participants || 0;

      const abandonmentRate = currentParticipants > 0
        ? (abandonedCount / currentParticipants) * 100
        : 0;

      // ───────────────────────────────────────────────────────
      // 7️⃣ CALCULER LE SCORE DE SANTÉ GLOBAL
      // ───────────────────────────────────────────────────────
      const avgQualityScore = survey.avg_quality_score || 0;

      const healthScore = Math.round(
        participationRate * 0.4 +              // 40% basé sur participation (completed/eligible)
        completionRate * 0.3 +                 // 30% basé sur complétion (completed/started)
        avgQualityScore * 100 * 0.2 +          // 20% basé sur qualité
        (100 - abandonmentRate) * 0.1          // 10% basé sur non-abandon
      );

      const performanceStatus = getPerformanceStatus(
        participationRate,
        completionRate / 100,
        avgQualityScore
      );

      // ───────────────────────────────────────────────────────
      // 8️⃣ ASSEMBLER LE RÉSULTAT ENRICHI
      // ───────────────────────────────────────────────────────
      const enriched: SurveyEnriched = {
        ...survey,

        // Participants
        estimated_eligible_count: estimatedEligible,
        participation_rate: Math.round(participationRate * 10) / 10,
        completion_rate: Math.round(completionRate * 10) / 10,
        is_on_track: isOnTrack,
        needs_boost: needsBoost,

        // Budget
        budget_spent: budgetSpent,
        budget_realistic_max: budgetRealisticMax,
        budget_technical_max: budgetTechnicalMax,
        budget_usage_rate: Math.round(budgetUsageRate * 10) / 10,
        budget_efficiency: Math.round(budgetEfficiency * 100) / 100,

        // Performance
        targeting_effectiveness: Math.round(targetingEffectiveness * 10) / 10,
        days_to_target: daysToTarget,
        participants_per_day: Math.round(participantsPerDay * 10) / 10,

        // Métriques additionnelles
        abandonment_rate: Math.round(abandonmentRate * 10) / 10,
        health_score: healthScore,
        performance_status: performanceStatus
      };

      return enriched;

    } catch (error) {
      console.error('❌ Erreur lors de l\'enrichissement du sondage:', error);

      return {
        ...survey,
        estimated_eligible_count: survey.max_participants,
        participation_rate: 0,
        completion_rate: 0,
        is_on_track: false,
        needs_boost: false,
        budget_spent: 0,
        budget_realistic_max: survey.max_participants * (survey.points_reward || 0),
        budget_technical_max: survey.max_participants * (survey.points_reward || 0),
        budget_usage_rate: 0,
        budget_efficiency: 0,
        targeting_effectiveness: 0,
        days_to_target: null,
        participants_per_day: 0,
        abandonment_rate: 0,
        health_score: 0,
        performance_status: 'critical' as const
      };
    }
  }


// ════════════════════════════════════════════════════════════
// 🔧 MÉTHODES HELPER PRIVÉES
// ════════════════════════════════════════════════════════════

  /**
   * Calculer le nombre de jours depuis une date
   */
  private getDaysSinceDate(date: Date | string): number {
    const targetDate = new Date(date);
    const now = new Date();
    const diffMs = now.getTime() - targetDate.getTime();
    const diffDays = diffMs / (1000 * 60 * 60 * 24);
    return Math.max(1, Math.floor(diffDays)); // Minimum 1 jour
  }


  /**
   * 📋 Obtenir tous les sondages enrichis (pour la liste)
   */
  async getAllSurveysEnriched(filterDto: SurveyFilterDto): Promise<any> {
    try {
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('📊 Chargement sondages enrichis...');

      // 1. Charger les sondages normalement
      const response = await this.findAll(filterDto);

      console.log(`✅ ${response.data.length} sondages chargés`);
      console.log('🔄 Enrichissement en cours...');

      // 2. Enrichir chaque sondage
      const enrichedSurveys = await Promise.all(
        response.data.map(async (survey) => {
          return await this.enrichSurveyData(survey);
        })
      );

      console.log('✅ Enrichissement terminé');

      // 3. Calculer les statistiques globales
      const summary = this.calculateSummary(enrichedSurveys);

      console.log('📊 Résumé:', summary);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      return {
        data: enrichedSurveys,
        pagination: response.pagination,
        summary
      };

    } catch (error) {
      console.error('❌ Erreur getAllSurveysEnriched:', error);
      throw error;
    }
  }


  /**
   * 📊 Calculer les statistiques globales
   */
  private calculateSummary(surveys: SurveyEnriched[]): any {
    const total = surveys.length;

    if (total === 0) {
      return {
        total_surveys: 0,
        total_participants: 0,
        total_eligible: 0,
        total_budget_spent: 0,
        total_budget_realistic: 0,
        avg_participation_rate: 0,
        surveys_needing_boost: 0
      };
    }

    const totalParticipants = surveys.reduce((sum, s) => sum + s.current_participants, 0);
    const totalEligible = surveys.reduce((sum, s) => sum + s.estimated_eligible_count, 0);
    const totalBudgetSpent = surveys.reduce((sum, s) => sum + s.budget_spent, 0);
    const totalBudgetRealistic = surveys.reduce((sum, s) => sum + s.budget_realistic_max, 0);
    const avgParticipationRate = surveys.reduce((sum, s) => sum + s.participation_rate, 0) / total;
    const surveysNeedingBoost = surveys.filter(s => s.needs_boost).length;

    return {
      total_surveys: total,
      total_participants: totalParticipants,
      total_eligible: totalEligible,
      total_budget_spent: totalBudgetSpent,
      total_budget_realistic: totalBudgetRealistic,
      avg_participation_rate: Math.round(avgParticipationRate * 10) / 10,
      surveys_needing_boost: surveysNeedingBoost
    };
  }


// ════════════════════════════════════════════════════════════
// 🔥 VERSION OPTIMISÉE AVEC CACHE (OPTIONNEL)
// ════════════════════════════════════════════════════════════

  /**
   * 📊 Version avec cache Redis (pour production)
   * À implémenter plus tard si nécessaire
   */
  async enrichSurveyDataWithCache(survey: any): Promise<SurveyEnriched> {
    const cacheKey = `survey_enriched:${survey.id}`;
    const cacheTTL = 900; // 15 minutes

    // Essayer de récupérer du cache
    // const cached = await this.redis.get(cacheKey);
    // if (cached) {
    //   return JSON.parse(cached);
    // }

    // Sinon, calculer et mettre en cache
    const enriched = await this.enrichSurveyData(survey);

    // await this.redis.setex(cacheKey, cacheTTL, JSON.stringify(enriched));

    return enriched;
  }




  /**
   * ✅ Méthode de synchronisation pour recalculer current_participants
   * À exécuter UNE FOIS après déploiement pour synchroniser la DB
   */
  async syncParticipantsCounts(): Promise<void> {
    console.log('🔄 Début de la synchronisation des compteurs de participants...');

    const surveys = await this.prisma.survey.findMany({
      select: { id: true }
    });

    for (const survey of surveys) {
      // ✅ Compter TOUTES les participations (completed + in_progress + abandoned)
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










  /**
   * 📊 Exporter les réponses d'un sondage en Excel (format professionnel)
   * - Uniquement les réponses COMPLÈTES
   * - Labels des questions (pas les IDs techniques)
   * - Formatage propre
   */
  async exportSurveyResponsesExcel(surveyId: number): Promise<Buffer> {
    // 1. Récupérer le sondage avec sa définition
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId },
      select: {
        id: true,
        title: true,
        definition: true,
        points_reward: true,
        xp_reward: true
      }
    });

    if (!survey) {
      throw new NotFoundException(`Survey #${surveyId} not found`);
    }

    // 2. Récupérer UNIQUEMENT les réponses COMPLÈTES
    const responses = await this.prisma.userSurvey.findMany({
      where: {
        survey_id: surveyId,
        status: 'completed'  // ✅ UNIQUEMENT LES COMPLÈTES
      },
      include: {
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
            phone: true,
            gender: true,
            birth_date: true,
            country: { select: { name: true, code: true } },
            region: { select: { name: true } },
            city_ref: { select: { name: true } },
            city: true,
            profession: { select: { name: true } },
            education_level: { select: { name: true } }
          }
        }
      },
      orderBy: { completed_at: 'desc' }
    });

    // 3. Extraire les questions depuis la définition SurveyJS
    const questions = this.extractQuestionsFromDefinition(survey.definition);

    // 4. Créer le workbook Excel
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Afrik Survey';
    workbook.created = new Date();

    // ═══════════════════════════════════════════════════════════
    // FEUILLE 1: RÉPONSES DÉTAILLÉES
    // ═══════════════════════════════════════════════════════════
    const worksheet = workbook.addWorksheet('Réponses', {
      properties: { tabColor: { argb: 'F97316' } }
    });

    // Construire les en-têtes
    const headers = [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Participant', key: 'participant', width: 25 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Téléphone', key: 'phone', width: 15 },
      { header: 'Genre', key: 'gender', width: 10 },
      { header: 'Âge', key: 'age', width: 8 },
      { header: 'Pays', key: 'country', width: 15 },
      { header: 'Région', key: 'region', width: 15 },
      { header: 'Ville', key: 'city', width: 15 },
      { header: 'Profession', key: 'profession', width: 20 },
      { header: 'Niveau d\'études', key: 'education', width: 20 },
      { header: 'Date soumission', key: 'completed_at', width: 18 },
      { header: 'Durée (min)', key: 'duration', width: 12 },
      { header: 'Score qualité (%)', key: 'quality', width: 15 },
      { header: 'Points gagnés', key: 'points', width: 12 },
      { header: 'XP gagnés', key: 'xp', width: 10 }
    ];

    // Ajouter les colonnes pour chaque question
    questions.forEach((q, index) => {
      headers.push({
        header: `Q${index + 1}: ${q.title}`,
        key: `q_${q.name}`,
        width: Math.min(50, Math.max(20, q.title.length + 5))
      });
    });

    worksheet.columns = headers;

    // Styliser l'en-tête
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'F97316' }  // Orange Afrik Survey
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    headerRow.height = 30;

    // Ajouter les données
    responses.forEach((response, rowIndex) => {
      const responseData = response.response_data as Record<string, any> || {};
      const user = response.user;

      // Calculer l'âge
      let age: number | null = null;
      if (user?.birth_date) {
        const birthDate = new Date(user.birth_date);
        const today = new Date();
        age = today.getFullYear() - birthDate.getFullYear();
        const monthDiff = today.getMonth() - birthDate.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
          age--;
        }
      }

      // Construire la ligne de données
      const rowData: Record<string, any> = {
        id: response.id,
        participant: user ? `${user.firstname || ''} ${user.lastname || ''}`.trim() : 'Anonyme',
        email: user?.email || '',
        phone: user?.phone || '',
        gender: this.formatGender(user?.gender),
        age: age,
        country: user?.country?.name || '',
        region: user?.region?.name || '',
        city: user?.city_ref?.name || user?.city || '',
        profession: user?.profession?.name || '',
        education: user?.education_level?.name || '',
        completed_at: response.completed_at,
        duration: response.duration_seconds ? Math.round(response.duration_seconds / 60) : null,
        quality: response.quality_score ? Math.round(response.quality_score * 100) : null,
        points: response.points_awarded || survey.points_reward,
        xp: response.xp_awarded || survey.xp_reward
      };

      // Ajouter les réponses aux questions
      questions.forEach(q => {
        const value = responseData[q.name];
        rowData[`q_${q.name}`] = this.formatResponseValue(value, q.type);
      });

      const row = worksheet.addRow(rowData);

      // Alterner les couleurs de fond
      if (rowIndex % 2 === 1) {
        row.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF7ED' }  // Orange très clair
        };
      }

      // Formater la date
      const dateCell = row.getCell('completed_at');
      if (dateCell.value) {
        dateCell.numFmt = 'DD/MM/YYYY HH:mm';
      }
    });

    // Figer la première ligne (en-têtes)
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];

    // Ajouter des filtres automatiques
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: headers.length }
    };

    // ═══════════════════════════════════════════════════════════
    // FEUILLE 2: RÉSUMÉ / STATISTIQUES
    // ═══════════════════════════════════════════════════════════
    const summarySheet = workbook.addWorksheet('Résumé', {
      properties: { tabColor: { argb: '10B981' } }
    });

    // Titre
    summarySheet.mergeCells('A1:D1');
    const titleCell = summarySheet.getCell('A1');
    titleCell.value = `📊 Résumé - ${survey.title}`;
    titleCell.font = { size: 16, bold: true, color: { argb: 'F97316' } };
    titleCell.alignment = { horizontal: 'center' };

    // Date d'export
    summarySheet.getCell('A3').value = 'Date d\'export:';
    summarySheet.getCell('B3').value = new Date();
    summarySheet.getCell('B3').numFmt = 'DD/MM/YYYY HH:mm';

    // Statistiques
    const stats = [
      ['Total réponses complètes', responses.length],
      ['Durée moyenne (min)', this.calculateAverage(responses, 'duration_seconds') / 60],
      ['Score qualité moyen (%)', this.calculateAverage(responses, 'quality_score') * 100],
      ['Points distribués', responses.reduce((sum, r) => sum + (r.points_awarded || 0), 0)],
      ['XP distribués', responses.reduce((sum, r) => sum + (r.xp_awarded || 0), 0)]
    ];

    let currentRow = 5;
    stats.forEach(([label, value]) => {
      summarySheet.getCell(`A${currentRow}`).value = label;
      summarySheet.getCell(`A${currentRow}`).font = { bold: true };
      summarySheet.getCell(`B${currentRow}`).value = typeof value === 'number' ? Math.round(value * 10) / 10 : value;
      currentRow++;
    });

    // Styliser les colonnes du résumé
    summarySheet.getColumn('A').width = 30;
    summarySheet.getColumn('B').width = 20;

    // ═══════════════════════════════════════════════════════════
    // FEUILLE 3: RÉPARTITION PAR QUESTION (optionnel)
    // ═══════════════════════════════════════════════════════════
    if (questions.length > 0) {
      const questionsSheet = workbook.addWorksheet('Analyse par question', {
        properties: { tabColor: { argb: '3B82F6' } }
      });

      let qRow = 1;

      questions.forEach((question, qIndex) => {
        // Titre de la question
        questionsSheet.mergeCells(`A${qRow}:D${qRow}`);
        const qTitleCell = questionsSheet.getCell(`A${qRow}`);
        qTitleCell.value = `Q${qIndex + 1}: ${question.title}`;
        qTitleCell.font = { bold: true, size: 12, color: { argb: 'FFFFFF' } };
        qTitleCell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'F97316' }
        };
        qRow++;

        // Compter les réponses pour cette question
        const responseCounts = this.countResponses(responses, question.name);

        // En-têtes
        questionsSheet.getCell(`A${qRow}`).value = 'Réponse';
        questionsSheet.getCell(`B${qRow}`).value = 'Nombre';
        questionsSheet.getCell(`C${qRow}`).value = 'Pourcentage';
        questionsSheet.getRow(qRow).font = { bold: true };
        qRow++;

        // Données
        Object.entries(responseCounts)
          .sort((a, b) => b[1] - a[1])
          .forEach(([answer, count]) => {
            questionsSheet.getCell(`A${qRow}`).value = answer || '(Non répondu)';
            questionsSheet.getCell(`B${qRow}`).value = count;
            questionsSheet.getCell(`C${qRow}`).value = responses.length > 0
              ? `${Math.round((count / responses.length) * 100)}%`
              : '0%';
            qRow++;
          });

        qRow += 2; // Espace entre les questions
      });

      questionsSheet.getColumn('A').width = 40;
      questionsSheet.getColumn('B').width = 15;
      questionsSheet.getColumn('C').width = 15;
    }

    // Générer le buffer
    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as Buffer;
  }

// ═══════════════════════════════════════════════════════════
// MÉTHODES HELPER POUR L'EXPORT
// ═══════════════════════════════════════════════════════════

  /**
   * Extraire les questions depuis la définition SurveyJS
   */
  private extractQuestionsFromDefinition(definition: any): Array<{
    name: string;
    title: string;
    type: string;
    choices?: any[];
  }> {
    const questions: Array<{ name: string; title: string; type: string; choices?: any[] }> = [];

    if (!definition) return questions;

    // Parcourir les pages
    const pages = definition.pages || [];

    pages.forEach((page: any) => {
      const elements = page.elements || [];

      elements.forEach((element: any) => {
        if (element.type === 'panel') {
          // Parcourir les éléments du panel
          const panelElements = element.elements || [];
          panelElements.forEach((panelElement: any) => {
            this.extractQuestion(panelElement, questions);
          });
        } else {
          this.extractQuestion(element, questions);
        }
      });
    });

    return questions;
  }

  /**
   * Extraire une question individuelle
   */
  private extractQuestion(
    element: any,
    questions: Array<{ name: string; title: string; type: string; choices?: any[] }>
  ): void {
    // Ignorer les éléments HTML, images, etc.
    const ignoredTypes = ['html', 'image', 'expression', 'signaturepad'];
    if (ignoredTypes.includes(element.type)) return;

    questions.push({
      name: element.name,
      title: element.title || element.name,
      type: element.type,
      choices: element.choices || element.items || []
    });
  }

  /**
   * Formater une valeur de réponse pour l'export
   */
  private formatResponseValue(value: any, questionType: string): string {
    if (value === null || value === undefined) return '';

    // Array (choix multiples, ranking, etc.)
    if (Array.isArray(value)) {
      return value.map(v => this.formatSingleValue(v)).join(', ');
    }

    // Objet (matrix, etc.)
    if (typeof value === 'object') {
      return Object.entries(value)
        .map(([key, val]) => `${key}: ${this.formatSingleValue(val)}`)
        .join(' | ');
    }

    return this.formatSingleValue(value);
  }

  /**
   * Formater une valeur simple
   */
  private formatSingleValue(value: any): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
    return String(value);
  }

  /**
   * Formater le genre
   */
  private formatGender(gender: string | null | undefined): string {
    if (!gender) return '';
    const genderMap: Record<string, string> = {
      'M': 'Homme',
      'F': 'Femme',
      'male': 'Homme',
      'female': 'Femme',
      'other': 'Autre'
    };
    return genderMap[gender] || gender;
  }

  /**
   * Calculer la moyenne d'un champ
   */
  private calculateAverage(responses: any[], field: string): number {
    const values = responses
      .map(r => r[field])
      .filter(v => v !== null && v !== undefined);

    if (values.length === 0) return 0;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  /**
   * Compter les réponses pour une question
   */
  private countResponses(responses: any[], questionName: string): Record<string, number> {
    const counts: Record<string, number> = {};

    responses.forEach(response => {
      const data = response.response_data as Record<string, any> || {};
      let value = data[questionName];

      // Normaliser la valeur
      if (Array.isArray(value)) {
        value.forEach(v => {
          const key = String(v);
          counts[key] = (counts[key] || 0) + 1;
        });
      } else if (value !== null && value !== undefined) {
        const key = String(value);
        counts[key] = (counts[key] || 0) + 1;
      } else {
        counts['(Non répondu)'] = (counts['(Non répondu)'] || 0) + 1;
      }
    });

    return counts;
  }





}
