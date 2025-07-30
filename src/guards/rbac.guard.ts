// src/guards/rbac.guard.ts
// VERSION CORRIGÉE : Compatible avec votre structure JWT

import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SetMetadata } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';


export const RequirePermissions = (resource: string, actions: string[]) =>
  SetMetadata('permissions', { resource, actions });

// Décorateurs de commodité
export const CanRead = (resource: string) => RequirePermissions(resource, ['read']);
export const CanCreate = (resource: string) => RequirePermissions(resource, ['create']);
export const CanUpdate = (resource: string) => RequirePermissions(resource, ['update']);
export const CanDelete = (resource: string) => RequirePermissions(resource, ['delete']);
export const CanExport = (resource: string) => RequirePermissions(resource, ['export']);
export const CanApprove = (resource: string) => RequirePermissions(resource, ['approve']);
export const CanPublish = (resource: string) => RequirePermissions(resource, ['publish']);

@Injectable()
export class RBACGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.get<{resource: string, actions: string[]}>(
      'permissions',
      context.getHandler(),
    );

    if (!requiredPermissions) {
      return true; // Pas de permissions requises
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // ✅ CORRECTION: Vérifier la structure JWT
    console.log('🔍 DEBUG USER JWT:', JSON.stringify(user, null, 2));

    if (!user) {
      throw new ForbiddenException('Utilisateur non authentifié');
    }

    // ✅ CORRECTION: Support des deux formats (JWT: user.role="admin", DB: user.role_id=2)
    const userId = user.sub || user.id || user.userId;
    const userRole = user.role; // "admin" depuis le JWT

    if (!userId) {
      throw new ForbiddenException('ID utilisateur manquant dans le token');
    }

    // ✅ CORRECTION: Charger l'utilisateur complet depuis la DB avec son role_id
    let userWithPermissions;

    try {
      userWithPermissions = await this.prisma.user.findUnique({
        where: { id: parseInt(userId.toString()) },
        include: {
          role: {
            include: {
              permissions: {
                where: { is_active: true },
                include: { permission: true },
              },
            },
          },
        },
      });
    } catch (error) {
      console.error('❌ Erreur récupération utilisateur:', error);
      throw new ForbiddenException('Erreur de vérification des permissions');
    }

    if (!userWithPermissions) {
      throw new ForbiddenException('Utilisateur non trouvé en base de données');
    }

    if (!userWithPermissions.role) {
      throw new ForbiddenException('Rôle utilisateur non trouvé');
    }

    // ✅ DEBUG: Afficher les informations de l'utilisateur
    console.log('🔍 DEBUG USER DB:', {
      id: userWithPermissions.id,
      email: userWithPermissions.email,
      role: {
        id: userWithPermissions.role.id,
        key: userWithPermissions.role.key,
        name: userWithPermissions.role.name
      },
      permissionsCount: userWithPermissions.role.permissions.length
    });

    // ✅ VÉRIFICATION: Cohérence JWT vs DB
    if (userRole && userWithPermissions.role.key !== userRole) {
      console.warn('⚠️ ATTENTION: Incohérence JWT role vs DB role:', {
        jwt: userRole,
        db: userWithPermissions.role.key
      });
    }

    // Super admin a tous les droits
    if (userWithPermissions.role.key === 'super-admin' || userWithPermissions.role.key === 'admin') {
      console.log('✅ ADMIN ACCESS: Super admin ou admin détecté');
      return true;
    }

    // Vérifier les permissions pour la ressource
    const resourcePermissions = userWithPermissions.role.permissions.filter(
      (rp) => rp.permission.resource === requiredPermissions.resource,
    );

    console.log('🔍 DEBUG PERMISSIONS:', {
      requiredResource: requiredPermissions.resource,
      requiredActions: requiredPermissions.actions,
      foundPermissions: resourcePermissions.map(rp => ({
        resource: rp.permission.resource,
        key: rp.permission.key,
        can_create: rp.can_create,
        can_read: rp.can_read,
        can_update: rp.can_update,
        can_delete: rp.can_delete
      }))
    });

    if (!resourcePermissions.length) {
      throw new ForbiddenException(`Accès refusé à la ressource: ${requiredPermissions.resource}`);
    }

    // Vérifier chaque action requise
    for (const action of requiredPermissions.actions) {
      const hasPermission = resourcePermissions.some((rp) => {
        switch (action.toLowerCase()) {
          case 'create': return rp.can_create;
          case 'read': return rp.can_read;
          case 'update': return rp.can_update;
          case 'delete': return rp.can_delete;
          case 'export': return rp.can_export;
          case 'approve': return rp.can_approve;
          case 'publish': return rp.can_publish;
          default: return false;
        }
      });

      if (!hasPermission) {
        throw new ForbiddenException(
          `Permission refusée. Action: ${action} sur ${requiredPermissions.resource}`,
        );
      }
    }

    console.log('✅ PERMISSIONS VALIDÉES pour', requiredPermissions.resource, requiredPermissions.actions);
    return true;
  }
}
