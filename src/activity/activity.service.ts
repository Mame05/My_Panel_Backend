// src/activity/activity.service.ts
// ================================================================
// VERSION CORRIGÉE - Correspond au schéma Prisma exact
// ================================================================

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { XpTenantService } from '../rewards/services/xp-tenant.service';
import { XpActionType, XpSourceType } from '../rewards/enums/reward.enums';
import {
  CreateActivityDto,
  UpdateActivityDto,
  ActivityQueryDto,
  ParticipateActivityDto,
  ActivityType,
  ActivityStatus,
} from './dto';
import { PrismaService } from '../../prisma/prisma.service';

// Config récompenses activités
const ACTIVITY_REWARD_CONFIG = {
  SCORE_MULTIPLIERS: {
    PERFECT: 1.5,
    EXCELLENT: 1.25,
    GOOD: 1.1,
    AVERAGE: 1.0,
    POOR: 0.5,
  },
  SCORE_THRESHOLDS: {
    PERFECT: 100,
    EXCELLENT: 80,
    GOOD: 60,
    AVERAGE: 40,
  },
};

@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly xpTenantService: XpTenantService,
  ) {}

  // ================================================================
  // CRUD
  // ================================================================

  /**
   * Créer une nouvelle activité
   */
  async create(tenantId: number, userId: number, dto: CreateActivityDto) {
    // Valider le contenu selon le type
    this.validateActivityContent(dto);

    // Construire le contenu JSON
    const content = this.buildActivityContent(dto);

    const activity = await this.prisma.activity.create({
      data: {
        tenant_id: tenantId,
        created_by: userId,
        type: dto.type,
        title: dto.title,
        description: dto.description,
        content,
        cover_image_url: dto.coverImageUrl,
        cover_image_public_id: dto.coverImagePublicId,
        points_reward: dto.points ?? 10,
        xp_reward: dto.xp ?? 5,
        status: dto.status || ActivityStatus.DRAFT,
        published_at: dto.status === ActivityStatus.ACTIVE ? new Date() : null,
        expires_at: dto.endDate ? new Date(dto.endDate) : null,
        max_participants: dto.maxParticipants ?? 0,
      },
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true },
        },
      },
    });

    return this.formatActivity(activity);
  }

  /**
   * Liste des activités avec filtres
   */
  async findAll(tenantId: number, query: ActivityQueryDto, isAdmin = false) {
    const {
      page = 1,
      limit = 10,
      type,
      status,
      search,
      sortBy = 'created_at',
      sortOrder = 'desc',
      activeOnly,
    } = query;

    const skip = (page - 1) * limit;
    const now = new Date();

    // Construction du WHERE
    const where: any = { tenant_id: tenantId };

    // Filtres de statut
    if (!isAdmin) {
      where.status = ActivityStatus.ACTIVE;
    } else if (status) {
      where.status = status;
    }

    // Filtre par type
    if (type) {
      where.type = type;
    }

    // Filtre activeOnly (non expiré)
    if (activeOnly) {
      where.OR = [
        { expires_at: null },
        { expires_at: { gte: now } },
      ];
    }

    // Recherche
    if (search) {
      where.AND = [
        {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    // Exécuter la requête
    const [activities, total] = await Promise.all([
      this.prisma.activity.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          creator: {
            select: { id: true, firstname: true, lastname: true, avatar_url: true },
          },
          _count: {
            select: { participations: true },
          },
        },
      }),
      this.prisma.activity.count({ where }),
    ]);

    return {
      data: activities.map(a => this.formatActivity(a)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Récupérer une activité par ID
   */
  async findById(tenantId: number, id: number, isAdmin = false) {
    const where: any = { id, tenant_id: tenantId };

    if (!isAdmin) {
      where.status = ActivityStatus.ACTIVE;
    }

    const activity = await this.prisma.activity.findFirst({
      where,
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true },
        },
        _count: {
          select: { participations: true },
        },
      },
    });

    if (!activity) {
      throw new NotFoundException('Activité non trouvée');
    }

    return this.formatActivity(activity);
  }

  /**
   * Mettre à jour une activité
   */
  async update(tenantId: number, id: number, dto: UpdateActivityDto) {
    // Vérifier que l'activité existe
    const existing = await this.prisma.activity.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Activité non trouvée');
    }

    // Construire le contenu si modifié
    let content: any = undefined;
    if (dto.questions || dto.voteOptions || dto.debateTopic) {
      content = this.buildActivityContent(dto as CreateActivityDto);
    }

    // Déterminer published_at
    let published_at = existing.published_at;
    if (dto.status === ActivityStatus.ACTIVE && !existing.published_at) {
      published_at = new Date();
    }

    const activity = await this.prisma.activity.update({
      where: { id },
      data: {
        ...(dto.title && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(content && { content }),
        ...(dto.coverImageUrl !== undefined && { cover_image_url: dto.coverImageUrl }),
        ...(dto.coverImagePublicId !== undefined && { cover_image_public_id: dto.coverImagePublicId }),
        ...(dto.points !== undefined && { points_reward: dto.points }),
        ...(dto.xp !== undefined && { xp_reward: dto.xp }),
        ...(dto.status && { status: dto.status }),
        ...(dto.endDate !== undefined && { expires_at: dto.endDate ? new Date(dto.endDate) : null }),
        ...(dto.maxParticipants !== undefined && { max_participants: dto.maxParticipants }),
        published_at,
      },
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true },
        },
      },
    });

    return this.formatActivity(activity);
  }

  /**
   * Supprimer une activité
   */
  async delete(tenantId: number, id: number) {
    const activity = await this.prisma.activity.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!activity) {
      throw new NotFoundException('Activité non trouvée');
    }

    await this.prisma.activity.delete({ where: { id } });

    return { success: true, message: 'Activité supprimée' };
  }

  // ================================================================
  // PARTICIPATION
  // ================================================================

  /**
   * Participer à une activité
   */
  async participate(
    tenantId: number,
    activityId: number,
    userId: number,
    dto: ParticipateActivityDto,
  ) {
    // Récupérer l'activité
    const activity = await this.findById(tenantId, activityId, false);

    // Vérifier si déjà participé
    const existingParticipation = await this.prisma.activityParticipation.findFirst({
      where: {
        activity_id: activityId,
        user_id: userId,
      },
    });

    if (existingParticipation) {
      throw new ConflictException('Vous avez déjà participé à cette activité');
    }

    // Vérifier le nombre max de participants
    if (activity.maxParticipants > 0 && activity.currentParticipants >= activity.maxParticipants) {
      throw new BadRequestException('Le nombre maximum de participants est atteint');
    }

    // Calculer le score selon le type
    const { score, correctAnswers, totalQuestions } = this.calculateScore(activity, dto);

    // Calculer le multiplicateur de bonus
    const bonusMultiplier = this.calculateBonusMultiplier(activity.type, score);

    // Calculer XP et Points finaux
    const baseXp = activity.xp || 0;
    const basePoints = activity.points || 0;
    const finalXp = Math.round(baseXp * bonusMultiplier);
    const finalPoints = Math.round(basePoints * bonusMultiplier);

    // Attribuer XP via XpTenantService
    let xpResult = { leveledUp: false, oldLevel: 1, newLevel: 1, newXpTotal: 0 };
    if (finalXp > 0) {
      const actionType = this.getXpActionType(activity.type);
      const sourceType = this.getXpSourceType(activity.type);

      xpResult = await this.xpTenantService.awardXp(
        tenantId,
        userId,
        finalXp,
        actionType,
        sourceType,
        activityId,
        `${activity.type}: ${activity.title}${score < 100 ? ` (score: ${score}%)` : ''}`,
        { activityId, activityType: activity.type, score, baseXp, bonusMultiplier }
      );
    }

    // Attribuer Points via XpTenantService
    let pointsResult = { newAvailablePoints: 0 };
    if (finalPoints > 0) {
      pointsResult = await this.xpTenantService.awardPoints(
        tenantId,
        userId,
        finalPoints,
        `activity_${activity.type}`,
        'activity',
        activityId,
        `${activity.type}: ${activity.title}`,
        { activityId, score, basePoints, bonusMultiplier }
      );
    }

    // Incrémenter le compteur d'activités
    await this.xpTenantService.incrementActivitiesCompleted(tenantId, userId);

    // Créer la participation
    const participation = await this.prisma.activityParticipation.create({
      data: {
        activity_id: activityId,
        user_id: userId,
        response_data: JSON.parse(JSON.stringify({
          ...dto,
          correctAnswers,
          totalQuestions,
        })),
        score,
        points_awarded: finalPoints,
        xp_awarded: finalXp,
        completed_at: new Date(),
      },
    });

    // Mettre à jour compteur de participations de l'activité
    await this.prisma.activity.update({
      where: { id: activityId },
      data: { current_participants: { increment: 1 } },
    });

    this.logger.log(
      `Participation: User ${userId} completed ${activity.type} "${activity.title}" ` +
      `(score: ${score}%, XP: ${finalXp}, Points: ${finalPoints})`
    );

    return {
      participation: {
        id: participation.id,
        score,
        correctAnswers,
        totalQuestions,
        completedAt: participation.completed_at,
      },
      rewards: {
        xp: finalXp,
        xpBase: baseXp,
        points: finalPoints,
        pointsBase: basePoints,
        bonusMultiplier,
        leveledUp: xpResult.leveledUp,
        oldLevel: xpResult.oldLevel,
        newLevel: xpResult.newLevel,
      },
      message: 'Participation enregistrée avec succès',
    };
  }

  /**
   * Vérifier si un utilisateur a participé
   */
  async hasParticipated(activityId: number, userId: number): Promise<boolean> {
    const participation = await this.prisma.activityParticipation.findFirst({
      where: { activity_id: activityId, user_id: userId },
    });
    return !!participation;
  }

  /**
   * Récupérer la participation d'un utilisateur
   */
  async getUserParticipation(activityId: number, userId: number) {
    const participation = await this.prisma.activityParticipation.findFirst({
      where: { activity_id: activityId, user_id: userId },
    });

    if (!participation) {
      return null;
    }

    const responseData = participation.response_data as any;

    return {
      id: participation.id,
      score: participation.score,
      correctAnswers: responseData?.correctAnswers,
      totalQuestions: responseData?.totalQuestions,
      timeSpent: responseData?.totalTimeSeconds,
      pointsAwarded: participation.points_awarded,
      xpAwarded: participation.xp_awarded,
      completedAt: participation.completed_at,
    };
  }

  // ================================================================
  // STATISTIQUES
  // ================================================================

  /**
   * Statistiques d'une activité
   */
  async getActivityStats(tenantId: number, activityId: number) {
    const activity = await this.findById(tenantId, activityId, true);

    const participations = await this.prisma.activityParticipation.findMany({
      where: { activity_id: activityId },
      select: {
        score: true,
        response_data: true,
        completed_at: true,
        started_at: true,
      },
    });

    const totalParticipants = participations.length;
    const completedParticipations = participations.filter(p => p.completed_at);

    // Score moyen
    const scoresValid = completedParticipations
      .map(p => p.score)
      .filter((s): s is number => s !== null);
    const avgScore = scoresValid.length > 0
      ? scoresValid.reduce((a, b) => a + b, 0) / scoresValid.length
      : 0;

    // Temps moyen (calculé depuis response_data)
    const times = completedParticipations
      .map(p => (p.response_data as any)?.totalTimeSeconds)
      .filter((t): t is number => typeof t === 'number');
    const avgTime = times.length > 0
      ? times.reduce((a, b) => a + b, 0) / times.length
      : 0;

    // Distribution des scores (pour quiz)
    let scoreDistribution: any = null;
    if (activity.type === ActivityType.QUIZ && scoresValid.length > 0) {
      scoreDistribution = {
        excellent: scoresValid.filter(s => s >= 80).length,
        good: scoresValid.filter(s => s >= 60 && s < 80).length,
        average: scoresValid.filter(s => s >= 40 && s < 60).length,
        poor: scoresValid.filter(s => s < 40).length,
      };
    }

    // Distribution des options (pour vote/débat)
    let optionDistribution: any = null;
    if (activity.type === ActivityType.VOTE || activity.type === ActivityType.DEBATE) {
      optionDistribution = this.calculateOptionDistribution(activity, completedParticipations);
    }

    return {
      activityId,
      type: activity.type,
      totalParticipants,
      completedCount: completedParticipations.length,
      avgScore: Math.round(avgScore * 100) / 100,
      avgTimeSeconds: Math.round(avgTime),
      scoreDistribution,
      optionDistribution,
    };
  }

  /**
   * Activités featured/mises en avant
   */
  async getFeatured(tenantId: number, limit = 5) {
    const now = new Date();

    const activities = await this.prisma.activity.findMany({
      where: {
        tenant_id: tenantId,
        status: ActivityStatus.ACTIVE,
        OR: [
          { expires_at: null },
          { expires_at: { gte: now } },
        ],
      },
      orderBy: [
        { view_count: 'desc' },
        { created_at: 'desc' },
      ],
      take: limit,
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true },
        },
        _count: {
          select: { participations: true },
        },
      },
    });

    return activities.map(a => this.formatActivity(a));
  }

  /**
   * Liste des types d'activités avec comptage
   */
  async getTypeStats(tenantId: number) {
    const stats = await this.prisma.activity.groupBy({
      by: ['type'],
      where: {
        tenant_id: tenantId,
        status: ActivityStatus.ACTIVE,
      },
      _count: { _all: true },
    });

    return stats.map(s => ({
      type: s.type,
      count: s._count._all,
    }));
  }

  // ================================================================
  // ACTIONS ADMIN
  // ================================================================

  async activate(tenantId: number, id: number) {
    return this.updateStatus(tenantId, id, ActivityStatus.ACTIVE);
  }

  async pause(tenantId: number, id: number) {
    return this.updateStatus(tenantId, id, ActivityStatus.PAUSED);
  }

  async close(tenantId: number, id: number) {
    return this.updateStatus(tenantId, id, ActivityStatus.CLOSED);
  }

  private async updateStatus(tenantId: number, id: number, status: ActivityStatus) {
    const activity = await this.prisma.activity.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!activity) {
      throw new NotFoundException('Activité non trouvée');
    }

    const updateData: any = { status };

    // Ajouter published_at si activation
    if (status === ActivityStatus.ACTIVE && !activity.published_at) {
      updateData.published_at = new Date();
    }

    const updated = await this.prisma.activity.update({
      where: { id },
      data: updateData,
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true },
        },
      },
    });

    return this.formatActivity(updated);
  }

  // ================================================================
  // HELPERS PRIVÉS
  // ================================================================

  /**
   * Valider le contenu selon le type
   */
  private validateActivityContent(dto: CreateActivityDto) {
    switch (dto.type) {
      case ActivityType.QUIZ:
        if (!dto.questions || dto.questions.length === 0) {
          throw new BadRequestException('Un quiz doit avoir au moins une question');
        }
        for (const q of dto.questions) {
          if (!q.options || q.options.length < 2) {
            throw new BadRequestException('Chaque question doit avoir au moins 2 options');
          }
          const hasCorrect = q.options.some(o => o.isCorrect);
          if (!hasCorrect) {
            throw new BadRequestException('Chaque question doit avoir au moins une réponse correcte');
          }
        }
        break;

      case ActivityType.VOTE:
        if (!dto.voteOptions || dto.voteOptions.length < 2) {
          throw new BadRequestException('Un vote doit avoir au moins 2 options');
        }
        break;

      case ActivityType.DEBATE:
        if (!dto.debateTopic) {
          throw new BadRequestException('Un débat doit avoir un sujet');
        }
        if (!dto.debatePositions || dto.debatePositions.length < 2) {
          throw new BadRequestException('Un débat doit avoir au moins 2 positions');
        }
        break;
    }
  }

  /**
   * Construire le contenu JSON selon le type
   */
  private buildActivityContent(dto: CreateActivityDto): any {
    switch (dto.type) {
      case ActivityType.QUIZ:
        return {
          questions: dto.questions,
          estimatedDuration: dto.estimatedDuration,
          tags: dto.tags || [],
        };

      case ActivityType.VOTE:
        return {
          options: dto.voteOptions,
          tags: dto.tags || [],
        };

      case ActivityType.DEBATE:
        return {
          topic: dto.debateTopic,
          positions: dto.debatePositions,
          tags: dto.tags || [],
        };

      default:
        return {};
    }
  }

  /**
   * Calculer le score selon le type d'activité
   */
  private calculateScore(activity: any, dto: ParticipateActivityDto): {
    score: number;
    correctAnswers: number;
    totalQuestions: number;
  } {
    if (activity.type === ActivityType.QUIZ && dto.quizAnswers) {
      const content = activity.content as any;
      const questions = content?.questions || [];
      let correctAnswers = 0;

      for (const answer of dto.quizAnswers) {
        const question = questions[answer.questionIndex];
        if (question) {
          const selectedOption = question.options[answer.selectedOptionIndex];
          if (selectedOption?.isCorrect) {
            correctAnswers++;
          }
        }
      }

      const totalQuestions = questions.length;
      const score = totalQuestions > 0 ? (correctAnswers / totalQuestions) * 100 : 0;

      return { score: Math.round(score), correctAnswers, totalQuestions };
    }

    // Vote et Débat = toujours 100%
    return { score: 100, correctAnswers: 0, totalQuestions: 0 };
  }

  /**
   * Calculer le multiplicateur de bonus selon le score
   */
  private calculateBonusMultiplier(activityType: string, score: number): number {
    if (activityType !== ActivityType.QUIZ) {
      return 1.0;
    }

    const { SCORE_THRESHOLDS, SCORE_MULTIPLIERS } = ACTIVITY_REWARD_CONFIG;

    if (score >= SCORE_THRESHOLDS.PERFECT) return SCORE_MULTIPLIERS.PERFECT;
    if (score >= SCORE_THRESHOLDS.EXCELLENT) return SCORE_MULTIPLIERS.EXCELLENT;
    if (score >= SCORE_THRESHOLDS.GOOD) return SCORE_MULTIPLIERS.GOOD;
    if (score >= SCORE_THRESHOLDS.AVERAGE) return SCORE_MULTIPLIERS.AVERAGE;
    return SCORE_MULTIPLIERS.POOR;
  }

  /**
   * Obtenir le type d'action XP
   */
  private getXpActionType(activityType: string): XpActionType {
    switch (activityType) {
      case ActivityType.QUIZ: return XpActionType.QUIZ_COMPLETION;
      case ActivityType.VOTE: return XpActionType.VOTE_COMPLETION;
      case ActivityType.DEBATE: return XpActionType.DEBATE_COMPLETION;
      default: return XpActionType.QUIZ_COMPLETION;
    }
  }

  /**
   * Obtenir le type de source XP
   */
  private getXpSourceType(activityType: string): XpSourceType {
    switch (activityType) {
      case ActivityType.QUIZ: return XpSourceType.QUIZ;
      case ActivityType.VOTE: return XpSourceType.VOTE;
      case ActivityType.DEBATE: return XpSourceType.DEBATE;
      default: return XpSourceType.ACTIVITY;
    }
  }

  /**
   * Calculer la distribution des options
   */
  private calculateOptionDistribution(activity: any, participations: any[]) {
    const content = activity.content as any;
    const options = activity.type === ActivityType.VOTE
      ? content?.options || []
      : content?.positions || [];

    const distribution: Record<number, number> = {};
    options.forEach((_: any, i: number) => { distribution[i] = 0; });

    for (const p of participations) {
      const responseData = p.response_data as any;
      const selectedIndex = activity.type === ActivityType.VOTE
        ? responseData?.voteSubmission?.selectedOptionIndex
        : responseData?.debateSubmission?.positionIndex;

      if (typeof selectedIndex === 'number' && distribution[selectedIndex] !== undefined) {
        distribution[selectedIndex]++;
      }
    }

    const total = participations.length || 1;

    return options.map((opt: any, index: number) => ({
      index,
      text: opt.text || opt,
      count: distribution[index] || 0,
      percentage: Math.round(((distribution[index] || 0) / total) * 100),
    }));
  }

  /**
   * Formater une activité pour l'API
   */
  private formatActivity(activity: any) {
    const content = activity.content as any;

    return {
      id: activity.id,
      type: activity.type,
      title: activity.title,
      description: activity.description,
      content,
      coverImage: activity.cover_image_url
        ? { url: activity.cover_image_url, publicId: activity.cover_image_public_id }
        : null,
      points: activity.points_reward,
      xp: activity.xp_reward,
      status: activity.status,
      publishedAt: activity.published_at,
      expiresAt: activity.expires_at,
      maxParticipants: activity.max_participants,
      currentParticipants: activity.current_participants || activity._count?.participations || 0,
      stats: {
        views: activity.view_count,
        likes: activity.like_count,
        comments: activity.comment_count,
        shares: activity.share_count,
      },
      creator: activity.creator
        ? {
          id: activity.creator.id,
          name: `${activity.creator.firstname} ${activity.creator.lastname}`.trim(),
          avatar: activity.creator.avatar_url,
        }
        : null,
      createdAt: activity.created_at,
      updatedAt: activity.updated_at,
    };
  }
}
