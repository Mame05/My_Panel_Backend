// ===== 11. src/rewards/controllers/badges.controller.ts - AVEC CRUD =====
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe, BadRequestException, UseInterceptors, UploadedFile,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
  ApiBody, ApiConsumes,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  BadgesService,
  CreateBadgeDto,
  UpdateBadgeDto,
} from './services/badges.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RBACGuard, RequirePermissions } from '../guards/rbac.guard';
import { PrismaService } from '../../prisma/prisma.service';

import { FileInterceptor } from '@nestjs/platform-express';
import { CloudinaryService } from '../cloudinary/cloudinary.service';


@ApiTags('Badges System')
@ApiBearerAuth()
@Controller('rewards/badges')
@UseGuards(JwtAuthGuard)
export class BadgesController {
  constructor(private readonly badgesService: BadgesService, private readonly prisma: PrismaService,  private readonly cloudinaryService: CloudinaryService) {}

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
   * 🔍 NOUVEAU - Détails d'un badge
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Détails d\'un badge',
    description: 'Récupère les informations détaillées d\'un badge'
  })
  @ApiParam({ name: 'id', description: 'ID du badge' })
  @ApiResponse({ status: 200, description: 'Badge récupéré avec succès' })
  async getBadgeById(@Param('id', ParseIntPipe) id: number) {
    return this.badgesService.getBadgeById(id);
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

  // ================================================================
  // ADMIN ENDPOINTS
  // ================================================================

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
   * ➕ NOUVEAU - Créer un badge (Admin)
   */
  @Post('admin/create')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['create'])
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Créer un badge (Admin)',
    description: 'Crée un nouveau badge dans le système'
  })
  @ApiBody({
    description: 'Données du badge à créer',
    schema: {
      type: 'object',
      required: ['name', 'description', 'xp_required', 'rarity'],
      properties: {
        name: { type: 'string', maxLength: 100, example: 'Super Panéliste' },
        description: { type: 'string', maxLength: 500, example: 'Complétez 100 sondages' },
        icon: { type: 'string', example: 'military_tech' },
        image_url: { type: 'string', nullable: true },
        color: { type: 'string', example: '#f97316' },
        xp_required: { type: 'number', minimum: 0, example: 1000 },
        rarity: { type: 'string', enum: ['common', 'rare', 'epic', 'legendary'], example: 'rare' },
        is_active: { type: 'boolean', default: true },
        sort_order: { type: 'number', default: 0 },
        criteria: { type: 'object', nullable: true }
      }
    }
  })
  @ApiResponse({ status: 201, description: 'Badge créé avec succès' })
  @ApiResponse({ status: 400, description: 'Données invalides' })
  async createBadge(
    @Body() createBadgeDto: CreateBadgeDto,
    @CurrentUser() admin: any
  ) {
    return this.badgesService.createBadge(createBadgeDto);
  }

  /**
   * ✏️ NOUVEAU - Mettre à jour un badge (Admin)
   */
  @Patch('admin/:id')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mettre à jour un badge (Admin)',
    description: 'Modifie les informations d\'un badge existant'
  })
  @ApiParam({ name: 'id', description: 'ID du badge' })
  @ApiBody({
    description: 'Données à mettre à jour (tous les champs sont optionnels)',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        icon: { type: 'string' },
        image_url: { type: 'string' },
        color: { type: 'string' },
        xp_required: { type: 'number' },
        rarity: { type: 'string' },
        is_active: { type: 'boolean' },
        sort_order: { type: 'number' },
        criteria: { type: 'object' }
      }
    }
  })
  @ApiResponse({ status: 200, description: 'Badge mis à jour avec succès' })
  @ApiResponse({ status: 404, description: 'Badge non trouvé' })
  async updateBadge(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateBadgeDto: UpdateBadgeDto,
    @CurrentUser() admin: any
  ) {
    return this.badgesService.updateBadge(id, updateBadgeDto);
  }

  /**
   * 🗑️ NOUVEAU - Supprimer un badge (Admin)
   */
  @Delete('admin/:id')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['delete'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Supprimer un badge (Admin)',
    description: 'Supprime un badge du système (impossible si déjà attribué)'
  })
  @ApiParam({ name: 'id', description: 'ID du badge' })
  @ApiResponse({ status: 200, description: 'Badge supprimé avec succès' })
  @ApiResponse({ status: 400, description: 'Badge déjà attribué, impossible de supprimer' })
  @ApiResponse({ status: 404, description: 'Badge non trouvé' })
  async deleteBadge(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: any
  ) {
    await this.badgesService.deleteBadge(id);
    return {
      message: 'Badge supprimé avec succès',
      id
    };
  }

  /**
   * 🔄 NOUVEAU - Toggle actif/inactif (Admin)
   */
  @Patch('admin/:id/toggle')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Activer/Désactiver badge (Admin)',
    description: 'Change le statut actif/inactif d\'un badge'
  })
  @ApiParam({ name: 'id', description: 'ID du badge' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['is_active'],
      properties: {
        is_active: { type: 'boolean', example: true }
      }
    }
  })
  @ApiResponse({ status: 200, description: 'Statut modifié avec succès' })
  async toggleBadgeActive(
    @Param('id', ParseIntPipe) id: number,
    @Body('is_active') isActive: boolean,
    @CurrentUser() admin: any
  ) {
    return this.badgesService.toggleBadgeActive(id, isActive);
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


  // ================================================================
// 3️⃣ ENDPOINT : Utilisateurs avec leurs badges (Admin)
// ================================================================

  /**
   * 👥 Liste utilisateurs avec badges (Admin)
   */
  @Get('admin/users-badges')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['read'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Utilisateurs avec badges (Admin)',
    description: 'Récupère la liste des utilisateurs avec leurs badges, stats et filtres'
  })
  @ApiQuery({
    name: 'page',
    type: Number,
    required: false,
    description: 'Numéro de page (défaut: 1)'
  })
  @ApiQuery({
    name: 'limit',
    type: Number,
    required: false,
    description: 'Nombre d\'utilisateurs par page (défaut: 20, max: 100)'
  })
  @ApiQuery({
    name: 'search',
    type: String,
    required: false,
    description: 'Recherche par nom, prénom ou email'
  })
  @ApiQuery({
    name: 'minBadges',
    type: Number,
    required: false,
    description: 'Nombre minimum de badges'
  })
  @ApiQuery({
    name: 'rarity',
    enum: ['common', 'rare', 'epic', 'legendary'],
    required: false,
    description: 'Filtrer les utilisateurs ayant au moins un badge de cette rareté'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des utilisateurs avec badges récupérée',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              userId: { type: 'number' },
              userName: { type: 'string' },
              userEmail: { type: 'string' },
              userLevel: { type: 'number' },
              totalXp: { type: 'number' },
              badgesCount: { type: 'number' },
              badges: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'number' },
                    name: { type: 'string' },
                    icon: { type: 'string' },
                    color: { type: 'string' },
                    rarity: { type: 'string' },
                    earnedAt: { type: 'string', format: 'date-time' }
                  }
                }
              }
            }
          }
        },
        meta: {
          type: 'object',
          properties: {
            total: { type: 'number' },
            page: { type: 'number' },
            limit: { type: 'number' },
            totalPages: { type: 'number' }
          }
        }
      }
    }
  })
  async getUsersWithBadges(
    @Query('page', new ValidationPipe({ transform: true })) page = 1,
    @Query('limit', new ValidationPipe({ transform: true })) limit = 20,
    @Query('search') search?: string,
    @Query('minBadges', new ValidationPipe({ transform: true })) minBadges?: number,
    @Query('rarity') rarity?: string
  ) {
    const validPage = Math.max(Number(page) || 1, 1);
    const validLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const offset = (validPage - 1) * validLimit;

    // Construction des filtres WHERE
    const where: any = {
      status: 'active'
    };

    // Filtre recherche
    if (search && search.trim().length >= 2) {
      const searchTerm = search.trim().toLowerCase();
      where.OR = [
        {
          firstname: {
            contains: searchTerm,
            mode: 'insensitive'
          }
        },
        {
          lastname: {
            contains: searchTerm,
            mode: 'insensitive'
          }
        },
        {
          email: {
            contains: searchTerm,
            mode: 'insensitive'
          }
        }
      ];
    }

    // Filtre nombre minimum de badges
    if (minBadges !== null && minBadges !== undefined && minBadges > 0) {
      where.user_badges = {
        some: {} // Au moins un badge
      };
    }

    // Filtre rareté
    if (rarity && ['common', 'rare', 'epic', 'legendary'].includes(rarity)) {
      where.user_badges = {
        some: {
          badge: {
            rarity
          }
        }
      };
    }

    // Récupération des utilisateurs avec leurs badges
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          firstname: true,
          lastname: true,
          email: true,
          level: true,
          xp: true,
          user_badges: {
            select: {
              id: true,
              earned_at: true,
              badge: {
                select: {
                  id: true,
                  name: true,
                  icon: true,
                  color: true,
                  rarity: true,
                  image_url: true
                }
              }
            },
            orderBy: {
              earned_at: 'desc'
            }
          }
        },
        orderBy: [
          { level: 'desc' },
          { xp: 'desc' }
        ],
        skip: offset,
        take: validLimit
      }),
      this.prisma.user.count({ where })
    ]);

    // Filtrer post-requête si minBadges est spécifié (car Prisma ne peut pas filtrer sur count)
    let filteredUsers = users;
    if (minBadges !== null && minBadges !== undefined && minBadges > 0) {
      filteredUsers = users.filter(user => user.user_badges.length >= Number(minBadges));
    }

    // Formater la réponse
    const data = filteredUsers.map(user => ({
      userId: user.id,
      userName: `${user.firstname} ${user.lastname}`,
      userEmail: user.email,
      userLevel: user.level,
      totalXp: user.xp,
      badgesCount: user.user_badges.length,
      badges: user.user_badges.map(ub => ({
        id: ub.badge.id,
        name: ub.badge.name,
        icon: ub.badge.icon,
        color: ub.badge.color,
        rarity: ub.badge.rarity,
        imageUrl: ub.badge.image_url,
        earnedAt: ub.earned_at
      }))
    }));

    const totalPages = Math.ceil(total / validLimit);

    return {
      data,
      meta: {
        total: filteredUsers.length,
        page: validPage,
        limit: validLimit,
        totalPages
      }
    };
  }



  /**
   * 📸 Upload image de badge (Admin)
   */
  @Post('admin/:id/image')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Upload image badge (Admin)',
    description: 'Upload une image personnalisée pour un badge'
  })
  @ApiParam({ name: 'id', description: 'ID du badge' })
  @ApiResponse({ status: 200, description: 'Image uploadée avec succès' })
  async uploadBadgeImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }

    // Vérifier que le badge existe
    const badge = await this.prisma.badge.findUnique({
      where: { id },
      select: { id: true, name: true, image_url: true }
    });

    if (!badge) {
      throw new BadRequestException(`Badge #${id} non trouvé`);
    }

    // Supprimer l'ancienne image si elle existe (extraire public_id de l'URL)
    if (badge.image_url && badge.image_url.includes('cloudinary')) {
      try {
        // Extraire le public_id de l'URL Cloudinary
        const urlParts = badge.image_url.split('/');
        const publicIdWithExt = urlParts.slice(-2).join('/'); // folder/filename
        const publicId = publicIdWithExt.replace(/\.[^/.]+$/, ''); // Remove extension
        await this.cloudinaryService.deleteFile(publicId);
      } catch (error) {
        console.warn('Erreur suppression ancienne image badge:', error);
      }
    }

    // Upload vers Cloudinary
    const options = {
      folder: 'afrik-survey/badges',
      public_id: `badge-${id}-${Date.now()}`,
      resource_type: 'image' as const,
      transformation: [
        { width: 256, height: 256, crop: 'fill' },
        { quality: 'auto', fetch_format: 'auto' },
      ],
    };

    const result = await this.cloudinaryService.uploadFile(file, options);

    // Mettre à jour le badge
    const updatedBadge = await this.prisma.badge.update({
      where: { id },
      data: {
        image_url: result.url,
        updated_at: new Date()
      }
    });

    return {
      message: 'Image uploadée avec succès',
      badge: {
        id: updatedBadge.id,
        name: updatedBadge.name,
        image_url: updatedBadge.image_url
      },
      imageUrls: {
        thumbnail: this.cloudinaryService.getTransformedUrl(
          result.publicId,
          { width: 64, height: 64, crop: 'fill' }
        ),
        small: this.cloudinaryService.getTransformedUrl(
          result.publicId,
          { width: 128, height: 128, crop: 'fill' }
        ),
        medium: this.cloudinaryService.getTransformedUrl(
          result.publicId,
          { width: 256, height: 256, crop: 'fill' }
        ),
      }
    };
  }

  /**
   * 🗑️ Supprimer image badge (Admin)
   */
  @Delete('admin/:id/image')
  @UseGuards(RBACGuard)
  @RequirePermissions('rewards', ['update'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Supprimer image badge (Admin)',
    description: 'Supprime l\'image personnalisée d\'un badge'
  })
  @ApiParam({ name: 'id', description: 'ID du badge' })
  async deleteBadgeImage(@Param('id', ParseIntPipe) id: number) {
    const badge = await this.prisma.badge.findUnique({
      where: { id },
      select: { id: true, image_url: true }
    });

    if (!badge) {
      throw new BadRequestException(`Badge #${id} non trouvé`);
    }

    if (badge.image_url && badge.image_url.includes('cloudinary')) {
      try {
        const urlParts = badge.image_url.split('/');
        const publicIdWithExt = urlParts.slice(-2).join('/');
        const publicId = publicIdWithExt.replace(/\.[^/.]+$/, '');
        await this.cloudinaryService.deleteFile(publicId);
      } catch (error) {
        console.warn('Erreur suppression image:', error);
      }
    }

    await this.prisma.badge.update({
      where: { id },
      data: {
        image_url: null,
        updated_at: new Date()
      }
    });

    return { message: 'Image supprimée avec succès' };
  }

}
