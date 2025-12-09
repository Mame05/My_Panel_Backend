// ================================================================
// NEWS CONTROLLER - VERSION COMPLÈTE AVEC ADMIN
// src/news/news.controller.ts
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
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';

import { NewsService } from './news.service';
import { CreateNewsDto, UpdateNewsDto, NewsQueryDto, BulkActionDto } from './dto';

// Guards
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';

// Decorators
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../tenant';

// Services
import { CloudinaryService } from '../cloudinary/cloudinary.service';

@ApiTags('📰 News / Actualités')
@Controller('news')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NewsController {
  constructor(
    private readonly newsService: NewsService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // ════════════════════════════════════════════════════════════
  // 📊 ADMIN - STATISTIQUES & DASHBOARD
  // ════════════════════════════════════════════════════════════

  /**
   * GET /news/admin/stats
   * Statistiques pour le dashboard admin
   */
  @Get('admin/stats')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['read'])
  @ApiOperation({
    summary: '[Admin] Statistiques des articles',
    description: 'Retourne les statistiques globales pour le dashboard'
  })
  @ApiResponse({ status: 200, description: 'Statistiques' })
  async getStats(@TenantId() tenantId: number) {
    const stats = await this.newsService.getStats(tenantId);
    return {
      success: true,
      data: stats
    };
  }

  /**
   * GET /news/admin/trends
   * Tendances des 7 derniers jours
   */
  @Get('admin/trends')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['read'])
  @ApiOperation({
    summary: '[Admin] Tendances',
    description: 'Retourne les statistiques des derniers jours'
  })
  @ApiQuery({ name: 'days', required: false, type: Number, description: 'Nombre de jours (défaut: 7)' })
  @ApiResponse({ status: 200, description: 'Tendances' })
  async getTrends(
    @TenantId() tenantId: number,
    @Query('days') days?: number,
  ) {
    const trends = await this.newsService.getTrends(tenantId, days || 7);
    return {
      success: true,
      data: trends
    };
  }

  /**
   * GET /news/admin/authors
   * Liste des auteurs (pour filtres)
   */
  @Get('admin/authors')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['read'])
  @ApiOperation({
    summary: '[Admin] Liste des auteurs',
    description: 'Retourne la liste des auteurs pour les filtres'
  })
  @ApiResponse({ status: 200, description: 'Liste des auteurs' })
  async getAuthors(@TenantId() tenantId: number) {
    const authors = await this.newsService.getAuthors(tenantId);
    return {
      success: true,
      data: authors
    };
  }

  /**
   * GET /news/admin/all
   * Liste complète (incluant brouillons) - Admin only
   */
  @Get('admin/all')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['read'])
  @ApiOperation({
    summary: '[Admin] Liste de tous les articles',
    description: 'Retourne tous les articles incluant les brouillons et archivés'
  })
  @ApiResponse({ status: 200, description: 'Liste paginée des articles' })
  async findAllAdmin(
    @TenantId() tenantId: number,
    @Query(ValidationPipe) query: NewsQueryDto,
  ) {
    const result = await this.newsService.findAll(tenantId, query, true);
    return {
      success: true,
      ...result
    };
  }

  /**
   * GET /news/admin/:id
   * Article par ID (admin, incluant brouillons)
   */
  @Get('admin/:id')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['read'])
  @ApiOperation({
    summary: '[Admin] Récupérer un article par ID',
    description: 'Retourne un article même en brouillon ou archivé'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Article trouvé' })
  async findByIdAdmin(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const article = await this.newsService.findById(tenantId, id, true);
    return {
      success: true,
      data: article
    };
  }

  // ════════════════════════════════════════════════════════════
  // 📤 ADMIN - UPLOAD IMAGE
  // ════════════════════════════════════════════════════════════

  /**
   * POST /news/upload-cover
   * Upload image de couverture
   */
  @Post('upload-cover')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['create'])
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image de couverture (JPG, PNG, WebP)'
        }
      }
    }
  })
  @ApiOperation({
    summary: '[Admin] Upload image de couverture',
    description: 'Upload une image vers Cloudinary (1200x630 optimisé pour partage social)'
  })
  @ApiResponse({ status: 200, description: 'Image uploadée' })
  async uploadCover(
    @TenantId() tenantId: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }

    // Le CloudinaryService gère la validation du type et de la taille
    const result = await this.cloudinaryService.uploadFile(file, {
      folder: `afrik-survey/news/tenant-${tenantId}`,
      resource_type: 'image',
      transformation: [
        { width: 1200, height: 630, crop: 'fill', gravity: 'auto' },
        { quality: 'auto', fetch_format: 'auto' }
      ]
    });

    return {
      success: true,
      data: {
        url: result.url,
        publicId: result.publicId,
        width: result.metadata.width,
        height: result.metadata.height,
        format: result.metadata.format
      }
    };
  }

  /**
   * DELETE /news/delete-cover/:publicId
   * Supprimer une image de couverture
   */
  @Delete('delete-cover/:publicId')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['delete'])
  @ApiOperation({
    summary: '[Admin] Supprimer image de couverture',
    description: 'Supprime une image de Cloudinary'
  })
  @ApiParam({ name: 'publicId', type: 'string', description: 'ID public Cloudinary (encodé en URL)' })
  @ApiResponse({ status: 200, description: 'Image supprimée' })
  async deleteCover(@Param('publicId') publicId: string) {
    // Décoder le publicId (peut contenir des /)
    const decodedPublicId = decodeURIComponent(publicId);
    await this.cloudinaryService.deleteFile(decodedPublicId);
    return {
      success: true,
      message: 'Image supprimée avec succès'
    };
  }

  // ════════════════════════════════════════════════════════════
  // 🔄 ADMIN - ACTIONS SUR ARTICLES
  // ════════════════════════════════════════════════════════════

  /**
   * POST /news/:id/publish
   * Publier un article
   */
  @Post(':id/publish')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Publier un article',
    description: 'Passe le statut de l\'article à "published"'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Article publié' })
  async publish(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const article = await this.newsService.publish(tenantId, id);
    return {
      success: true,
      message: 'Article publié avec succès',
      data: article
    };
  }

  /**
   * POST /news/:id/unpublish
   * Dépublier un article
   */
  @Post(':id/unpublish')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Dépublier un article',
    description: 'Passe le statut de l\'article à "draft"'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Article dépublié' })
  async unpublish(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const article = await this.newsService.unpublish(tenantId, id);
    return {
      success: true,
      message: 'Article repassé en brouillon',
      data: article
    };
  }

  /**
   * POST /news/:id/archive
   * Archiver un article
   */
  @Post(':id/archive')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Archiver un article',
    description: 'Passe le statut de l\'article à "archived"'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Article archivé' })
  async archive(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const article = await this.newsService.archive(tenantId, id);
    return {
      success: true,
      message: 'Article archivé',
      data: article
    };
  }

  /**
   * POST /news/:id/toggle-featured
   * Toggle mise en avant
   */
  @Post(':id/toggle-featured')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Toggle mise en avant',
    description: 'Active/désactive la mise en avant d\'un article'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Statut modifié' })
  async toggleFeatured(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const article = await this.newsService.toggleFeatured(tenantId, id);
    return {
      success: true,
      message: article.featured ? 'Article mis en avant' : 'Article retiré de la une',
      data: article
    };
  }

  /**
   * POST /news/:id/duplicate
   * Dupliquer un article
   */
  @Post(':id/duplicate')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['create'])
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: '[Admin] Dupliquer un article',
    description: 'Crée une copie de l\'article en brouillon'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 201, description: 'Article dupliqué' })
  async duplicate(
    @TenantId() tenantId: number,
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const userId = user.sub || user.userId || user.id;
    const article = await this.newsService.duplicate(tenantId, id, userId);
    return {
      success: true,
      message: 'Article dupliqué avec succès',
      data: article
    };
  }

  // ════════════════════════════════════════════════════════════
  // 📦 ADMIN - ACTIONS EN MASSE
  // ════════════════════════════════════════════════════════════

  /**
   * POST /news/bulk/publish
   * Publier plusieurs articles
   */
  @Post('bulk/publish')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Publier plusieurs articles',
    description: 'Publie tous les articles sélectionnés'
  })
  @ApiResponse({ status: 200, description: 'Articles publiés' })
  async bulkPublish(
    @TenantId() tenantId: number,
    @Body(ValidationPipe) dto: BulkActionDto,
  ) {
    const result = await this.newsService.bulkPublish(tenantId, dto.ids);
    return {
      success: true,
      ...result
    };
  }

  /**
   * POST /news/bulk/archive
   * Archiver plusieurs articles
   */
  @Post('bulk/archive')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Archiver plusieurs articles',
    description: 'Archive tous les articles sélectionnés'
  })
  @ApiResponse({ status: 200, description: 'Articles archivés' })
  async bulkArchive(
    @TenantId() tenantId: number,
    @Body(ValidationPipe) dto: BulkActionDto,
  ) {
    const result = await this.newsService.bulkArchive(tenantId, dto.ids);
    return {
      success: true,
      ...result
    };
  }

  /**
   * POST /news/bulk/delete
   * Supprimer plusieurs articles
   */
  @Post('bulk/delete')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['delete'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Supprimer plusieurs articles',
    description: 'Supprime tous les articles sélectionnés'
  })
  @ApiResponse({ status: 200, description: 'Articles supprimés' })
  async bulkDelete(
    @TenantId() tenantId: number,
    @Body(ValidationPipe) dto: BulkActionDto,
  ) {
    const result = await this.newsService.bulkDelete(tenantId, dto.ids);
    return {
      success: true,
      ...result
    };
  }

  // ════════════════════════════════════════════════════════════
  // 🎯 ROUTES PUBLIQUES (FIXES)
  // ════════════════════════════════════════════════════════════

  /**
   * GET /news/featured
   * Articles mis en avant
   */
  @Get('featured')
  @ApiOperation({
    summary: 'Articles mis en avant',
    description: 'Retourne les articles featured du tenant courant'
  })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Nombre max (défaut: 5)' })
  @ApiResponse({ status: 200, description: 'Liste des articles featured' })
  async getFeatured(
    @TenantId() tenantId: number,
    @Query('limit') limit?: number,
  ) {
    const articles = await this.newsService.getFeatured(tenantId, limit ? parseInt(limit as any, 10) : 5);
    return {
      success: true,
      data: articles
    };
  }

  /**
   * GET /news/categories
   * Catégories disponibles
   */
  @Get('categories')
  @ApiOperation({
    summary: 'Catégories d\'articles',
    description: 'Retourne les catégories avec le nombre d\'articles'
  })
  @ApiResponse({ status: 200, description: 'Liste des catégories' })
  async getCategories(@TenantId() tenantId: number) {
    const categories = await this.newsService.getCategories(tenantId);
    return {
      success: true,
      data: categories
    };
  }

  /**
   * GET /news/slug/:slug
   * Article par slug
   */
  @Get('slug/:slug')
  @ApiOperation({
    summary: 'Récupérer un article par slug',
    description: 'Retourne un article publié par son slug URL'
  })
  @ApiParam({ name: 'slug', type: 'string', description: 'Slug de l\'article' })
  @ApiResponse({ status: 200, description: 'Article trouvé' })
  @ApiResponse({ status: 404, description: 'Article non trouvé' })
  async findBySlug(
    @TenantId() tenantId: number,
    @Param('slug') slug: string,
  ) {
    const article = await this.newsService.findBySlug(tenantId, slug, false);
    return {
      success: true,
      data: article
    };
  }

  // ════════════════════════════════════════════════════════════
  // 📋 ROUTES CRUD DE BASE
  // ════════════════════════════════════════════════════════════

  /**
   * GET /news
   * Liste des articles publiés (panélistes)
   */
  @Get()
  @ApiOperation({
    summary: 'Liste des articles publiés',
    description: 'Retourne les articles publiés du tenant courant avec pagination'
  })
  @ApiResponse({ status: 200, description: 'Liste paginée des articles' })
  async findAll(
    @TenantId() tenantId: number,
    @Query(ValidationPipe) query: NewsQueryDto,
  ) {
    const result = await this.newsService.findAll(tenantId, query, false);
    return {
      success: true,
      ...result
    };
  }

  /**
   * POST /news
   * Créer un article (admin)
   */
  @Post()
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['create'])
  @ApiOperation({
    summary: '[Admin] Créer un article',
    description: 'Crée un nouvel article pour le tenant courant'
  })
  @ApiResponse({ status: 201, description: 'Article créé' })
  async create(
    @TenantId() tenantId: number,
    @CurrentUser() user: any,
    @Body(ValidationPipe) dto: CreateNewsDto,
  ) {
    const userId = user.sub || user.userId || user.id;
    const article = await this.newsService.create(tenantId, userId, dto);
    return {
      success: true,
      message: 'Article créé avec succès',
      data: article
    };
  }

  // ════════════════════════════════════════════════════════════
  // 🔢 ROUTES AVEC PARAMÈTRE :id - TOUJOURS À LA FIN
  // ════════════════════════════════════════════════════════════

  /**
   * GET /news/:id
   * ⚠️ IMPORTANT : Cette route DOIT être APRÈS toutes les routes fixes
   */
  @Get(':id')
  @ApiOperation({
    summary: 'Récupérer un article par ID',
    description: 'Retourne un article publié par son ID'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Article trouvé' })
  @ApiResponse({ status: 404, description: 'Article non trouvé' })
  async findById(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const article = await this.newsService.findById(tenantId, id, false);
    return {
      success: true,
      data: article
    };
  }

  /**
   * PATCH /news/:id
   * Modifier un article (admin)
   */
  @Patch(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['update'])
  @ApiOperation({
    summary: '[Admin] Modifier un article',
    description: 'Met à jour un article existant'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Article modifié' })
  async update(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) dto: UpdateNewsDto,
  ) {
    const article = await this.newsService.update(tenantId, id, dto);
    return {
      success: true,
      message: 'Article modifié avec succès',
      data: article
    };
  }

  /**
   * DELETE /news/:id
   * Supprimer un article (admin)
   */
  @Delete(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('news', ['delete'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Admin] Supprimer un article',
    description: 'Supprime définitivement un article'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Article supprimé' })
  async delete(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const result = await this.newsService.delete(tenantId, id);
    return {
      success: true,
      ...result
    };
  }

  /**
   * POST /news/:id/view
   * Incrémenter les vues
   */
  @Post(':id/view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Enregistrer une vue',
    description: 'Incrémente le compteur de vues de l\'article'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Vue enregistrée' })
  async incrementViews(
    @TenantId() tenantId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const result = await this.newsService.incrementViews(tenantId, id);
    return {
      success: true,
      data: result
    };
  }

  /**
   * POST /news/:id/like
   * Liker/Unliker un article
   */
  @Post(':id/like')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Liker ou unliker un article',
    description: 'Toggle le like sur l\'article'
  })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Like toggled' })
  async toggleLike(
    @TenantId() tenantId: number,
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const userId = user.sub || user.userId || user.id;
    const result = await this.newsService.likeArticle(tenantId, id, userId);
    return {
      success: true,
      data: result
    };
  }
}
