// ================================================================
// DASHBOARD CONTROLLER - BACKEND
// ================================================================
// Fichier: src/dashboard/dashboard.controller.ts

import {
  Controller,
  Get,
  Query,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DashboardService } from './ashboard.service';


@ApiTags('📊 Dashboard')
@Controller('dashboard')
@UseGuards(JwtAuthGuard, RBACGuard)
@ApiBearerAuth()
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('main')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Obtenir les statistiques du dashboard principal' })
  @ApiResponse({ status: 200, description: 'Statistiques récupérées avec succès' })
  async getMainDashboard(
    @Query('period') period?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const filters: any = {};

    if (period) {
      const validPeriods = ['today', 'week', 'month', 'quarter', 'year'];
      if (!validPeriods.includes(period)) {
        throw new BadRequestException('Invalid period parameter');
      }
      filters.period = period;
    }

    if (dateFrom) filters.dateFrom = new Date(dateFrom);
    if (dateTo) filters.dateTo = new Date(dateTo);

    return this.dashboardService.getMainDashboardStats(filters);
  }

  @Get('charts')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Obtenir les données pour les graphiques' })
  async getChartData(
    @Query('period') period: string = 'month',
    @Query('chartType') chartType?: string,
  ) {
    return this.dashboardService.getChartData({ period, chartType });
  }

  @Get('realtime')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Obtenir les données temps réel' })
  async getRealtimeData() {
    return this.dashboardService.getRealtimeData();
  }

  @Get('activities')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Obtenir les activités récentes' })
  async getRecentActivities(
    @Query('limit') limit: string = '20',
    @Query('resource') resource?: string,
  ) {
    const limitNum = parseInt(limit, 10);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      throw new BadRequestException('Invalid limit parameter');
    }

    return this.dashboardService.getRecentActivities(limitNum, resource);
  }

  @Get('user-stats')
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Statistiques détaillées des utilisateurs' })
  async getUserStats(
    @Query('groupBy') groupBy?: string,
  ) {
    return this.dashboardService.getUserDetailedStats(groupBy);
  }

  @Get('survey-stats')
  @RequirePermissions('survey', ['read'])
  @ApiOperation({ summary: 'Statistiques détaillées des sondages' })
  async getSurveyStats(
    @Query('period') period: string = 'month',
  ) {
    return this.dashboardService.getSurveyDetailedStats(period);
  }

  @Get('financial-stats')
  @RequirePermissions('payment', ['read'])
  @ApiOperation({ summary: 'Statistiques financières détaillées' })
  async getFinancialStats(
    @Query('period') period: string = 'month',
    @Query('groupBy') groupBy: string = 'day',
  ) {
    return this.dashboardService.getFinancialDetailedStats(period, groupBy);
  }

  @Get('performance')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Métriques de performance système' })
  async getPerformanceMetrics() {
    return this.dashboardService.getPerformanceMetrics();
  }
}