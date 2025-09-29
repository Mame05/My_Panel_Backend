// src/guards/rbac.guard.ts
// VERSION CORRIGÉE : Compatible avec votre structure JWT

import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SetMetadata } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';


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
    // ⛳️ Skip si @Public()
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPermissions = this.reflector.get<{resource: string, actions: string[]}>(
      'permissions',
      context.getHandler(),
    );

    if (!requiredPermissions) {
      return true; // Pas de permissions requises
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Utilisateur non authentifié');
    }

    const userId = user.sub || user.id || user.userId;
    const userRole = user.role;

    if (!userId) {
      throw new ForbiddenException('ID utilisateur manquant dans le token');
    }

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

    if (userRole && userWithPermissions.role.key !== userRole) {
      console.warn('⚠️ Attention: Incohérence JWT role vs DB role:', { jwt: userRole, db: userWithPermissions.role.key });
    }

    // Admins : passe partout
    if (['super-admin', 'admin'].includes(userWithPermissions.role.key)) {
      return true;
    }

    const resourcePermissions = userWithPermissions.role.permissions.filter(
      (rp) => rp.permission.resource === requiredPermissions.resource,
    );

    if (!resourcePermissions.length) {
      throw new ForbiddenException(`Accès refusé à la ressource: ${requiredPermissions.resource}`);
    }

    for (const action of requiredPermissions.actions) {
      const ok = resourcePermissions.some((rp) => {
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
      if (!ok) {
        throw new ForbiddenException(`Permission refusée. Action: ${action} sur ${requiredPermissions.resource}`);
      }
    }

    return true;
  }
}
