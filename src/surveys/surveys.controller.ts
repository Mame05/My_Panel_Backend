// src/surveys/surveys.controller.ts
// Controller CORRIGÉ avec VOS guards existants (RBACGuard)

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
  UseInterceptors,        // ✅ AJOUT
  UploadedFile,          // ✅ AJOUT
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
  SurveyStatus  // ✅ Import depuis dto/index.ts
} from './dto';

// 🔐 GUARDS CORRECTS selon votre système actuel
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';  // ✅ Votre guard existant

// 🎯 DECORATORS CORRECTS selon votre système actuel
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

import { ParseBoolPipe } from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';  // ✅ AJOUT
import { ApiConsumes, ApiBody } from '@nestjs/swagger';      // ✅ AJOUT (si


@ApiTags('📋 Surveys Management')
@Controller('surveys')
@UseGuards(JwtAuthGuard)  // ✅ Guard JWT de base pour toutes les routes
@ApiBearerAuth()
export class SurveysController {
  constructor(private readonly surveysService: SurveysService) {}

  // ========================================================================================
  // 📋 GESTION DES SONDAGES (CRUD) - Avec VOS guards RBAC
  // ========================================================================================

  @Post()
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['create'])  // ✅ Selon votre système RBAC
  @ApiOperation({
    summary: 'Créer un nouveau sondage',
    description: 'Créer un sondage avec définition SurveyJS et critères de ciblage (Admin/Super Admin)'
  })
  @ApiResponse({
    status: 201,
    description: 'Sondage créé avec succès',
    schema: {
      example: {
        id: 1,
        title: "Satisfaction Produit 2024",
        description: "Évaluation de la satisfaction client",
        definition: { /* SurveyJS definition */ },
        status: "draft",
        xp_reward: 20,
        points_reward: 100,
        creator: {
          id: 1,
          firstname: "Admin",
          lastname: "User"
        }
      }
    }
  })
  @ApiResponse({ status: 400, description: 'Données invalides' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async create(
    @Body(ValidationPipe) createSurveyDto: CreateSurveyDto,
    @CurrentUser() user: any  // ✅ Votre décorateur CurrentUser
  ) {
    const userId = user.sub || user.userId || user.id;  // Compatible avec votre JWT
    return this.surveysService.create(createSurveyDto, userId);
  }

  @Get()
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['read'])  // ✅ Permission lecture
  @ApiOperation({
    summary: 'Récupérer tous les sondages',
    description: 'Liste paginée des sondages avec filtres optionnels (Admin/Moderator)'
  })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Numéro de page (défaut: 1)' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Nombre par page (défaut: 10)' })
  @ApiQuery({ name: 'status', required: false, enum: ['draft', 'active', 'paused', 'completed', 'archived'] })
  @ApiQuery({ name: 'category', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String, description: 'Recherche dans titre/description' })
  @ApiResponse({
    status: 200,
    description: 'Liste des sondages avec pagination',
    schema: {
      example: {
        data: [
          {
            id: 1,
            title: "Sondage Marketing",
            status: "active",
            creator: { firstname: "John", lastname: "Doe" },
            _count: { user_surveys: 45 }
          }
        ],
        pagination: {
          page: 1,
          limit: 10,
          total: 36,
          totalPages: 4
        }
      }
    }
  })
  async findAll(@Query() filterDto: SurveyFilterDto) {
    return this.surveysService.findAll(filterDto);
  }

  @Get('eligible')
  // ✅ PAS de RBACGuard - Accessible à tous les utilisateurs connectés (panélistes)
  @ApiOperation({
    summary: 'Sondages éligibles pour l\'utilisateur connecté',
    description: 'Retourne les sondages auxquels l\'utilisateur peut participer (Tous utilisateurs)'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des sondages éligibles',
    schema: {
      example: [
        {
          id: 1,
          title: "Étude Consommation",
          description: "Vos habitudes d'achat",
          xp_reward: 15,
          points_reward: 75,
          estimated_duration: 8
        }
      ]
    }
  })
  async getEligibleSurveys(@CurrentUser() user: any) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.getEligibleSurveys(userId);
  }

  @Get('user/stats')
  // ✅ PAS de RBACGuard - Statistiques personnelles accessibles à tous
  @ApiOperation({
    summary: 'Mes statistiques de participation',
    description: 'Statistiques personnelles de l\'utilisateur connecté'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques utilisateur',
    schema: {
      example: {
        totalStarted: 23,
        totalCompleted: 18,
        completionRate: 78.3,
        averageQualityScore: 0.85,
        totalPointsEarned: 1800,
        totalXpEarned: 360,
        statusBreakdown: {
          completed: 18,
          in_progress: 3,
          abandoned: 2
        }
      }
    }
  })
  async getMyStats(@CurrentUser() user: any) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.getUserResponseStats(userId);
  }


  @Get('statistics')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Statistiques générales des sondages',
    description: 'Vue d\'ensemble des statistiques de tous les sondages (Admin/Moderator)'
  })
  async getStatistics() {
    return this.surveysService.getGeneralStatistics();
  }



  @Get(':id')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['read'])  // ✅ Permission lecture
  @ApiOperation({
    summary: 'Récupérer un sondage par ID',
    description: 'Détails complets d\'un sondage (Admin/Moderator)'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiResponse({
    status: 200,
    description: 'Détails du sondage',
    schema: {
      example: {
        id: 1,
        title: "Sondage Marketing",
        description: "Description détaillée",
        definition: { /* SurveyJS definition */ },
        status: "active",
        max_participants: 1000,
        current_participants: 157,
        creator: {
          firstname: "Admin",
          lastname: "User"
        }
      }
    }
  })
  @ApiResponse({ status: 404, description: 'Sondage non trouvé' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.surveysService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['update'])  // ✅ Permission modification
  @ApiOperation({
    summary: 'Mettre à jour un sondage',
    description: 'Modification d\'un sondage existant (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Sondage mis à jour' })
  @ApiResponse({ status: 404, description: 'Sondage non trouvé' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) updateSurveyDto: UpdateSurveyDto
  ) {
    return this.surveysService.update(id, updateSurveyDto);
  }

  @Delete(':id')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['delete'])  // ✅ Permission suppression
  @ApiOperation({
    summary: 'Supprimer un sondage (soft delete)',
    description: 'Archivage d\'un sondage (Super Admin uniquement)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Sondage supprimé (archivé)' })
  @ApiResponse({ status: 404, description: 'Sondage non trouvé' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.surveysService.remove(id);
  }

  // ========================================================================================
  // 🎯 ÉLIGIBILITÉ ET CIBLAGE
  // ========================================================================================

  @Get(':id/eligibility')
  // ✅ PAS de RBACGuard - Vérification d'éligibilité accessible à tous
  @ApiOperation({
    summary: 'Vérifier l\'éligibilité pour un sondage',
    description: 'Vérifie si l\'utilisateur connecté peut participer au sondage'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiResponse({
    status: 200,
    description: 'Statut d\'éligibilité',
    schema: {
      example: {
        eligible: true,
        reason: null
      }
    }
  })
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

  @Post('estimate-audience')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Estimer l\'audience potentielle (sans ID de sondage)',
    description: 'Calcule le nombre d\'utilisateurs éligibles selon les critères de ciblage'
  })
  @ApiBody({ type: TargetingCriteriaDto })
  @ApiResponse({
    status: 200,
    description: 'Estimation de l\'audience',
    schema: {
      example: {
        estimated_participants: 1247,
        criteria_applied: {
          demographic_filters: {
            countries: [1, 2],
            age_min: 18,
            age_max: 65
          }
        }
      }
    }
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

  @Post(':id/estimate-audience')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['read'])  // ✅ Permission estimation audience
  @ApiOperation({
    summary: 'Estimer l\'audience potentielle',
    description: 'Calcule le nombre d\'utilisateurs éligibles selon les critères (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiBody({ type: TargetingCriteriaDto })
  @ApiResponse({
    status: 200,
    description: 'Estimation de l\'audience',
    schema: {
      example: {
        estimated_participants: 1247,
        criteria_applied: {
          demographic_filters: {
            countries: ["SN", "CI"],
            age_min: 18,
            age_max: 65
          }
        }
      }
    }
  })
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

  // ========================================================================================
  // 📝 GESTION DES RÉPONSES AUX SONDAGES (PANÉLISTES)
  // ========================================================================================

  @Post(':id/responses')
  // ✅ PAS de RBACGuard - Répondre aux sondages accessible à tous les utilisateurs
  @ApiOperation({
    summary: 'Démarrer ou continuer une réponse',
    description: 'Enregistre les réponses d\'un utilisateur à un sondage (Tous utilisateurs)'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiBody({ type: CreateSurveyResponseDto })
  @ApiResponse({
    status: 201,
    description: 'Réponse enregistrée',
    schema: {
      example: {
        id: 123,
        user_id: 45,
        survey_id: 1,
        status: "in_progress",
        completion_percent: 0.65,
        response_data: { /* réponses SurveyJS */ }
      }
    }
  })
  @ApiResponse({ status: 403, description: 'Non éligible pour ce sondage' })
  @ApiResponse({ status: 400, description: 'Sondage déjà complété' })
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

  @Put(':id/responses/complete')
  @HttpCode(HttpStatus.OK)
  // ✅ PAS de RBACGuard - Compléter les réponses accessible à tous
  @ApiOperation({
    summary: 'Terminer une réponse et recevoir les récompenses',
    description: 'Finalise la participation et attribue XP/points/badges (Tous utilisateurs)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiBody({ type: CreateSurveyResponseDto })
  @ApiResponse({
    status: 200,
    description: 'Réponse complétée avec récompenses',
    schema: {
      example: {
        id: 123,
        status: "completed",
        completion_percent: 1.0,
        quality_score: 0.85,
        rewards: {
          xp: 20,
          points: 100
        },
        duration_seconds: 487
      }
    }
  })
  async completeResponse(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) responseDto: CreateSurveyResponseDto,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.completeSurveyResponse(surveyId, userId, responseDto);
  }

  @Get(':id/responses/me')
  // ✅ PAS de RBACGuard - Consulter ses propres réponses accessible à tous
  @ApiOperation({
    summary: 'Récupérer ma réponse à un sondage',
    description: 'Obtient la réponse de l\'utilisateur connecté pour un sondage'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Réponse de l\'utilisateur',
    schema: {
      example: {
        id: 123,
        status: "completed",
        response_data: { /* réponses SurveyJS */ },
        completed_at: "2024-01-15T10:30:00Z"
      }
    }
  })
  @ApiResponse({ status: 404, description: 'Aucune réponse trouvée' })
  async getMyResponse(
    @Param('id', ParseIntPipe) surveyId: number,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.getUserResponse(surveyId, userId);
  }

  // ========================================================================================
  // 💬 INTERACTIONS SOCIALES (TOUS UTILISATEURS)
  // ========================================================================================

  @Post(':id/like')
  @HttpCode(HttpStatus.OK)
  // ✅ PAS de RBACGuard - Interactions sociales accessibles à tous
  @ApiOperation({
    summary: 'Liker/unliker un sondage',
    description: 'Toggle le like sur un sondage (Tous utilisateurs)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Statut du like mis à jour',
    schema: {
      example: {
        liked: true,
        totalLikes: 42
      }
    }
  })
  async toggleLike(
    @Param('id', ParseIntPipe) surveyId: number,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.likeSurvey(surveyId, userId);
  }

  @Post(':id/comments')
  // ✅ PAS de RBACGuard - Commenter accessible à tous
  @ApiOperation({
    summary: 'Ajouter un commentaire',
    description: 'Commenter un sondage (Tous utilisateurs)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiBody({ type: CommentDto })
  @ApiResponse({
    status: 201,
    description: 'Commentaire ajouté',
    schema: {
      example: {
        id: 78,
        content: "Excellent sondage !",
        user: {
          firstname: "Marie",
          lastname: "Dupont"
        },
        created_at: "2024-01-15T14:20:00Z"
      }
    }
  })
  async addComment(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) commentDto: CommentDto,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.addComment(surveyId, userId, commentDto.content);
  }

  @Get(':id/comments')
  // ✅ PAS de RBACGuard - Voir les commentaires accessible à tous
  @ApiOperation({
    summary: 'Récupérer les commentaires',
    description: 'Liste paginée des commentaires d\'un sondage (Tous utilisateurs)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Liste des commentaires',
    schema: {
      example: {
        comments: [
          {
            id: 78,
            content: "Très intéressant",
            user: { firstname: "Jean", lastname: "Martin" },
            created_at: "2024-01-15T14:20:00Z"
          }
        ],
        pagination: {
          page: 1,
          limit: 10,
          total: 15,
          totalPages: 2
        }
      }
    }
  })
  async getComments(
    @Param('id', ParseIntPipe) surveyId: number,
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10
  ) {
    return this.surveysService.getSurveyComments(surveyId, page, limit);
  }

  @Post(':id/share')
  @HttpCode(HttpStatus.OK)
  // ✅ PAS de RBACGuard - Partage accessible à tous
  @ApiOperation({
    summary: 'Partager un sondage',
    description: 'Génère un lien de partage avec tracking UTM (Tous utilisateurs)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiBody({ type: ShareDto })
  @ApiResponse({
    status: 200,
    description: 'Lien de partage généré',
    schema: {
      example: {
        shareUrl: "https://app.com/surveys/1?utm_source=facebook&utm_medium=social",
        shareCount: 23
      }
    }
  })
  async shareSurvey(
    @Param('id', ParseIntPipe) surveyId: number,
    @Body(ValidationPipe) shareDto: ShareDto,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.surveysService.shareSurvey(surveyId, userId, shareDto.platform);
  }

  // ========================================================================================
  // 📊 ANALYTICS ET EXPORTS (ADMIN/SUPER ADMIN UNIQUEMENT)
  // ========================================================================================

  @Get(':id/analytics')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('analytics', ['read'])  // ✅ Permission analytics
  @ApiOperation({
    summary: 'Analytics détaillées d\'un sondage',
    description: 'Statistiques complètes : démographie, completion, etc. (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Analytics complètes',
    schema: {
      example: {
        overview: {
          totalViews: 1247,
          totalStarted: 892,
          totalCompleted: 634,
          completionRate: 71.1,
          avgCompletionTime: 8.5
        },
        demographics: {
          gender: [
            { category: "F", count: 387, percentage: 61.0 },
            { category: "M", count: 247, percentage: 39.0 }
          ],
          ageGroups: [
            { category: "25-34", count: 245, percentage: 38.6 }
          ]
        }
      }
    }
  })
  async getAnalytics(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.getSurveyAnalytics(surveyId);
  }

  @Get(':id/export')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['read'])  // ✅ Permission export
  @ApiOperation({
    summary: 'Exporter les données du sondage',
    description: 'Export des réponses en JSON ou CSV (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiQuery({
    name: 'format',
    required: false,
    enum: ['json', 'csv'],
    description: 'Format d\'export (défaut: json)'
  })
  @ApiResponse({
    status: 200,
    description: 'Données exportées',
    schema: {
      example: {
        format: "csv",
        headers: ["user_id", "firstname", "gender", "response_data"],
        data: [
          [45, "Marie", "F", "{\"q1\":\"Satisfait\"}"]
        ]
      }
    }
  })
  async exportData(
    @Param('id', ParseIntPipe) surveyId: number,
    @Query('format') format: 'json' | 'csv' = 'json'
  ) {
    return this.surveysService.exportSurveyData(surveyId, format);
  }

  // ========================================================================================
  // 📊 PUBLICATION ET GESTION AVANCÉE (ADMIN/SUPER ADMIN)
  // ========================================================================================

  @Post(':id/publish')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['update'])  // ✅ Permission publication
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publier un sondage',
    description: 'Passer un sondage de draft à active (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Sondage publié avec succès' })
  @ApiResponse({ status: 400, description: 'Sondage déjà publié ou non publiable' })
  async publishSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.update(surveyId, {
      status: SurveyStatus.ACTIVE,  // ✅ Utiliser l'enum
      published_at: new Date()
    });
  }

  @Post(':id/pause')
  @UseGuards(RBACGuard)  // ✅ Votre guard RBAC
  @RequirePermissions('surveys', ['update'])  // ✅ Permission modification
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Suspendre un sondage',
    description: 'Passer un sondage actif en pause (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Sondage suspendu' })
  async pauseSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.update(surveyId, { status: SurveyStatus.PAUSED });  // ✅ Utiliser l'enum
  }

  @Post(':id/resume')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réactiver un sondage en pause',
    description: 'Repasser un sondage de "paused" à "active" (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Sondage réactivé',
    schema: {
      example: {
        id: 1,
        title: "Sondage Marketing",
        status: "active",
        updated_at: "2025-09-30T14:30:00Z"
      }
    }
  })
  @ApiResponse({ status: 400, description: 'Le sondage n\'est pas en pause' })
  async resumeSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    // Vérifier que le sondage est bien en pause
    const survey = await this.surveysService.findOne(surveyId);
    if (survey.status !== 'paused') {
      throw new BadRequestException('Le sondage doit être en pause pour être réactivé');
    }

    return this.surveysService.update(surveyId, {
      status: SurveyStatus.ACTIVE
    });
  }

  @Post(':id/deactivate')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Désactiver définitivement un sondage',
    description: 'Archiver un sondage actif ou en pause (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Sondage désactivé',
    schema: {
      example: {
        id: 1,
        title: "Sondage Marketing",
        status: "archived",
        updated_at: "2025-09-30T14:30:00Z"
      }
    }
  })
  async deactivateSurvey(@Param('id', ParseIntPipe) surveyId: number) {
    return this.surveysService.update(surveyId, {
      status: SurveyStatus.ARCHIVED
    });
  }

  @Patch(':id/toggle-status')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Toggle entre active et paused',
    description: 'Bascule automatiquement entre actif et en pause (Admin/Super Admin)'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Statut basculé',
    schema: {
      example: {
        id: 1,
        title: "Sondage Marketing",
        status: "paused",
        previous_status: "active",
        updated_at: "2025-09-30T14:30:00Z"
      }
    }
  })
  async toggleStatus(@Param('id', ParseIntPipe) surveyId: number) {
    const survey = await this.surveysService.findOne(surveyId);

    let newStatus: SurveyStatus;
    if (survey.status === 'active') {
      newStatus = SurveyStatus.PAUSED;
    } else if (survey.status === 'paused') {
      newStatus = SurveyStatus.ACTIVE;
    } else {
      throw new BadRequestException(
        `Impossible de basculer depuis le statut "${survey.status}". Seuls "active" et "paused" peuvent être basculés.`
      );
    }

    const updated = await this.surveysService.update(surveyId, { status: newStatus });

    return {
      ...updated,
      previous_status: survey.status
    };
  }


// AJOUT dans surveys.controller.ts
// Placez cet endpoint après getMyResponse (ligne ~340)

  @Get(':id/responses')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Récupérer toutes les réponses d\'un sondage',
    description: 'Liste paginée de toutes les réponses avec les données utilisateurs (Admin/Moderator)'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Page (défaut: 1)' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Limite par page (défaut: 10)' })
  @ApiQuery({ name: 'status', required: false, enum: ['completed', 'in_progress', 'abandoned'], description: 'Filtrer par statut' })
  @ApiQuery({ name: 'search', required: false, type: String, description: 'Rechercher dans nom, prénom, email' })
  @ApiQuery({ name: 'include_user', required: false, type: Boolean, description: 'Inclure les infos utilisateur (défaut: true)' })
  @ApiResponse({
    status: 200,
    description: 'Liste des réponses avec pagination',
    schema: {
      example: {
        data: [
          {
            id: 1,
            user_id: 42,
            survey_id: 1,
            status: "completed",
            response_data: {
              "q1": "Très satisfait",
              "q2": 5,
              "q3": ["option1", "option3"]
            },
            completion_percent: 1.0,
            started_at: "2024-01-15T09:00:00Z",
            completed_at: "2024-01-15T09:08:30Z",
            duration_seconds: 510,
            quality_score: 0.92,
            xp_awarded: 20,
            points_awarded: 100,
            user: {
              id: 42,
              firstname: "Marie",
              lastname: "Dupont",
              email: "marie.dupont@email.com",
              gender: "F",
              city: "Dakar",
              country: {
                name: "Sénégal",
                code: "SN"
              }
            }
          }
        ],
        pagination: {
          page: 1,
          limit: 10,
          total: 157,
          totalPages: 16
        },
        stats: {
          totalResponses: 157,
          avgQualityScore: 0.85,
          avgDurationMinutes: 8,
          avgCompletion: 0.92
        }
      }
    }
  })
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
      includeUser !== false // Par défaut true
    );
  }


  @Get(':surveyId/responses/:responseId')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Récupérer une réponse spécifique',
    description: 'Détails complets d\'une réponse individuelle (Admin/Moderator)'
  })
  @ApiParam({ name: 'surveyId', type: 'number', description: 'ID du sondage' })
  @ApiParam({ name: 'responseId', type: 'number', description: 'ID de la réponse' })
  @ApiResponse({
    status: 200,
    description: 'Détails de la réponse',
    schema: {
      example: {
        id: 123,
        user_id: 42,
        survey_id: 1,
        status: "completed",
        response_data: {
          "q1": "Très satisfait",
          "q2": 5,
          "q3": ["option1", "option3"],
          "q4": {
            "row1": "column2",
            "row2": "column1"
          }
        },
        completion_percent: 1.0,
        started_at: "2024-01-15T09:00:00Z",
        completed_at: "2024-01-15T09:08:30Z",
        duration_seconds: 510,
        quality_score: 0.92,
        xp_awarded: 20,
        points_awarded: 100,
        session_data: {
          started_at: "2024-01-15T09:00:00Z",
          device_info: {
            browser: "Chrome",
            os: "Windows 10"
          }
        },
        user: {
          id: 42,
          firstname: "Marie",
          lastname: "Dupont",
          email: "marie.dupont@email.com"
        }
      }
    }
  })
  async getSingleResponse(
    @Param('surveyId', ParseIntPipe) surveyId: number,
    @Param('responseId', ParseIntPipe) responseId: number
  ) {
    return this.surveysService.getSingleResponse(surveyId, responseId);
  }



  // ================================================================
// AJOUTER CET ENDPOINT DANS surveys.controller.ts
// Après l'endpoint getSurveyResponses (vers ligne 570)
// ================================================================

  @Get('responses/all')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Récupérer toutes les réponses de tous les sondages',
    description: 'Vue globale de toutes les réponses pour gestion centralisée (Admin)'
  })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Page (défaut: 1)' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Limite par page (défaut: 20)' })
  @ApiQuery({ name: 'survey_ids', required: false, type: String, description: 'IDs des sondages séparés par virgule' })
  @ApiQuery({ name: 'status', required: false, enum: ['completed', 'in_progress', 'abandoned'] })
  @ApiQuery({ name: 'quality_min', required: false, type: Number, description: 'Score qualité minimum' })
  @ApiQuery({ name: 'validation', required: false, enum: ['valid', 'invalid', 'pending'] })
  @ApiQuery({ name: 'device_type', required: false, type: String })
  @ApiQuery({ name: 'date_from', required: false, type: String, format: 'date-time' })
  @ApiQuery({ name: 'date_to', required: false, type: String, format: 'date-time' })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'sort', required: false, enum: ['started_at', 'quality_score', 'duration_seconds', 'points_awarded'] })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] })
  @ApiQuery({ name: 'include_user', required: false, type: Boolean })
  @ApiQuery({ name: 'include_survey', required: false, type: Boolean })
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

  @Patch(':surveyId/responses/:responseId/validate')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Valider ou invalider une réponse',
    description: 'Marquer une réponse comme valide ou invalide (Admin)'
  })
  @ApiParam({ name: 'surveyId', type: 'number' })
  @ApiParam({ name: 'responseId', type: 'number' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        is_valid: { type: 'boolean', description: 'true pour valider, false pour invalider' }
      },
      required: ['is_valid']
    }
  })
  async validateResponse(
    @Param('surveyId', ParseIntPipe) surveyId: number,
    @Param('responseId', ParseIntPipe) responseId: number,
    @Body('is_valid', ParseBoolPipe) isValid: boolean
  ) {
    return this.surveysService.validateSurveyResponse(surveyId, responseId, isValid);
  }




  /**
   * 📸 Upload image de couverture du survey (ADMIN)
   * POST /surveys/:id/cover-image
   */
  @Post(':id/cover-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image de couverture (JPG, PNG, WEBP, GIF - max 5MB)'
        },
      },
      required: ['file']
    },
  })
  @ApiOperation({
    summary: 'Upload image de couverture',
    description: 'Téléverser une image de couverture pour un sondage (Admin)'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiResponse({
    status: 200,
    description: 'Image uploadée avec succès',
    schema: {
      example: {
        message: 'Image de couverture uploadée avec succès',
        survey: {
          id: 1,
          title: 'Mon sondage',
          cover_image_url: 'https://res.cloudinary.com/...'
        },
        imageUrls: {
          thumbnail: 'https://res.cloudinary.com/.../c_thumb,w_200,h_150',
          medium: 'https://res.cloudinary.com/.../c_fill,w_600,h_400',
          large: 'https://res.cloudinary.com/...'
        }
      }
    }
  })
  @ApiResponse({ status: 400, description: 'Aucun fichier fourni' })
  @ApiResponse({ status: 404, description: 'Sondage non trouvé' })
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
   * 🗑️ Supprimer image de couverture du survey (ADMIN)
   * DELETE /surveys/:id/cover-image
   */
  @Delete(':id/cover-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @ApiOperation({
    summary: 'Supprimer image de couverture',
    description: 'Supprimer l\'image de couverture d\'un sondage (Admin)'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiResponse({
    status: 200,
    description: 'Image supprimée avec succès',
    schema: {
      example: {
        message: 'Image de couverture supprimée avec succès'
      }
    }
  })
  @ApiResponse({ status: 404, description: 'Sondage non trouvé ou aucune image' })
  async deleteCoverImage(@Param('id', ParseIntPipe) id: number) {
    return this.surveysService.deleteCoverImage(id);
  }

  /**
   * 📸 Upload image pour une question (ADMIN)
   * POST /surveys/:id/question-image
   * Body multipart: { file, questionName, type, choiceName? }
   */
  @Post(':id/question-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image pour question ou choix'
        },
        questionName: {
          type: 'string',
          description: 'Nom de la question (ex: q1, question_satisfaction)'
        },
        type: {
          type: 'string',
          enum: ['question', 'choice'],
          description: 'Type d\'image : pour la question ou pour un choix'
        },
        choiceName: {
          type: 'string',
          description: 'Nom du choix si type=choice (ex: choice1, produitA)'
        },
      },
      required: ['file', 'questionName', 'type']
    },
  })
  @ApiOperation({
    summary: 'Upload image pour question',
    description: 'Téléverser une image pour une question ou un choix de réponse (Admin)'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiResponse({
    status: 200,
    description: 'Image uploadée avec succès',
    schema: {
      example: {
        message: 'Image uploadée avec succès',
        imageUrl: 'https://res.cloudinary.com/...',
        imagePublicId: 'afrik-survey/surveys/questions/1/question-q1',
        imageMetadata: {
          width: 800,
          height: 600,
          format: 'jpg',
          size: 150000,
          uploadedAt: '2025-01-15T12:00:00Z'
        },
        imageUrls: {
          thumbnail: 'https://res.cloudinary.com/.../c_thumb,w_200,h_150',
          medium: 'https://res.cloudinary.com/.../c_fill,w_600,h_400',
          large: 'https://res.cloudinary.com/...'
        }
      }
    }
  })
  @ApiResponse({ status: 400, description: 'Fichier ou paramètres manquants' })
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
   * 🗑️ Supprimer image d'une question (ADMIN)
   * DELETE /surveys/:id/question-image
   * Body: { publicId }
   */
  @Delete(':id/question-image')
  @UseGuards(RBACGuard)
  @RequirePermissions('surveys', ['update'])
  @ApiOperation({
    summary: 'Supprimer image de question',
    description: 'Supprimer une image de question ou de choix (Admin)'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID du sondage' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        publicId: {
          type: 'string',
          description: 'Public ID Cloudinary de l\'image à supprimer'
        }
      },
      required: ['publicId']
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Image supprimée avec succès',
    schema: {
      example: {
        message: 'Image supprimée avec succès'
      }
    }
  })
  @ApiResponse({ status: 400, description: 'publicId manquant' })
  async deleteQuestionImage(
    @Param('id', ParseIntPipe) id: number,
    @Body('publicId') publicId: string,
  ) {
    if (!publicId) {
      throw new BadRequestException('publicId requis');
    }

    return this.surveysService.deleteQuestionImage(publicId);
  }




}
