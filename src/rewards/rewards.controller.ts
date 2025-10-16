// ===== 9. src/rewards/rewards.controller.ts - CONTROLLER PRINCIPAL =====
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

import { AwardXpDto, UserProfileResponseDto } from './dto/reward.dto';
import { RewardsService } from './services/rewards.service';
import { RBACGuard } from '../guards/rbac.guard';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('Rewards')
@ApiBearerAuth()
@Controller('rewards')
@UseGuards(JwtAuthGuard)
export class RewardsController {
  constructor(private readonly rewardsService: RewardsService, private readonly prisma: PrismaService ) {}

  /**
   * 👤 Profil utilisateur complet
   */
  @Get('profile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Profil utilisateur complet',
    description: 'Récupère le profil complet avec XP, points, badges et statistiques'
  })
  @ApiResponse({
    status: 200,
    description: 'Profil utilisateur récupéré avec succès',
    type: UserProfileResponseDto
  })
  async getUserProfile(@CurrentUser() user: any): Promise<UserProfileResponseDto> {
    return this.rewardsService.getUserProfile(user.id || user.sub);
  }

  /**
   * 📊 Profil d'un autre utilisateur (public)
   */
  @Get('profile/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Profil utilisateur public',
    description: 'Récupère le profil public d\'un autre utilisateur'
  })
  @ApiParam({ name: 'userId', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Profil utilisateur récupéré' })
  async getPublicUserProfile(
    @Param('userId', ParseIntPipe) userId: number
  ): Promise<UserProfileResponseDto> {
    return this.rewardsService.getUserProfile(userId);
  }

  /**
   * 🏆 Leaderboard global
   */
  @Get('leaderboard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Classement général',
    description: 'Récupère le classement des utilisateurs par XP, niveau ou badges'
  })
  @ApiQuery({
    name: 'type',
    enum: ['xp', 'level', 'badges'],
    required: false,
    description: 'Type de classement'
  })
  @ApiQuery({
    name: 'limit',
    type: Number,
    required: false,
    description: 'Nombre d\'utilisateurs à retourner (max 100)'
  })
  @ApiResponse({ status: 200, description: 'Classement récupéré avec succès' })
  async getLeaderboard(
    @Query('type') type: 'xp' | 'level' | 'badges' = 'xp',
    @Query('limit', new ValidationPipe({ transform: true })) limit = 50
  ) {
    const maxLimit = Math.min(Number(limit) || 50, 100);
    return this.rewardsService.getLeaderboard(maxLimit, type);
  }

  /**
   * 📈 Statistiques système (Admin)
   */
  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Statistiques système (Admin)',
    description: 'Récupère les statistiques complètes du système de récompenses'
  })
  @ApiResponse({ status: 200, description: 'Statistiques récupérées avec succès' })
  async getSystemStats() {
    return this.rewardsService.getSystemStats();
  }

  /**
   * ⚡ Attribution XP manuelle (Admin)
   */
  @Post('admin/award-xp')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Attribution XP manuelle (Admin)',
    description: 'Permet à un admin d\'attribuer des XP manuellement à un utilisateur'
  })
  @ApiResponse({ status: 200, description: 'XP attribué avec succès' })
  async awardXpManual(
    @Body() awardXpDto: AwardXpDto,
    @CurrentUser() admin: any
  ) {
    // Cette méthode sera implémentée pour les ajustements admin
    return {
      message: 'Fonctionnalité d\'attribution manuelle en développement',
      data: awardXpDto
    };
  }

  /**
   * 💬 Attribution XP action sociale
   */
  @Post('social/:action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Attribution XP pour action sociale',
    description: 'Attribue des XP pour un commentaire ou un like'
  })
  @ApiParam({
    name: 'action',
    enum: ['comment', 'like'],
    description: 'Type d\'action sociale'
  })
  @ApiResponse({ status: 200, description: 'XP attribué pour action sociale' })
  async awardSocialAction(
    @Param('action') action: 'comment' | 'like',
    @Body() body: { targetId: number; targetType: string },
    @CurrentUser() user: any
  ) {
    return this.rewardsService.awardSocialAction(
      user.id || user.sub,
      action,
      body.targetId,
      body.targetType
    );
  }

  /**
   * 🌅 Attribution bonus connexion quotidienne
   */
  @Post('daily-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bonus connexion quotidienne',
    description: 'Attribue le bonus XP pour la connexion quotidienne'
  })
  @ApiResponse({ status: 200, description: 'Bonus connexion attribué' })
  async awardDailyLogin(
    @CurrentUser() user: any,
    @Body() body: { currentStreak?: number }
  ) {
    return this.rewardsService.awardDailyLogin(
      user.id || user.sub,
      body.currentStreak || 1
    );
  }

  /**
   * 👥 Attribution récompenses parrainage
   */
  @Post('referral')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Récompenses parrainage',
    description: 'Attribue les récompenses pour un parrainage réussi'
  })
  @ApiResponse({ status: 200, description: 'Récompenses parrainage attribuées' })
  async awardReferral(
    @CurrentUser() referrer: any,
    @Body() body: { referredUserId: number }
  ) {
    return this.rewardsService.awardReferral(
      referrer.id || referrer.sub,
      body.referredUserId
    );
  }


  // ================================================================
// 1️⃣ ENDPOINT : Transactions XP globales (Admin)
// ================================================================

  /**
   * 📊 Transactions XP globales (Admin)
   */
  @Get('admin/xp-transactions')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Transactions XP globales (Admin)',
    description: 'Récupère toutes les transactions XP du système avec filtres et pagination'
  })
  @ApiQuery({
    name: 'page',
    type: Number,
    required: false,
    description: 'Numéro de page (défaut: 1)'
  })
  @ApiQuery({
    name: 'limit',
    type: Number,
    required: false,
    description: 'Nombre de transactions par page (défaut: 50, max: 100)'
  })
  @ApiQuery({
    name: 'userId',
    type: Number,
    required: false,
    description: 'Filtrer par ID utilisateur'
  })
  @ApiQuery({
    name: 'actionType',
    type: String,
    required: false,
    description: 'Filtrer par type d\'action (survey_completion, daily_login, etc.)'
  })
  @ApiResponse({
    status: 200,
    description: 'Transactions XP récupérées avec succès',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'number' },
              user_id: { type: 'number' },
              amount: { type: 'number' },
              action_type: { type: 'string' },
              source_type: { type: 'string' },
              source_id: { type: 'number', nullable: true },
              description: { type: 'string', nullable: true },
              created_at: { type: 'string', format: 'date-time' },
              user: {
                type: 'object',
                properties: {
                  id: { type: 'number' },
                  firstname: { type: 'string' },
                  lastname: { type: 'string' },
                  email: { type: 'string' }
                }
              }
            }
          }
        },
        meta: {
          type: 'object',
          properties: {
            total: { type: 'number' },
            page: { type: 'number' },
            limit: { type: 'number' },
            totalPages: { type: 'number' }
          }
        }
      }
    }
  })
  async getXpTransactionsAdmin(
    @Query('page', new ValidationPipe({ transform: true })) page = 1,
    @Query('limit', new ValidationPipe({ transform: true })) limit = 50,
    @Query('userId', new ValidationPipe({ transform: true })) userId?: number,
    @Query('actionType') actionType?: string
  ) {
    const validPage = Math.max(Number(page) || 1, 1);
    const validLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const offset = (validPage - 1) * validLimit;

    // Construction des filtres
    const where: any = {};

    if (userId) {
      where.user_id = Number(userId);
    }

    if (actionType) {
      where.action_type = actionType;
    }

    // Récupération des transactions avec infos utilisateur
    const [transactions, total] = await Promise.all([
      this.prisma.xpTransaction.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
              level: true,
              xp: true
            }
          }
        },
        orderBy: {
          created_at: 'desc'
        },
        skip: offset,
        take: validLimit
      }),
      this.prisma.xpTransaction.count({ where })
    ]);

    const totalPages = Math.ceil(total / validLimit);

    return {
      data: transactions,
      meta: {
        total,
        page: validPage,
        limit: validLimit,
        totalPages
      }
    };
  }

// ================================================================
// 2️⃣ ENDPOINT : Recherche utilisateurs
// ================================================================

  /**
   * 🔍 Recherche utilisateurs
   */
  @Get('users/search')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recherche utilisateurs',
    description: 'Recherche des utilisateurs par nom, prénom ou email'
  })
  @ApiQuery({
    name: 'q',
    type: String,
    required: true,
    description: 'Terme de recherche (minimum 2 caractères)',
    example: 'jean'
  })
  @ApiQuery({
    name: 'limit',
    type: Number,
    required: false,
    description: 'Nombre de résultats (défaut: 20, max: 50)',
    example: 20
  })
  @ApiResponse({
    status: 200,
    description: 'Résultats de recherche',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          firstname: { type: 'string' },
          lastname: { type: 'string' },
          email: { type: 'string' },
          level: { type: 'number' },
          xp: { type: 'number' },
          total_points: { type: 'number' }
        }
      }
    }
  })
  @ApiResponse({
    status: 400,
    description: 'Paramètre de recherche invalide (minimum 2 caractères requis)'
  })
  async searchUsers(
    @Query('q') query: string,
    @Query('limit', new ValidationPipe({ transform: true })) limit = 20
  ) {
    // Validation : minimum 2 caractères
    if (!query || query.trim().length < 2) {
      return {
        error: 'Le terme de recherche doit contenir au moins 2 caractères',
        results: []
      };
    }

    const searchTerm = query.trim().toLowerCase();
    const validLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);

    // Recherche utilisateurs par nom, prénom ou email
    const users = await this.prisma.user.findMany({
      where: {
        AND: [
          { status: 'active' },
          {
            OR: [
              {
                firstname: {
                  contains: searchTerm,
                  mode: 'insensitive'
                }
              },
              {
                lastname: {
                  contains: searchTerm,
                  mode: 'insensitive'
                }
              },
              {
                email: {
                  contains: searchTerm,
                  mode: 'insensitive'
                }
              }
            ]
          }
        ]
      },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        level: true,
        xp: true,
        total_points: true
      },
      orderBy: [
        { level: 'desc' },
        { xp: 'desc' }
      ],
      take: validLimit
    });

    return users;
  }

}
