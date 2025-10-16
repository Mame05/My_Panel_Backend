// ================================================================
// src/survey-analysis/controllers/admin-analysis.controller.ts
// ================================================================

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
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

// 🔐 GUARDS - Selon votre système existant
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../../guards/rbac.guard';

// 🎯 DECORATORS - Selon votre système existant
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';

import { AnalysisService } from '../services/analysis.service';
import { AnalysisGeneratorService } from '../services/analysis-generator.service';
import {
  GenerateAnalysisDto,
  UpdateAnalysisDto,
  AnalysisFiltersDto,
  GenerateAnalysisResponseDto,
  AnalysisResponseDto,
  AnalysisListResponseDto
} from '../dto/analysis.dto';

@ApiTags('Admin - Analyses de Sondages')
@Controller('admin/survey-analyses')
@UseGuards(JwtAuthGuard, RBACGuard)
@ApiBearerAuth()
export class AdminAnalysisController {
  constructor(
    private readonly analysisService: AnalysisService,
    private readonly generatorService: AnalysisGeneratorService
  ) {}

  // ================================================================
  // GÉNÉRATION D'ANALYSES
  // ================================================================

  @Post('generate')
  @RequirePermissions('survey_analysis', ['create'])
  @ApiOperation({
    summary: 'Générer des analyses via ChatGPT',
    description: `Génère automatiquement ou manuellement des analyses de sondage avec ChatGPT.
    
Mode AUTO:
- Sélectionne automatiquement les meilleures questions
- Génère N analyses avec des styles variés
- Adapte le ton selon le contexte

Mode MANUEL:
- Sélection manuelle des questions
- Contrôle du type d'insight (simple, comparatif, etc.)
- Contrôle du style (sérieux, amusant, etc.)
- Croisement de variables (genre, âge, pays, etc.)`
  })
  @ApiResponse({
    status: 201,
    description: 'Analyses générées avec succès',
    type: GenerateAnalysisResponseDto
  })
  @ApiResponse({
    status: 400,
    description: 'Données invalides ou aucune question éligible'
  })
  @ApiResponse({
    status: 404,
    description: 'Sondage non trouvé ou aucune participation complétée'
  })
  @ApiResponse({
    status: 500,
    description: 'Erreur lors de l\'appel à l\'API OpenAI'
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async generateAnalyses(
    @Body(ValidationPipe) dto: GenerateAnalysisDto
  ): Promise<GenerateAnalysisResponseDto> {
    const analyses = await this.generatorService.generateAnalyses(dto);

    // Utiliser le service pour formater proprement
    const formattedAnalyses = await Promise.all(
      analyses.map((analysis: any) => this.analysisService.findOne(analysis.id))
    );

    return {
      success: true,
      message: `${analyses.length} analyse(s) générée(s) avec succès`,
      analysisCount: analyses.length,
      analyses: formattedAnalyses
    };
  }

  // ================================================================
  // CRUD ANALYSES
  // ================================================================

  @Get()
  @RequirePermissions('survey_analysis', ['read'])
  @ApiOperation({
    summary: 'Lister toutes les analyses',
    description: `Récupère toutes les analyses (publiées et brouillons) avec filtres et pagination.
    
Filtres disponibles:
- search: Recherche dans titre, contenu ou titre du sondage
- surveyId: Filtrer par sondage
- categoryId: Filtrer par catégorie de sondage
- isPublished: true (publiées) / false (brouillons) / undefined (toutes)
- sortBy: recent, popular, trending, views
- page: Numéro de page (défaut: 1)
- limit: Résultats par page (défaut: 20, max: 100)`
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des analyses avec métadonnées de pagination',
    type: AnalysisListResponseDto
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async findAll(
    @Query(ValidationPipe) filters: AnalysisFiltersDto
  ): Promise<AnalysisListResponseDto> {
    // Admin peut voir toutes les analyses (publiées et brouillons)
    return this.analysisService.findAll({
      ...filters,
      isPublished: undefined // Voir tout
    });
  }

  @Get('stats')
  @RequirePermissions('survey_analysis', ['read'])
  @ApiOperation({
    summary: 'Statistiques des analyses',
    description: `Récupère les statistiques globales ou par sondage:
    
Métriques:
- Total d'analyses
- Nombre publiées / brouillons
- Total des vues, likes, commentaires
- Moyenne des vues
- Top 10 analyses les plus populaires`
  })
  @ApiQuery({
    name: 'surveyId',
    required: false,
    type: Number,
    description: 'Filtrer les stats par sondage spécifique'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques détaillées des analyses',
    schema: {
      type: 'object',
      properties: {
        total: { type: 'number', description: 'Nombre total d\'analyses' },
        published: { type: 'number', description: 'Nombre d\'analyses publiées' },
        draft: { type: 'number', description: 'Nombre de brouillons' },
        totalViews: { type: 'number', description: 'Total des vues' },
        totalLikes: { type: 'number', description: 'Total des likes' },
        totalComments: { type: 'number', description: 'Total des commentaires' },
        avgViews: { type: 'number', description: 'Moyenne des vues par analyse' },
        topAnalyses: {
          type: 'array',
          description: 'Top 10 analyses les plus populaires',
          items: { $ref: '#/components/schemas/AnalysisResponseDto' }
        }
      }
    }
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async getStats(
    @Query('surveyId', new ParseIntPipe({ optional: true })) surveyId?: number
  ) {
    return this.analysisService.getStats(surveyId);
  }

  @Get(':id')
  @RequirePermissions('survey_analysis', ['read'])
  @ApiOperation({
    summary: 'Récupérer une analyse',
    description: 'Récupère le détail complet d\'une analyse (publiée ou brouillon) avec les infos du sondage et de la catégorie'
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID de l\'analyse'
  })
  @ApiResponse({
    status: 200,
    description: 'Détail de l\'analyse',
    type: AnalysisResponseDto
  })
  @ApiResponse({
    status: 404,
    description: 'Analyse non trouvée'
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async findOne(
    @Param('id', ParseIntPipe) id: number
  ): Promise<AnalysisResponseDto> {
    return this.analysisService.findOne(id);
  }

  @Put(':id')
  @RequirePermissions('survey_analysis', ['update'])
  @ApiOperation({
    summary: 'Modifier une analyse',
    description: `Met à jour le titre, contenu ou statut de publication d'une analyse.
    
Note: Si vous passez isPublished de false à true, la date de publication sera automatiquement définie.`
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID de l\'analyse'
  })
  @ApiResponse({
    status: 200,
    description: 'Analyse mise à jour avec succès',
    type: AnalysisResponseDto
  })
  @ApiResponse({
    status: 404,
    description: 'Analyse non trouvée'
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) dto: UpdateAnalysisDto
  ): Promise<AnalysisResponseDto> {
    return this.analysisService.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('survey_analysis', ['delete'])
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une analyse',
    description: `Supprime définitivement une analyse.
    
⚠️ ATTENTION: Cette action est irréversible. L'analyse et toutes ses interactions (likes, commentaires) seront perdues.`
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID de l\'analyse à supprimer'
  })
  @ApiResponse({
    status: 204,
    description: 'Analyse supprimée avec succès (pas de contenu)'
  })
  @ApiResponse({
    status: 404,
    description: 'Analyse non trouvée'
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async remove(
    @Param('id', ParseIntPipe) id: number
  ): Promise<void> {
    return this.analysisService.remove(id);
  }

  // ================================================================
  // PUBLICATION / DÉPUBLICATION
  // ================================================================

  @Put(':id/publish')
  @RequirePermissions('survey_analysis', ['update'])
  @ApiOperation({
    summary: 'Publier une analyse',
    description: `Rend une analyse visible aux panélistes sur le feed public.
    
La date de publication (published_at) sera automatiquement définie à la première publication.`
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID de l\'analyse'
  })
  @ApiResponse({
    status: 200,
    description: 'Analyse publiée avec succès',
    type: AnalysisResponseDto
  })
  @ApiResponse({
    status: 404,
    description: 'Analyse non trouvée'
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async publish(
    @Param('id', ParseIntPipe) id: number
  ): Promise<AnalysisResponseDto> {
    return this.analysisService.update(id, { isPublished: true });
  }

  @Put(':id/unpublish')
  @RequirePermissions('survey_analysis', ['update'])
  @ApiOperation({
    summary: 'Dépublier une analyse',
    description: `Masque une analyse du feed public des panélistes.
    
L'analyse redevient un brouillon et n'est plus visible que par les admins/modérateurs.`
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID de l\'analyse'
  })
  @ApiResponse({
    status: 200,
    description: 'Analyse dépubliée avec succès',
    type: AnalysisResponseDto
  })
  @ApiResponse({
    status: 404,
    description: 'Analyse non trouvée'
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async unpublish(
    @Param('id', ParseIntPipe) id: number
  ): Promise<AnalysisResponseDto> {
    return this.analysisService.update(id, { isPublished: false });
  }

  // ================================================================
  // PUBLICATION EN MASSE
  // ================================================================

  @Put('bulk/publish')
  @RequirePermissions('survey_analysis', ['update'])
  @ApiOperation({
    summary: 'Publier plusieurs analyses',
    description: 'Publie plusieurs analyses en une seule requête'
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses publiées avec succès',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        published: { type: 'number', description: 'Nombre d\'analyses publiées' },
        failed: { type: 'number', description: 'Nombre d\'échecs' }
      }
    }
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async bulkPublish(
    @Body() body: { ids: number[] }
  ) {
    let published = 0;
    let failed = 0;

    for (const id of body.ids) {
      try {
        await this.analysisService.update(id, { isPublished: true });
        published++;
      } catch (error) {
        failed++;
      }
    }

    return {
      success: true,
      published,
      failed
    };
  }

  @Delete('bulk/delete')
  @RequirePermissions('survey_analysis', ['delete'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Supprimer plusieurs analyses',
    description: '⚠️ Supprime définitivement plusieurs analyses en une seule requête'
  })
  @ApiResponse({
    status: 200,
    description: 'Analyses supprimées',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        deleted: { type: 'number', description: 'Nombre d\'analyses supprimées' },
        failed: { type: 'number', description: 'Nombre d\'échecs' }
      }
    }
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async bulkDelete(
    @Body() body: { ids: number[] }
  ) {
    let deleted = 0;
    let failed = 0;

    for (const id of body.ids) {
      try {
        await this.analysisService.remove(id);
        deleted++;
      } catch (error) {
        failed++;
      }
    }

    return {
      success: true,
      deleted,
      failed
    };
  }

  // ================================================================
  // MISE À JOUR DES SCORES
  // ================================================================

  @Post('update-scores')
  @RequirePermissions('survey_analysis', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recalculer les scores',
    description: `Force le recalcul immédiat des scores de popularité et trending de toutes les analyses.
    
Note: Cette opération est normalement exécutée automatiquement toutes les heures par un CRON job.
Utilisez cet endpoint uniquement pour un recalcul manuel immédiat.`
  })
  @ApiResponse({
    status: 200,
    description: 'Scores mis à jour avec succès',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' }
      }
    }
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async updateScores() {
    await this.analysisService.updateScores();
    return {
      success: true,
      message: 'Scores de popularité et trending mis à jour avec succès'
    };
  }

  // ================================================================
  // PRÉVISUALISATION
  // ================================================================

  @Get(':id/preview')
  @RequirePermissions('survey_analysis', ['read'])
  @ApiOperation({
    summary: 'Prévisualiser une analyse',
    description: 'Récupère l\'analyse avec un rendu formaté pour prévisualisation avant publication'
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID de l\'analyse'
  })
  @ApiResponse({
    status: 200,
    description: 'Prévisualisation de l\'analyse',
    type: AnalysisResponseDto
  })
  @ApiResponse({
    status: 404,
    description: 'Analyse non trouvée'
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async preview(
    @Param('id', ParseIntPipe) id: number
  ): Promise<AnalysisResponseDto> {
    // Même comportement que findOne mais pourrait avoir un traitement spécifique
    return this.analysisService.findOne(id);
  }

  // ================================================================
  // STATISTIQUES AVANCÉES
  // ================================================================

  @Get('stats/engagement')
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({
    summary: 'Statistiques d\'engagement',
    description: 'Récupère des métriques détaillées sur l\'engagement des panélistes avec les analyses'
  })
  @ApiQuery({
    name: 'surveyId',
    required: false,
    type: Number,
    description: 'Filtrer par sondage'
  })
  @ApiQuery({
    name: 'days',
    required: false,
    type: Number,
    description: 'Période en jours (défaut: 30)',
    example: 30
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques d\'engagement',
    schema: {
      type: 'object',
      properties: {
        period: { type: 'string', description: 'Période analysée' },
        totalViews: { type: 'number' },
        totalLikes: { type: 'number' },
        totalComments: { type: 'number' },
        totalShares: { type: 'number' },
        avgLikeRate: { type: 'number', description: 'Taux de like moyen (%)' },
        avgCommentRate: { type: 'number', description: 'Taux de commentaire moyen (%)' },
        avgShareRate: { type: 'number', description: 'Taux de partage moyen (%)' },
        topAnalysesByEngagement: { type: 'array', items: { $ref: '#/components/schemas/AnalysisResponseDto' } }
      }
    }
  })
  @ApiResponse({
    status: 403,
    description: 'Permissions insuffisantes'
  })
  async getEngagementStats(
    @Query('surveyId', new ParseIntPipe({ optional: true })) surveyId?: number,
    @Query('days', new ParseIntPipe({ optional: true })) days: number = 30
  ) {
    // TODO: Implémenter la logique de calcul des métriques d'engagement
    return {
      period: `${days} derniers jours`,
      totalViews: 0,
      totalLikes: 0,
      totalComments: 0,
      totalShares: 0,
      avgLikeRate: 0,
      avgCommentRate: 0,
      avgShareRate: 0,
      topAnalysesByEngagement: []
    };
  }
}