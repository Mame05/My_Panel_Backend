// ================================================================
// src/survey-analysis/services/analysis.service.ts
// ✅ VERSION CORRIGÉE AVEC FAVORIS OPTIMISÉS
// ================================================================

import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  AnalysisListResponseDto,
  AnalysisResponseDto,
  AnalysisFiltersDto,
  UpdateAnalysisDto
} from '../dto/analysis.dto';
import { AnalysisScoreUtils } from '../utils/analysis-score.utils';

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name);

  constructor(private prisma: PrismaService) {}

  // ================================================================
  // LECTURE
  // ================================================================

  async findAll(filters: AnalysisFiltersDto, userId?: number): Promise<AnalysisListResponseDto> {
    const { page = 1, limit = 20, search, surveyId, categoryId, isPublished, sortBy = 'recent' } = filters;
    const skip = (page - 1) * limit;

    // Construction du WHERE
    const where: any = {};

    if (isPublished !== undefined) {
      where.is_published = isPublished;
    }

    if (surveyId) {
      where.survey_id = surveyId;
    }

    if (categoryId) {
      where.survey = {
        category_id: categoryId
      };
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { content: { contains: search, mode: 'insensitive' } },
        { survey: { title: { contains: search, mode: 'insensitive' } } }
      ];
    }

    // Construction du ORDER BY
    let orderBy: any = {};
    switch (sortBy) {
      case 'popular':
        orderBy = { popularity_score: 'desc' };
        break;
      case 'trending':
        orderBy = { trending_score: 'desc' };
        break;
      case 'views':
        orderBy = { view_count: 'desc' };
        break;
      case 'recent':
      default:
        orderBy = { created_at: 'desc' };
    }

    // Requête principale
    const [analyses, total] = await Promise.all([
      this.prisma.surveyAnalysis.findMany({
        where,
        include: {
          survey: {
            select: {
              id: true,
              title: true,
              cover_image_url: true,
              cover_image_public_id: true,
              cover_image_metadata: true,
              category: {
                select: {
                  id: true,
                  name: true,
                  icon: true,
                  color: true
                }
              }
            }
          }
        },
        orderBy,
        skip,
        take: limit
      }),
      this.prisma.surveyAnalysis.count({ where })
    ]);

    // Enrichir avec les infos utilisateur si connecté
    let userLikes: Set<number> = new Set();
    let userComments: Set<number> = new Set();

    if (userId) {
      const [likes, comments] = await Promise.all([
        this.prisma.like.findMany({
          where: {
            user_id: userId,
            target_type: 'survey_analysis',
            target_id: { in: analyses.map(a => a.id) }
          },
          select: { target_id: true }
        }),
        this.prisma.comment.findMany({
          where: {
            user_id: userId,
            target_type: 'survey_analysis',
            target_id: { in: analyses.map(a => a.id) }
          },
          select: { target_id: true }
        })
      ]);

      userLikes = new Set(likes.map(l => l.target_id));
      userComments = new Set(comments.map(c => c.target_id));
    }

    // Formatter les résultats
    const data = analyses.map(analysis => this.formatAnalysisResponse(
      analysis,
      userLikes.has(analysis.id),
      userComments.has(analysis.id)
    ));

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async findOne(id: number, userId?: number): Promise<AnalysisResponseDto> {
    const analysis = await this.prisma.surveyAnalysis.findUnique({
      where: { id },
      include: {
        survey: {
          include: {
            category: true
          }
        }
      }
    });

    if (!analysis) {
      throw new NotFoundException('Analyse non trouvée');
    }

    // Incrémenter le compteur de vues
    await this.prisma.surveyAnalysis.update({
      where: { id },
      data: { view_count: { increment: 1 } }
    });

    // Vérifier si l'utilisateur a liké/commenté
    let userHasLiked = false;
    let userHasCommented = false;

    if (userId) {
      const [like, comment] = await Promise.all([
        this.prisma.like.findFirst({
          where: {
            user_id: userId,
            target_type: 'survey_analysis',
            target_id: id
          }
        }),
        this.prisma.comment.findFirst({
          where: {
            user_id: userId,
            target_type: 'survey_analysis',
            target_id: id
          }
        })
      ]);

      userHasLiked = !!like;
      userHasCommented = !!comment;
    }

    return this.formatAnalysisResponse(analysis, userHasLiked, userHasCommented);
  }

  // ================================================================
  // ✅ NOUVEAU : FAVORIS OPTIMISÉS
  // ================================================================

  /**
   * Récupère les analyses likées par un utilisateur
   * Requête directe sur la table likes → beaucoup plus efficace
   */
  async findUserFavorites(
    userId: number,
    page: number = 1,
    limit: number = 20
  ): Promise<AnalysisListResponseDto> {
    const skip = (page - 1) * limit;

    // 1) Récupérer les IDs des analyses likées
    const likes = await this.prisma.like.findMany({
      where: {
        user_id: userId,
        target_type: 'survey_analysis'
      },
      select: { target_id: true },
      orderBy: { created_at: 'desc' },
      skip,
      take: limit
    });

    const likedAnalysisIds = likes.map(l => l.target_id);

    if (likedAnalysisIds.length === 0) {
      return {
        data: [],
        meta: {
          total: 0,
          page,
          limit,
          totalPages: 0
        }
      };
    }

    // 2) Compter le total de favoris
    const totalFavorites = await this.prisma.like.count({
      where: {
        user_id: userId,
        target_type: 'survey_analysis'
      }
    });

    // 3) Récupérer les analyses correspondantes
    const analyses = await this.prisma.surveyAnalysis.findMany({
      where: {
        id: { in: likedAnalysisIds },
        is_published: true
      },
      include: {
        survey: {
          select: {
            id: true,
            title: true,
            cover_image_url: true,
            cover_image_public_id: true,
            cover_image_metadata: true,
            category: {
              select: {
                id: true,
                name: true,
                icon: true,
                color: true
              }
            }
          }
        }
      }
    });

    // 4) Trier dans l'ordre des likes (le plus récent en premier)
    const analysesMap = new Map(analyses.map(a => [a.id, a]));
    const sortedAnalyses = likedAnalysisIds
      .map(id => analysesMap.get(id))
      .filter((a): a is NonNullable<typeof a> => !!a);

    // 5) Formatter les résultats (tous sont likés puisque c'est la liste des favoris)
    const data = sortedAnalyses.map(analysis =>
      this.formatAnalysisResponse(analysis, true, false)
    );

    return {
      data,
      meta: {
        total: totalFavorites,
        page,
        limit,
        totalPages: Math.ceil(totalFavorites / limit)
      }
    };
  }

  /**
   * Compte les favoris d'un utilisateur
   */
  async countUserFavorites(userId: number): Promise<number> {
    return this.prisma.like.count({
      where: {
        user_id: userId,
        target_type: 'survey_analysis'
      }
    });
  }

  /**
   * Récupère les interactions d'un utilisateur (likes + commentaires)
   */
  async findUserInteractions(userId: number): Promise<{
    liked: AnalysisResponseDto[];
    commented: AnalysisResponseDto[];
    total: { liked: number; commented: number };
  }> {
    // Récupérer les IDs des analyses likées et commentées
    const [likes, comments] = await Promise.all([
      this.prisma.like.findMany({
        where: {
          user_id: userId,
          target_type: 'survey_analysis'
        },
        select: { target_id: true },
        orderBy: { created_at: 'desc' },
        take: 50 // Limiter pour éviter de surcharger
      }),
      this.prisma.comment.findMany({
        where: {
          user_id: userId,
          target_type: 'survey_analysis'
        },
        select: { target_id: true },
        distinct: ['target_id'],
        orderBy: { created_at: 'desc' },
        take: 50
      })
    ]);

    const likedIds = likes.map(l => l.target_id);
    const commentedIds = comments.map(c => c.target_id);
    const allIds = [...new Set([...likedIds, ...commentedIds])];

    if (allIds.length === 0) {
      return {
        liked: [],
        commented: [],
        total: { liked: 0, commented: 0 }
      };
    }

    // Récupérer les analyses
    const analyses = await this.prisma.surveyAnalysis.findMany({
      where: {
        id: { in: allIds },
        is_published: true
      },
      include: {
        survey: {
          select: {
            id: true,
            title: true,
            cover_image_url: true,
            cover_image_public_id: true,
            cover_image_metadata: true,
            category: {
              select: {
                id: true,
                name: true,
                icon: true,
                color: true
              }
            }
          }
        }
      }
    });

    const analysesMap = new Map(analyses.map(a => [a.id, a]));
    const likedSet = new Set(likedIds);
    const commentedSet = new Set(commentedIds);

    // Formatter les résultats
    const likedAnalyses = likedIds
      .map(id => analysesMap.get(id))
      .filter((a): a is NonNullable<typeof a> => !!a)
      .map(a => this.formatAnalysisResponse(a, true, commentedSet.has(a.id)));

    const commentedAnalyses = commentedIds
      .map(id => analysesMap.get(id))
      .filter((a): a is NonNullable<typeof a> => !!a)
      .map(a => this.formatAnalysisResponse(a, likedSet.has(a.id), true));

    // Compter les totaux réels
    const [totalLiked, totalCommented] = await Promise.all([
      this.prisma.like.count({
        where: { user_id: userId, target_type: 'survey_analysis' }
      }),
      this.prisma.comment.groupBy({
        by: ['target_id'],
        where: { user_id: userId, target_type: 'survey_analysis' }
      }).then(groups => groups.length)
    ]);

    return {
      liked: likedAnalyses,
      commented: commentedAnalyses,
      total: {
        liked: totalLiked,
        commented: totalCommented
      }
    };
  }

  // ================================================================
  // MISE À JOUR (ADMIN)
  // ================================================================

  async update(id: number, dto: UpdateAnalysisDto): Promise<AnalysisResponseDto> {
    const analysis = await this.prisma.surveyAnalysis.findUnique({
      where: { id }
    });

    if (!analysis) {
      throw new NotFoundException('Analyse non trouvée');
    }

    const updateData: any = {};

    if (dto.title !== undefined) {
      updateData.title = dto.title;
    }

    if (dto.content !== undefined) {
      updateData.content = dto.content;
    }

    if (dto.isPublished !== undefined) {
      updateData.is_published = dto.isPublished;
      if (dto.isPublished && !analysis.published_at) {
        updateData.published_at = new Date();
      }
    }

    const updated = await this.prisma.surveyAnalysis.update({
      where: { id },
      data: updateData,
      include: {
        survey: {
          include: {
            category: true
          }
        }
      }
    });

    this.logger.log(`✅ Analyse ${id} mise à jour`);
    return this.formatAnalysisResponse(updated);
  }

  // ================================================================
  // SUPPRESSION (ADMIN)
  // ================================================================

  async remove(id: number): Promise<void> {
    const analysis = await this.prisma.surveyAnalysis.findUnique({
      where: { id }
    });

    if (!analysis) {
      throw new NotFoundException('Analyse non trouvée');
    }

    await this.prisma.surveyAnalysis.delete({
      where: { id }
    });

    this.logger.log(`🗑️ Analyse ${id} supprimée`);
  }

  // ================================================================
  // STATISTIQUES
  // ================================================================

  async getStats(surveyId?: number) {
    const where: any = {};
    if (surveyId) {
      where.survey_id = surveyId;
    }

    const [
      total,
      published,
      totalViews,
      totalLikes,
      totalComments,
      avgViews,
      topAnalyses
    ] = await Promise.all([
      this.prisma.surveyAnalysis.count({ where }),
      this.prisma.surveyAnalysis.count({
        where: { ...where, is_published: true }
      }),
      this.prisma.surveyAnalysis.aggregate({
        where,
        _sum: { view_count: true }
      }),
      this.prisma.surveyAnalysis.aggregate({
        where,
        _sum: { like_count: true }
      }),
      this.prisma.surveyAnalysis.aggregate({
        where,
        _sum: { comment_count: true }
      }),
      this.prisma.surveyAnalysis.aggregate({
        where,
        _avg: { view_count: true }
      }),
      this.prisma.surveyAnalysis.findMany({
        where: { ...where, is_published: true },
        include: {
          survey: {
            include: {
              category: true
            }
          }
        },
        orderBy: { popularity_score: 'desc' },
        take: 10
      })
    ]);

    return {
      total,
      published,
      draft: total - published,
      totalViews: totalViews._sum.view_count || 0,
      totalLikes: totalLikes._sum.like_count || 0,
      totalComments: totalComments._sum.comment_count || 0,
      avgViews: Math.round(avgViews._avg.view_count || 0),
      topAnalyses: topAnalyses.map(a => this.formatAnalysisResponse(a))
    };
  }

  // ================================================================
  // MISE À JOUR DES SCORES
  // ================================================================

  async updateScores(): Promise<void> {
    this.logger.log('🔄 Mise à jour des scores de popularité et trending...');

    const analyses = await this.prisma.surveyAnalysis.findMany({
      where: { is_published: true },
      select: { id: true }
    });

    let updated = 0;

    for (const analysis of analyses) {
      await AnalysisScoreUtils.updateAnalysisScores(analysis.id, this.prisma);
      updated++;
    }

    this.logger.log(`✅ ${updated} scores mis à jour`);
  }

  // ================================================================
  // HELPERS
  // ================================================================

  private formatAnalysisResponse(
    analysis: any,
    userHasLiked = false,
    userHasCommented = false
  ): AnalysisResponseDto {
    return {
      id: analysis.id,
      surveyId: analysis.survey_id,
      title: analysis.title,
      content: analysis.content,
      isPublished: analysis.is_published,
      aiGenerated: analysis.ai_generated,
      viewCount: analysis.view_count,
      likeCount: analysis.like_count,
      commentCount: analysis.comment_count,
      shareCount: analysis.share_count,
      popularityScore: analysis.popularity_score,
      trendingScore: analysis.trending_score,
      createdAt: analysis.created_at,
      updatedAt: analysis.updated_at,
      publishedAt: analysis.published_at,

      survey: analysis.survey ? {
        id: analysis.survey.id,
        title: analysis.survey.title,
        coverImageUrl: analysis.survey.cover_image_url,
        coverImagePublicId: analysis.survey.cover_image_public_id,
        coverImageMetadata: analysis.survey.cover_image_metadata,
        category: analysis.survey.category ? {
          id: analysis.survey.category.id,
          name: analysis.survey.category.name,
          icon: analysis.survey.category.icon,

        } : undefined
      } : undefined,

      userHasLiked,
      userHasCommented
    };
  }
}
