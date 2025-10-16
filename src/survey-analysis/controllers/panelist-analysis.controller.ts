// ================================================================
// src/survey-analysis/controllers/panelist-analysis.controller.ts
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
  @Public() // Les analyses sont accessibles même sans connexion
  @ApiOperation({
    summary: 'Feed d\'analyses',
    description: `Récupère le feed principal des analyses publiées.
    
**Accessible sans authentification** pour permettre aux visiteurs de découvrir les insights.

Fonctionnalités:
- Recherche par mots-clés
- Filtrage par sondage ou catégorie
- Tri (récent, populaire, trending, vues)
- Pagination

Si l'utilisateur est connecté, les informations suivantes sont enrichies:
- \`userHasLiked\`: L'utilisateur a-t-il liké cette analyse ?
- \`userHasCommented\`: L'utilisateur a-t-il commenté cette analyse ?`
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
    // Extraire l'userId si l'utilisateur est connecté
    const userId = user ? this.extractUserId(user) : undefined;

    // Les panélistes ne voient que les analyses publiées
    return this.analysisService.findAll({
      ...filters,
      isPublished: true
    }, userId);
  }

  @Get('trending')
  @Public()
  @ApiOperation({
    summary: 'Analyses tendances',
    description: `Récupère les analyses les plus populaires des dernières 24 heures.
    
Le **score trending** est calculé automatiquement en fonction:
- Likes récents (×5)
- Commentaires récents (×10)
- Partages récents (×15)

Parfait pour afficher un carrousel "🔥 Tendances" sur la page d'accueil.`
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Nombre d\'analyses à récupérer (défaut: 10, max: 50)',
    example: 10
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses tendances des dernières 24h',
    type: AnalysisListResponseDto
  })
  async getTrending(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;

    // Limiter à 50 maximum
    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.TRENDING,  // ✅ Enum
      limit: safeLimit,
      page: 1
    }, userId);
  }

  @Get('popular')
  @Public()
  @ApiOperation({
    summary: 'Analyses populaires',
    description: `Récupère les analyses les plus populaires de tous les temps.
    
Le **score de popularité** est calculé en fonction:
- Vues totales (×1)
- Likes totaux (×5)
- Commentaires totaux (×10)
- Partages totaux (×15)
- Bonus récence (si < 7 jours)

Idéal pour une section "⭐ Les plus populaires".`
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Nombre d\'analyses à récupérer (défaut: 10, max: 50)',
    example: 10
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses les plus populaires',
    type: AnalysisListResponseDto
  })
  async getPopular(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;

    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.POPULAR,  // ✅ Enum
      limit: safeLimit,
      page: 1
    }, userId);
  }

  @Get('recent')
  @Public()
  @ApiOperation({
    summary: 'Analyses récentes',
    description: `Récupère les analyses les plus récentes (triées par date de publication).
    
Affiche les derniers insights publiés par ordre chronologique inversé.
Parfait pour une section "🆕 Nouveautés".`
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Nombre d\'analyses à récupérer (défaut: 10, max: 50)',
    example: 10
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses les plus récentes',
    type: AnalysisListResponseDto
  })
  async getRecent(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;

    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.RECENT,  // ✅ Enum
      limit: safeLimit,
      page: 1
    }, userId);
  }

  @Get('most-viewed')
  @Public()
  @ApiOperation({
    summary: 'Analyses les plus vues',
    description: `Récupère les analyses avec le plus grand nombre de vues.
    
Utile pour identifier les contenus qui génèrent le plus d'intérêt.
Parfait pour une section "👀 Les plus consultées".`
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Nombre d\'analyses à récupérer (défaut: 10, max: 50)',
    example: 10
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses les plus vues',
    type: AnalysisListResponseDto
  })
  async getMostViewed(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user?: any
  ): Promise<AnalysisListResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;

    const safeLimit = Math.min(limit, 50);

    return this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.VIEWS,  // ✅ Enum
      limit: safeLimit,
      page: 1
    }, userId);
  }

  // ================================================================
  // ANALYSES PAR SONDAGE
  // ================================================================

  @Get('survey/:surveyId')
  @Public()
  @ApiOperation({
    summary: 'Analyses d\'un sondage',
    description: `Récupère toutes les analyses publiées d'un sondage spécifique.
    
Utile pour afficher les insights liés à un sondage sur sa page de détail.
Permet aux utilisateurs d'approfondir leur compréhension des résultats.`
  })
  @ApiParam({
    name: 'surveyId',
    type: Number,
    description: 'ID du sondage',
    example: 123
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses du sondage spécifié',
    type: AnalysisListResponseDto
  })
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
  @ApiOperation({
    summary: 'Analyses par catégorie',
    description: `Récupère les analyses d'une catégorie de sondage spécifique.
    
Permet aux utilisateurs d'explorer les insights par thématique:
- 💻 Technologie
- 🏥 Santé
- 🍔 Alimentation
- etc.

Supporte la recherche et la pagination.`
  })
  @ApiParam({
    name: 'categoryId',
    type: Number,
    description: 'ID de la catégorie',
    example: 5
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses de la catégorie spécifiée',
    type: AnalysisListResponseDto
  })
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
  // DÉTAIL D'UNE ANALYSE
  // ================================================================

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'Détail d\'une analyse',
    description: `Récupère le détail complet d'une analyse publiée.
    
**Effets de bord:**
- ✅ Incrémente automatiquement le compteur de vues
- ✅ Enrichit avec les infos utilisateur si connecté (liked, commented)

Retourne toutes les informations:
- Contenu de l'analyse avec emojis
- Statistiques (vues, likes, commentaires, partages)
- Informations du sondage et de la catégorie
- Interactions de l'utilisateur connecté`
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID de l\'analyse',
    example: 456
  })
  @ApiResponse({
    status: 200,
    description: 'Détail complet de l\'analyse',
    type: AnalysisResponseDto
  })
  @ApiResponse({
    status: 404,
    description: 'Analyse non trouvée ou non publiée'
  })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user?: any
  ): Promise<AnalysisResponseDto> {
    const userId = user ? this.extractUserId(user) : undefined;
    return this.analysisService.findOne(id, userId);
  }

  // ================================================================
  // RECHERCHE AVANCÉE
  // ================================================================

  @Get('search/advanced')
  @Public()
  @ApiOperation({
    summary: 'Recherche avancée',
    description: `Recherche avancée avec filtres multiples.
    
Combine tous les filtres disponibles:
- Texte de recherche (titre, contenu, sondage)
- Catégorie
- Sondage
- Tri (récent, populaire, trending, vues)
- Pagination`
  })
  @ApiResponse({
    status: 200,
    description: 'Résultats de recherche',
    type: AnalysisListResponseDto
  })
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
  // STATISTIQUES PANÉLISTE
  // ================================================================

  @Get('user/my-interactions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes interactions',
    description: `Récupère les analyses que l'utilisateur connecté a liké ou commenté.
    
**Authentification requise.**

Utile pour:
- Afficher l'historique des interactions
- Créer une section "Mes favoris"
- Personnaliser l'expérience utilisateur

Retourne deux listes distinctes:
- \`liked\`: Analyses likées
- \`commented\`: Analyses commentées`
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses avec lesquelles l\'utilisateur a interagi',
    schema: {
      type: 'object',
      properties: {
        liked: {
          type: 'array',
          description: 'Analyses que l\'utilisateur a liké',
          items: { $ref: '#/components/schemas/AnalysisResponseDto' }
        },
        commented: {
          type: 'array',
          description: 'Analyses que l\'utilisateur a commenté',
          items: { $ref: '#/components/schemas/AnalysisResponseDto' }
        },
        total: {
          type: 'object',
          properties: {
            liked: { type: 'number', example: 15 },
            commented: { type: 'number', example: 8 }
          }
        }
      }
    }
  })
  @ApiResponse({
    status: 401,
    description: 'Non authentifié'
  })
  async getMyInteractions(
    @CurrentUser() user: any
  ) {
    const userId = this.extractUserId(user);

    // Récupérer toutes les analyses que l'utilisateur a liké ou commenté
    // On utilise une limite élevée pour récupérer toutes les interactions
    const result = await this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.RECENT,
      limit: 100,
      page: 1
    }, userId);

    // Filtrer les analyses likées et commentées
    const liked = result.data.filter(a => a.userHasLiked);
    const commented = result.data.filter(a => a.userHasCommented);

    return {
      liked,
      commented,
      total: {
        liked: liked.length,
        commented: commented.length
      }
    };
  }

  @Get('user/my-favorites')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mes favoris',
    description: `Alias de "mes interactions" - récupère uniquement les analyses likées.
    
**Authentification requise.**

Simplifie l'accès aux analyses favorites de l'utilisateur.`
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Nombre d\'analyses à récupérer (défaut: 20)',
    example: 20
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses favorites de l\'utilisateur',
    type: AnalysisListResponseDto
  })
  @ApiResponse({
    status: 401,
    description: 'Non authentifié'
  })
  async getMyFavorites(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20,
    @CurrentUser() user: any
  ) {
    const userId = this.extractUserId(user);

    const result = await this.analysisService.findAll({
      isPublished: true,
      sortBy: AnalysisSortBy.RECENT,
      limit: Math.min(limit, 100),
      page: 1
    }, userId);

    // Filtrer uniquement les analyses likées
    const favorites = result.data.filter(a => a.userHasLiked);

    return {
      data: favorites,
      meta: {
        total: favorites.length,
        page: 1,
        limit,
        totalPages: Math.ceil(favorites.length / limit)
      }
    };
  }

  // ================================================================
  // SUGGESTIONS PERSONNALISÉES
  // ================================================================

  @Get('user/suggestions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Suggestions personnalisées',
    description: `Récupère des suggestions d'analyses basées sur les préférences de l'utilisateur.
    
**Authentification requise.**

Algorithme de suggestion simple:
1. Identifie les catégories que l'utilisateur a déjà consulté
2. Trouve les analyses populaires de ces catégories
3. Exclut celles déjà consultées/likées

TODO: Améliorer avec un vrai système de recommandation ML.`
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Nombre de suggestions (défaut: 10)',
    example: 10
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses suggérées pour l\'utilisateur',
    type: AnalysisListResponseDto
  })
  @ApiResponse({
    status: 401,
    description: 'Non authentifié'
  })
  async getSuggestions(
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10,
    @CurrentUser() user: any
  ) {
    const userId = this.extractUserId(user);

    // Pour l'instant, retourne simplement les analyses populaires
    // TODO: Implémenter un vrai système de recommandation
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
  @ApiOperation({
    summary: 'Vue d\'ensemble des statistiques',
    description: `Statistiques publiques du système d'analyses.
    
Accessible sans authentification.
Utile pour afficher des métriques sur la page d'accueil.`
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques globales',
    schema: {
      type: 'object',
      properties: {
        totalAnalyses: { type: 'number', example: 150 },
        totalViews: { type: 'number', example: 45678 },
        totalLikes: { type: 'number', example: 3456 },
        totalComments: { type: 'number', example: 1234 }
      }
    }
  })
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
  // HELPERS
  // ================================================================

  private extractUserId(user: any): number | undefined {
    if (!user) {
      return undefined;
    }

    if (typeof user === 'number') {
      return user;
    }

    const id = user.id || user.userId || user.sub;
    const userId = parseInt(id?.toString() || '0');  // ✅ Déclaré AVANT utilisation

    if (!userId || isNaN(userId)) {  // ✅ Utilisé APRÈS déclaration
      return undefined;
    }

    return userId;
  }


}