// ================================================================
// src/survey-analysis/services/analysis-stats.service.ts
// ================================================================

import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';


@Injectable()
export class AnalysisStatsService {
  private readonly logger = new Logger(AnalysisStatsService.name);

  constructor(private prisma: PrismaService) {}

  // ================================================================
  // CRON JOBS - Mise à jour automatique des compteurs
  // ================================================================

  /**
   * Met à jour les compteurs toutes les 30 minutes
   * (likes, comments, shares)
   */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async updateCounters() {
    this.logger.log('🔄 Début mise à jour des compteurs d\'analyses...');

    try {
      const analyses = await this.prisma.surveyAnalysis.findMany({
        select: { id: true }
      });

      let updated = 0;

      for (const analysis of analyses) {
        const [likeCount, commentCount, shareCount] = await Promise.all([
          this.prisma.like.count({
            where: {
              target_type: 'survey_analysis',
              target_id: analysis.id
            }
          }),
          this.prisma.comment.count({
            where: {
              target_type: 'survey_analysis',
              target_id: analysis.id
            }
          }),
          this.prisma.share.count({
            where: {
              target_type: 'survey_analysis',
              target_id: analysis.id
            }
          })
        ]);

        await this.prisma.surveyAnalysis.update({
          where: { id: analysis.id },
          data: {
            like_count: likeCount,
            comment_count: commentCount,
            share_count: shareCount
          }
        });

        updated++;
      }

      this.logger.log(`✅ ${updated} analyses mises à jour`);
    } catch (error) {
      this.logger.error('❌ Erreur lors de la mise à jour des compteurs:', error);
    }
  }

  /**
   * Met à jour les scores de popularité et trending toutes les heures
   */
  @Cron(CronExpression.EVERY_HOUR)
  async updateScores() {
    this.logger.log('🔄 Début mise à jour des scores...');

    try {
      const analyses = await this.prisma.surveyAnalysis.findMany({
        where: { is_published: true }
      });

      let updated = 0;

      for (const analysis of analyses) {
        // Score de popularité
        const popularityScore = this.calculatePopularityScore(analysis);

        // Score trending (interactions des dernières 24h)
        const trendingScore = await this.calculateTrendingScore(analysis.id);

        await this.prisma.surveyAnalysis.update({
          where: { id: analysis.id },
          data: {
            popularity_score: popularityScore,
            trending_score: trendingScore
          }
        });

        updated++;
      }

      this.logger.log(`✅ ${updated} scores mis à jour`);
    } catch (error) {
      this.logger.error('❌ Erreur lors de la mise à jour des scores:', error);
    }
  }

  // ================================================================
  // CALCULS
  // ================================================================

  private calculatePopularityScore(analysis: any): number {
    // Formule pondérée basée sur tous les temps
    const viewWeight = 1;
    const likeWeight = 5;
    const commentWeight = 10;
    const shareWeight = 15;

    const score = (
      analysis.view_count * viewWeight +
      analysis.like_count * likeWeight +
      analysis.comment_count * commentWeight +
      analysis.share_count * shareWeight
    );

    // Bonus pour les analyses récentes (moins de 7 jours)
    const daysSincePublished = analysis.published_at
      ? (Date.now() - new Date(analysis.published_at).getTime()) / (1000 * 60 * 60 * 24)
      : 999;

    const recencyBonus = daysSincePublished < 7
      ? 1 + (7 - daysSincePublished) * 0.1
      : 1;

    return Math.round(score * recencyBonus);
  }

  private async calculateTrendingScore(analysisId: number): Promise<number> {
    // Interactions des dernières 24h
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [recentLikes, recentComments, recentShares, recentViews] = await Promise.all([
      this.prisma.like.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId,
          created_at: { gte: oneDayAgo }
        }
      }),
      this.prisma.comment.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId,
          created_at: { gte: oneDayAgo }
        }
      }),
      this.prisma.share.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId,
          created_at: { gte: oneDayAgo }
        }
      }),
      // Estimation des vues récentes (on pourrait avoir une table de logs de vues)
      Promise.resolve(0) // TODO: Implémenter un tracking des vues
    ]);

    // Score trending pondéré
    return (
      recentLikes * 5 +
      recentComments * 10 +
      recentShares * 15 +
      recentViews * 1
    );
  }

  // ================================================================
  // MÉTHODES MANUELLES
  // ================================================================

  /**
   * Force la mise à jour immédiate d'une analyse spécifique
   */
  async updateAnalysisStats(analysisId: number) {
    this.logger.log(`🔄 Mise à jour stats analyse ${analysisId}...`);

    const analysis = await this.prisma.surveyAnalysis.findUnique({
      where: { id: analysisId }
    });

    if (!analysis) {
      throw new Error('Analyse non trouvée');
    }

    const [likeCount, commentCount, shareCount] = await Promise.all([
      this.prisma.like.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId
        }
      }),
      this.prisma.comment.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId
        }
      }),
      this.prisma.share.count({
        where: {
          target_type: 'survey_analysis',
          target_id: analysisId
        }
      })
    ]);

    const popularityScore = this.calculatePopularityScore({
      ...analysis,
      like_count: likeCount,
      comment_count: commentCount,
      share_count: shareCount
    });

    const trendingScore = await this.calculateTrendingScore(analysisId);

    await this.prisma.surveyAnalysis.update({
      where: { id: analysisId },
      data: {
        like_count: likeCount,
        comment_count: commentCount,
        share_count: shareCount,
        popularity_score: popularityScore,
        trending_score: trendingScore
      }
    });

    this.logger.log(`✅ Stats analyse ${analysisId} mises à jour`);
  }

  /**
   * Nettoie les anciennes analyses non publiées (> 30 jours)
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanupOldDrafts() {
    this.logger.log('🧹 Nettoyage des brouillons anciens...');

    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      const result = await this.prisma.surveyAnalysis.deleteMany({
        where: {
          is_published: false,
          created_at: { lt: thirtyDaysAgo }
        }
      });

      this.logger.log(`✅ ${result.count} brouillons supprimés`);
    } catch (error) {
      this.logger.error('❌ Erreur lors du nettoyage:', error);
    }
  }
}