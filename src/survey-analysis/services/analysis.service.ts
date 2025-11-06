// ================================================================
// src/survey-analysis/services/analysis.service.ts (OPTIMISÉ)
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

              // ✅ AJOUTER CES 3 LIGNES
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
  // MISE À JOUR DES SCORES - Utilise l'utilitaire centralisé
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

        // ✅ AJOUTER CES 3 LIGNES
        coverImageUrl: analysis.survey.cover_image_url,
        coverImagePublicId: analysis.survey.cover_image_public_id,
        coverImageMetadata: analysis.survey.cover_image_metadata,

        category: analysis.survey.category ? {
          id: analysis.survey.category.id,
          name: analysis.survey.category.name,
          icon: analysis.survey.category.icon
        } : undefined
      } : undefined,

      userHasLiked,
      userHasCommented
    };
  }
}