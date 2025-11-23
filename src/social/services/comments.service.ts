// ===== src/social/services/comments.service.ts =====
import { Injectable, Logger, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';

import {
  CreateCommentDto,
  UpdateCommentDto,
  GetCommentsQueryDto,
  CommentResponseDto,
  CommentsResponseDto
} from '../dto/social.dto';

import { PrismaService } from '../../../prisma/prisma.service';
import { RewardsService } from '../../rewards/services/rewards.service';
import { SortOrder, TARGET_TYPE_MAPPING, TargetType } from '../enums/social.enums';

@Injectable()
export class CommentsService {
  private readonly logger = new Logger(CommentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rewardsService: RewardsService,
  ) {}

  /**
   * ✅ Créer un commentaire (compatible vos données)
   */
  async createComment(
    userId: number,
    createCommentDto: CreateCommentDto
  ): Promise<CommentResponseDto> {
    try {
      // 1. Valider que la cible existe
      await this.validateTarget(createCommentDto.targetType, createCommentDto.targetId);

      // 2. Valider le commentaire parent si spécifié
      if (createCommentDto.parentId) {
        const parentExists = await this.prisma.comment.findUnique({
          where: { id: createCommentDto.parentId },
          select: { id: true, depth: true }
        });

        if (!parentExists) {
          throw new BadRequestException('Commentaire parent introuvable');
        }

        if (parentExists.depth >= 1) {
          throw new BadRequestException('Profondeur maximale atteinte (2 niveaux)');
        }
      }

      // 3. Créer le commentaire avec votre structure
      const comment = await this.prisma.comment.create({
        data: {
          user_id: userId,
          content: createCommentDto.content,
          target_type: TARGET_TYPE_MAPPING[createCommentDto.targetType],
          target_id: createCommentDto.targetId,
          parent_id: createCommentDto.parentId,
          depth: createCommentDto.parentId ? 1 : 0,
          is_approved: true,
          is_flagged: false,
          like_count: 0,
          reply_count: 0,
        },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              level: true,
            }
          }
        }
      });

      // 4. ✅ Attribution automatique XP (avec gestion erreur robuste)
      try {
        await this.rewardsService.awardSocialAction(
          userId,
          'comment',
          createCommentDto.targetId,
          createCommentDto.targetType
        );
        this.logger.log(`XP awarded for comment by user ${userId}`);
      } catch (error) {
        this.logger.warn(`XP attribution failed for comment: ${error.message}`);
        // ✅ IMPORTANT: Ne pas faire échouer la création du commentaire
      }

      // 5. Mettre à jour compteurs (avec gestion erreur)
      try {
        await this.updateTargetCommentCount(createCommentDto.targetType, createCommentDto.targetId, 1);

        if (createCommentDto.parentId) {
          await this.updateCommentReplyCount(createCommentDto.parentId, 1);
        }
      } catch (error) {
        this.logger.warn(`Error updating comment counts: ${error.message}`);
        // ✅ Continue, ne fait pas échouer
      }

      this.logger.log(`Comment created: ${comment.id} by user ${userId}`);

      return this.formatCommentResponse(comment, userId);
    } catch (error) {
      this.logger.error(`Error creating comment:`, error);
      throw error;
    }
  }


  /**
   * 📖 Récupérer les commentaires (compatible vos données migrées)
   */
  async getComments(
    targetType: TargetType,
    targetId: number,
    query: GetCommentsQueryDto,
    userId?: number | any // ✅ Accepter number OU objet
  ): Promise<CommentsResponseDto> {
    try {
      const { sort = SortOrder.NEWEST, limit = 20, offset = 0, includeReplies = true } = query;

      // 1. Construire l'ordre de tri
      const orderBy = this.buildSortOrder(sort);

      // 2. Récupérer les commentaires principaux
      const [comments, total] = await Promise.all([
        this.prisma.comment.findMany({
          where: {
            target_type: TARGET_TYPE_MAPPING[targetType], // ✅ Compatible
            target_id: targetId,
            depth: 0, // Commentaires principaux seulement
            is_approved: true,
          },
          include: {
            user: {
              select: {
                id: true,
                firstname: true,
                lastname: true,
                level: true,
              }
            },
            ...(includeReplies ? {
              replies: {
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
                orderBy: { created_at: 'asc' },
                take: 5, // Limiter réponses affichées
              }
            } : {})
          },
          orderBy,
          take: limit,
          skip: offset,
        }),

        this.prisma.comment.count({
          where: {
            target_type: TARGET_TYPE_MAPPING[targetType],
            target_id: targetId,
            depth: 0,
            is_approved: true,
          }
        })
      ]);

      // 3. Récupérer les likes de l'utilisateur si connecté
// 3. Récupérer les likes de l'utilisateur si connecté
      let userLikes: Set<number> = new Set();
      if (userId) {
        // ✅ CORRECTION : Extraire l'ID numérique depuis l'objet user
        const numericUserId = this.extractUserId(userId);

        const commentIds = comments.flatMap(c => [c.id, ...(c.replies?.map(r => r.id) || [])]);
        if (commentIds.length > 0) {
          const likes = await this.prisma.like.findMany({
            where: {
              user_id: numericUserId, // ✅ CORRECTION ICI : Utilisez numericUserId
              target_type: 'comment',
              target_id: { in: commentIds }
            },
            select: { target_id: true }
          });
          userLikes = new Set(likes.map(l => l.target_id));
        }
      }

      // 4. Formater les réponses
      const formattedComments = comments.map(comment =>
        this.formatCommentResponse(comment, userId, userLikes)
      );

      const totalPages = Math.ceil(total / limit);
      const currentPage = Math.floor(offset / limit) + 1;

      return {
        comments: formattedComments,
        total,
        hasMore: offset + limit < total,
        pagination: {
          limit,
          offset,
          totalPages,
          currentPage,
        }
      };
    } catch (error) {
      this.logger.error(`Error getting comments:`, error);
      throw error;
    }
  }


  // Ajoutez cette méthode privée dans votre CommentsService
  private extractUserId(user: any): number {
    if (typeof user === 'number') {
      return user;
    }
    if (typeof user === 'object' && user !== null) {
      const id = user.id || user.userId || user.sub;
      return parseInt(id);
    }
    return parseInt(user);
  }

  /**
   * ✏️ Modifier un commentaire
   */
  async updateComment(
    commentId: number,
    userId: number,
    updateCommentDto: UpdateCommentDto
  ): Promise<CommentResponseDto> {
    try {
      // 1. Vérifier propriété et délai
      const comment = await this.prisma.comment.findUnique({
        where: { id: commentId },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              level: true,
            }
          }
        }
      });

      if (!comment) {
        throw new NotFoundException('Commentaire introuvable');
      }

      if (comment.user_id !== userId) {
        throw new ForbiddenException('Vous ne pouvez modifier que vos commentaires');
      }

      // 2. Vérifier délai de modification (24h)
      const hoursSinceCreation = (Date.now() - comment.created_at.getTime()) / (1000 * 60 * 60);
      if (hoursSinceCreation > 24) {
        throw new ForbiddenException('Délai de modification dépassé (24h)');
      }

      // 3. Mettre à jour
      const updatedComment = await this.prisma.comment.update({
        where: { id: commentId },
        data: {
          content: updateCommentDto.content,
          updated_at: new Date(),
        },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              level: true,
            }
          }
        }
      });

      this.logger.log(`Comment updated: ${commentId} by user ${userId}`);

      return this.formatCommentResponse(updatedComment, userId);
    } catch (error) {
      this.logger.error(`Error updating comment ${commentId}:`, error);
      throw error;
    }
  }

  /**
   * 🗑️ Supprimer un commentaire
   */
  async deleteComment(commentId: number, userId: number): Promise<void> {
    try {
      const comment = await this.prisma.comment.findUnique({
        where: { id: commentId },
        select: {
          id: true,
          user_id: true,
          target_type: true,
          target_id: true,
          parent_id: true,
          reply_count: true
        }
      });

      if (!comment) {
        throw new NotFoundException('Commentaire introuvable');
      }

      if (comment.user_id !== userId) {
        throw new ForbiddenException('Vous ne pouvez supprimer que vos commentaires');
      }

      // Si le commentaire a des réponses, on le masque
      if (comment.reply_count > 0) {
        await this.prisma.comment.update({
          where: { id: commentId },
          data: {
            content: '[Commentaire supprimé]',
            is_approved: false,
          }
        });
      } else {
        // Suppression définitive
        await this.prisma.comment.delete({
          where: { id: commentId }
        });
      }

      // Mettre à jour compteurs
      const targetType = Object.keys(TARGET_TYPE_MAPPING).find(
        key => TARGET_TYPE_MAPPING[key] === comment.target_type
      ) as TargetType;

      if (targetType) {
        await this.updateTargetCommentCount(targetType, comment.target_id, -1);
      }

      if (comment.parent_id) {
        await this.updateCommentReplyCount(comment.parent_id, -1);
      }

      this.logger.log(`Comment deleted: ${commentId} by user ${userId}`);
    } catch (error) {
      this.logger.error(`Error deleting comment ${commentId}:`, error);
      throw error;
    }
  }


  /**
   * 📊 Statistiques utilisateur
   */
  async getUserCommentStats(userId: number): Promise<{
    totalComments: number;
    totalLikes: number;
    avgLikesPerComment: number;
    topComments: Array<{
      id: number;
      content: string;
      likeCount: number;
      targetType: string;
      createdAt: Date;
    }>;
  }> {
    try {
      const [totalComments, commentStats] = await Promise.all([
        this.prisma.comment.count({
          where: { user_id: userId, is_approved: true }
        }),

        this.prisma.comment.findMany({
          where: { user_id: userId, is_approved: true },
          select: {
            id: true,
            content: true,
            like_count: true,
            target_type: true,
            created_at: true,
          },
          orderBy: { like_count: 'desc' },
          take: 5,
        })
      ]);

      const totalLikes = commentStats.reduce((sum, comment) => sum + comment.like_count, 0);
      const avgLikesPerComment = totalComments > 0 ? Math.round((totalLikes / totalComments) * 100) / 100 : 0;

      return {
        totalComments,
        totalLikes,
        avgLikesPerComment,
        topComments: commentStats.map(comment => ({
          id: comment.id,
          content: comment.content.substring(0, 100) + (comment.content.length > 100 ? '...' : ''),
          likeCount: comment.like_count,
          targetType: comment.target_type,
          createdAt: comment.created_at,
        })),
      };
    } catch (error) {
      this.logger.error(`Error getting user comment stats for userId ${userId}:`, error);
      // ✅ CORRECTION: Retourner un objet par défaut au lieu de throw
      return {
        totalComments: 0,
        totalLikes: 0,
        avgLikesPerComment: 0,
        topComments: [],
      };
    }
  }

  // ===== MÉTHODES PRIVÉES =====

  private async validateTarget(targetType: TargetType, targetId: number): Promise<void> {
    let exists = false;

    switch (targetType) {
      case TargetType.SURVEY:
        exists = await this.prisma.survey.findUnique({ where: { id: targetId } }) !== null;
        break;
      case TargetType.SURVEY_ANALYSIS:
        exists = await this.prisma.surveyAnalysis.findUnique({ where: { id: targetId } }) !== null;
        break;
      case TargetType.USER_SURVEY:
        exists = await this.prisma.userSurvey.findUnique({ where: { id: targetId } }) !== null;
        break;
    }

    if (!exists) {
      throw new BadRequestException(`Cible ${targetType}:${targetId} introuvable`);
    }
  }

  private buildSortOrder(sort: SortOrder): any {
    switch (sort) {
      case SortOrder.NEWEST:
        return { created_at: 'desc' };
      case SortOrder.OLDEST:
        return { created_at: 'asc' };
      case SortOrder.MOST_LIKED:
        return { like_count: 'desc' };
      case SortOrder.TRENDING:
        return [
          { like_count: 'desc' },
          { created_at: 'desc' }
        ];
      default:
        return { created_at: 'desc' };
    }
  }

  private formatCommentResponse(
    comment: any,
    currentUserId?: number,
    userLikes?: Set<number>
  ): CommentResponseDto {
    const isLikedByUser = userLikes ? userLikes.has(comment.id) : false;
    const canEdit = currentUserId === comment.user_id;
    const canDelete = currentUserId === comment.user_id;

    return {
      id: comment.id,
      content: comment.content,
      targetType: comment.target_type,
      targetId: comment.target_id,
      author: {
        id: comment.user.id,
        name: `${comment.user.firstname} ${comment.user.lastname}`,
        level: comment.user.level,
      },
      likeCount: comment.like_count,
      replyCount: comment.reply_count,
      isLikedByUser,
      canEdit,
      canDelete,
      createdAt: comment.created_at,
      updatedAt: comment.updated_at,
      replies: comment.replies?.map((reply: any) =>
        this.formatCommentResponse(reply, currentUserId, userLikes)
      ),
    };
  }

  private async updateTargetCommentCount(targetType: TargetType, targetId: number, increment: number): Promise<void> {
    try {
      switch (targetType) {
        case TargetType.SURVEY_ANALYSIS:
          await this.prisma.surveyAnalysis.update({
            where: { id: targetId },
            data: { comment_count: { increment } }
          });
          break;
        // Ajoutez d'autres types selon vos besoins
      }
    } catch (error) {
      this.logger.warn(`Error updating comment count for ${targetType}:${targetId}:`, error.message);
    }
  }

  private async updateCommentReplyCount(commentId: number, increment: number): Promise<void> {
    try {
      await this.prisma.comment.update({
        where: { id: commentId },
        data: { reply_count: { increment } }
      });
    } catch (error) {
      this.logger.warn(`Error updating reply count for comment ${commentId}:`, error.message);
    }
  }






  /**
   * 🗑️ Supprimer un commentaire (Admin - sans vérification propriétaire)
   */
  async deleteCommentAdmin(commentId: number): Promise<void> {
    try {
      const comment = await this.prisma.comment.findUnique({
        where: { id: commentId },
        select: {
          id: true,
          target_type: true,
          target_id: true,
          parent_id: true,
          reply_count: true
        }
      });

      if (!comment) {
        throw new NotFoundException('Commentaire introuvable');
      }

      // Supprimer les réponses d'abord si c'est un commentaire parent
      if (comment.reply_count > 0) {
        await this.prisma.comment.deleteMany({
          where: { parent_id: commentId }
        });
      }

      // Supprimer les likes associés
      await this.prisma.like.deleteMany({
        where: {
          target_type: 'comment',
          target_id: commentId
        }
      });

      // Supprimer le commentaire
      await this.prisma.comment.delete({
        where: { id: commentId }
      });

      // Mettre à jour le compteur sur la cible
      const targetType = Object.keys(TARGET_TYPE_MAPPING).find(
        key => TARGET_TYPE_MAPPING[key] === comment.target_type
      ) as TargetType;

      if (targetType) {
        await this.updateTargetCommentCount(targetType, comment.target_id, -1);
      }

      // Mettre à jour le compteur du parent si c'était une réponse
      if (comment.parent_id) {
        await this.updateCommentReplyCount(comment.parent_id, -1);
      }

      this.logger.log(`Comment ${commentId} deleted by admin`);
    } catch (error) {
      this.logger.error(`Error deleting comment ${commentId}:`, error);
      throw error;
    }
  }

  /**
   * 🗑️ Supprimer plusieurs commentaires en masse (Admin)
   */
  async deleteCommentsBulk(ids: number[]): Promise<{ deleted: number; failed: number }> {
    let deleted = 0;
    let failed = 0;

    this.logger.log(`Bulk delete requested for ${ids.length} comments`);

    for (const id of ids) {
      try {
        await this.deleteCommentAdmin(id);
        deleted++;
      } catch (error) {
        this.logger.warn(`Failed to delete comment ${id}: ${error.message}`);
        failed++;
      }
    }

    this.logger.log(`Bulk delete completed: ${deleted} deleted, ${failed} failed`);

    return { deleted, failed };
  }




}
