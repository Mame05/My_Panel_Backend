// ================================================================
// src/survey-analysis/controllers/panelist-analysis.controller.ts
// ✅ VERSION CORRIGÉE AVEC FAVORIS OPTIMISÉS
// ================================================================

import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  ValidationPipe
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';

import { AnalysisService } from '../services/analysis.service';
import {
  AnalysisFiltersDto,
  AnalysisResponseDto,
  AnalysisListResponseDto,
  AnalysisSortBy
} from '../dto/analysis.dto';

@ApiTags('Panélistes - Analyses de Sondages')
@Controller('panelist/survey-analyses')
export class PanelistAnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  // ================================================================
  // CONSULTATION DES ANALYSES
  // ================================================================




  @Get()
  @Public()
  @ApiOperation({
    summary: 'Feed d\'analyses',
    description: 'Récupère le feed principal des analyses publiées.'
  })
  @ApiResponse({
    status: 200,
    description: 'Feed des analyses publiées avec pagination',
    type: AnalysisListResponseDto
  })
  async findAll(
    @Query(ValidationPipe) filters: AnalysisFiltersDto,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;
    return this.analysisService.findAll({
      ...filters,
      isPublished: true
    }, userId);
  }

  @Get('trending')
  @Public()
  @ApiOperation({
    summary: 'Analyses tendances',
    description: 'Récupère les analyses les plus populaires des dernières 24 heures.'
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async getTrending(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;
    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.TRENDING,
      limit: safeLimit,
      page: 1
    }, userId);
  }

  @Get('popular')
  @Public()
  @ApiOperation({
    summary: 'Analyses populaires',
    description: 'Récupère les analyses les plus populaires de tous les temps.'
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async getPopular(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;
    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.POPULAR,
      limit: safeLimit,
      page: 1
    }, userId);
  }

  @Get('recent')
  @Public()
  @ApiOperation({
    summary: 'Analyses récentes',
    description: 'Récupère les analyses les plus récentes.'
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async getRecent(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;
    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.RECENT,
      limit: safeLimit,
      page: 1
    }, userId);
  }

  @Get('most-viewed')
  @Public()
  @ApiOperation({
    summary: 'Analyses les plus vues',
    description: 'Récupère les analyses avec le plus grand nombre de vues.'
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async getMostViewed(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;
    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.VIEWS,
      limit: safeLimit,
      page: 1
    }, userId);
  }


  // ================================================================
  // ANALYSES PAR SONDAGE
  // ================================================================

  @Get('survey/:surveyId')
  @Public()
  @ApiOperation({ summary: 'Analyses d\'un sondage' })
  @ApiParam({ name: 'surveyId', type: Number })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async getBySurvey(
    @Param('surveyId', ParseIntPipe) surveyId: number,
    @Query(ValidationPipe) filters: AnalysisFiltersDto,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;

    return this.analysisService.findAll({
      ...filters,
      surveyId,
      isPublished: true
    }, userId);
  }

  // ================================================================
  // ANALYSES PAR CATÉGORIE
  // ================================================================

  @Get('category/:categoryId')
  @Public()
  @ApiOperation({ summary: 'Analyses par catégorie' })
  @ApiParam({ name: 'categoryId', type: Number })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async getByCategory(
    @Param('categoryId', ParseIntPipe) categoryId: number,
    @Query(ValidationPipe) filters: AnalysisFiltersDto,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;

    return this.analysisService.findAll({
      ...filters,
      categoryId,
      isPublished: true
    }, userId);
  }

  // ================================================================
  // ✅ INTERACTIONS UTILISATEUR - CORRIGÉES
  // ================================================================

  @Get('user/my-interactions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes interactions',
    description: 'Récupère les analyses likées et commentées par l\'utilisateur.'
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses avec interactions utilisateur'
  })
  @ApiResponse({ status: 401, description: 'Non authentifié' })
  async getMyInteractions(@CurrentUser() user: any) {
    const userId = this.extractUserId(user);

    if (!userId) {
      return {
        liked: [],
        commented: [],
        total: { liked: 0, commented: 0 }
      };
    }

    // ✅ Utilise la nouvelle méthode optimisée
    return this.analysisService.findUserInteractions(userId);
  }

  @Get('user/my-favorites')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes favoris',
    description: 'Récupère les analyses likées par l\'utilisateur. Requête optimisée directement sur les likes.'
  })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Page (défaut: 1)' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Limite (défaut: 20, max: 50)' })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  @ApiResponse({ status: 401, description: 'Non authentifié' })
  async getMyFavorites(
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20,
    @CurrentUser() user: any
  ): Promise<AnalysisListResponseDto> {
    const userId = this.extractUserId(user);

    if (!userId) {
      return {
        data: [],
        meta: { total: 0, page: 1, limit, totalPages: 0 }
      };
    }

    const safeLimit = Math.min(limit, 50);

    // ✅ Utilise la nouvelle méthode optimisée
    return this.analysisService.findUserFavorites(userId, page, safeLimit);
  }

  @Get('user/favorites-count')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Nombre de favoris',
    description: 'Retourne le nombre total de favoris de l\'utilisateur.'
  })
  @ApiResponse({
    status: 200,
    schema: { type: 'object', properties: { count: { type: 'number' } } }
  })
  async getFavoritesCount(@CurrentUser() user: any) {
    const userId = this.extractUserId(user);

    if (!userId) {
      return { count: 0 };
    }

    const count = await this.analysisService.countUserFavorites(userId);
    return { count };
  }

  // ================================================================
  // SUGGESTIONS PERSONNALISÉES
  // ================================================================

  @Get('user/suggestions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Suggestions personnalisées',
    description: 'Récupère des suggestions d\'analyses.'
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async getSuggestions(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user: any
  ) {
    const userId = this.extractUserId(user);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.POPULAR,
      limit: Math.min(limit, 20),
      page: 1
    }, userId);
  }

  // ================================================================
  // STATISTIQUES PUBLIQUES
  // ================================================================

  @Get('stats/overview')
  @Public()
  @ApiOperation({ summary: 'Vue d\'ensemble des statistiques' })
  @ApiResponse({ status: 200 })
  async getOverviewStats() {
    const stats = await this.analysisService.getStats();

    return {
      totalAnalyses: stats.published,
      totalViews: stats.totalViews,
      totalLikes: stats.totalLikes,
      totalComments: stats.totalComments
    };
  }

  // ================================================================
  // RECHERCHE AVANCÉE
  // ================================================================

  @Get('search/advanced')
  @Public()
  @ApiOperation({ summary: 'Recherche avancée' })
  @ApiResponse({ status: 200, type: AnalysisListResponseDto })
  async advancedSearch(
    @Query(ValidationPipe) filters: AnalysisFiltersDto,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;

    return this.analysisService.findAll({
      ...filters,
      isPublished: true
    }, userId);
  }

  // ================================================================
  // DÉTAIL D'UNE ANALYSE (DOIT ÊTRE EN DERNIER À CAUSE DU :id)
  // ================================================================

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'Détail d\'une analyse',
    description: 'Récupère le détail complet et incrémente les vues.'
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: AnalysisResponseDto })
  @ApiResponse({ status: 404, description: 'Analyse non trouvée' })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user?: any
  ): Promise<AnalysisResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;
    return this.analysisService.findOne(id, userId);
  }

  // ================================================================
  // HELPERS
  // ================================================================

  private extractUserId(user: any): number | undefined {
    if (!user) return undefined;
    if (typeof user === 'number') return user;

    const id = user.id || user.userId || user.sub;
    const userId = parseInt(id?.toString() || '0');

    if (!userId || isNaN(userId)) return undefined;

    return userId;
  }
}
