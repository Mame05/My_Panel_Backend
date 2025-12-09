// src/tenant/tenant-admin.controller.ts
// ================================================================
// TENANT ADMIN CONTROLLER - CRUD complet pour l'administration
// ================================================================

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  DefaultValuePipe,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { TenantAdminService } from './tenant-admin.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

// DTOs
import {
  CreateTenantDto,
  UpdateTenantDto,
  TenantThemeInputDto,
  TenantSettingsInputDto,
  TenantModuleInputDto,
  TenantMenuItemInputDto,
} from './dto/create-tenant.dto';
import { TenantHomeConfigInputDto } from './dto/tenant-home-config.dto';
import { TenantNavigationConfigInputDto } from './dto/tenant-navigation-config.dto';
import { TenantContentInputDto } from './dto/tenant-content.dto';

@ApiTags('Admin - Tenants')
@ApiBearerAuth()
@Controller('admin/tenants')
@UseGuards(JwtAuthGuard)
export class TenantAdminController {
  constructor(private tenantAdminService: TenantAdminService) {}

  // ============================================================
  // CRUD TENANTS
  // ============================================================

  /**
   * GET /api/admin/tenants
   * Lister tous les tenants avec pagination et filtres
   */
  @Get()
  @ApiOperation({ summary: 'Lister tous les tenants' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'type', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  async findAll(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('search') search?: string,
  ) {
    const result = await this.tenantAdminService.findAll({
      page,
      limit,
      status,
      type,
      search,
    });

    return {
      success: true,
      ...result,
    };
  }

  /**
   * GET /api/admin/tenants/stats
   * Statistiques globales des tenants
   */
  @Get('stats')
  @ApiOperation({ summary: 'Statistiques des tenants' })
  async getStats() {
    const stats = await this.tenantAdminService.getGlobalStats();
    return {
      success: true,
      data: stats,
    };
  }

  /**
   * GET /api/admin/tenants/:id
   * Récupérer un tenant par ID avec toutes ses relations
   */
  @Get(':id')
  @ApiOperation({ summary: 'Récupérer un tenant par ID' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const tenant = await this.tenantAdminService.findByIdFull(id);
    return {
      success: true,
      data: tenant,
    };
  }

  /**
   * POST /api/admin/tenants
   * Créer un nouveau tenant
   */
  @Post()
  @ApiOperation({ summary: 'Créer un nouveau tenant' })
  async create(
    @Body() createTenantDto: CreateTenantDto,
    @CurrentUser() user: any,
  ) {
    const tenant = await this.tenantAdminService.create(createTenantDto, user.id);
    return {
      success: true,
      message: 'Tenant créé avec succès',
      data: tenant,
    };
  }

  /**
   * PUT /api/admin/tenants/:id
   * Mettre à jour un tenant
   */
  @Put(':id')
  @ApiOperation({ summary: 'Mettre à jour un tenant' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateTenantDto: UpdateTenantDto,
  ) {
    const tenant = await this.tenantAdminService.update(id, updateTenantDto);
    return {
      success: true,
      message: 'Tenant mis à jour avec succès',
      data: tenant,
    };
  }

  /**
   * DELETE /api/admin/tenants/:id
   * Supprimer un tenant (soft delete)
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Supprimer un tenant' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.tenantAdminService.softDelete(id);
    return {
      success: true,
      message: 'Tenant supprimé avec succès',
    };
  }

  /**
   * POST /api/admin/tenants/:id/restore
   * Restaurer un tenant supprimé
   */
  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restaurer un tenant supprimé' })
  async restore(@Param('id', ParseIntPipe) id: number) {
    const tenant = await this.tenantAdminService.restore(id);
    return {
      success: true,
      message: 'Tenant restauré avec succès',
      data: tenant,
    };
  }

  /**
   * POST /api/admin/tenants/:id/duplicate
   * Dupliquer un tenant existant
   */
  @Post(':id/duplicate')
  @ApiOperation({ summary: 'Dupliquer un tenant' })
  async duplicate(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { code: string; name: string },
    @CurrentUser() user: any,
  ) {
    const tenant = await this.tenantAdminService.duplicate(id, body.code, body.name, user.id);
    return {
      success: true,
      message: 'Tenant dupliqué avec succès',
      data: tenant,
    };
  }

  // ============================================================
  // GESTION DU THÈME
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/theme
   * Récupérer le thème d'un tenant
   */
  @Get(':id/theme')
  @ApiOperation({ summary: 'Récupérer le thème d\'un tenant' })
  async getTheme(@Param('id', ParseIntPipe) id: number) {
    const theme = await this.tenantAdminService.getTheme(id);
    return {
      success: true,
      data: theme,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/theme
   * Mettre à jour le thème d'un tenant
   */
  @Put(':id/theme')
  @ApiOperation({ summary: 'Mettre à jour le thème d\'un tenant' })
  async updateTheme(
    @Param('id', ParseIntPipe) id: number,
    @Body() themeDto: TenantThemeInputDto,
  ) {
    const theme = await this.tenantAdminService.updateTheme(id, themeDto);
    return {
      success: true,
      message: 'Thème mis à jour avec succès',
      data: theme,
    };
  }

  /**
   * POST /api/admin/tenants/:id/theme/reset
   * Réinitialiser le thème aux valeurs par défaut
   */
  @Post(':id/theme/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Réinitialiser le thème' })
  async resetTheme(@Param('id', ParseIntPipe) id: number) {
    const theme = await this.tenantAdminService.resetTheme(id);
    return {
      success: true,
      message: 'Thème réinitialisé',
      data: theme,
    };
  }

  // ============================================================
  // GESTION DES SETTINGS
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/settings
   * Récupérer les settings d'un tenant
   */
  @Get(':id/settings')
  @ApiOperation({ summary: 'Récupérer les settings d\'un tenant' })
  async getSettings(@Param('id', ParseIntPipe) id: number) {
    const settings = await this.tenantAdminService.getSettings(id);
    return {
      success: true,
      data: settings,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/settings
   * Mettre à jour les settings d'un tenant
   */
  @Put(':id/settings')
  @ApiOperation({ summary: 'Mettre à jour les settings d\'un tenant' })
  async updateSettings(
    @Param('id', ParseIntPipe) id: number,
    @Body() settingsDto: TenantSettingsInputDto,
  ) {
    const settings = await this.tenantAdminService.updateSettings(id, settingsDto);
    return {
      success: true,
      message: 'Settings mis à jour avec succès',
      data: settings,
    };
  }

  // ============================================================
  // GESTION DES MODULES
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/modules
   * Récupérer les modules d'un tenant
   */
  @Get(':id/modules')
  @ApiOperation({ summary: 'Récupérer les modules d\'un tenant' })
  async getModules(@Param('id', ParseIntPipe) id: number) {
    const modules = await this.tenantAdminService.getModules(id);
    return {
      success: true,
      data: modules,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/modules
   * Mettre à jour les modules d'un tenant (bulk)
   */
  @Put(':id/modules')
  @ApiOperation({ summary: 'Mettre à jour les modules d\'un tenant' })
  async updateModules(
    @Param('id', ParseIntPipe) id: number,
    @Body() modulesDto: TenantModuleInputDto[],
  ) {
    const modules = await this.tenantAdminService.updateModules(id, modulesDto);
    return {
      success: true,
      message: 'Modules mis à jour avec succès',
      data: modules,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/modules/:moduleType
   * Activer/désactiver un module spécifique
   */
  @Put(':id/modules/:moduleType')
  @ApiOperation({ summary: 'Activer/désactiver un module' })
  async toggleModule(
    @Param('id', ParseIntPipe) id: number,
    @Param('moduleType') moduleType: string,
    @Body() moduleDto: TenantModuleInputDto,
  ) {
    const module = await this.tenantAdminService.updateModule(id, moduleType, moduleDto);
    return {
      success: true,
      message: `Module ${moduleType} mis à jour`,
      data: module,
    };
  }

  // ============================================================
  // GESTION DE LA NAVIGATION
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/navigation
   * Récupérer la configuration de navigation
   */
  @Get(':id/navigation')
  @ApiOperation({ summary: 'Récupérer la navigation d\'un tenant' })
  async getNavigation(@Param('id', ParseIntPipe) id: number) {
    const navigation = await this.tenantAdminService.getNavigation(id);
    return {
      success: true,
      data: navigation,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/navigation
   * Mettre à jour la configuration de navigation
   */
  @Put(':id/navigation')
  @ApiOperation({ summary: 'Mettre à jour la navigation d\'un tenant' })
  async updateNavigation(
    @Param('id', ParseIntPipe) id: number,
    @Body() navigationDto: TenantNavigationConfigInputDto,
  ) {
    const navigation = await this.tenantAdminService.updateNavigation(id, navigationDto);
    return {
      success: true,
      message: 'Navigation mise à jour avec succès',
      data: navigation,
    };
  }

  // ============================================================
  // GESTION DES MENU ITEMS
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/menu-items
   * Récupérer les items du menu
   */
  @Get(':id/menu-items')
  @ApiOperation({ summary: 'Récupérer les items du menu' })
  async getMenuItems(@Param('id', ParseIntPipe) id: number) {
    const items = await this.tenantAdminService.getMenuItems(id);
    return {
      success: true,
      data: items,
    };
  }

  /**
   * POST /api/admin/tenants/:id/menu-items
   * Ajouter un item au menu
   */
  @Post(':id/menu-items')
  @ApiOperation({ summary: 'Ajouter un item au menu' })
  async addMenuItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() menuItemDto: TenantMenuItemInputDto,
  ) {
    const item = await this.tenantAdminService.addMenuItem(id, menuItemDto);
    return {
      success: true,
      message: 'Item ajouté au menu',
      data: item,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/menu-items/:itemId
   * Mettre à jour un item du menu
   */
  @Put(':id/menu-items/:itemId')
  @ApiOperation({ summary: 'Mettre à jour un item du menu' })
  async updateMenuItem(
    @Param('id', ParseIntPipe) id: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() menuItemDto: TenantMenuItemInputDto,
  ) {
    const item = await this.tenantAdminService.updateMenuItem(id, itemId, menuItemDto);
    return {
      success: true,
      message: 'Item mis à jour',
      data: item,
    };
  }

  /**
   * DELETE /api/admin/tenants/:id/menu-items/:itemId
   * Supprimer un item du menu
   */
  @Delete(':id/menu-items/:itemId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Supprimer un item du menu' })
  async removeMenuItem(
    @Param('id', ParseIntPipe) id: number,
    @Param('itemId', ParseIntPipe) itemId: number,
  ) {
    await this.tenantAdminService.removeMenuItem(id, itemId);
    return {
      success: true,
      message: 'Item supprimé du menu',
    };
  }

  /**
   * PUT /api/admin/tenants/:id/menu-items/reorder
   * Réorganiser les items du menu
   */
  @Put(':id/menu-items/reorder')
  @ApiOperation({ summary: 'Réorganiser les items du menu' })
  async reorderMenuItems(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { items: { id: number; sort_order: number }[] },
  ) {
    await this.tenantAdminService.reorderMenuItems(id, body.items);
    return {
      success: true,
      message: 'Ordre des items mis à jour',
    };
  }

  // ============================================================
  // GESTION DE LA PAGE D'ACCUEIL
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/home-config
   * Récupérer la configuration de la page d'accueil
   */
  @Get(':id/home-config')
  @ApiOperation({ summary: 'Récupérer la config home' })
  async getHomeConfig(@Param('id', ParseIntPipe) id: number) {
    const config = await this.tenantAdminService.getHomeConfig(id);
    return {
      success: true,
      data: config,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/home-config
   * Mettre à jour la configuration de la page d'accueil
   */
  @Put(':id/home-config')
  @ApiOperation({ summary: 'Mettre à jour la config home' })
  async updateHomeConfig(
    @Param('id', ParseIntPipe) id: number,
    @Body() homeConfigDto: TenantHomeConfigInputDto,
  ) {
    const config = await this.tenantAdminService.updateHomeConfig(id, homeConfigDto);
    return {
      success: true,
      message: 'Configuration home mise à jour',
      data: config,
    };
  }

  // ============================================================
  // GESTION DES CONTENUS
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/contents
   * Récupérer les contenus d'un tenant
   */
  @Get(':id/contents')
  @ApiOperation({ summary: 'Récupérer les contenus' })
  @ApiQuery({ name: 'type', required: false, type: String })
  async getContents(
    @Param('id', ParseIntPipe) id: number,
    @Query('type') contentType?: string,
  ) {
    const contents = await this.tenantAdminService.getContents(id, contentType);
    return {
      success: true,
      data: contents,
    };
  }

  /**
   * POST /api/admin/tenants/:id/contents
   * Ajouter un contenu
   */
  @Post(':id/contents')
  @ApiOperation({ summary: 'Ajouter un contenu' })
  async addContent(
    @Param('id', ParseIntPipe) id: number,
    @Body() contentDto: TenantContentInputDto,
  ) {
    const content = await this.tenantAdminService.addContent(id, contentDto);
    return {
      success: true,
      message: 'Contenu ajouté',
      data: content,
    };
  }

  /**
   * PUT /api/admin/tenants/:id/contents/:contentId
   * Mettre à jour un contenu
   */
  @Put(':id/contents/:contentId')
  @ApiOperation({ summary: 'Mettre à jour un contenu' })
  async updateContent(
    @Param('id', ParseIntPipe) id: number,
    @Param('contentId', ParseIntPipe) contentId: number,
    @Body() contentDto: TenantContentInputDto,
  ) {
    const content = await this.tenantAdminService.updateContent(id, contentId, contentDto);
    return {
      success: true,
      message: 'Contenu mis à jour',
      data: content,
    };
  }

  /**
   * DELETE /api/admin/tenants/:id/contents/:contentId
   * Supprimer un contenu
   */
  @Delete(':id/contents/:contentId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Supprimer un contenu' })
  async removeContent(
    @Param('id', ParseIntPipe) id: number,
    @Param('contentId', ParseIntPipe) contentId: number,
  ) {
    await this.tenantAdminService.removeContent(id, contentId);
    return {
      success: true,
      message: 'Contenu supprimé',
    };
  }

  // ============================================================
  // STATISTIQUES PAR TENANT
  // ============================================================

  /**
   * GET /api/admin/tenants/:id/stats
   * Récupérer les statistiques d'un tenant
   */
  @Get(':id/stats')
  @ApiOperation({ summary: 'Statistiques d\'un tenant' })
  async getTenantStats(@Param('id', ParseIntPipe) id: number) {
    const stats = await this.tenantAdminService.getTenantStats(id);
    return {
      success: true,
      data: stats,
    };
  }

  /**
   * GET /api/admin/tenants/:id/panelists
   * Lister les panélistes d'un tenant
   */
  @Get(':id/panelists')
  @ApiOperation({ summary: 'Lister les panélistes d\'un tenant' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  async getTenantPanelists(
    @Param('id', ParseIntPipe) id: number,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: string,
  ) {
    const result = await this.tenantAdminService.getPanelists(id, { page, limit, status });
    return {
      success: true,
      ...result,
    };
  }
}
