// ===== src/social/controllers/social.controller.ts =====
import {
  Controller,
  Get,
  Query,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SocialAnalyticsService } from '../services/social-analytics.service';
import { SocialFeedService } from '../services/social-feed.service';
import { SocialStatsDto } from '../dto/social.dto';


@ApiTags('Social - Général')
@Controller('social')
export class SocialController {
  constructor(
    private readonly socialAnalyticsService: SocialAnalyticsService,
    private readonly socialFeedService: SocialFeedService,
  ) {}



  @Get('stats/realtime')
  @ApiOperation({
    summary: 'Statistiques temps réel',
    description: 'Récupérer les statistiques en temps réel pour le dashboard admin'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques temps réel'
  })
  async getRealtimeStats(): Promise<{
    activeSessions: number;
    commentsToday: number;
    likesToday: number;
    pendingModeration: number;
    flaggedComments: number;
    recentActivity: any[];
  }> {
    return this.socialAnalyticsService.getRealtimeStats();
  }




  /**
   * ✅ Helper pour extraire l'ID utilisateur
   */
  private extractUserId(user: any): number {
    const id = user.id || user.userId || user.sub;
    if (!id) {
      throw new Error('User ID not found in token');
    }
    return parseInt(id.toString());
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Statistiques sociales globales',
    description: 'Récupérer les statistiques globales de la plateforme'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques sociales',
    type: SocialStatsDto
  })
  async getGlobalStats(): Promise<SocialStatsDto> {
    return this.socialAnalyticsService.getGlobalSocialStats();
  }

  @Get('stats/user')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes statistiques sociales',
    description: 'Récupérer les statistiques sociales de l\'utilisateur connecté'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques utilisateur',
    type: SocialStatsDto
  })
  async getUserStats(
    @CurrentUser() user: any, // ✅ Correction
  ): Promise<SocialStatsDto> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    return this.socialAnalyticsService.getUserSocialStats(userId);
  }

  @Get('analytics/engagement-trends')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Tendances d\'engagement',
    description: 'Récupérer l\'évolution de l\'engagement sur une période'
  })
  @ApiQuery({
    name: 'days',
    required: false,
    description: 'Nombre de jours (défaut: 30)'
  })
  @ApiResponse({
    status: 200,
    description: 'Tendances d\'engagement sur la période'
  })
  async getEngagementTrends(
    @Query('days', new ParseIntPipe({ optional: true })) days = 30,
  ): Promise<Array<{
    date: string;
    comments: number;
    likes: number;
    engagement: number;
  }>> {
    return this.socialAnalyticsService.getEngagementTrends(days);
  }

  @Get('analytics/popular-content')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Contenu le plus engageant',
    description: 'Récupérer le contenu avec le plus d\'engagement'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Nombre de contenus (défaut: 10)'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste du contenu le plus engageant'
  })
  async getMostEngagingContent(
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 10,
  ): Promise<any[]> {
    return this.socialAnalyticsService.getMostEngagingContent(limit);
  }

  @Get('feed/trending')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Contenu trending',
    description: 'Récupérer le contenu actuellement en tendance'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Nombre de contenus (défaut: 10)'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste du contenu trending'
  })
  async getTrendingContent(
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 10,
  ): Promise<any[]> {
    return this.socialFeedService.getTrendingContent(limit);
  }

  @Get('feed')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Fil d\'actualité personnalisé',
    description: 'Récupérer le fil d\'actualité personnalisé de l\'utilisateur'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Nombre d\'activités (défaut: 20)'
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Décalage pour pagination'
  })
  @ApiResponse({
    status: 200,
    description: 'Fil d\'actualité personnalisé'
  })
  async getUserFeed(
    @CurrentUser() user: any, // ✅ Correction
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('offset', new ParseIntPipe({ optional: true })) offset = 0,
  ): Promise<{
    activities: any[];
    hasMore: boolean;
  }> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    return this.socialFeedService.getUserFeed(userId, limit, offset);
  }

  @Get('feed/recommendations')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Recommandations personnalisées',
    description: 'Récupérer des recommandations de contenu personnalisées'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Nombre de recommandations (défaut: 5)'
  })
  @ApiResponse({
    status: 200,
    description: 'Recommandations personnalisées'
  })
  async getPersonalizedRecommendations(
    @CurrentUser() user: any, // ✅ Correction
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 5,
  ): Promise<any[]> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    return this.socialFeedService.getPersonalizedRecommendations(userId, limit);
  }


  @Get('comments/all')
  @ApiOperation({
    summary: 'Récupérer tous les commentaires',
    description: 'Récupérer tous les commentaires de la plateforme avec pagination'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Nombre de commentaires (défaut: 50, max: 200)'
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Décalage pour pagination'
  })
  @ApiQuery({
    name: 'target_type',
    required: false,
    description: 'Filtrer par type de cible'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste de tous les commentaires'
  })
  async getAllComments(
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 50,
    @Query('offset', new ParseIntPipe({ optional: true })) offset = 0,
    @Query('target_type') targetType?: string,
  ): Promise<{
    comments: any[];
    total: number;
    hasMore: boolean;
    pagination: {
      limit: number;
      offset: number;
      totalPages: number;
      currentPage: number;
    };
  }> {
    return this.socialAnalyticsService.getAllComments(limit, offset, targetType);
  }

  @Get('content/with-comments')
  @ApiOperation({
    summary: 'Récupérer le contenu avec commentaires',
    description: 'Récupérer tous les types de contenu qui ont des commentaires'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste du contenu avec ses commentaires'
  })
  async getContentWithComments(): Promise<any[]> {
    return this.socialAnalyticsService.getContentWithComments();
  }


}
