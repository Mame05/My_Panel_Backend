// src/dashboard/panelist-dashboard.controller.ts
import {
  Controller,
  Get,
  UseGuards,
  HttpCode,
  HttpStatus
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PanelistDashboardService } from './panelist-dashboard.service';

@ApiTags('📊 Panelist Dashboard')
@Controller('panelist/dashboard')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PanelistDashboardController {
  constructor(private readonly dashboardService: PanelistDashboardService) {}

  @Get('stats')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dashboard complet du panéliste',
    description: 'Toutes les statistiques pour l\'interface panéliste'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques récupérées avec succès',
    schema: {
      example: {
        profile: {
          completionRate: 75,
          daysSinceLastLogin: 2
        },
        surveys: {
          available: 5,
          accepted: 12,
          completed: 8,
          pending: 4,
          completionPercentage: 66.7,
          averageTimeMinutes: 12,
          lastSurveyDate: '2024-01-15'
        },
        earnings: {
          availablePoints: 1250,
          totalEarned: 5000,
          totalWithdrawn: 3750,
          pendingPayment: 0
        },
        gamification: {
          level: 5,
          xp: 450,
          nextLevelXp: 500,
          badges: 3,
          rank: 42
        },
        referral: {
          code: 'REF123',
          affiliatesCount: 3,
          bonusEarned: 500
        },
        chartData: {
          lastThreeMonths: []
        }
      }
    }
  })
  async getDashboardStats(@CurrentUser() user: any) {
    const userId = user.userId || user.sub || user.id;
    return this.dashboardService.getPanelistDashboardStats(userId);
  }

  @Get('recent-activity')
  @ApiOperation({
    summary: 'Activité récente du panéliste',
    description: 'Dernières actions et notifications'
  })
  async getRecentActivity(@CurrentUser() user: any) {
    const userId = user.userId || user.sub || user.id;
    return this.dashboardService.getRecentActivity(userId);
  }

  @Get('points-history')
  @ApiOperation({
    summary: 'Historique des points sur 3 mois',
    description: 'Graphique d\'évolution des points'
  })
  async getPointsHistory(@CurrentUser() user: any) {
    const userId = user.userId || user.sub || user.id;
    return this.dashboardService.getPointsHistory(userId);
  }
}