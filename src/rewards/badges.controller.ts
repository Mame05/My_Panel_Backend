// ===== 11. src/rewards/controllers/badges.controller.ts =====
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BadgesService } from './services/badges.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RBACGuard, RequirePermissions } from '../guards/rbac.guard';


@ApiTags('Badges System')
@ApiBearerAuth()
@Controller('rewards/badges')
@UseGuards(JwtAuthGuard)
export class BadgesController {
  constructor(private readonly badgesService: BadgesService) {}

  /**
   * 🏆 Badges utilisateur
   */
  @Get('my-badges')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mes badges',
    description: 'Récupère tous les badges de l\'utilisateur connecté (obtenus et disponibles)'
  })
  @ApiResponse({ status: 200, description: 'Badges utilisateur récupérés avec succès' })
  async getMyBadges(@CurrentUser() user: any) {
    return this.badgesService.getUserBadges(user.id || user.sub);
  }

  /**
   * 🏆 Badges d'un utilisateur spécifique
   */
  @Get('user/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Badges d\'un utilisateur',
    description: 'Récupère les badges obtenus par un utilisateur spécifique'
  })
  @ApiParam({ name: 'userId', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Badges utilisateur récupérés' })
  async getUserBadges(@Param('userId', ParseIntPipe) userId: number) {
    const badges = await this.badgesService.getUserBadges(userId);

    // Retourner seulement les badges obtenus pour les profils publics
    return {
      earned: badges.earned,
      stats: {
        totalEarned: badges.stats.totalEarned,
        completionRate: badges.stats.completionRate,
        rareityBreakdown: badges.stats.rareityBreakdown
      }
    };
  }

  /**
   * 📋 Tous les badges disponibles
   */
  @Get('available')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Badges disponibles',
    description: 'Récupère la liste de tous les badges disponibles dans le système'
  })
  @ApiResponse({ status: 200, description: 'Liste des badges disponibles' })
  async getAvailableBadges() {
    return this.badgesService.getAllBadges(false); // Seulement les actifs
  }

  /**
   * 🔍 Vérification badges en attente
   */
  @Post('check-unlock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Vérifier déblocage badges',
    description: 'Force la vérification des badges pouvant être débloqués pour l\'utilisateur'
  })
  @ApiResponse({ status: 200, description: 'Vérification effectuée, nouveaux badges débloqués si applicable' })
  async checkBadgeUnlock(@CurrentUser() user: any) {
    return this.badgesService.checkAndUnlockBadges(user.id || user.sub);
  }

  /**
   * 🏆 Déblocage manuel d'un badge (Admin)
   */
  @Post('admin/unlock/:badgeId/user/:userId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Déblocage manuel badge (Admin)',
    description: 'Permet à un admin de débloquer manuellement un badge pour un utilisateur'
  })
  @ApiParam({ name: 'badgeId', description: 'ID du badge à débloquer' })
  @ApiParam({ name: 'userId', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Badge débloqué manuellement' })
  async unlockBadgeManual(
    @Param('badgeId', ParseIntPipe) badgeId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @CurrentUser() admin: any
  ) {
    return this.badgesService.unlockBadge(userId, badgeId);
  }

  /**
   * 📋 Gestion badges (Admin)
   */
  @Get('admin/all')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Tous les badges (Admin)',
    description: 'Récupère tous les badges du système (actifs et inactifs)'
  })
  @ApiQuery({
    name: 'includeInactive',
    type: Boolean,
    required: false,
    description: 'Inclure les badges inactifs'
  })
  @ApiResponse({ status: 200, description: 'Liste complète des badges' })
  async getAllBadgesAdmin(
    @Query('includeInactive', new ValidationPipe({ transform: true })) includeInactive = false
  ) {
    return this.badgesService.getAllBadges(Boolean(includeInactive));
  }

  /**
   * 📊 Statistiques badges (Admin)
   */
  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Statistiques badges (Admin)',
    description: 'Récupère les statistiques détaillées du système de badges'
  })
  @ApiResponse({ status: 200, description: 'Statistiques badges récupérées' })
  async getBadgeSystemStats() {
    return this.badgesService.getBadgeSystemStats();
  }

  /**
   * 🔍 Recherche badges
   */
  @Get('search')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recherche badges',
    description: 'Recherche des badges par nom, rareté ou catégorie'
  })
  @ApiQuery({ name: 'q', type: String, required: false, description: 'Terme de recherche' })
  @ApiQuery({
    name: 'rarity',
    enum: ['common', 'rare', 'epic', 'legendary'],
    required: false,
    description: 'Filtrer par rareté'
  })
  @ApiResponse({ status: 200, description: 'Résultats de recherche' })
  async searchBadges(
    @Query('q') searchTerm?: string,
    @Query('rarity') rarity?: string
  ) {
    const allBadges = await this.badgesService.getAllBadges(false);

    let filteredBadges = allBadges;

    // Filtrer par terme de recherche
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filteredBadges = filteredBadges.filter(badge =>
        badge.name.toLowerCase().includes(term) ||
        badge.description?.toLowerCase().includes(term)
      );
    }

    // Filtrer par rareté
    if (rarity) {
      filteredBadges = filteredBadges.filter(badge => badge.rarity === rarity);
    }

    return {
      total: filteredBadges.length,
      badges: filteredBadges,
      filters: {
        searchTerm: searchTerm || null,
        rarity: rarity || null
      }
    };
  }
}
