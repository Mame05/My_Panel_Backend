// ================================================================
// src/panelist/panelist-surveys.controller.ts
// ✅ VERSION HYBRIDE - Préserve le code existant + Multi-Tenant
// ================================================================

import {
  Controller, Get, Post, Put, Param, Body, Query, UseGuards, ParseIntPipe
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags, ApiParam, ApiHeader } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../tenant/decorators/tenant.decorators';  // ✅ AJOUT
import { PanelistSurveysService } from './panelist-surveys.service';

@ApiTags('📋 Panelist Surveys')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('panelist/surveys')
export class PanelistSurveysController {
  constructor(private readonly service: PanelistSurveysService) {}

  // ════════════════════════════════════════════════════════════
  // ✅ ROUTES STATIQUES EN PREMIER
  // ════════════════════════════════════════════════════════════

  // ----------------------------
  // USER STATS
  // ----------------------------
  @Get('stats')
  @ApiOperation({ summary: 'Mes statistiques de sondages' })
  @ApiHeader({
    name: 'X-Tenant-Code',
    description: 'Code du tenant (optionnel - pour stats par tenant)',
    required: false
  })
  async stats(
    @CurrentUser() user: any,
    @TenantId() tenantId: number | null  // ✅ AJOUT: Support multi-tenant
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.getMyStats(userId, tenantId);
  }

  // ----------------------------
  // LISTE
  // ----------------------------
  @Get()
  @ApiOperation({ summary: 'Lister les sondages visibles' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Page (1)' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Limite (10)' })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: ['all','available','in_progress','completed'] })
  @ApiQuery({ name: 'sort', required: false, enum: ['published_at','popular','reward','duration'] })
  @ApiQuery({ name: 'order', required: false, enum: ['asc','desc'] })
  @ApiHeader({
    name: 'X-Tenant-Code',
    description: 'Code du tenant (optionnel - filtre les sondages par tenant)',
    required: false
  })
  async list(
    @CurrentUser() user: any,
    @TenantId() tenantId: number | null,  // ✅ AJOUT: Support multi-tenant
    @Query('page') page = 1,
    @Query('limit') limit = 10,
    @Query('search') search?: string,
    @Query('status') status: 'all'|'available'|'in_progress'|'completed' = 'all',
    @Query('sort') sort: 'published_at'|'popular'|'reward'|'duration' = 'published_at',
    @Query('order') order: 'asc'|'desc' = 'desc'
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.listForPanelist({
      userId,
      tenantId,  // ✅ AJOUT: Passer le tenant
      page: +page,
      limit: +limit,
      search,
      status,
      sort,
      order
    });
  }

  // ════════════════════════════════════════════════════════════
  // ✅ ROUTES AVEC PARAMÈTRES SPÉCIFIQUES ENSUITE
  // ════════════════════════════════════════════════════════════

  // ----------------------------
  // GET MY RESPONSE
  // ----------------------------
  @Get(':id/responses/me')
  @ApiOperation({ summary: 'Récupérer ma réponse en cours' })
  @ApiParam({ name: 'id', type: Number })
  async myResponse(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.getMyResponse(id, userId);
  }

  // ----------------------------
  // START RESPONSE
  // ----------------------------
  @Post(':id/responses/start')
  @ApiOperation({ summary: 'Démarrer une réponse à un sondage' })
  @ApiParam({ name: 'id', type: Number })
  @ApiHeader({
    name: 'X-Tenant-Code',
    description: 'Code du tenant (optionnel - pour tracer la participation)',
    required: false
  })
  async start(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @TenantId() tenantId: number | null,  // ✅ AJOUT: Support multi-tenant
    @Body() payload: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.startSurvey(id, userId, payload, tenantId);
  }

  // ----------------------------
  // 🎯 COMPLETE RESPONSE - ROUTE CRITIQUE MULTI-TENANT
  // ----------------------------
  @Put(':id/responses/complete')
  @ApiOperation({
    summary: 'Compléter une réponse',
    description: `
      Complète la réponse au sondage et attribue les récompenses.

      **Mode de récompense (automatique):**
      - Si X-Tenant-Code présent → Multi-tenant (XP/Points vers TenantPanelist)
      - Sinon → Legacy (XP/Points vers User global via RewardsService)

      **Réponse enrichie:**
      - xp_awarded: XP gagnés
      - points_awarded: Points gagnés
      - leveled_up: true si passage de niveau
      - new_level: Nouveau niveau
      - mode: 'multi-tenant' ou 'legacy'
    `
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiHeader({
    name: 'X-Tenant-Code',
    description: 'Code du tenant (optionnel - détermine le mode de récompense)',
    required: false,
    example: 'larcher'
  })
  async complete(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @TenantId() tenantId: number | null,  // ✅ CRUCIAL: Extraction du tenant
    @Body() payload: any
  ) {
    const userId = user.sub || user.userId || user.id;

    // ✅ HYBRIDE: Le service choisit automatiquement le mode
    // tenantId null → RewardsService (legacy)
    // tenantId défini → XpTenantService (multi-tenant)
    return this.service.completeSurvey(id, userId, payload, tenantId);
  }

  // ════════════════════════════════════════════════════════════
  // ✅ ROUTE GÉNÉRIQUE EN DERNIER
  // ════════════════════════════════════════════════════════════

  // ----------------------------
  // DETAIL
  // ----------------------------
  @Get(':id')
  @ApiOperation({ summary: 'Détail d\'un sondage pour le panéliste' })
  @ApiParam({ name: 'id', type: Number })
  @ApiHeader({
    name: 'X-Tenant-Code',
    description: 'Code du tenant (optionnel - pour vérifier éligibilité tenant)',
    required: false
  })
  async detail(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @TenantId() tenantId: number | null  // ✅ AJOUT: Support multi-tenant
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.getSurveyForPanelist(id, userId, tenantId);
  }
}
