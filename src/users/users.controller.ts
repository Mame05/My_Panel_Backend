// src/users/users.controller.ts
import {
  Controller,
  Get,
  Put,
  Delete,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Res
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RBACGuard } from '../guards/rbac.guard';


import {
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiBody } from '@nestjs/swagger';

import { Response } from 'express';
import { CreateUserDto } from './dto/create-user.dto';


@ApiTags('👥 Users Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}


  /**
   * 👤 CRÉER UN UTILISATEUR (Admin)
   */
  @Post()
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['create'])
  @ApiOperation({
    summary: 'Créer un utilisateur',
    description: 'Permet à un admin de créer un nouvel utilisateur'
  })
  @ApiBody({ type: CreateUserDto })
  @ApiResponse({ status: 201, description: 'Utilisateur créé avec succès' })
  @ApiResponse({ status: 400, description: 'Données invalides' })
  @ApiResponse({ status: 409, description: 'Email ou téléphone déjà utilisé' })
  async createUser(
    @Body() createDto: CreateUserDto,
    @CurrentUser() admin: any
  ) {
    return this.usersService.createUser(createDto, admin.id);
  }



  @Get('export')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Exporter les utilisateurs',
    description: 'Exporte les utilisateurs filtrés en CSV ou Excel'
  })
  @ApiQuery({ name: 'format', required: false, enum: ['csv', 'xlsx'], description: 'Format (défaut: xlsx)' })
  @ApiQuery({ name: 'status', required: false, description: 'Filtrer par statut' })
  @ApiQuery({ name: 'search', required: false, description: 'Recherche' })
  @ApiQuery({ name: 'role', required: false, description: 'Filtrer par rôle' })
  @ApiQuery({ name: 'region', required: false, description: 'Filtrer par pays' })
  async exportUsers(
    @Res() res: Response,  // ✅ Mettre en PREMIER (requis)
    @Query('format') format?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('region') region?: string
  ) {
    // Valider le format
    const validFormat: 'csv' | 'xlsx' = (format === 'csv') ? 'csv' : 'xlsx';

    // Construire les filtres
    const filters = {
      status: status || undefined,
      search: search || undefined,
      role: role || undefined,
      region: region || undefined
    };

    console.log('📤 Export users with filters:', filters, 'format:', validFormat);

    try {
      const buffer = await this.usersService.exportUsers(filters, validFormat);

      const timestamp = new Date().toISOString().split('T')[0];
      const statusSuffix = status || 'tous';
      const filename = `utilisateurs_${statusSuffix}_${timestamp}.${validFormat}`;

      res.set({
        'Content-Type': validFormat === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': buffer.length
      });

      res.send(buffer);
    } catch (error) {
      console.error('❌ Export error:', error);
      throw error;
    }
  }

  /**
   * 👥 RÉCUPÉRER TOUS LES UTILISATEURS (Admin/Moderator seulement)
   */
  @Get()
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Récupérer tous les utilisateurs avec filtres et pagination',
    description: 'Endpoint pour les admins et modérateurs pour gérer les utilisateurs'
  })
  @ApiResponse({ status: 200, description: 'Liste des utilisateurs récupérée avec succès' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  @ApiQuery({ name: 'page', required: false, description: 'Numéro de page' })
  @ApiQuery({ name: 'limit', required: false, description: 'Nombre d\'éléments par page' })
  @ApiQuery({ name: 'search', required: false, description: 'Recherche par nom, email ou téléphone' })
  @ApiQuery({ name: 'status', required: false, enum: ['active', 'inactive', 'banned'] })
  @ApiQuery({ name: 'role', required: false, description: 'Filtrer par rôle' })
  @ApiQuery({ name: 'region', required: false, description: 'Filtrer par région' })
  async getAllUsers(@Query() query: UserQueryDto) {
    return this.usersService.getAllUsers(query);
  }

  /**
   * 👤 RÉCUPÉRER MON PROFIL
   */
  @Get('me')
  @ApiOperation({
    summary: 'Récupérer mon profil utilisateur',
    description: 'Récupère les informations du profil de l\'utilisateur connecté'
  })
  @ApiResponse({ status: 200, description: 'Profil utilisateur récupéré avec succès' })
  @ApiResponse({ status: 401, description: 'Non authentifié' })
  async getMyProfile(@CurrentUser() user: any) {
    return this.usersService.getUserById(user.userId);
  }

  /**
   * ✏️ METTRE À JOUR MON PROFIL
   */
  @Put('me')
  @ApiOperation({
    summary: 'Mettre à jour mon profil',
    description: 'Permet à un utilisateur de modifier ses informations personnelles'
  })
  @ApiResponse({ status: 200, description: 'Profil mis à jour avec succès' })
  @ApiResponse({ status: 400, description: 'Données invalides' })
  @ApiResponse({ status: 409, description: 'Email ou téléphone déjà utilisé' })
  async updateMyProfile(@CurrentUser() user: any, @Body() updateDto: UpdateUserDto) {
    // ✅ VALIDATION MANUELLE SUPPLÉMENTAIRE
    if (updateDto.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updateDto.email)) {
      throw new BadRequestException('Format d\'email invalide');
    }

    const userId = user.sub || user.userId || user.id;

    if (!userId) {
      throw new BadRequestException('ID utilisateur non trouvé dans le token');
    }

    return this.usersService.updateUserProfile(userId, updateDto);
  }

  /**
   * 🔐 CHANGER MON MOT DE PASSE
   */
  @Put('me/password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Changer mon mot de passe',
    description: 'Permet à un utilisateur de modifier son mot de passe en fournissant l\'ancien'
  })
  @ApiResponse({ status: 200, description: 'Mot de passe modifié avec succès' })
  @ApiResponse({ status: 400, description: 'Mot de passe actuel incorrect ou nouveau mot de passe invalide' })
  async changeMyPassword(@CurrentUser() user: any, @Body() changePasswordDto: ChangePasswordDto) {
    return this.usersService.changePassword(user.userId, changePasswordDto);
  }

  /**
   * 🎯 RECHERCHE D'UTILISATEURS
   */
  @Get('search')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Rechercher des utilisateurs',
    description: 'Recherche d\'utilisateurs par nom, email ou téléphone'
  })
  @ApiQuery({ name: 'q', description: 'Terme de recherche' })
  @ApiQuery({ name: 'limit', required: false, description: 'Nombre de résultats (max 20)' })
  @ApiResponse({ status: 200, description: 'Résultats de recherche' })
  async searchUsers(
    @Query('q') searchTerm: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 10
  ) {
    if (!searchTerm || searchTerm.trim().length < 2) {
      return { users: [], message: 'Le terme de recherche doit contenir au moins 2 caractères' };
    }

    const maxLimit = Math.min(limit, 20); // Maximum 20 résultats
    return { users: await this.usersService.searchUsers(searchTerm.trim(), maxLimit) };
  }

  /**
   * 📊 STATISTIQUES UTILISATEURS (Admin seulement)
   */
  @Get('statistics')
  @UseGuards(RBACGuard)
  @RequirePermissions('analytics', ['read'])
  @ApiOperation({
    summary: 'Statistiques des utilisateurs',
    description: 'Récupère les statistiques générales des utilisateurs pour le dashboard admin'
  })
  @ApiResponse({ status: 200, description: 'Statistiques récupérées avec succès' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async getUsersStatistics() {
    return this.usersService.getUsersStatistics();
  }

  /**
   * 👤 RÉCUPÉRER UN UTILISATEUR PAR ID (Admin/Moderator)
   */
  @Get(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Récupérer un utilisateur par ID',
    description: 'Récupère les détails complets d\'un utilisateur spécifique'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Utilisateur trouvé' })
  @ApiResponse({ status: 404, description: 'Utilisateur non trouvé' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async getUserById(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.getUserById(id);
  }

  /**
   * ✏️ METTRE À JOUR UN UTILISATEUR (Admin/Moderator)
   */
  @Put(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['update'])
  @ApiOperation({
    summary: 'Mettre à jour un utilisateur',
    description: 'Permet aux admins et modérateurs de modifier le profil d\'un utilisateur'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Utilisateur mis à jour avec succès' })
  @ApiResponse({ status: 404, description: 'Utilisateur non trouvé' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async updateUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateDto: UpdateUserDto,
    @CurrentUser() user: any
  ) {
    return this.usersService.updateUserProfile(id, updateDto, user.userId);
  }

  /**
   * 🔒 METTRE À JOUR LE STATUT D'UN UTILISATEUR (Admin/Moderator)
   */
  @Put(':id/status')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['moderate'])
  @ApiOperation({
    summary: 'Mettre à jour le statut d\'un utilisateur',
    description: 'Permet de bannir, désactiver ou réactiver un utilisateur'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Statut mis à jour avec succès' })
  @ApiResponse({ status: 404, description: 'Utilisateur non trouvé' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async updateUserStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() statusDto: UpdateUserStatusDto,
    @CurrentUser() user: any
  ) {
    return this.usersService.updateUserStatus(id, statusDto, user.userId);
  }

  /**
   * 🗑️ SUPPRIMER UN UTILISATEUR (Super Admin seulement)
   */
  @Delete(':id')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['delete'])
  @ApiOperation({
    summary: 'Supprimer un utilisateur',
    description: 'Suppression définitive d\'un utilisateur (Super Admin seulement)'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Utilisateur supprimé avec succès' })
  @ApiResponse({ status: 404, description: 'Utilisateur non trouvé' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async deleteUser(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any) {
    return this.usersService.deleteUser(id, user.userId);
  }

  /**
   * 🎮 RÉCUPÉRER LES BADGES D'UN UTILISATEUR
   */
  @Get(':id/badges')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Récupérer les badges d\'un utilisateur',
    description: 'Liste tous les badges obtenus par un utilisateur'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Badges récupérés avec succès' })
  async getUserBadges(@Param('id', ParseIntPipe) id: number) {
    // Cette méthode sera implémentée dans le module Gamification
    return {
      user_id: id,
      badges: [],
      message: 'Fonctionnalité badges disponible dans le module Gamification'
    };
  }

  /**
   * 📋 RÉCUPÉRER L'HISTORIQUE DES SONDAGES D'UN UTILISATEUR
   */
  @Get(':id/surveys')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Historique des sondages d\'un utilisateur',
    description: 'Liste tous les sondages auxquels un utilisateur a participé'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiQuery({ name: 'page', required: false, description: 'Page de pagination' })
  @ApiQuery({ name: 'limit', required: false, description: 'Nombre par page' })
  @ApiResponse({ status: 200, description: 'Historique récupéré avec succès' })
  async getUserSurveys(
    @Param('id', ParseIntPipe) id: number,
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20
  ) {
    // Cette méthode sera implémentée dans le module Surveys
    return {
      user_id: id,
      surveys: [],
      pagination: {
        current_page: page,
        total_pages: 0,
        total_items: 0,
        items_per_page: limit
      },
      message: 'Fonctionnalité historique sondages disponible dans le module Surveys'
    };
  }

  /**
   * 💰 RÉCUPÉRER L'HISTORIQUE DES PAIEMENTS D'UN UTILISATEUR
   */
  @Get(':id/payments')
  @UseGuards(RBACGuard)
  @RequirePermissions('payments', ['read'])
  @ApiOperation({
    summary: 'Historique des paiements d\'un utilisateur',
    description: 'Liste toutes les demandes de paiement d\'un utilisateur'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'approved', 'rejected', 'paid'] })
  @ApiResponse({ status: 200, description: 'Historique des paiements récupéré' })
  async getUserPayments(
    @Param('id', ParseIntPipe) id: number,
    @Query('status') status?: string
  ) {
    // Cette méthode sera implémentée dans le module Payments
    return {
      user_id: id,
      payments: [],
      total_earned: 0,
      total_pending: 0,
      message: 'Fonctionnalité paiements disponible dans le module Payments'
    };
  }

  /**
   * 🔍 RÉCUPÉRER LES SESSIONS ACTIVES D'UN UTILISATEUR (Admin)
   */
  @Get(':id/sessions')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Sessions actives d\'un utilisateur',
    description: 'Liste toutes les sessions actives d\'un utilisateur pour surveillance'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Sessions récupérées avec succès' })
  async getUserSessions(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.getUserSessions(id);
  }

  /**
   * 🚫 DÉCONNECTER TOUTES LES SESSIONS D'UN UTILISATEUR (Admin)
   */
  @Post(':id/logout-all')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['moderate'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Déconnecter toutes les sessions d\'un utilisateur',
    description: 'Force la déconnexion de toutes les sessions actives d\'un utilisateur'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Toutes les sessions ont été déconnectées' })
  async logoutUserAllSessions(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    return this.usersService.logoutUserAllSessions(id, user.userId);
  }


  // ========================================================================
// 📸 ENDPOINTS AVATAR - À AJOUTER À LA FIN DE users.controller.ts
// ========================================================================

  /**
   * 📸 UPLOAD MON AVATAR (utilisateur connecté)
   */
  @Post('me/avatar')
  @ApiOperation({
    summary: 'Upload mon avatar',
    description: 'Permet à un utilisateur de télécharger sa photo de profil'
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image JPG, PNG, WEBP ou GIF (max 5MB)'
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Avatar uploadé avec succès' })
  @ApiResponse({ status: 400, description: 'Fichier invalide ou trop volumineux' })
  @UseInterceptors(FileInterceptor('file'))
  async uploadMyAvatar(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: any,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }

    const userId = user.sub || user.userId || user.id;
    return this.usersService.uploadAvatar(userId, file);
  }

  /**
   * 🗑️ SUPPRIMER MON AVATAR
   */
  @Delete('me/avatar')
  @ApiOperation({
    summary: 'Supprimer mon avatar',
    description: 'Supprime la photo de profil de l\'utilisateur connecté'
  })
  @ApiResponse({ status: 200, description: 'Avatar supprimé avec succès' })
  @ApiResponse({ status: 400, description: 'Aucun avatar à supprimer' })
  async deleteMyAvatar(@CurrentUser() user: any) {
    const userId = user.sub || user.userId || user.id;
    return this.usersService.deleteAvatar(userId);
  }

  /**
   * 🖼️ OBTENIR LES URLs DE MON AVATAR
   */
  @Get('me/avatar/urls')
  @ApiOperation({
    summary: 'Obtenir les URLs de mon avatar en différentes tailles',
    description: 'Retourne 4 tailles : thumbnail (50px), small (100px), medium (200px), large (400px)'
  })
  @ApiResponse({
    status: 200,
    description: 'URLs de l\'avatar',
    schema: {
      example: {
        thumbnail: 'https://res.cloudinary.com/.../w_50,h_50/avatar.jpg',
        small: 'https://res.cloudinary.com/.../w_100,h_100/avatar.jpg',
        medium: 'https://res.cloudinary.com/.../w_200,h_200/avatar.jpg',
        large: 'https://res.cloudinary.com/.../w_400,h_400/avatar.jpg'
      }
    }
  })
  async getMyAvatarUrls(@CurrentUser() user: any) {
    const userId = user.sub || user.userId || user.id;
    return this.usersService.getAvatarUrls(userId);
  }

  /**
   * 📸 UPLOAD AVATAR D'UN UTILISATEUR (Admin seulement)
   */
  @Post(':id/avatar')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['update'])
  @ApiOperation({
    summary: 'Upload avatar d\'un utilisateur (Admin)',
    description: 'Permet à un admin de télécharger l\'avatar d\'un utilisateur'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Avatar uploadé avec succès' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  @ApiResponse({ status: 404, description: 'Utilisateur non trouvé' })
  @UseInterceptors(FileInterceptor('file'))
  async uploadUserAvatar(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }

    return this.usersService.uploadAvatar(id, file);
  }

  /**
   * 🗑️ SUPPRIMER AVATAR D'UN UTILISATEUR (Admin)
   */
  @Delete(':id/avatar')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['update'])
  @ApiOperation({
    summary: 'Supprimer avatar d\'un utilisateur (Admin)',
    description: 'Permet à un admin de supprimer l\'avatar d\'un utilisateur'
  })
  @ApiParam({ name: 'id', description: 'ID de l\'utilisateur' })
  @ApiResponse({ status: 200, description: 'Avatar supprimé avec succès' })
  @ApiResponse({ status: 403, description: 'Permissions insuffisantes' })
  async deleteUserAvatar(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.deleteAvatar(id);
  }



  /**
   * 🔐 RÉINITIALISER MOT DE PASSE (Admin)
   */
  @Post(':id/reset-password')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['update'])
  @ApiOperation({
    summary: 'Réinitialiser le mot de passe (Admin)',
    description: 'Permet à un admin de réinitialiser le mot de passe d\'un utilisateur sans connaître l\'ancien'
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID de l\'utilisateur' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        new_password: {
          type: 'string',
          minLength: 8,
          description: 'Nouveau mot de passe (minimum 8 caractères)'
        }
      },
      required: ['new_password']
    }
  })
  @ApiResponse({ status: 200, description: 'Mot de passe réinitialisé avec succès' })
  @ApiResponse({ status: 400, description: 'Mot de passe invalide' })
  @ApiResponse({ status: 404, description: 'Utilisateur non trouvé' })
  async adminResetPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { new_password: string },
    @CurrentUser() admin: any
  ) {
    return this.usersService.adminResetPassword(id, body.new_password, admin.id);
  }





}
