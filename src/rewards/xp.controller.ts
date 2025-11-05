// ===== 10. src/rewards/controllers/xp.controller.ts - ENDPOINTS AJOUTÉS =====
import {
  Controller,
  Get,
  Post,
  Put,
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
  ApiBody,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { XpService } from './services/xp.service';
import { ConfigService } from './services/config.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RBACGuard, RequirePermissions } from '../guards/rbac.guard';


@ApiTags('XP System')
@ApiBearerAuth()
@Controller('rewards/xp')
@UseGuards(JwtAuthGuard)
export class XpController {
  constructor(
    private readonly xpService: XpService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * 📋 Historique XP utilisateur
   */
  @Get('history')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Historique XP utilisateur',
    description: 'Récupère l\'historique des transactions XP de l\'utilisateur connecté'
  })
  @ApiQuery({ name: 'limit', type: Number, required: false, description: 'Nombre de transactions (défaut: 50)' })
  @ApiQuery({ name: 'offset', type: Number, required: false, description: 'Décalage pour pagination (défaut: 0)' })
  @ApiResponse({ status: 200, description: 'Historique XP récupéré avec succès' })
  async getUserXpHistory(
    @CurrentUser() user: any,
    @Query('limit', new ValidationPipe({ transform: true })) limit = 50,
    @Query('offset', new ValidationPipe({ transform: true })) offset = 0
  ) {
    const userId = user.id || user.sub;
    const maxLimit = Math.min(Number(limit) || 50, 100);
    const validOffset = Math.max(Number(offset) || 0, 0);

    return this.xpService.getUserXpHistory(userId, maxLimit, validOffset);
  }

  /**
   * 📋 Historique XP d'un utilisateur (Admin)
   */
  @Get('history/:userId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Historique XP utilisateur (Admin)',
    description: 'Récupère l\'historique XP d\'un utilisateur spécifique'
  })
  @ApiParam({ name: 'userId', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Historique XP récupéré' })
  async getUserXpHistoryAdmin(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('limit', new ValidationPipe({ transform: true })) limit = 50,
    @Query('offset', new ValidationPipe({ transform: true })) offset = 0
  ) {
    const maxLimit = Math.min(Number(limit) || 50, 100);
    const validOffset = Math.max(Number(offset) || 0, 0);

    return this.xpService.getUserXpHistory(userId, maxLimit, validOffset);
  }

  /**
   * 🏆 Classement XP
   */
  @Get('leaderboard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Classement XP',
    description: 'Récupère le classement des utilisateurs par XP'
  })
  @ApiQuery({ name: 'limit', type: Number, required: false, description: 'Nombre d\'utilisateurs (max 100)' })
  @ApiResponse({ status: 200, description: 'Classement XP récupéré' })
  async getXpLeaderboard(
    @Query('limit', new ValidationPipe({ transform: true })) limit = 50
  ) {
    const maxLimit = Math.min(Number(limit) || 50, 100);
    return this.xpService.getXpLeaderboard(maxLimit);
  }

  /**
   * ⚙️ Configuration XP (Admin)
   */
  @Get('admin/config')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Configuration XP (Admin)',
    description: 'Récupère toute la configuration XP du système'
  })
  @ApiResponse({ status: 200, description: 'Configuration XP récupérée' })
  async getXpConfig() {
    return this.configService.getAllXpConfig();
  }

  /**
   * 🔄 NOUVEAU - Mise à jour configuration XP (Admin)
   */
  @Put('admin/config')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mettre à jour configuration XP (Admin)',
    description: 'Met à jour les valeurs XP du système. Les clés doivent commencer par XP_'
  })
  @ApiBody({
    description: 'Configuration XP à mettre à jour',
    schema: {
      type: 'object',
      properties: {
        XP_SURVEY_PARTICIPATION: { type: 'number', example: 10 },
        XP_DAILY_LOGIN: { type: 'number', example: 2 },
        XP_COMMENT: { type: 'number', example: 2 },
        XP_LIKE: { type: 'number', example: 1 },
        XP_REFERRAL: { type: 'number', example: 30 },
      }
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Configuration mise à jour avec succès',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        updated: { type: 'number' },
        errors: { type: 'array', items: { type: 'string' } },
        timestamp: { type: 'string' }
      }
    }
  })
  @ApiResponse({ status: 400, description: 'Données invalides' })
  async updateXpConfig(
    @Body() config: Record<string, number>,
    @CurrentUser() admin: any
  ) {
    const result = await this.configService.updateXpConfig(config);

    return {
      message: result.updated > 0
        ? `${result.updated} configuration(s) mise(s) à jour avec succès`
        : 'Aucune configuration mise à jour',
      updated: result.updated,
      errors: result.errors,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * 🔄 NOUVEAU - Réinitialisation configuration XP (Admin)
   */
  @Post('admin/config/reset')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réinitialiser configuration XP (Admin)',
    description: 'Réinitialise toutes les valeurs XP aux valeurs par défaut du système'
  })
  @ApiResponse({
    status: 200,
    description: 'Configuration réinitialisée avec succès',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        reset: { type: 'number' },
        errors: { type: 'array', items: { type: 'string' } },
        timestamp: { type: 'string' }
      }
    }
  })
  async resetXpConfig(@CurrentUser() admin: any) {
    const result = await this.configService.resetXpConfig();

    return {
      message: `Configuration réinitialisée aux valeurs par défaut (${result.reset} valeurs)`,
      reset: result.reset,
      errors: result.errors,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * 📊 Statistiques XP système (Admin)
   */
  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Statistiques XP système (Admin)',
    description: 'Récupère les statistiques détaillées du système XP'
  })
  @ApiResponse({ status: 200, description: 'Statistiques XP récupérées' })
  async getSystemXpStats() {
    return this.xpService.getSystemXpStats();
  }

  /**
   * 🔄 Invalidation cache configuration (Admin)
   */
  @Post('admin/config/refresh')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rafraîchir cache configuration (Admin)',
    description: 'Invalide le cache de configuration XP pour forcer le rechargement'
  })
  @ApiResponse({ status: 200, description: 'Cache invalidé avec succès' })
  async refreshConfigCache() {
    this.configService.invalidateCache();
    return {
      message: 'Cache de configuration XP invalidé avec succès',
      timestamp: new Date().toISOString()
    };
  }







  /**
   * 🔄 Recalculer tous les niveaux (Admin)
   */
  @Post('admin/recalculate-levels')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recalculer tous les niveaux' })
  async recalculateLevels() {
    return this.xpService.recalculateAllLevels();
  }

  /**
   * 🔄 Recalculer niveau utilisateur (Admin)
   */
  @Post('admin/recalculate-level/:userId')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recalculer niveau d\'un utilisateur' })
  @ApiParam({ name: 'userId' })
  async recalculateUserLevel(@Param('userId', ParseIntPipe) userId: number) {
    return this.xpService.recalculateUserLevel(userId);
  }




}