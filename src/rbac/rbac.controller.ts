// ================================================================
// RBAC CONTROLLER - BACKEND NESTJS
// ================================================================
// Fichier: src/rbac/rbac.controller.ts

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
  NotFoundException,
  Patch,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';


@ApiTags('🔐 RBAC - Roles & Permissions')
@Controller('rbac')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class RbacController {
  constructor(private readonly prisma: PrismaService) {}

  // ================================================================
  // ROLES ENDPOINTS
  // ================================================================

  @Get('roles')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Récupérer tous les rôles' })
  async getAllRoles() {
    const roles = await this.prisma.role.findMany({
      where: { is_active: true },
      include: {
        _count: {
          select: { users: true }
        }
      },
      orderBy: { priority: 'desc' }
    });

    // Ne pas supprimer _count, juste ajouter users_count
    return roles.map(role => ({
      ...role,
      users_count: role._count.users,
      // Garder _count pour le frontend qui l'utilise
      _count: role._count
    }));
  }

  @Get('roles/:id')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Récupérer un rôle par ID' })
  async getRoleById(@Param('id', ParseIntPipe) id: number) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: {
        _count: {
          select: { users: true }
        },
        permissions: {
          include: {
            permission: true
          }
        }
      }
    });

    if (!role) {
      throw new NotFoundException(`Rôle avec l'ID ${id} non trouvé`);
    }

    return role;
  }

  @Post('roles')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['create'])
  @ApiOperation({ summary: 'Créer un nouveau rôle' })
  async createRole(@Body() data: any, @CurrentUser() user: any) {
    // Vérifier l'unicité de la clé
    const existing = await this.prisma.role.findUnique({
      where: { key: data.key }
    });

    if (existing) {
      throw new BadRequestException(`Un rôle avec la clé "${data.key}" existe déjà`);
    }

    const role = await this.prisma.role.create({
      data: {
        name: data.name,
        key: data.key,
        description: data.description,
        priority: data.priority || 0,
        is_active: true
      }
    });

    // Log l'action
    await this.prisma.actionLog.create({
      data: {
        user_id: user.userId || user.id,
        action: 'create_role',
        resource: 'role',
        resource_id: role.id,
        details: { role_name: role.name }
      }
    });

    return role;
  }

  @Patch('roles/:id')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['update'])
  @ApiOperation({ summary: 'Mettre à jour un rôle' })
  async updateRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() data: any,
    @CurrentUser() user: any
  ) {
    // Empêcher la modification du super-admin
    const role = await this.prisma.role.findUnique({ where: { id } });

    if (!role) {
      throw new NotFoundException(`Rôle avec l'ID ${id} non trouvé`);
    }

    if (role.key === 'super-admin') {
      throw new BadRequestException('Le rôle super-admin ne peut pas être modifié');
    }

    const updated = await this.prisma.role.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description,
        priority: data.priority,
        is_active: data.is_active
      }
    });

    // Log l'action
    await this.prisma.actionLog.create({
      data: {
        user_id: user.userId || user.id,
        action: 'update_role',
        resource: 'role',
        resource_id: id,
        details: { changes: data }
      }
    });

    return updated;
  }

  @Delete('roles/:id')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['delete'])
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer un rôle' })
  async deleteRole(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any) {
    const role = await this.prisma.role.findUnique({ where: { id } });

    if (!role) {
      throw new NotFoundException(`Rôle avec l'ID ${id} non trouvé`);
    }

    // Empêcher la suppression des rôles système
    if (['super-admin', 'admin', 'moderator', 'panelist'].includes(role.key)) {
      throw new BadRequestException('Les rôles système ne peuvent pas être supprimés');
    }

    // Vérifier qu'aucun utilisateur n'a ce rôle
    const usersCount = await this.prisma.user.count({
      where: { role_id: id }
    });

    if (usersCount > 0) {
      throw new BadRequestException(`Ce rôle est utilisé par ${usersCount} utilisateur(s)`);
    }

    // Supprimer les permissions du rôle d'abord
    await this.prisma.rolePermission.deleteMany({
      where: { role_id: id }
    });

    // Puis supprimer le rôle
    await this.prisma.role.delete({
      where: { id }
    });

    // Log l'action
    await this.prisma.actionLog.create({
      data: {
        user_id: user.userId || user.id,
        action: 'delete_role',
        resource: 'role',
        resource_id: id,
        details: { role_name: role.name }
      }
    });
  }

  // ================================================================
  // PERMISSIONS ENDPOINTS
  // ================================================================

  @Get('permissions')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Récupérer toutes les permissions' })
  async getAllPermissions(@Query('resource') resource?: string) {
    const where = resource ? { resource } : {};

    const permissions = await this.prisma.permission.findMany({
      where: {
        ...where,
        is_active: true
      },
      orderBy: [
        { resource: 'asc' },
        { key: 'asc' }
      ]
    });

    return permissions;
  }

  @Post('permissions')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['create'])
  @ApiOperation({ summary: 'Créer une nouvelle permission' })
  async createPermission(@Body() data: any) {
    const existing = await this.prisma.permission.findUnique({
      where: { key: data.key }
    });

    if (existing) {
      throw new BadRequestException(`Une permission avec la clé "${data.key}" existe déjà`);
    }

    const permission = await this.prisma.permission.create({
      data: {
        name: data.name,
        key: data.key,
        resource: data.resource,
        description: data.description,
        is_active: true
      }
    });

    return permission;
  }

  // ================================================================
  // ROLE-PERMISSIONS (MATRICE)
  // ================================================================

  @Get('roles/:roleId/permissions')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Récupérer les permissions d\'un rôle' })
  async getRolePermissions(@Param('roleId', ParseIntPipe) roleId: number) {
    const permissions = await this.prisma.rolePermission.findMany({
      where: {
        role_id: roleId,
        is_active: true
      },
      include: {
        permission: true
      }
    });

    return permissions;
  }

  @Get('role-permissions')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Récupérer toutes les relations role-permission' })
  async getAllRolePermissions() {
    const rolePermissions = await this.prisma.rolePermission.findMany({
      where: { is_active: true },
      include: {
        role: true,
        permission: true
      }
    });

    return rolePermissions;
  }

  @Post('permissions/bulk-update')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['update'])
  @ApiOperation({ summary: 'Mise à jour en masse des permissions' })
  async bulkUpdatePermissions(@Body() data: { changes: any[] }, @CurrentUser() user: any) {
    const { changes } = data;

    if (!changes || !Array.isArray(changes)) {
      throw new BadRequestException('Le champ "changes" est requis et doit être un tableau');
    }

    const results: any[] = [];

    for (const change of changes) {
      try {
        // Vérifier si la relation existe
        const existing = await this.prisma.rolePermission.findFirst({
          where: {
            role_id: change.role_id,
            permission_id: change.permission_id
          }
        });

        if (existing) {
          // Mettre à jour
          const updated = await this.prisma.rolePermission.update({
            where: { id: existing.id },
            data: {
              can_create: change.can_create,
              can_read: change.can_read,
              can_update: change.can_update,
              can_delete: change.can_delete,
              can_export: change.can_export,
              can_approve: change.can_approve,
              can_publish: change.can_publish,
              constraints: change.constraints || {}
            }
          });
          results.push(updated);
        } else {
          // Créer
          const created = await this.prisma.rolePermission.create({
            data: {
              role_id: change.role_id,
              permission_id: change.permission_id,
              can_create: change.can_create || false,
              can_read: change.can_read || false,
              can_update: change.can_update || false,
              can_delete: change.can_delete || false,
              can_export: change.can_export || false,
              can_approve: change.can_approve || false,
              can_publish: change.can_publish || false,
              constraints: change.constraints || {},
              is_active: true
            }
          });
          results.push(created);
        }
      } catch (error) {
        console.error('Erreur lors de la mise à jour de permission:', error);
      }
    }

    // Log l'action
    await this.prisma.actionLog.create({
      data: {
        user_id: user.userId || user.id,
        action: 'bulk_update_permissions',
        resource: 'role_permission',
        details: { changes_count: changes.length }
      }
    });

    return {
      success: true,
      updated: results.length,
      results
    };
  }

  // ================================================================
  // STATISTIQUES
  // ================================================================

  @Get('statistics')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Statistiques RBAC' })
  async getRbacStatistics() {
    const [rolesCount, permissionsCount, rolePermissionsCount, usersWithRoles] = await Promise.all([
      this.prisma.role.count(),
      this.prisma.permission.count(),
      this.prisma.rolePermission.count({ where: { is_active: true } }),
      this.prisma.user.count({ where: { role_id: { not: null } } })
    ]);

    // Répartition par rôle
    const roleDistribution = await this.prisma.role.findMany({
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      roles_count: rolesCount,
      permissions_count: permissionsCount,
      role_permissions_count: rolePermissionsCount,
      users_with_roles: usersWithRoles,
      role_distribution: roleDistribution.map(r => ({
        role: r.name,
        key: r.key,
        count: r._count.users
      }))
    };
  }

  // ================================================================
  // RESSOURCES DISPONIBLES
  // ================================================================

  @Get('resources')
  @UseGuards(RBACGuard)
  @RequirePermissions('users', ['read'])
  @ApiOperation({ summary: 'Récupérer les ressources disponibles' })
  async getAvailableResources() {
    const permissions = await this.prisma.permission.findMany({
      distinct: ['resource'],
      select: { resource: true }
    });

    return permissions.map(p => p.resource);
  }
}