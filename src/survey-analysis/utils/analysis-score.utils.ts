// ================================================================
// src/survey-analysis/utils/analysis-score.utils.ts
// Utilitaires centralisés pour les calculs de scores
// ================================================================

import { PrismaService } from '../../../prisma/prisma.service';

export class AnalysisScoreUtils {
  /**
   * Calcule le score de popularité d'une analyse
   * Basé sur toutes les interactions depuis la création
   */
  static calculatePopularityScore(analysis: {
    view_count: number;
    like_count: number;
    comment_count: number;
    share_count: number;
    published_at?: Date | null;
  }): number {
    // Formule pondérée
    const viewWeight = 1;
    const likeWeight = 5;
    const commentWeight = 10;
    const shareWeight = 15;

    const baseScore = (
      analysis.view_count * viewWeight +
      analysis.like_count * likeWeight +
      analysis.comment_count * commentWeight +
      analysis.share_count * shareWeight
    );

    // Bonus pour les analyses récentes (moins de 7 jours)
    if (analysis.published_at) {
      const daysSincePublished =
        (Date.now() - new Date(analysis.published_at).getTime()) / (1000 * 60 * 60 * 24);

      const recencyBonus = daysSincePublished < 7
        ? 1 + (7 - daysSincePublished) * 0.1  // +10% par jour restant
        : 1;

      return Math.round(baseScore * recencyBonus);
    }

    return Math.round(baseScore);
  }

  /**
   * Calcule le score trending d'une analyse
   * Basé sur les interactions des dernières 24h
   */
  static async calculateTrendingScore(
    analysisId: number,
    prisma: PrismaService
  ): Promise<number> {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [recentLikes, recentComments, recentShares] = await Promise.all([
      prisma.like.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId,
          created_at: { gte: oneDayAgo }
        }
      }),
      prisma.comment.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId,
          created_at: { gte: oneDayAgo }
        }
      }),
      prisma.share.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId,
          created_at: { gte: oneDayAgo }
        }
      })
    ]);

    // Score trending pondéré (interactions récentes valent plus)
    return (
      recentLikes * 5 +
      recentComments * 10 +
      recentShares * 15
    );
  }

  /**
   * Met à jour les scores d'une analyse
   */
  static async updateAnalysisScores(
    analysisId: number,
    prisma: PrismaService
  ): Promise<{ popularityScore: number; trendingScore: number }> {
    // Récupérer l'analyse avec ses compteurs
    const analysis = await prisma.surveyAnalysis.findUnique({
      where: { id: analysisId },
      select: {
        view_count: true,
        like_count: true,
        comment_count: true,
        share_count: true,
        published_at: true
      }
    });

    if (!analysis) {
      throw new Error(`Analyse ${analysisId} non trouvée`);
    }

    // Calculer les scores
    const popularityScore = this.calculatePopularityScore(analysis);
    const trendingScore = await this.calculateTrendingScore(analysisId, prisma);

    // Mettre à jour en BDD
    await prisma.surveyAnalysis.update({
      where: { id: analysisId },
      data: {
        popularity_score: popularityScore,
        trending_score: trendingScore
      }
    });

    return { popularityScore, trendingScore };
  }

  /**
   * Met à jour les compteurs sociaux d'une analyse
   */
  static async updateAnalysisCounters(
    analysisId: number,
    prisma: PrismaService
  ): Promise<{
    likeCount: number;
    commentCount: number;
    shareCount: number;
  }> {
    const [likeCount, commentCount, shareCount] = await Promise.all([
      prisma.like.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId
        }
      }),
      prisma.comment.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId
        }
      }),
      prisma.share.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId
        }
      })
    ]);

    await prisma.surveyAnalysis.update({
      where: { id: analysisId },
      data: {
        like_count: likeCount,
        comment_count: commentCount,
        share_count: shareCount
      }
    });

    return { likeCount, commentCount, shareCount };
  }
}