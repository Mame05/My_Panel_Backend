// ===== src/social/services/social-analytics.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { SocialStatsDto } from '../dto/social.dto';


@Injectable()
export class SocialAnalyticsService {
  private readonly logger = new Logger(SocialAnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getAllComments(
    limit: number = 50,
    offset: number = 0,
    targetType?: string
  ): Promise<{
    comments: any[];
    total: number;
    hasMore: boolean;
    pagination: any;
  }> {
    try {
      // Construire les conditions WHERE
      const where: any = {};
      if (targetType) {
        where.target_type = targetType;
      }

      // Compter le total
      const total = await this.prisma.comment.count({ where });

      // ✅ CORRECTION: Récupérer les commentaires avec les bonnes relations
      const comments = await this.prisma.comment.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              level: true,
              xp: true,
            }
          }
          // ✅ SUPPRIMÉ: _count.likes car ça n'existe pas dans votre schéma
          // Vous avez déjà like_count et reply_count comme champs directs
        },
        orderBy: {
          created_at: 'desc'
        },
        skip: offset,
      });

      // Calculer la pagination
      const totalPages = Math.ceil(total / limit);
      const currentPage = Math.floor(offset / limit) + 1;
      const hasMore = offset + comments.length < total;

      // ✅ CORRECTION: Formater les commentaires correctement
      const formattedComments = comments.map(comment => ({
        id: comment.id,
        content: comment.content,
        user_id: comment.user_id,
        target_type: comment.target_type,
        target_id: comment.target_id,
        parent_id: comment.parent_id,
        depth: comment.depth || 0,
        like_count: comment.like_count,    // ✅ Champ direct du schéma
        reply_count: comment.reply_count,  // ✅ Champ direct du schéma
        is_approved: comment.is_approved ?? true,
        is_flagged: comment.is_flagged ?? false,
        created_at: comment.created_at,
        updated_at: comment.updated_at,

        // ✅ CORRECTION: Informations utilisateur avec vérification
        author: {
          id: comment.user.id,
          name: `${comment.user.firstname} ${comment.user.lastname}`.trim(),
          firstName: comment.user.firstname,
          lastName: comment.user.lastname,
          level: comment.user.level || 1,
          xp: comment.user.xp || 0
        }
      }));

      this.logger.log(`getAllComments: ${comments.length}/${total} commentaires récupérés`);

      return {
        comments: formattedComments,
        total,
        hasMore,
        pagination: {
          limit,
          offset,
          totalPages,
          currentPage
        }
      };

    } catch (error) {
      this.logger.error('Erreur getAllComments:', error);
      return {
        comments: [],
        total: 0,
        hasMore: false,
        pagination: {
          limit,
          offset,
          totalPages: 0,
          currentPage: 1
        }
      };
    }
  }


  async getContentWithComments(): Promise<any[]> {
    try {
      // Récupérer tous les target_type et target_id qui ont des commentaires
      const commentTargets = await this.prisma.comment.groupBy({
        by: ['target_type', 'target_id'],
        _count: {
          id: true
        },
        orderBy: {
          _count: {
            id: 'desc'
          }
        }
      });

      this.logger.log(`Found ${commentTargets.length} content items with comments`);

      const contentWithComments = await Promise.all(
        commentTargets.map(async (target) => {
          let contentInfo: any = {
            id: target.target_id,
            type: target.target_type,
            title: `${target.target_type} #${target.target_id}`,
            commentCount: target._count.id
          };

          // Récupérer les détails selon le type
          try {
            if (target.target_type === 'survey') {
              const survey = await this.prisma.survey.findUnique({
                where: { id: target.target_id },
                select: { id: true, title: true, description: true, created_at: true }
              });
              if (survey) {
                contentInfo = {
                  ...contentInfo,
                  title: survey.title,
                  description: survey.description,
                  createdAt: survey.created_at
                };
              }
            } else if (target.target_type === 'survey_analysis') {
              const analysis = await this.prisma.surveyAnalysis.findUnique({
                where: { id: target.target_id },
                select: { id: true, title: true, content: true, created_at: true }
              });
              if (analysis) {
                contentInfo = {
                  ...contentInfo,
                  title: analysis.title,
                  description: analysis.content?.substring(0, 100) + '...',
                  createdAt: analysis.created_at
                };
              }
            }
          } catch (err) {
            this.logger.warn(`Could not fetch details for ${target.target_type} #${target.target_id}`);
          }

          return contentInfo;
        })
      );

      return contentWithComments;

    } catch (error) {
      this.logger.error('Erreur getContentWithComments:', error);
      return [];
    }
  }


  /**
   * 📊 Statistiques sociales globales - CORRIGÉ
   */
  async getGlobalSocialStats(): Promise<SocialStatsDto> {
    try {
      const [
        totalComments,
        totalLikes,
        uniqueContributors,  // ✅ AJOUTER
        avgCommentsPerDay,
        topContributors,
        popularContent
      ] = await Promise.all([
        this.prisma.comment.count({ where: { is_approved: true } }),
        this.prisma.like.count(),

        // ✅ AJOUTER : Compter les contributeurs uniques
        this.prisma.comment.groupBy({
          by: ['user_id'],
          where: { is_approved: true }
        }).then(result => result.length),

        this.getAvgCommentsPerDay(),
        this.getTopContributors(),
        this.getPopularContent(),
      ]);

      return {
        totalComments,
        totalLikes,
        uniqueContributors,  // ✅ AJOUTER
        userComments: 0,
        userLikes: 0,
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







  /**
   * 📊 Statistiques temps réel pour le dashboard admin
   */
  async getRealtimeStats(): Promise<{
    activeSessions: number;
    commentsToday: number;
    likesToday: number;
    pendingModeration: number;
    flaggedComments: number;
    recentActivity: Array<{
      id: number;
      type: 'comment' | 'like';
      userId: number;
      userName: string;
      targetType: string;
      targetId: number;
      createdAt: Date;
    }>;
  }> {
    try {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const thirtyMinutesAgo = new Date(now.getTime() - 30 * 60 * 1000);

      const [
        activeSessions,
        commentsToday,
        likesToday,
        pendingModeration,
        flaggedComments,
        recentComments,
        recentLikes
      ] = await Promise.all([
        // Sessions actives (< 30 min)
        this.prisma.userSession.count({
          where: {
            is_active: true,
            last_activity: { gte: thirtyMinutesAgo }
          }
        }),

        // Commentaires aujourd'hui
        this.prisma.comment.count({
          where: {
            created_at: { gte: today }
          }
        }),

        // Likes aujourd'hui
        this.prisma.like.count({
          where: {
            created_at: { gte: today }
          }
        }),

        // En attente de modération
        this.prisma.comment.count({
          where: {
            is_approved: false,
            is_flagged: false
          }
        }),

        // Commentaires signalés
        this.prisma.comment.count({
          where: {
            is_flagged: true
          }
        }),

        // Commentaires récents (dernière heure)
        this.prisma.comment.findMany({
          where: {
            created_at: { gte: new Date(now.getTime() - 60 * 60 * 1000) }
          },
          include: {
            user: {
              select: {
                id: true,
                firstname: true,
                lastname: true
              }
            }
          },
          orderBy: { created_at: 'desc' },
          take: 10
        }),

        // Likes récents (dernière heure)
        this.prisma.like.findMany({
          where: {
            created_at: { gte: new Date(now.getTime() - 60 * 60 * 1000) }
          },
          include: {
            user: {
              select: {
                id: true,
                firstname: true,
                lastname: true
              }
            }
          },
          orderBy: { created_at: 'desc' },
          take: 10
        })
      ]);

      // Combiner et trier l'activité récente
      const recentActivity = [
        ...recentComments.map(c => ({
          id: c.id,
          type: 'comment' as const,
          userId: c.user.id,
          userName: `${c.user.firstname} ${c.user.lastname}`.trim(),
          targetType: c.target_type,
          targetId: c.target_id,
          createdAt: c.created_at
        })),
        ...recentLikes.map(l => ({
          id: l.id,
          type: 'like' as const,
          userId: l.user.id,
          userName: `${l.user.firstname} ${l.user.lastname}`.trim(),
          targetType: l.target_type,
          targetId: l.target_id,
          createdAt: l.created_at
        }))
      ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 15);

      this.logger.log(`Realtime stats: ${activeSessions} sessions, ${commentsToday} comments today`);

      return {
        activeSessions,
        commentsToday,
        likesToday,
        pendingModeration,
        flaggedComments,
        recentActivity
      };

    } catch (error) {
      this.logger.error('Error getting realtime stats:', error);
      return {
        activeSessions: 0,
        commentsToday: 0,
        likesToday: 0,
        pendingModeration: 0,
        flaggedComments: 0,
        recentActivity: []
      };
    }
  }






}
