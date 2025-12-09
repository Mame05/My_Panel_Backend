// src/activity/activity.controller.ts
// ================================================================
// VERSION CORRIGÉE - Correspond au schéma Prisma exact
// ================================================================

import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
} from '@nestjs/swagger';

import { ActivityService } from './activity.service';
import {
  CreateActivityDto,
  UpdateActivityDto,
  ActivityQueryDto,
  ParticipateActivityDto,
  ActivityType,
} from './dto';

// Guards
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';

// Decorators
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../tenant/decorators/tenant.decorators';

@ApiTags('🎮 Activities (Quiz, Vote, Debate)')
@Controller('activities')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  // ════════════════════════════════════════════════════════════
  // 🎯 ROUTES FIXES - TOUJOURS EN PREMIER
  // ════════════════════════════════════════════════════════════

  /**
   * GET /activities/featured
   * Activités populaires/mises en avant
   */
  @Get('featured')
  @ApiOperation({
    summary: 'Activités populaires',
    description: 'Retourne les activités les plus vues et actives'
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getFeatured(
    @TenantId() tenantId: number,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    const activities = await this.activityService.getFeatured(tenantId, limit || 5);
    return {
      success: true,
      data: activities,
    };
  }

  /**
   * GET /activities/types
   * Stats par type d'activité
   */
  @Get('types')
  @ApiOperation({
    summary: 'Stats par type',
    description: 'Retourne le nombre d\'activités par type (quiz/vote/debate)'
  })
  async getTypeStats(@TenantId() tenantId: number) {
    const stats = await this.activityService.getTypeStats(tenantId);
    return {
      success: true,
      data: stats,
    };
  }

  /**
   * GET /activities/quizzes
   * Liste des quiz uniquement
   */
  @Get('quizzes')
  @ApiOperation({ summary: 'Liste des quiz' })
  async getQuizzes(
    @TenantId() tenantId: number,
    @Query(new ValidationPipe({ transform: true })) query: ActivityQueryDto,
  ) {
    const result = await this.activityService.findAll(tenantId, {
      ...query,
      type: ActivityType.QUIZ,
    });
    return {
      success: true,
      ...result,
    };
  }

  /**
   * GET /activities/votes
   * Liste des votes uniquement
   */
  @Get('votes')
  @ApiOperation({ summary: 'Liste des votes' })
  async getVotes(
    @TenantId() tenantId: number,
    @Query(new ValidationPipe({ transform: true })) query: ActivityQueryDto,
  ) {
    const result = await this.activityService.findAll(tenantId, {
      ...query,
      type: ActivityType.VOTE,
    });
    return {
      success: true,
      ...result,
    };
  }

  /**
   * GET /activities/debates
   * Liste des débats uniquement
   */
  @Get('debates')
  @ApiOperation({ summary: 'Liste des débats' })
  async getDebates(
    @TenantId() tenantId: number,
    @Query(new ValidationPipe({ transform: true })) query: ActivityQueryDto,
  ) {
    const result = await this.activityService.findAll(tenantId, {
      ...query,
      type: ActivityType.DEBATE,
    });
    return {
      success: true,
      ...result,
    };
  }

  // ════════════════════════════════════════════════════════════
  // 👑 ROUTES ADMIN - Avant les routes dynamiques
  // ════════════════════════════════════════════════════════════

  /**
   * GET /activities/admin/all
   * Liste admin (inclut drafts, paused, etc.)
   */
  @Get('admin/all')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['read'])
  @ApiOperation({
    summary: '[Admin] Liste toutes les activités',
    description: 'Inclut les brouillons et activités en pause'
  })
  async adminFindAll(
    @TenantId() tenantId: number,
    @Query(new ValidationPipe({ transform: true })) query: ActivityQueryDto,
  ) {
    const result = await this.activityService.findAll(tenantId, query, true);
    return {
      success: true,
      ...result,
    };
  }

  /**
   * GET /activities/admin/:id
   * Détail admin d'une activité
   */
  @Get('admin/:id')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['read'])
  @ApiOperation({ summary: '[Admin] Détail d\'une activité' })
  @ApiParam({ name: 'id', type: Number })
  async adminFindById(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const activity = await this.activityService.findById(tenantId, id, true);
    return {
      success: true,
      data: activity,
    };
  }

  /**
   * GET /activities/admin/:id/stats
   * Statistiques détaillées d'une activité
   */
  @Get('admin/:id/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['read'])
  @ApiOperation({ summary: '[Admin] Statistiques d\'une activité' })
  @ApiParam({ name: 'id', type: Number })
  async getActivityStats(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const stats = await this.activityService.getActivityStats(tenantId, id);
    return {
      success: true,
      data: stats,
    };
  }

  // ════════════════════════════════════════════════════════════
  // 📝 CRUD PRINCIPAL
  // ════════════════════════════════════════════════════════════

  /**
   * GET /activities
   * Liste des activités (panéliste)
   */
  @Get()
  @ApiOperation({
    summary: 'Liste des activités',
    description: 'Retourne uniquement les activités actives et non expirées'
  })
  async findAll(
    @TenantId() tenantId: number,
    @Query(new ValidationPipe({ transform: true })) query: ActivityQueryDto,
  ) {
    const result = await this.activityService.findAll(tenantId, query);
    return {
      success: true,
      ...result,
    };
  }

  /**
   * POST /activities
   * Créer une activité
   */
  @Post()
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['create'])
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Créer une activité' })
  @ApiResponse({ status: 201, description: 'Activité créée' })
  async create(
    @TenantId() tenantId: number,
    @CurrentUser('id') userId: number,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateActivityDto,
  ) {
    const activity = await this.activityService.create(tenantId, userId, dto);
    return {
      success: true,
      data: activity,
      message: 'Activité créée avec succès',
    };
  }

  /**
   * GET /activities/:id
   * Détail d'une activité (panéliste)
   */
  @Get(':id')
  @ApiOperation({ summary: 'Détail d\'une activité' })
  @ApiParam({ name: 'id', type: Number })
  async findById(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const activity = await this.activityService.findById(tenantId, id);
    return {
      success: true,
      data: activity,
    };
  }

  /**
   * PATCH /activities/:id
   * Modifier une activité
   */
  @Patch(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['update'])
  @ApiOperation({ summary: 'Modifier une activité' })
  @ApiParam({ name: 'id', type: Number })
  async update(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateActivityDto,
  ) {
    const activity = await this.activityService.update(tenantId, id, dto);
    return {
      success: true,
      data: activity,
      message: 'Activité modifiée avec succès',
    };
  }

  /**
   * DELETE /activities/:id
   * Supprimer une activité
   */
  @Delete(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['delete'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Supprimer une activité' })
  @ApiParam({ name: 'id', type: Number })
  async delete(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.activityService.delete(tenantId, id);
    return {
      success: true,
      message: 'Activité supprimée avec succès',
    };
  }


  // ════════════════════════════════════════════════════════════
  // 🎮 PARTICIPATION
  // ════════════════════════════════════════════════════════════

  /**
   * POST /activities/:id/participate
   * Participer à une activité
   */
  @Post(':id/participate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Participer à une activité',
    description: 'Soumet les réponses et attribue les récompenses'
  })
  @ApiParam({ name: 'id', type: Number })
  async participate(
    @TenantId() tenantId: number,
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidationPipe({ transform: true })) dto: ParticipateActivityDto,
  ) {
    const result = await this.activityService.participate(
      tenantId,
      id,
      userId,
      dto,
    );
    return result;
  }

  /**
   * GET /activities/:id/participation
   * Ma participation à une activité
   */
  @Get(':id/participation')
  @ApiOperation({ summary: 'Ma participation' })
  @ApiParam({ name: 'id', type: Number })
  async getMyParticipation(
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const participation = await this.activityService.getUserParticipation(
      id,
      userId,
    );
    return {
      success: true,
      data: participation,
      hasParticipated: !!participation,
    };
  }

  /**
   * GET /activities/:id/check
   * Vérifier si j'ai participé
   */
  @Get(':id/check')
  @ApiOperation({ summary: 'Vérifier si j\'ai participé' })
  @ApiParam({ name: 'id', type: Number })
  async checkParticipation(
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const hasParticipated = await this.activityService.hasParticipated(
      id,
      userId,
    );
    return {
      success: true,
      hasParticipated,
    };
  }

  // ════════════════════════════════════════════════════════════
  // ⚡ ACTIONS ADMIN
  // ════════════════════════════════════════════════════════════

  /**
   * POST /activities/:id/activate
   * Activer une activité
   */
  @Post(':id/activate')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '[Admin] Activer une activité' })
  @ApiParam({ name: 'id', type: Number })
  async activate(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const activity = await this.activityService.activate(tenantId, id);
    return {
      success: true,
      data: activity,
      message: 'Activité activée',
    };
  }

  /**
   * POST /activities/:id/pause
   * Mettre en pause une activité
   */
  @Post(':id/pause')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '[Admin] Mettre en pause une activité' })
  @ApiParam({ name: 'id', type: Number })
  async pause(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const activity = await this.activityService.pause(tenantId, id);
    return {
      success: true,
      data: activity,
      message: 'Activité mise en pause',
    };
  }

  /**
   * POST /activities/:id/close
   * Clôturer une activité
   */
  @Post(':id/close')
  @UseGuards(RBACGuard)
  @RequirePermissions('activities', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '[Admin] Clôturer une activité' })
  @ApiParam({ name: 'id', type: Number })
  async close(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const activity = await this.activityService.close(tenantId, id);
    return {
      success: true,
      data: activity,
      message: 'Activité clôturée',
    };
  }
}
