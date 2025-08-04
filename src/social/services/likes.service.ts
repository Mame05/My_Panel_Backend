// ===== 5. src/social/services/likes.service.ts =====
import { Injectable, Logger, BadRequestException, ConflictException } from '@nestjs/common';
import { CreateLikeDto, LikeResponseDto } from '../dto/social.dto';
import { TARGET_TYPE_MAPPING, TargetType } from '../enums/social.enums';
import { PrismaService } from '../../../prisma/prisma.service';
import { RewardsService } from '../../rewards/services/rewards.service';

@Injectable()
export class LikesService {
  private readonly logger = new Logger(LikesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rewardsService: RewardsService,
  ) {}

  /**
   * 👍 Ajouter un like
   */
  async createLike(userId: number, createLikeDto: CreateLikeDto): Promise<LikeResponseDto> {
    try {
      // 1. Vérifier que la cible existe
      await this.validateTarget(createLikeDto.targetType, createLikeDto.targetId);

      // 2. Vérifier si l'utilisateur a déjà liké
      const existingLike = await this.prisma.like.findUnique({
        where: {
          user_id_target_type_target_id: {
            user_id: userId,
            target_type: TARGET_TYPE_MAPPING[createLikeDto.targetType],
            target_id: createLikeDto.targetId,
          }
        }
      });

      if (existingLike) {
        throw new ConflictException('Vous avez déjà liké ce contenu');
      }

      // 3. Créer le like
      await this.prisma.like.create({
        data: {
          user_id: userId,
          target_type: TARGET_TYPE_MAPPING[createLikeDto.targetType],
          target_id: createLikeDto.targetId,
        }
      });

      // 4. ✅ Attribution automatique XP (avec gestion erreur robuste)
      try {
        await this.rewardsService.awardSocialAction(
          userId,
          'like',
          createLikeDto.targetId,
          createLikeDto.targetType
        );
        this.logger.log(`XP awarded for like by user ${userId}`);
      } catch (error) {
        this.logger.warn(`XP attribution failed for like: ${error.message}`);
        // ✅ IMPORTANT: Ne pas faire échouer la création du like
      }

      // 5. Mettre à jour le compteur de likes sur la cible (avec gestion erreur)
      let newLikeCount = 0;
      try {
        newLikeCount = await this.updateTargetLikeCount(
          createLikeDto.targetType,
          createLikeDto.targetId,
          1
        );
      } catch (error) {
        this.logger.warn(`Error updating like count: ${error.message}`);
        // Fallback: compter manuellement
        newLikeCount = await this.prisma.like.count({
          where: {
            target_type: TARGET_TYPE_MAPPING[createLikeDto.targetType],
            target_id: createLikeDto.targetId
          }
        });
      }

      this.logger.log(`Like created: ${createLikeDto.targetType}:${createLikeDto.targetId} by user ${userId}`);

      return {
        liked: true,
        likeCount: newLikeCount,
        message: 'Like ajouté avec succès',
      };
    } catch (error) {
      this.logger.error(`Error creating like:`, error);
      throw error;
    }
  }

  /**
   * 👎 Retirer un like
   */
  async removeLike(userId: number, targetType: TargetType, targetId: number): Promise<{
    liked: boolean;
    likeCount: number;
  }> {
    try {
      // 1. Vérifier que le like existe
      const like = await this.prisma.like.findUnique({
        where: {
          user_id_target_type_target_id: {
            user_id: userId,
            target_type: targetType,
            target_id: targetId,
          }
        }
      });

      if (!like) {
        throw new BadRequestException('Vous n\'avez pas liké ce contenu');
      }

      // 2. Supprimer le like
      await this.prisma.like.delete({
        where: { id: like.id }
      });

      // 3. Mettre à jour le compteur de likes sur la cible
      const newLikeCount = await this.updateTargetLikeCount(targetType, targetId, -1);

      this.logger.log(`Like removed: ${targetType}:${targetId} by user ${userId}`);

      return {
        liked: false,
        likeCount: newLikeCount,
      };
    } catch (error) {
      this.logger.error(`Error removing like:`, error);
      throw error;
    }
  }

  /**
   * 🔄 Toggle like (like/unlike)
   */
  async toggleLike(userId: number, createLikeDto: CreateLikeDto): Promise<{
    liked: boolean;
    likeCount: number;
  }> {
    try {
      // Vérifier si l'utilisateur a déjà liké
      const existingLike = await this.prisma.like.findUnique({
        where: {
          user_id_target_type_target_id: {
            user_id: userId,
            target_type: createLikeDto.targetType,
            target_id: createLikeDto.targetId,
          }
        }
      });

      if (existingLike) {
        // Unlike
        return this.removeLike(userId, createLikeDto.targetType, createLikeDto.targetId);
      } else {
        // Like
        return this.createLike(userId, createLikeDto);
      }
    } catch (error) {
      this.logger.error(`Error toggling like:`, error);
      throw error;
    }
  }

  /**
   * 📊 Récupérer les likes d'un utilisateur
   */
  async getUserLikes(
    userId: number,
    targetType?: TargetType,
    limit = 20,
    offset = 0
  ): Promise<{
    likes: Array<{
      id: number;
      targetType: string;
      targetId: number;
      createdAt: Date;
      target?: any;
    }>;
    total: number;
  }> {
    try {
      const where: any = { user_id: userId };
      if (targetType) {
        where.target_type = TARGET_TYPE_MAPPING[targetType];
      }

      const [likes, total] = await Promise.all([
        this.prisma.like.findMany({
          where,
          orderBy: { created_at: 'desc' },
          take: limit,
          skip: offset,
          select: {
            id: true,
            target_type: true,
            target_id: true,
            created_at: true,
          }
        }),

        this.prisma.like.count({ where })
      ]);

      // ✅ CORRECTION: Gestion robuste des erreurs pour l'enrichissement
      const enrichedLikes = await Promise.all(
        likes.map(async (like) => {
          let target: any = null;

          try {
            switch (like.target_type) {
              case 'survey_analysis':
                target = await this.prisma.surveyAnalysis.findUnique({
                  where: { id: like.target_id },
                  select: { id: true, title: true, like_count: true }
                }).catch(() => null); // ✅ Ignore les erreurs de relation
                break;
              case 'survey':
                target = await this.prisma.survey.findUnique({
                  where: { id: like.target_id },
                  select: { id: true, title: true }
                }).catch(() => null);
                break;
              case 'comment':
                target = await this.prisma.comment.findUnique({
                  where: { id: like.target_id },
                  select: { id: true, content: true, like_count: true }
                }).catch(() => null);
                break;
            }
          } catch (error) {
            this.logger.warn(`Target not found for like ${like.id}: ${error.message}`);
            // ✅ Continue sans faire échouer
          }

          return {
            id: like.id,
            targetType: like.target_type,
            targetId: like.target_id,
            createdAt: like.created_at,
            target,
          };
        })
      );

      return { likes: enrichedLikes, total };
    } catch (error) {
      this.logger.error(`Error getting user likes for userId ${userId}:`, error);
      // ✅ CORRECTION: Retourner un objet par défaut
      return { likes: [], total: 0 };
    }
  }

  /**
   * 🔍 Valider que la cible existe
   */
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
      case TargetType.COMMENT:
        exists = await this.prisma.comment.findUnique({ where: { id: targetId } }) !== null;
        break;
    }

    if (!exists) {
      throw new BadRequestException(`La cible ${targetType} avec l'ID ${targetId} n'existe pas`);
    }
  }

  /**
   * 📊 Mettre à jour le compteur de likes sur la cible
   */
  private async updateTargetLikeCount(
    targetType: TargetType,
    targetId: number,
    increment: number
  ): Promise<number> {
    try {
      let updatedRecord: any;

      switch (targetType) {
        case TargetType.SURVEY_ANALYSIS:
          updatedRecord = await this.prisma.surveyAnalysis.update({
            where: { id: targetId },
            data: { like_count: { increment } },
            select: { like_count: true }
          });
          break;
        case TargetType.COMMENT:
          updatedRecord = await this.prisma.comment.update({
            where: { id: targetId },
            data: { like_count: { increment } },
            select: { like_count: true }
          });
          break;
        default:
          // Pour les autres types, compter manuellement
          const count = await this.prisma.like.count({
            where: { target_type: targetType, target_id: targetId }
          });
          return count;
      }

      return updatedRecord.like_count;
    } catch (error) {
      this.logger.error(`Error updating like count for ${targetType}:${targetId}:`, error);
      // Fallback: compter manuellement
      return this.prisma.like.count({
        where: { target_type: targetType, target_id: targetId }
      });
    }
  }

  // ===== MÉTHODES À AJOUTER À VOTRE src/social/services/likes.service.ts =====

  /**
   * 📊 Vérifier si un utilisateur a liké un contenu
   */
  async isLikedByUser(userId: number, targetType: TargetType, targetId: number): Promise<boolean> {
    try {
      const like = await this.prisma.like.findUnique({
        where: {
          user_id_target_type_target_id: {
            user_id: userId,
            target_type: TARGET_TYPE_MAPPING[targetType],
            target_id: targetId,
          }
        }
      });

      return !!like;
    } catch (error) {
      this.logger.error(`Error checking like status:`, error);
      return false;
    }
  }

  /**
   * 📊 Statistiques des likes pour un contenu
   */
  async getContentLikeStats(targetType: TargetType, targetId: number): Promise<{
    likeCount: number;
    recentLikers: Array<{
      user: { id: number; name: string; level: number };
      likedAt: Date;
    }>;
  }> {
    try {
      const [likeCount, recentLikes] = await Promise.all([
        this.prisma.like.count({
          where: {
            target_type: TARGET_TYPE_MAPPING[targetType],
            target_id: targetId,
          }
        }),

        this.prisma.like.findMany({
          where: {
            target_type: TARGET_TYPE_MAPPING[targetType],
            target_id: targetId,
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
          },
          orderBy: { created_at: 'desc' },
          take: 10,
        })
      ]);

      const recentLikers = recentLikes.map(like => ({
        user: {
          id: like.user.id,
          name: `${like.user.firstname} ${like.user.lastname}`,
          level: like.user.level,
        },
        likedAt: like.created_at,
      }));

      return { likeCount, recentLikers };
    } catch (error) {
      this.logger.error(`Error getting content like stats:`, error);
      throw error;
    }
  }

}
