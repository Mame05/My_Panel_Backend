import {
  Controller, Get, Post, Put, Param, Body, Query, UseGuards, ParseIntPipe
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags, ApiParam } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PanelistSurveysService } from './panelist-surveys.service';

@ApiTags('📋 Panelist Surveys')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('panelist/surveys')
export class PanelistSurveysController {
  constructor(private readonly service: PanelistSurveysService) {}

  // ✅ ROUTES STATIQUES EN PREMIER
  // ----------------------------
  // USER STATS
  // ----------------------------
  @Get('stats')
  @ApiOperation({ summary: 'Mes statistiques de sondages' })
  async stats(@CurrentUser() user: any) {
    const userId = user.sub || user.userId || user.id;
    return this.service.getMyStats(userId);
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
  async list(
    @CurrentUser() user: any,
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
      page: +page,
      limit: +limit,
      search,
      status,
      sort,
      order
    });
  }

  // ✅ ROUTES AVEC PARAMÈTRES SPÉCIFIQUES ENSUITE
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
  async start(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @Body() payload: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.startSurvey(id, userId, payload);
  }

  // ----------------------------
  // COMPLETE RESPONSE
  // ----------------------------
  @Put(':id/responses/complete')
  @ApiOperation({ summary: 'Compléter une réponse' })
  @ApiParam({ name: 'id', type: Number })
  async complete(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @Body() payload: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.completeSurvey(id, userId, payload);
  }

  // ✅ ROUTE GÉNÉRIQUE EN DERNIER
  // ----------------------------
  // DETAIL
  // ----------------------------
  @Get(':id')
  @ApiOperation({ summary: 'Détail d\'un sondage pour le panéliste' })
  @ApiParam({ name: 'id', type: Number })
  async detail(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    const userId = user.sub || user.userId || user.id;
    return this.service.getSurveyForPanelist(id, userId);
  }
}