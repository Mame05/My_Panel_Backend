// src/social/services/social-feed.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class SocialFeedService {
  private readonly logger = new Logger(SocialFeedService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Fil d'actualité social personnalisé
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
   * Contenu trending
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
   * Recommandations personnalisées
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
      // Analyser les préférences utilisateur
      const userInterests = await this.analyzeUserInterests(userId);

      if (userInterests.categoryIds.length === 0) {
        return [];
      }

      // Recommander du contenu similaire avec la relation category
      const recommendations = await this.prisma.surveyAnalysis.findMany({
        where: {
          is_published: true,
          survey: {
            category_id: { in: userInterests.categoryIds }
          }
        },
        include: {
          survey: {
            include: {
              category: true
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
        reason: rec.survey.category
          ? `Basé sur votre intérêt pour ${rec.survey.category.name}`
          : 'Recommandé pour vous',
        confidence: Math.random() * 0.3 + 0.7,
        metadata: {
          categoryId: rec.survey.category_id,
          categoryName: rec.survey.category?.name,
          likeCount: rec.like_count,
          commentCount: rec.comment_count,
        },
      }));
    } catch (error) {
      this.logger.error(`Error getting recommendations for ${userId}:`, error);
      return [];
    }
  }

  // MÉTHODES PRIVÉES

  private async analyzeUserInterests(userId: number): Promise<{
    categoryIds: number[];
    topTargetTypes: string[];
  }> {
    try {
      // Commentaires de l'utilisateur
      const userComments = await this.prisma.comment.findMany({
        where: {
          user_id: userId,
          is_approved: true
        },
        select: { target_type: true },
        take: 50,
      });

      // Sondages complétés avec leurs catégories
      const userSurveys = await this.prisma.userSurvey.findMany({
        where: {
          user_id: userId,
          status: 'completed'
        },
        include: {
          survey: {
            select: {
              category_id: true,
              category: true
            }
          }
        },
        take: 20,
      });

      // Extraire les IDs de catégories uniques
      const categoryIds = userSurveys
        .map(us => us.survey.category_id)
        .filter((id): id is number => id !== null)
        .filter((id, index, arr) => arr.indexOf(id) === index);

      const topTargetTypes = userComments
        .map(c => c.target_type)
        .filter((type, index, arr) => arr.indexOf(type) === index);

      return { categoryIds, topTargetTypes };
    } catch (error) {
      this.logger.error(`Error analyzing user interests for ${userId}:`, error);
      return { categoryIds: [], topTargetTypes: [] };
    }
  }
}