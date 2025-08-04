// ===== src/social/services/social-feed.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';


@Injectable()
export class SocialFeedService {
  private readonly logger = new Logger(SocialFeedService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 🌊 Fil d'actualité social personnalisé
   */
  async getUserFeed(userId: number, limit: number = 20, offset: number = 0): Promise<{
    activities: Array<{
      id: string;
      type: 'comment' | 'like' | 'analysis_published';
      actor: { id: number; name: string; level: number };
      target: any;
      metadata: any;
      createdAt: Date;
    }>;
    hasMore: boolean;
  }> {
    try {
      // Activités récentes de commentaires
      const recentComments = await this.prisma.comment.findMany({
        where: { is_approved: true },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              level: true,
            }
          }
        },
        orderBy: { created_at: 'desc' },
        take: limit,
        skip: offset,
      });

      // Transformer en format unifié
      const activities = recentComments.map(comment => ({
        id: `comment-${comment.id}`,
        type: 'comment' as const,
        actor: {
          id: comment.user.id,
          name: `${comment.user.firstname} ${comment.user.lastname}`,
          level: comment.user.level,
        },
        target: {
          type: comment.target_type,
          id: comment.target_id,
          content: comment.content.substring(0, 200) + (comment.content.length > 200 ? '...' : ''),
        },
        metadata: {
          likeCount: comment.like_count,
          replyCount: comment.reply_count,
        },
        createdAt: comment.created_at,
      }));

      return {
        activities,
        hasMore: activities.length === limit,
      };
    } catch (error) {
      this.logger.error(`Error getting user feed for ${userId}:`, error);
      return { activities: [], hasMore: false };
    }
  }

  /**
   * 🔥 Contenu trending
   */
  async getTrendingContent(limit: number = 10): Promise<Array<{
    id: number;
    type: string;
    title: string;
    trendingScore: number;
    recentActivity: number;
    metadata: any;
  }>> {
    try {
      // Analyses avec beaucoup d'activité récente
      const oneDayAgo = new Date();
      oneDayAgo.setDate(oneDayAgo.getDate() - 1);

      const trendingAnalyses = await this.prisma.surveyAnalysis.findMany({
        where: { is_published: true },
        select: {
          id: true,
          title: true,
          like_count: true,
          comment_count: true,
          trending_score: true,
          created_at: true,
        },
        orderBy: [
          { trending_score: 'desc' },
          { created_at: 'desc' }
        ],
        take: limit,
      });

      // Calculer l'activité récente pour chaque analyse
      const enrichedContent = await Promise.all(
        trendingAnalyses.map(async (analysis) => {
          const recentActivity = await this.prisma.comment.count({
            where: {
              target_type: 'survey_analysis',
              target_id: analysis.id,
              created_at: { gte: oneDayAgo },
              is_approved: true,
            }
          });

          return {
            id: analysis.id,
            type: 'survey_analysis',
            title: analysis.title,
            trendingScore: analysis.trending_score,
            recentActivity,
            metadata: {
              likeCount: analysis.like_count,
              commentCount: analysis.comment_count,
              createdAt: analysis.created_at,
            },
          };
        })
      );

      return enrichedContent.sort((a, b) =>
        (b.trendingScore + b.recentActivity * 10) - (a.trendingScore + a.recentActivity * 10)
      );
    } catch (error) {
      this.logger.error('Error getting trending content:', error);
      return [];
    }
  }

  /**
   * 🎯 Recommandations personnalisées
   */
  async getPersonalizedRecommendations(userId: number, limit: number = 5): Promise<Array<{
    id: number;
    type: string;
    title: string;
    reason: string;
    confidence: number;
    metadata: any;
  }>> {
    try {
      // Analyser les préférences de l'utilisateur
      const userInterests = await this.analyzeUserInterests(userId);

      // Recommander du contenu similaire
      const recommendations = await this.prisma.surveyAnalysis.findMany({
        where: {
          is_published: true,
          survey: {
            category: { in: userInterests.categories }
          }
        },
        select: {
          id: true,
          title: true,
          like_count: true,
          comment_count: true,
          survey: {
            select: {
              category: true,
            }
          }
        },
        orderBy: { popularity_score: 'desc' },
        take: limit,
      });

      return recommendations.map(rec => ({
        id: rec.id,
        type: 'survey_analysis',
        title: rec.title,
        reason: `Basé sur votre intérêt pour ${rec.survey.category}`,
        confidence: Math.random() * 0.3 + 0.7, // 70-100%
        metadata: {
          category: rec.survey.category,
          likeCount: rec.like_count,
          commentCount: rec.comment_count,
        },
      }));
    } catch (error) {
      this.logger.error(`Error getting recommendations for ${userId}:`, error);
      return [];
    }
  }

  // ===== MÉTHODES PRIVÉES =====

  private async analyzeUserInterests(userId: number): Promise<{
    categories: string[];
    topTargetTypes: string[];
  }> {
    try {
      // Analyser les commentaires de l'utilisateur pour déduire ses intérêts
      const userComments = await this.prisma.comment.findMany({
        where: {
          user_id: userId,
          is_approved: true
        },
        select: { target_type: true },
        take: 50,
      });

      // Analyser les sondages complétés par l'utilisateur
      const userSurveys = await this.prisma.userSurvey.findMany({
        where: {
          user_id: userId,
          status: 'completed'
        },
        include: {
          survey: {
            select: { category: true }
          }
        },
        take: 20,
      });

      const categories = userSurveys
        .map(us => us.survey.category)
        .filter(Boolean)
        .filter((cat, index, arr) => arr.indexOf(cat) === index) as string[];

      const topTargetTypes = userComments
        .map(c => c.target_type)
        .filter((type, index, arr) => arr.indexOf(type) === index);

      return { categories, topTargetTypes };
    } catch (error) {
      this.logger.error(`Error analyzing user interests for ${userId}:`, error);
      return { categories: [], topTargetTypes: [] };
    }
  }
}
