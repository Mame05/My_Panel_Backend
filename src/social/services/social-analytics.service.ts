// ===== src/social/services/social-analytics.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { SocialStatsDto } from '../dto/social.dto';


@Injectable()
export class SocialAnalyticsService {
  private readonly logger = new Logger(SocialAnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 📊 Statistiques sociales globales
   */
  async getGlobalSocialStats(): Promise<SocialStatsDto> {
    try {
      const [
        totalComments,
        totalLikes,
        avgCommentsPerDay,
        topContributors,
        popularContent
      ] = await Promise.all([
        this.prisma.comment.count({ where: { is_approved: true } }),
        this.prisma.like.count(),
        this.getAvgCommentsPerDay(),
        this.getTopContributors(),
        this.getPopularContent(),
      ]);

      return {
        totalComments,
        totalLikes,
        userComments: 0, // Sera calculé selon l'utilisateur connecté
        userLikes: 0,    // Sera calculé selon l'utilisateur connecté
        avgCommentsPerDay,
        topContributors,
        popularContent,
      };
    } catch (error) {
      this.logger.error('Error getting global social stats:', error);
      throw error;
    }
  }

  /**
   * 📊 Statistiques sociales d'un utilisateur
   */
  async getUserSocialStats(userId: number): Promise<SocialStatsDto> {
    try {
      const [
        globalStats,
        userComments,
        userLikes,
        userTopComments
      ] = await Promise.all([
        // ❌ PROBLÈME: Récursion infinie - getUserSocialStats() appelle getUserSocialStats()
        // ✅ SOLUTION: Appeler getGlobalSocialStats() directement
        this.getGlobalSocialStats(),
        this.prisma.comment.count({
          where: { user_id: userId, is_approved: true }
        }),
        this.prisma.like.count({ where: { user_id: userId } }),
        this.getUserTopComments(userId),
      ]);

      return {
        ...globalStats,
        userComments,
        userLikes,
        // Remplacer popularContent par les top commentaires de l'utilisateur
        popularContent: userTopComments,
      };
    } catch (error) {
      this.logger.error(`Error getting user social stats for ${userId}:`, error);
      throw error;
    }
  }

  /**
   * 📈 Évolution de l'engagement sur une période
   */
  async getEngagementTrends(days: number = 30): Promise<Array<{
    date: string;
    comments: number;
    likes: number;
    engagement: number;
  }>> {
    try {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      // Version compatible PostgreSQL
      const dailyComments = await this.prisma.$queryRaw<Array<{
        date: string;
        count: bigint;
      }>>`
        SELECT
          DATE(created_at) as date,
          COUNT(*)::bigint as count
        FROM comments
        WHERE created_at >= ${startDate} AND is_approved = true
        GROUP BY DATE(created_at)
        ORDER BY date ASC
      `;

      const dailyLikes = await this.prisma.$queryRaw<Array<{
        date: string;
        count: bigint;
      }>>`
        SELECT
          DATE(created_at) as date,
          COUNT(*)::bigint as count
        FROM likes
        WHERE created_at >= ${startDate}
        GROUP BY DATE(created_at)
        ORDER BY date ASC
      `;

      // Combiner les données
      const dateMap = new Map<string, { comments: number; likes: number }>();

      dailyComments.forEach(stat => {
        const date = stat.date.toString();
        if (!dateMap.has(date)) {
          dateMap.set(date, { comments: 0, likes: 0 });
        }
        dateMap.get(date)!.comments = Number(stat.count);
      });

      dailyLikes.forEach(stat => {
        const date = stat.date.toString();
        if (!dateMap.has(date)) {
          dateMap.set(date, { comments: 0, likes: 0 });
        }
        dateMap.get(date)!.likes = Number(stat.count);
      });

      // Convertir en array triée
      return Array.from(dateMap.entries())
        .map(([date, data]) => ({
          date,
          comments: data.comments,
          likes: data.likes,
          engagement: data.comments * 2 + data.likes, // Commentaires valent 2x plus
        }))
        .sort((a, b) => a.date.localeCompare(b.date));
    } catch (error) {
      this.logger.error('Error getting engagement trends:', error);
      return [];
    }
  }

  /**
   * 🏆 Contenu le plus engageant
   */
  async getMostEngagingContent(limit: number = 10): Promise<Array<{
    id: number;
    type: string;
    title: string;
    commentCount: number;
    likeCount: number;
    engagementScore: number;
    author?: { id: number; name: string };
  }>> {
    try {
      // Analyses les plus engageantes
      const topAnalyses = await this.prisma.surveyAnalysis.findMany({
        where: { is_published: true },
        select: {
          id: true,
          title: true,
          comment_count: true,
          like_count: true,
          survey: {
            select: {
              creator: {
                select: {
                  id: true,
                  firstname: true,
                  lastname: true,
                }
              }
            }
          }
        },
        orderBy: [
          { popularity_score: 'desc' },
          { like_count: 'desc' },
          { comment_count: 'desc' }
        ],
        take: limit,
      });

      return topAnalyses.map(analysis => ({
        id: analysis.id,
        type: 'survey_analysis',
        title: analysis.title,
        commentCount: analysis.comment_count,
        likeCount: analysis.like_count,
        engagementScore: analysis.comment_count * 3 + analysis.like_count * 1,
        author: {
          id: analysis.survey.creator.id,
          name: `${analysis.survey.creator.firstname} ${analysis.survey.creator.lastname}`,
        }
      }));
    } catch (error) {
      this.logger.error('Error getting most engaging content:', error);
      return [];
    }
  }

  // ===== MÉTHODES PRIVÉES =====

  private async getAvgCommentsPerDay(): Promise<number> {
    try {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const commentCount = await this.prisma.comment.count({
        where: {
          created_at: { gte: thirtyDaysAgo },
          is_approved: true,
        }
      });

      return Math.round((commentCount / 30) * 100) / 100;
    } catch (error) {
      return 0;
    }
  }

  private async getTopContributors(): Promise<Array<{
    user: { id: number; name: string; level: number };
    commentCount: number;
    likeCount: number;
    totalEngagement: number;
  }>> {
    try {
      // Utilisateurs avec le plus de commentaires
      const topCommenters = await this.prisma.comment.groupBy({
        by: ['user_id'],
        where: { is_approved: true },
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
        take: 10,
      });

      // Enrichir avec les données utilisateur et likes
      const contributors = await Promise.all(
        topCommenters.map(async (commenter) => {
          const [user, userLikeCount] = await Promise.all([
            this.prisma.user.findUnique({
              where: { id: commenter.user_id },
              select: {
                id: true,
                firstname: true,
                lastname: true,
                level: true,
              }
            }),
            this.prisma.like.count({
              where: { user_id: commenter.user_id }
            })
          ]);

          if (!user) return null;

          return {
            user: {
              id: user.id,
              name: `${user.firstname} ${user.lastname}`,
              level: user.level,
            },
            commentCount: commenter._count.id,
            likeCount: userLikeCount,
            totalEngagement: commenter._count.id * 2 + userLikeCount,
          };
        })
      );

      return contributors
        .filter(c => c !== null)
        .sort((a, b) => b!.totalEngagement - a!.totalEngagement) as any[];
    } catch (error) {
      this.logger.error('Error getting top contributors:', error);
      return [];
    }
  }

  private async getPopularContent(): Promise<Array<{
    id: number;
    type: string;
    title: string;
    commentCount: number;
    likeCount: number;
    engagementScore: number;
  }>> {
    try {
      return this.getMostEngagingContent(5);
    } catch (error) {
      return [];
    }
  }

  private async getUserTopComments(userId: number): Promise<Array<{
    id: number;
    type: string;
    title: string;
    commentCount: number;
    likeCount: number;
    engagementScore: number;
  }>> {
    try {
      const userComments = await this.prisma.comment.findMany({
        where: {
          user_id: userId,
          is_approved: true
        },
        select: {
          id: true,
          content: true,
          like_count: true,
          reply_count: true,
          target_type: true,
        },
        orderBy: { like_count: 'desc' },
        take: 5,
      });

      return userComments.map(comment => ({
        id: comment.id,
        type: 'comment',
        title: comment.content.substring(0, 100) + (comment.content.length > 100 ? '...' : ''),
        commentCount: comment.reply_count,
        likeCount: comment.like_count,
        engagementScore: comment.reply_count * 2 + comment.like_count,
      }));
    } catch (error) {
      this.logger.error(`Error getting user top comments for ${userId}:`, error);
      return [];
    }
  }
}
