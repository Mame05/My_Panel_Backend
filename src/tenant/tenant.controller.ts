// src/tenant/tenant.controller.ts
import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus, DefaultValuePipe,
} from '@nestjs/common';
import { TenantService } from './tenant.service';
import {
  CurrentTenant,
  TenantId,
  SkipTenantCheck,
} from './decorators/tenant.decorators';
import { TenantGuard } from './guards/tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('tenant')
export class TenantController {
  constructor(private tenantService: TenantService) {}

  // ============================================================
  // ENDPOINTS PUBLICS (sans auth, avec tenant)
  // ============================================================

  /**
   * GET /api/tenant/current
   * Récupérer la configuration complète du tenant courant
   * Utilisé par le frontend au démarrage
   */
  @Get('current')
  @UseGuards(TenantGuard)
  async getCurrentConfig(@TenantId() tenantId: number) {
    const config = await this.tenantService.getFullConfig(tenantId);
    return {
      success: true,
      data: config,
    };
  }

  /**
   * GET /api/tenant/current/theme
   * Récupérer uniquement le thème du tenant courant
   */
  @Get('current/theme')
  @UseGuards(TenantGuard)
  async getCurrentTheme(@TenantId() tenantId: number) {
    const config = await this.tenantService.getFullConfig(tenantId);
    return {
      success: true,
      data: config.theme,
    };
  }

  /**
   * GET /api/tenant/current/navigation
   * Récupérer la configuration de navigation
   */
  @Get('current/navigation')
  @UseGuards(TenantGuard)
  async getCurrentNavigation(@TenantId() tenantId: number) {
    const config = await this.tenantService.getFullConfig(tenantId);
    return {
      success: true,
      data: config.navigation,
    };
  }

  /**
   * GET /api/tenant/current/modules
   * Récupérer la liste des modules activés
   */
  @Get('current/modules')
  @UseGuards(TenantGuard)
  async getEnabledModules(@TenantId() tenantId: number) {
    const modules = await this.tenantService.getEnabledModules(tenantId);
    return {
      success: true,
      data: modules,
    };
  }

  /**
   * GET /api/tenant/current/home
   * Récupérer la configuration de la page d'accueil
   */
  @Get('current/home')
  @UseGuards(TenantGuard)
  async getHomeConfig(@TenantId() tenantId: number) {
    const config = await this.tenantService.getFullConfig(tenantId);
    return {
      success: true,
      data: config.home,
    };
  }

  /**
   * GET /api/tenant/current/contents
   * Récupérer tous les contenus actifs (bannières, messages, etc.)
   */
  @Get('current/contents')
  @UseGuards(TenantGuard)
  async getContents(
    @TenantId() tenantId: number,
    @Query('type') contentType?: string,
  ) {
    if (contentType) {
      const contents = await this.tenantService.getContentsByType(
        tenantId,
        contentType,
      );
      return {
        success: true,
        data: contents,
      };
    }

    const config = await this.tenantService.getFullConfig(tenantId);
    return {
      success: true,
      data: config.contents,
    };
  }

  // ============================================================
  // ENDPOINTS AUTHENTIFIÉS (avec auth + tenant)
  // ============================================================

  /**
   * GET /api/tenant/balance
   * Récupérer le solde de l'utilisateur pour le tenant courant
   */
  @Get('balance')
  @UseGuards(JwtAuthGuard, TenantGuard)
  async getMyBalance(
    @TenantId() tenantId: number,
    @CurrentUser() user: any,
  ) {
    const balance = await this.tenantService.getPanelistBalance(
      tenantId,
      user.id,
    );
    return {
      success: true,
      data: balance,
    };
  }

  /**
   * POST /api/tenant/join
   * Rejoindre le tenant courant (inscription)
   */
  @Post('join')
  @UseGuards(JwtAuthGuard, TenantGuard)
  @HttpCode(HttpStatus.OK)
  async joinTenant(
    @TenantId() tenantId: number,
    @CurrentUser() user: any,
  ) {
    const panelist = await this.tenantService.addPanelist(tenantId, user.id);
    return {
      success: true,
      message: 'Bienvenue !',
      data: {
        joined_at: panelist.joined_at,
        status: panelist.status,
      },
    };
  }

  // ============================================================
  // ENDPOINTS DE SANTÉ (sans tenant)
  // ============================================================

  /**
   * GET /api/tenant/health
   * Vérifier que le service tenant fonctionne
   */
  @Get('health')
  @SkipTenantCheck()
  async healthCheck() {
    return {
      success: true,
      service: 'tenant',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * GET /api/tenant/leaderboard
   * Récupérer le classement des panélistes du tenant courant
   */
  @Get('leaderboard')
  @UseGuards(TenantGuard)  // Pas besoin de JwtAuthGuard pour voir le leaderboard
  async getLeaderboard(
    @TenantId() tenantId: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @CurrentUser() user?: any,  // Optionnel pour récupérer la position du user
  ) {
    const leaderboard = await this.tenantService.getLeaderboard(tenantId, limit);

    // Si l'utilisateur est connecté, récupérer sa position
    let currentUser: any = null;
    if (user?.id) {
      currentUser = await this.tenantService.getUserLeaderboardPosition(tenantId, user.id);
    }

    return {
      success: true,
      data: {
        leaderboard,
        currentUser,
      },
    };
  }

  /**
   * GET /api/tenant/resolve
   * Debug: voir quel tenant serait résolu pour le domaine donné
   */
  @Get('resolve')
  @SkipTenantCheck()
  async resolveTenant(
    @Query('domain') domain: string,
    @Query('code') code: string,
  ) {
    let tenant: any = null;

    if (code) {
      tenant = await this.tenantService.findByCode(code);
    } else if (domain) {
      tenant = await this.tenantService.findByDomain(domain);
    }

    if (!tenant) {
      tenant = await this.tenantService.getMasterTenant();
    }

    return {
      success: true,
      resolved: {
        id: tenant.id,
        code: tenant.code,
        name: tenant.name,
        is_master: tenant.is_master,
      },
    };
  }
}
