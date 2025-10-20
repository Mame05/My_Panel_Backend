// src/dashboard/panelist-dashboard.controller.ts
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseIntPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PanelistDashboardService } from './panelist-dashboard.service';

class SetCountryGenderDto {
  userId?: number;         // ignoré si JWT présent
  country_id?: number;
  gender?: string;
}

@ApiTags('📊 Panelist Dashboard')
@Controller('panelist/dashboard')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PanelistDashboardController {
  constructor(private readonly dashboardService: PanelistDashboardService) {}

  // ================== EXISTANTS ==================

  @Get('stats')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dashboard complet du panéliste' })
  @ApiResponse({ status: 200, description: 'Statistiques récupérées' })
  async getDashboardStats(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getPanelistDashboardStats(userId);
  }

  @Get('recent-activity')
  @ApiOperation({ summary: 'Activité récente du panéliste' })
  async getRecentActivity(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getRecentActivity(userId);
  }

  @Get('points-history')
  @ApiOperation({ summary: 'Historique des points (3 derniers mois)' })
  async getPointsHistory(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getPointsHistory(userId);
  }

  // ================== AJOUTS (parité avec Yii2) ==================

  @Get('overview')
  @ApiOperation({ summary: 'Vue d’ensemble (surveys, paiements, profil)' })
  async overview(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getOverview(userId);
  }

  @Get('surveys/lists')
  @ApiOperation({ summary: 'Listes de sondages par statut' })
  async lists(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getSurveyLists(userId);
  }

  @Post('surveys/:userSurveyId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accepter un sondage' })
  async acceptSurvey(@Param('userSurveyId', ParseIntPipe) userSurveyId: number) {
    return this.dashboardService.acceptSurvey(userSurveyId);
  }

  @Post('surveys/:userSurveyId/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Décliner un sondage' })
  async declineSurvey(@Param('userSurveyId', ParseIntPipe) userSurveyId: number) {
    return this.dashboardService.declineSurvey(userSurveyId);
  }

  @Get('banner/profile')
  @ApiOperation({ summary: 'Bannière Profil (points, actifs, valeur point, retraits)' })
  async bannerProfile(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getBannerProfile(userId);
  }

  @Get('banner/info')
  @ApiOperation({ summary: 'Bannière Info (retraits & demandes)' })
  async bannerInfo(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getBannerInfo(userId);
  }

  @Get('profiling/check')
  @ApiOperation({ summary: 'Vérification du profil (taux + vérifs)' })
  async profilingCheck(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getProfilingCheck(userId);
  }

  @Patch('profile/country')
  @ApiOperation({ summary: 'Mettre à jour pays / genre' })
  async setCountry(
    @CurrentUser() user: any,
    @Body() dto: SetCountryGenderDto,
  ) {
    const userId = user.userId ?? user.sub ?? user.id; // on ignore dto.userId si JWT
    return this.dashboardService.setCountryAndGender(
      userId,
      dto.country_id,
      dto.gender,
    );
  }

  @Get('referred')
  @ApiOperation({ summary: 'Liste des filleuls actifs' })
  async referred(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getReferred(userId);
  }

  @Get('public-information')
  @ApiOperation({ summary: 'Infos publiques (surveys populaires + analyses)' })
  async publicInformation(@CurrentUser() user: any) {
    const userId = user.userId ?? user.sub ?? user.id;
    return this.dashboardService.getPublicInformation(userId);
  }



  /**
   * 📰 Dernières nouveautés
   */
  @Get('latest-updates')
  @ApiOperation({
    summary: 'Dernières nouveautés',
    description: 'Récupère le dernier sondage et la dernière analyse publiés',
  })
  @ApiResponse({ status: 200, description: 'Dernières nouveautés récupérées' })
  async getLatestUpdates(@CurrentUser() user: any) {
    return this.dashboardService.getLatestUpdates(user.id || user.sub);
  }


  /**
   * 🏆 Progress des badges de l'utilisateur
   */
  @Get('badges/progress')
  @ApiOperation({
    summary: 'Progress des badges',
    description: 'Récupère le nombre de badges débloqués et les 3 derniers badges',
  })
  @ApiResponse({ status: 200, description: 'Progress des badges récupéré' })
  async getBadgesProgress(@CurrentUser() user: any) {
    return this.dashboardService.getUserBadgeProgress(user.id || user.sub);
  }


}
