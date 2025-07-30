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
  ValidationPipe, Put,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
  ApiBody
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
}
