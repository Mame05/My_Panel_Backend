// surveys.controller.ts
// ✅ VERSION CORRIGÉE AVEC LE BON ORDRE DES ROUTES

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Request,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe,
  Put,
  BadRequestException,
  UseInterceptors,
  UploadedFile,
  NotFoundException, Res,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { SurveysService } from './surveys.service';
import {
  CreateSurveyDto,
  UpdateSurveyDto,
  CreateSurveyResponseDto,
  SurveyFilterDto,
  TargetingCriteriaDto,
  CommentDto,
  ShareDto,
  SurveyStatus
} from './dto';

import { Response } from 'express';



import { CrossExportService } from './services/cross-export.service';
import { CrossExportDto } from './dto/cross-export.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ParseBoolPipe } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiBody } from '@nestjs/swagger';

import { PanelistMatrixExportService } from './services/panelist-matrix-export.service';
import { PanelistMatrixExportDto, ExportFormat } from './dto/panelist-matrix-export.dto';


@ApiTags('📋 Surveys Management')
@Controller('surveys')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SurveysController {

  constructor(private readonly surveysService: SurveysService,
              private readonly crossExportService: CrossExportService,
              private readonly panelistMatrixExportService: PanelistMatrixExportService  // ← AJOUTER
              ) {}

  // ════════════════════════════════════════════════════════════
  // 🎯 ROUTES FIXES - TOUJOURS EN PREMIER
  // ════════════════════════════════════════════════════════════


  /**
   * GET /surveys/export/panelist-matrix
   * Export matriciel : 1 ligne par panéliste, colonnes groupées par sondage
   */
  @Get('export/panelist-matrix')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['export'])
  @ApiOperation({
    summary: 'Export matriciel Panélistes x Sondages',
    description: `
      Génère un export Excel où :
      - Chaque LIGNE = un panéliste
      - Les COLONNES sont GROUPÉES par sondage
      - Sous chaque sondage, les colonnes sont les questions

      Idéal pour analyser les réponses de tous les panélistes
      sur plusieurs sondages simultanément.
    `
  })
  @ApiQuery({
    name: 'survey_ids',
    required: false,
    type: String,
    description: 'IDs des sondages séparés par virgule (ex: 1,2,3). Tous si non spécifié.'
  })
  @ApiQuery({
    name: 'format',
    required: false,
    enum: ['xlsx', 'csv', 'json'],
    description: 'Format d\'export (défaut: xlsx)'
  })
  @ApiQuery({
    name: 'completed_only',
    required: false,
    type: Boolean,
    description: 'Inclure uniquement les réponses complètes (défaut: true)'
  })
  @ApiQuery({
    name: 'include_demographics',
    required: false,
    type: Boolean,
    description: 'Inclure les infos démographiques (défaut: true)'
  })
  @ApiQuery({
    name: 'freeze_columns',
    required: false,
    type: Number,
    description: 'Nombre de colonnes à figer (0=aucune, 5=ID/Nom/Email, 15=toutes). Défaut: 5'
  })
  async exportPanelistMatrix(
    @Res() res: Response,  // ✅ CORRIGÉ: @Res() EN PREMIER
    @Query('survey_ids') surveyIdsStr?: string,
    @Query('format') format?: string,
    @Query('completed_only') completedOnlyStr?: string,
    @Query('include_demographics') includeDemographicsStr?: string,
    @Query('freeze_columns') freezeColumnsStr?: string
  ) {
    try {
      // Parser les paramètres
      const surveyIds = surveyIdsStr
        ? surveyIdsStr.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id))
        : undefined;

      const exportFormat = (format || 'xlsx') as 'xlsx' | 'csv' | 'json';
      const completedOnly = completedOnlyStr !== 'false';
      const includeDemographics = includeDemographicsStr !== 'false';
      const freezeColumns = freezeColumnsStr ? parseInt(freezeColumnsStr) : 5;

      const dto: PanelistMatrixExportDto = {
        survey_ids: surveyIds,
        format: exportFormat as ExportFormat,
        completed_only: completedOnly,
        include_demographics: includeDemographics,
        freeze_columns: Math.min(15, Math.max(0, freezeColumns))
      };

      const result = await this.panelistMatrixExportService.generatePanelistMatrix(dto);

      // Format JSON
      if (exportFormat === 'json') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
        return res.json({
          success: true,
          data: result.data,
          metadata: result.metadata
        });
      }

      // Format CSV
      if (exportFormat === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
        return res.send(result.buffer);
      }

      // Format Excel (défaut)
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('Content-Length', result.buffer!.length);

      return res.send(result.buffer);

    } catch (error) {
      console.error('❌ Erreur export matriciel:', error);
      throw new BadRequestException(
        error.message || 'Erreur lors de la génération de l\'export'
      );
    }
  }


  /**
   * POST /surveys/export/panelist-matrix
   * Version POST pour les requêtes complexes (body JSON)
   */
  @Post('export/panelist-matrix')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['export'])
  @ApiOperation({
    summary: 'Export matriciel Panélistes x Sondages (POST)',
    description: 'Version POST avec les options dans le body'
  })
  async exportPanelistMatrixPost(
    @Res() res: Response,  // ✅ CORRIGÉ: @Res() EN PREMIER
    @Body(ValidationPipe) dto: PanelistMatrixExportDto
  ) {
    try {
      const result = await this.panelistMatrixExportService.generatePanelistMatrix(dto);

      // Format JSON
      if (dto.format === ExportFormat.JSON) {
        res.setHeader('Content-Type', 'application/json');
        return res.json({
          success: true,
          data: result.data,
          metadata: result.metadata
        });
      }

      // Format CSV
      if (dto.format === ExportFormat.CSV) {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
        return res.send(result.buffer);
      }

      // Format Excel (défaut)
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('Content-Length', result.buffer!.length);

      return res.send(result.buffer);

    } catch (error) {
      console.error('❌ Erreur export matriciel:', error);
      throw new BadRequestException(
        error.message || 'Erreur lors de la génération de l\'export'
      );
    }
  }


  /**
   * GET /surveys/export/panelist-matrix/info
   * Prévisualisation des données disponibles avant export
   */
  @Get('export/panelist-matrix/info')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({
    summary: 'Informations sur l\'export matriciel disponible',
    description: 'Retourne les statistiques sur les données disponibles pour l\'export'
  })
  @ApiQuery({
    name: 'survey_ids',
    required: false,
    type: String,
    description: 'IDs des sondages séparés par virgule'
  })
  async getExportInfo(
    @Query('survey_ids') surveyIdsStr?: string
  ) {
    const surveyIds = surveyIdsStr
      ? surveyIdsStr.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id))
      : undefined;

    // Récupérer les infos
    const surveys = await this.surveysService['prisma'].survey.findMany({
      where: surveyIds ? { id: { in: surveyIds } } : {},
      select: {
        id: true,
        title: true,
        definition: true,
        _count: {
          select: { user_surveys: true }
        }
      }
    });

    // Compter les panélistes uniques
    const panelistCount = await this.surveysService['prisma'].userSurvey.groupBy({
      by: ['user_id'],
      where: {
        survey_id: surveyIds ? { in: surveyIds } : undefined,
        status: 'completed'
      }
    });

    // Extraire les questions
    let totalQuestions = 0;
    const surveyInfos = surveys.map(survey => {
      let questionCount = 0;

      if (survey.definition) {
        const definition = survey.definition as any;
        const pages = definition.pages || [];
        pages.forEach((page: any) => {
          const elements = page.elements || [];
          elements.forEach((element: any) => {
            if (element.type === 'panel') {
              questionCount += (element.elements || []).filter(
                (e: any) => !['html', 'image', 'expression'].includes(e.type)
              ).length;
            } else if (!['html', 'image', 'expression'].includes(element.type)) {
              questionCount++;
            }
          });
        });
      }

      totalQuestions += questionCount;

      return {
        id: survey.id,
        title: survey.title,
        response_count: survey._count.user_surveys,
        question_count: questionCount
      };
    });

    return {
      success: true,
      message: 'Informations sur l\'export disponible',
      data: {
        surveys: surveyInfos,
        summary: {
          total_surveys: surveys.length,
          total_questions: totalQuestions,
          total_panelists: panelistCount.length,
          total_responses: surveys.reduce((sum, s) => sum + s._count.user_surveys, 0),
          estimated_columns: totalQuestions + 15,
          estimated_rows: panelistCount.length + 2
        },
        available_formats: ['xlsx', 'csv', 'json']
      }
    };
  }


  /**
   * POST /surveys/cross-export/analyze
   * Analyser les sondages pour l'export croisé
   */
  @Post('cross-export/analyze')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({
    summary: 'Analyser les sondages pour export croisé',
    description: 'Détecte les questions communes et analyse les segments disponibles'
  })
  async analyzeCrossExport(
    @Body('survey_ids') surveyIds: number[]
  ) {
    if (!surveyIds || surveyIds.length < 2) {
      throw new BadRequestException('Au moins 2 sondages requis');
    }

    return this.crossExportService.analyzeCrossExport(surveyIds);
  }

  /**
   * POST /surveys/cross-export/preview
   * Prévisualiser l'export croisé
   */
  @Post('cross-export/preview')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({
    summary: 'Prévisualiser l\'export croisé',
    description: 'Génère un aperçu des données qui seront exportées'
  })
  async previewCrossExport(
    @Body(ValidationPipe) dto: CrossExportDto
  ) {
    return this.crossExportService.previewCrossExport(dto);
  }

  /**
   * POST /surveys/cross-export/generate
   * Générer l'export croisé
   */
  @Post('cross-export/generate')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['export'])
  @ApiOperation({
    summary: 'Générer l\'export croisé',
    description: 'Génère le fichier d\'export selon la configuration'
  })
  async generateCrossExport(
    @Body(ValidationPipe) dto: CrossExportDto
  ) {
    const result = await this.crossExportService.generateCrossExport(dto);

    // Si fichier généré, retourner l'URL de téléchargement
    if (result.file_url) {
      return {
        success: true,
        message: 'Export généré avec succès',
        download_url: result.file_url,
        file_name: result.file_name,
        file_size: result.file_size,
        metadata: result.metadata
      };
    }

    // Si données JSON, les retourner directement
    return {
      success: true,
      data: result.data,
      metadata: result.metadata
    };
  }


  /**
   * ✅ ORDRE 1 : /surveys/enriched (ROUTE FIXE)
   */
  @Get('enriched')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Liste enrichie des sondages avec métriques calculées',
    description: 'Retourne tous les sondages avec participants éligibles estimés, budget réaliste, performance'
  })
  async getAllSurveysEnriched(
    @Query() filterDto: SurveyFilterDto
  ): Promise<any> {
    try {
      console.log('📊 GET /api/surveys/enriched');
      console.log('📥 Filtres:', filterDto);

      const result = await this.surveysService.getAllSurveysEnriched(filterDto);

      console.log('✅ Retour:', {
        surveys: result.data.length,
        total: result.pagination.total,
        summary: result.summary
      });

      return {
        success: true,
        message: 'Sondages enrichis récupérés avec succès',
        ...result
      };

    } catch (error) {
      console.error('❌ Erreur getAllSurveysEnriched:', error);
      throw new BadRequestException(
        'Erreur lors de la récupération des sondages enrichis'
      );
    }
  }

  /**
   * ✅ ORDRE 2 : /surveys/eligible (ROUTE FIXE)
   */
  @Get('eligible')
  @ApiOperation({
    summary: 'Sondages éligibles pour l\'utilisateur connecté',
    description: 'Retourne les sondages auxquels l\'utilisateur peut participer'
  })
  async getEligibleSurveys(@CurrentUser() user: any) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.getEligibleSurveys(userId);
  }

  /**
   * ✅ ORDRE 3 : /surveys/user/stats (ROUTE FIXE)
   */
  @Get('user/stats')
  @ApiOperation({
    summary: 'Mes statistiques de participation',
    description: 'Statistiques personnelles de l\'utilisateur connecté'
  })
  async getMyStats(@CurrentUser() user: any) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.getUserResponseStats(userId);
  }

  /**
   * ✅ ORDRE 4 : /surveys/statistics (ROUTE FIXE)
   */
  @Get('statistics')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Statistiques générales des sondages',
    description: 'Vue d\'ensemble des statistiques de tous les sondages'
  })
  async getStatistics() {
    return this.surveysService.getGeneralStatistics();
  }

  /**
   * ✅ ORDRE 5 : /surveys/dashboard/enriched-stats (ROUTE FIXE)
   */
  @Get('dashboard/enriched-stats')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Statistiques enrichies du dashboard',
    description: 'Statistiques globales enrichies pour le dashboard'
  })
  async getEnrichedDashboardStats(): Promise<any> {
    try {
      console.log('📊 GET /api/surveys/dashboard/enriched-stats');

      const result = await this.surveysService.getAllSurveysEnriched({
        status: SurveyStatus.ACTIVE,
        page: 1,
        limit: 1000
      });

      const surveys = result.data;

      const stats = {
        total_active_surveys: surveys.length,
        total_participants: surveys.reduce((sum, s) => sum + s.current_participants, 0),
        total_eligible_users: surveys.reduce((sum, s) => sum + s.estimated_eligible_count, 0),
        total_budget_spent: surveys.reduce((sum, s) => sum + s.budget_spent, 0),
        total_budget_realistic: surveys.reduce((sum, s) => sum + s.budget_realistic_max, 0),
        total_budget_technical: surveys.reduce((sum, s) => sum + s.budget_technical_max, 0),
        avg_budget_efficiency: surveys.length > 0
          ? surveys.reduce((sum, s) => sum + s.budget_efficiency, 0) / surveys.length
          : 0,
        avg_participation_rate: surveys.length > 0
          ? surveys.reduce((sum, s) => sum + s.participation_rate, 0) / surveys.length
          : 0,
        avg_health_score: surveys.length > 0
          ? surveys.reduce((sum, s) => sum + (s.health_score || 0), 0) / surveys.length
          : 0,
        surveys_needing_boost: surveys.filter(s => s.needs_boost).length,
        surveys_on_track: surveys.filter(s => s.is_on_track).length,
        surveys_critical: surveys.filter(s => s.performance_status === 'critical').length,
        surveys_excellent: surveys.filter(s => s.performance_status === 'excellent').length,
        top_performers: surveys
          .sort((a, b) => (b.health_score || 0) - (a.health_score || 0))
          .slice(0, 5)
          .map(s => ({
            id: s.id,
            title: s.title,
            health_score: s.health_score,
            participation_rate: s.participation_rate
          })),
        need_attention: surveys
          .filter(s => s.needs_boost || s.performance_status === 'critical')
          .slice(0, 5)
          .map(s => ({
            id: s.id,
            title: s.title,
            participation_rate: s.participation_rate,
            needs_boost: s.needs_boost
          }))
      };

      console.log('✅ Stats enrichies:', {
        total_active: stats.total_active_surveys,
        needing_boost: stats.surveys_needing_boost,
        budget_spent: stats.total_budget_spent,
        budget_realistic: stats.total_budget_realistic
      });

      return {
        success: true,
        message: 'Statistiques enrichies récupérées avec succès',
        data: stats
      };

    } catch (error) {
      console.error('❌ Erreur getEnrichedDashboardStats:', error);
      throw new BadRequestException(
        'Erreur lors de la récupération des statistiques enrichies'
      );
    }
  }

  /**
   * ✅ ORDRE 6 : /surveys/analyze-targeting (ROUTE FIXE)
   */
  @Post('analyze-targeting')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Analyser les critères de ciblage',
    description: 'Analyse les critères de ciblage et retourne des métriques détaillées'
  })
  async analyzeTargeting(
    @Body() body: { target_criteria: any }
  ): Promise<any> {
    try {
      console.log('🔍 POST /api/surveys/analyze-targeting');

      const estimatedCount = await this.surveysService.estimateTargetAudience(
        body.target_criteria
      );

      const totalActiveUsers = await this.surveysService['prisma'].user.count({
        where: { status: 'active' }
      });

      const percentageOfBase = totalActiveUsers > 0
        ? (estimatedCount / totalActiveUsers) * 100
        : 0;

      const recommendations: string[] = [];

      if (estimatedCount < 100) {
        recommendations.push('⚠️ Ciblage très restrictif (< 100 users).');
      } else if (estimatedCount < 500) {
        recommendations.push('💡 Ciblage restrictif.');
      } else if (estimatedCount > 10000) {
        recommendations.push('🎯 Large audience.');
      } else {
        recommendations.push('✅ Ciblage équilibré.');
      }

      const result = {
        estimated_eligible_count: estimatedCount,
        total_active_users: totalActiveUsers,
        percentage_of_base: Math.round(percentageOfBase * 10) / 10,
        targeting_applied: Object.keys(body.target_criteria || {}).length > 0,
        recommendations
      };

      return {
        success: true,
        message: 'Analyse du ciblage effectuée',
        data: result
      };

    } catch (error) {
      console.error('❌ Erreur analyzeTargeting:', error);
      throw new BadRequestException(
        'Erreur lors de l\'analyse du ciblage'
      );
    }
  }

  /**
   * ✅ ORDRE 7 : /surveys/estimate-audience (ROUTE FIXE)
   */
  @Post('estimate-audience')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Estimer l\'audience potentielle',
    description: 'Calcule le nombre d\'utilisateurs éligibles'
  })
  async estimateAudienceWithoutId(
    @Body(ValidationPipe) targetingDto: TargetingCriteriaDto
  ) {
    const estimatedParticipants = await this.surveysService.estimateTargetAudience(targetingDto);
    return {
      estimated_participants: estimatedParticipants,
      criteria_applied: targetingDto
    };
  }

  /**
   * ✅ ORDRE 8 : /surveys/responses/all (ROUTE FIXE)
   */
  @Get('responses/all')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Toutes les réponses de tous les sondages',
    description: 'Vue globale de toutes les réponses'
  })
  async getAllResponses(
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20,
    @Query('survey_ids') surveyIds?: string,
    @Query('status') status?: 'completed' | 'in_progress' | 'abandoned',
    @Query('quality_min', new ParseIntPipe({ optional: true })) qualityMin?: number,
    @Query('validation') validation?: 'valid' | 'invalid' | 'pending',
    @Query('device_type') deviceType?: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
    @Query('search') search?: string,
    @Query('sort') sort: string = 'started_at',
    @Query('order') order: 'asc' | 'desc' = 'desc',
    @Query('include_user', new ParseBoolPipe({ optional: true })) includeUser: boolean = true,
    @Query('include_survey', new ParseBoolPipe({ optional: true })) includeSurvey: boolean = true
  ) {
    return this.surveysService.getAllResponses({
      page,
      limit,
      surveyIds: surveyIds ? surveyIds.split(',').map(id => parseInt(id.trim())) : undefined,
      status,
      qualityMin,
      validation,
      deviceType,
      dateFrom,
      dateTo,
      search,
      sort,
      order,
      includeUser,
      includeSurvey
    });
  }

  // ════════════════════════════════════════════════════════════
  // 📋 ROUTES CRUD DE BASE
  // ════════════════════════════════════════════════════════════

  /**
   * POST /surveys - Créer un sondage
   */
  @Post()
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['create'])
  @ApiOperation({ summary: 'Créer un nouveau sondage' })
  async create(
    @Body(ValidationPipe) createSurveyDto: CreateSurveyDto,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.create(createSurveyDto, userId);
  }

  /**
   * GET /surveys - Liste des sondages
   */
  @Get()
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({ summary: 'Récupérer tous les sondages' })
  async findAll(@Query() filterDto: SurveyFilterDto) {
    return this.surveysService.findAll(filterDto);
  }

  // ════════════════════════════════════════════════════════════
  // 🔢 ROUTES AVEC PARAMÈTRE :id - TOUJOURS À LA FIN
  // ════════════════════════════════════════════════════════════

  /**
   * ⚠️ IMPORTANT : Cette route DOIT être APRÈS toutes les routes fixes
   * GET /surveys/:id
   */
  @Get(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({ summary: 'Récupérer un sondage par ID' })
  @ApiParam({ name: 'id', type: 'number' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.surveysService.findOne(id);
  }

  /**
   * GET /surveys/:id/enriched
   */
  @Get(':id/enriched')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Récupérer un sondage enrichi par ID' })
  async getSurveyEnriched(
    @Param('id', ParseIntPipe) id: number
  ): Promise<any> {
    try {
      console.log(`📊 GET /api/surveys/${id}/enriched`);

      const survey = await this.surveysService.findOne(id);
      const enriched = await this.surveysService.enrichSurveyData(survey);

      return {
        success: true,
        message: 'Sondage enrichi récupéré avec succès',
        data: enriched
      };

    } catch (error) {
      console.error(`❌ Erreur getSurveyEnriched #${id}:`, error);

      if (error instanceof NotFoundException) {
        throw error;
      }

      throw new BadRequestException(
        'Erreur lors de la récupération du sondage enrichi'
      );
    }
  }

  /**
   * PATCH /surveys/:id
   */
  @Patch(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @ApiOperation({ summary: 'Mettre à jour un sondage' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) updateSurveyDto: UpdateSurveyDto
  ) {
    return this.surveysService.update(id, updateSurveyDto);
  }

  /**
   * DELETE /surveys/:id
   */
  @Delete(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['delete'])
  @ApiOperation({ summary: 'Supprimer un sondage' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.surveysService.remove(id);
  }

  /**
   * GET /surveys/:id/eligibility
   */
  @Get(':id/eligibility')
  @ApiOperation({ summary: 'Vérifier l\'éligibilité' })
  async checkEligibility(
    @Param('id', ParseIntPipe) surveyId: number,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    const eligible = await this.surveysService.checkUserEligibility(surveyId, userId);
    return {
      eligible,
      reason: eligible ? null : 'Critères de ciblage non respectés'
    };
  }

  /**
   * POST /surveys/:id/estimate-audience
   */
  @Post(':id/estimate-audience')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({ summary: 'Estimer l\'audience' })
  async estimateAudience(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) targetingDto: TargetingCriteriaDto
  ) {
    const estimatedParticipants = await this.surveysService.estimateTargetAudience(targetingDto);
    return {
      estimated_participants: estimatedParticipants,
      criteria_applied: targetingDto
    };
  }

  /**
   * POST /surveys/:id/responses
   */
  @Post(':id/responses')
  @ApiOperation({ summary: 'Démarrer/continuer une réponse' })
  async startResponse(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) responseDto: CreateSurveyResponseDto,
    @CurrentUser() user: any,
    @Request() req: any
  ) {
    const userId = user.sub || user.userId || user.id;
    const ipAddress = req.ip || req.connection?.remoteAddress || req.headers['x-forwarded-for'];
    const userAgent = req.get('User-Agent');

    return this.surveysService.startSurveyResponse(
      surveyId,
      userId,
      responseDto,
      ipAddress,
      userAgent
    );
  }

  /**
   * PUT /surveys/:id/responses/complete
   */
  @Put(':id/responses/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Terminer une réponse' })
  async completeResponse(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) responseDto: CreateSurveyResponseDto,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.completeSurveyResponse(surveyId, userId, responseDto);
  }

  /**
   * GET /surveys/:id/responses/me
   */
  @Get(':id/responses/me')
  @ApiOperation({ summary: 'Récupérer ma réponse' })
  async getMyResponse(
    @Param('id', ParseIntPipe) surveyId: number,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.getUserResponse(surveyId, userId);
  }

  /**
   * POST /surveys/:id/like
   */
  @Post(':id/like')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Liker/unliker un sondage' })
  async toggleLike(
    @Param('id', ParseIntPipe) surveyId: number,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.likeSurvey(surveyId, userId);
  }

  /**
   * POST /surveys/:id/comments
   */
  @Post(':id/comments')
  @ApiOperation({ summary: 'Ajouter un commentaire' })
  async addComment(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) commentDto: CommentDto,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.addComment(surveyId, userId, commentDto.content);
  }

  /**
   * GET /surveys/:id/comments
   */
  @Get(':id/comments')
  @ApiOperation({ summary: 'Récupérer les commentaires' })
  async getComments(
    @Param('id', ParseIntPipe) surveyId: number,
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10
  ) {
    return this.surveysService.getSurveyComments(surveyId, page, limit);
  }

  /**
   * POST /surveys/:id/share
   */
  @Post(':id/share')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Partager un sondage' })
  async shareSurvey(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) shareDto: ShareDto,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.shareSurvey(surveyId, userId, shareDto.platform);
  }

  /**
   * GET /surveys/:id/analytics
   */
  @Get(':id/analytics')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({ summary: 'Analytics détaillées' })
  async getAnalytics(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.getSurveyAnalytics(surveyId);
  }

  /**
   * GET /surveys/:id/export
   */
  @Get(':id/export')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({ summary: 'Exporter les données' })
  async exportData(
    @Param('id', ParseIntPipe) surveyId: number,
    @Query('format') format: 'json' | 'csv' = 'json'
  ) {
    return this.surveysService.exportSurveyData(surveyId, format);
  }

  /**
   * POST /surveys/:id/publish
   */
  @Post(':id/publish')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publier un sondage' })
  async publishSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.update(surveyId, {
      status: SurveyStatus.ACTIVE,
      published_at: new Date()
    });
  }

  /**
   * POST /surveys/:id/pause
   */
  @Post(':id/pause')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspendre un sondage' })
  async pauseSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.update(surveyId, { status: SurveyStatus.PAUSED });
  }

  /**
   * POST /surveys/:id/resume
   */
  @Post(':id/resume')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Réactiver un sondage' })
  async resumeSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    const survey = await this.surveysService.findOne(surveyId);
    if (survey.status !== 'paused') {
      throw new BadRequestException('Le sondage doit être en pause');
    }
    return this.surveysService.update(surveyId, { status: SurveyStatus.ACTIVE });
  }

  /**
   * POST /surveys/:id/deactivate
   */
  @Post(':id/deactivate')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archiver un sondage' })
  async deactivateSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.update(surveyId, { status: SurveyStatus.ARCHIVED });
  }

  /**
   * PATCH /surveys/:id/toggle-status
   */
  @Patch(':id/toggle-status')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle entre active et paused' })
  async toggleStatus(@Param('id', ParseIntPipe) surveyId: number) {
    const survey = await this.surveysService.findOne(surveyId);

    let newStatus: SurveyStatus;
    if (survey.status === 'active') {
      newStatus = SurveyStatus.PAUSED;
    } else if (survey.status === 'paused') {
      newStatus = SurveyStatus.ACTIVE;
    } else {
      throw new BadRequestException(
        `Impossible de basculer depuis "${survey.status}"`
      );
    }

    const updated = await this.surveysService.update(surveyId, { status: newStatus });

    return {
      ...updated,
      previous_status: survey.status
    };
  }

  /**
   * GET /surveys/:id/responses
   */
  @Get(':id/responses')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({ summary: 'Toutes les réponses d\'un sondage' })
  async getSurveyResponses(
    @Param('id', ParseIntPipe) surveyId: number,
    @Query('page', new ParseIntPipe({ optional: true })) page?: number,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('status') status?: 'completed' | 'in_progress' | 'abandoned',
    @Query('search') search?: string,
    @Query('include_user', new ParseBoolPipe({ optional: true })) includeUser?: boolean
  ) {
    return this.surveysService.getSurveyResponses(
      surveyId,
      page || 1,
      limit || 10,
      status,
      search,
      includeUser !== false
    );
  }

  /**
   * GET /surveys/:surveyId/responses/:responseId
   */
  @Get(':surveyId/responses/:responseId')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({ summary: 'Une réponse spécifique' })
  async getSingleResponse(
    @Param('surveyId', ParseIntPipe) surveyId: number,
    @Param('responseId', ParseIntPipe) responseId: number
  ) {
    return this.surveysService.getSingleResponse(surveyId, responseId);
  }

  /**
   * PATCH /surveys/:surveyId/responses/:responseId/validate
   */
  @Patch(':surveyId/responses/:responseId/validate')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Valider/invalider une réponse' })
  async validateResponse(
    @Param('surveyId', ParseIntPipe) surveyId: number,
    @Param('responseId', ParseIntPipe) responseId: number,
    @Body('is_valid', ParseBoolPipe) isValid: boolean
  ) {
    return this.surveysService.validateSurveyResponse(surveyId, responseId, isValid);
  }

  /**
   * POST /surveys/:id/cover-image
   */
  @Post(':id/cover-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload image de couverture' })
  async uploadCoverImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }
    return this.surveysService.uploadCoverImage(id, file);
  }

  /**
   * DELETE /surveys/:id/cover-image
   */
  @Delete(':id/cover-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @ApiOperation({ summary: 'Supprimer image de couverture' })
  async deleteCoverImage(@Param('id', ParseIntPipe) id: number) {
    return this.surveysService.deleteCoverImage(id);
  }

  /**
   * POST /surveys/:id/question-image
   */
  @Post(':id/question-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload image pour question' })
  async uploadQuestionImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
    @Body('questionName') questionName: string,
    @Body('type') type: 'question' | 'choice',
    @Body('choiceName') choiceName?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }
    if (!questionName) {
      throw new BadRequestException('questionName requis');
    }
    if (!type || !['question', 'choice'].includes(type)) {
      throw new BadRequestException('type doit être "question" ou "choice"');
    }

    return this.surveysService.uploadQuestionImage(
      id,
      file,
      questionName,
      type,
      choiceName,
    );
  }

  /**
   * DELETE /surveys/:id/question-image
   */
  @Delete(':id/question-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @ApiOperation({ summary: 'Supprimer image de question' })
  async deleteQuestionImage(
    @Param('id', ParseIntPipe) id: number,
    @Body('publicId') publicId: string,
  ) {
    if (!publicId) {
      throw new BadRequestException('publicId requis');
    }
    return this.surveysService.deleteQuestionImage(publicId);
  }





  /**
   * GET /surveys/:id/export-responses
   * Export Excel professionnel des réponses complètes
   */
  @Get(':id/export-responses')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Exporter les réponses en Excel',
    description: 'Export professionnel des réponses complètes uniquement avec labels des questions'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiQuery({
    name: 'format',
    enum: ['xlsx', 'csv', 'json'],
    required: false,
    description: 'Format d\'export (défaut: xlsx)'
  })
  async exportResponses(
    @Param('id', ParseIntPipe) surveyId: number,
    @Query('format') format: 'xlsx' | 'csv' | 'json' = 'xlsx',
    @Res() res: Response
  ) {
    try {
      // Récupérer le sondage pour le nom du fichier
      const survey = await this.surveysService.findOne(surveyId);

      // Générer le nom de fichier
      const sanitizedTitle = survey.title
        .replace(/[^a-zA-Z0-9àâäéèêëïîôùûüç\s-]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 50);

      const timestamp = new Date().toISOString().split('T')[0];
      const filename = `${sanitizedTitle}_reponses_${timestamp}`;

      if (format === 'xlsx') {
        // Export Excel
        const buffer = await this.surveysService.exportSurveyResponsesExcel(surveyId);

        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${filename}.xlsx"`
        );
        res.setHeader('Content-Length', buffer.length);

        return res.send(buffer);

      } else if (format === 'csv') {
        // Export CSV
        const data = await this.surveysService.exportSurveyData(surveyId, 'csv');

        const csvContent = [
          data.headers.join(','),
          ...data.data.map((row: any[]) =>
            row.map(cell => {
              const cellStr = String(cell ?? '');
              if (cellStr.includes(',') || cellStr.includes('"') || cellStr.includes('\n')) {
                return `"${cellStr.replace(/"/g, '""')}"`;
              }
              return cellStr;
            }).join(',')
          )
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);

        return res.send('\ufeff' + csvContent);

      } else {
        // Export JSON
        const data = await this.surveysService.exportSurveyData(surveyId, 'json');

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`);

        return res.json(data);
      }

    } catch (error) {
      console.error('❌ Erreur export:', error);
      throw new BadRequestException('Erreur lors de l\'export des données');
    }
  }




}
