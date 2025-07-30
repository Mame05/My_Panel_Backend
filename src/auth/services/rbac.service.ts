// ===== src/auth/services/rbac.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

export interface UserPermissions {
  userId: number;
  roleId: number;
  roleName: string;
  permissions: {
    [resource: string]: {
      can_create: boolean;
      can_read: boolean;
      can_update: boolean;
      can_delete: boolean;
      can_export: boolean;
      can_approve: boolean;
      can_publish: boolean;
    };
  };
}

@Injectable()
export class RBACService {
  private readonly logger = new Logger(RBACService.name);
  private permissionsCache = new Map<number, UserPermissions>();
  private readonly CACHE_TTL = 15 * 60 * 1000; // 15 minutes

  constructor(private prisma: PrismaService) {}

  /**
   * Récupère toutes les permissions d'un utilisateur avec cache
   */
  async getUserPermissions(userId: number): Promise<UserPermissions | null> {
    // Vérifier le cache
    const cached = this.permissionsCache.get(userId);
    if (cached) {
      return cached;
    }

    try {
      // Récupérer depuis la DB
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: {
          role: {
            include: {
              permissions: {
                where: { is_active: true },
                include: {
                  permission: true
                }
              }
            }
          }
        }
      });

      if (!user || !user.role) {
        this.logger.warn(`Utilisateur ${userId} sans rôle trouvé`);
        return null;
      }

      // Construire l'objet permissions
      const permissions: UserPermissions['permissions'] = {};

      user.role.permissions.forEach(rolePermission => {
        const resource = rolePermission.permission.resource;
        permissions[resource] = {
          can_create: rolePermission.can_create,
          can_read: rolePermission.can_read,
          can_update: rolePermission.can_update,
          can_delete: rolePermission.can_delete,
          can_export: rolePermission.can_export,
          can_approve: rolePermission.can_approve,
          can_publish: rolePermission.can_publish,
        };
      });

      const userPermissions: UserPermissions = {
        userId: user.id,
        roleId: user.role.id,
        roleName: user.role.name,
        permissions
      };

      // Mettre en cache
      this.permissionsCache.set(userId, userPermissions);

      // Nettoyer le cache après TTL
      setTimeout(() => {
        this.permissionsCache.delete(userId);
      }, this.CACHE_TTL);

      return userPermissions;

    } catch (error) {
      this.logger.error(`Erreur lors de la récupération des permissions pour l'utilisateur ${userId}`, error);
      return null;
    }
  }

  /**
   * Vérifie si un utilisateur a une permission spécifique
   */
  async hasPermission(
    userId: number,
    resource: string,
    action: string
  ): Promise<boolean> {
    const userPermissions = await this.getUserPermissions(userId);

    if (!userPermissions) {
      return false;
    }

    const resourcePermissions = userPermissions.permissions[resource];
    if (!resourcePermissions) {
      return false;
    }

    switch (action.toLowerCase()) {
      case 'create':
        return resourcePermissions.can_create;
      case 'read':
        return resourcePermissions.can_read;
      case 'update':
        return resourcePermissions.can_update;
      case 'delete':
        return resourcePermissions.can_delete;
      case 'export':
        return resourcePermissions.can_export;
      case 'approve':
      case 'moderate':
        return resourcePermissions.can_approve;
      case 'publish':
        return resourcePermissions.can_publish;
      default:
        return false;
    }
  }

  /**
   * Vérifie si un utilisateur a AU MOINS UNE des permissions
   */
  async hasAnyPermission(
    userId: number,
    resource: string,
    actions: string[]
  ): Promise<boolean> {
    for (const action of actions) {
      if (await this.hasPermission(userId, resource, action)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Vérifie si un utilisateur a TOUTES les permissions
   */
  async hasAllPermissions(
    userId: number,
    resource: string,
    actions: string[]
  ): Promise<boolean> {
    for (const action of actions) {
      if (!(await this.hasPermission(userId, resource, action))) {
        return false;
      }
    }
    return true;
  }

  /**
   * Vérifie si un utilisateur a un rôle spécifique
   */
  async hasRole(userId: number, roleName: string): Promise<boolean> {
    const userPermissions = await this.getUserPermissions(userId);
    return userPermissions?.roleName === roleName;
  }

  /**
   * Vérifie si un utilisateur a AU MOINS UN des rôles
   */
  async hasAnyRole(userId: number, roleNames: string[]): Promise<boolean> {
    const userPermissions = await this.getUserPermissions(userId);
    return userPermissions ? roleNames.includes(userPermissions.roleName) : false;
  }

  /**
   * Vérifie si un utilisateur est admin (super_admin ou admin)
   */
  async isAdmin(userId: number): Promise<boolean> {
    return this.hasAnyRole(userId, ['super_admin', 'admin']);
  }

  /**
   * Vérifie si un utilisateur est modérateur ou plus
   */
  async isModerator(userId: number): Promise<boolean> {
    return this.hasAnyRole(userId, ['super_admin', 'admin', 'moderator']);
  }

  /**
   * Vérifie si un utilisateur peut gérer un autre utilisateur
   * (hiérarchie des rôles)
   */
  async canManageUser(managerId: number, targetUserId: number): Promise<boolean> {
    const [managerPerms, targetPerms] = await Promise.all([
      this.getUserPermissions(managerId),
      this.getUserPermissions(targetUserId)
    ]);

    if (!managerPerms || !targetPerms) {
      return false;
    }

    // Hiérarchie des rôles (priorité décroissante)
    const roleHierarchy = {
      'super_admin': 100,
      'admin': 80,
      'moderator': 60,
      'manager': 40,
      'analyst': 30,
      'editor': 20,
      'user': 10,
      'panelist': 5
    };

    const managerLevel = roleHierarchy[managerPerms.roleName] || 0;
    const targetLevel = roleHierarchy[targetPerms.roleName] || 0;

    return managerLevel > targetLevel;
  }

  /**
   * Récupère les ressources accessibles pour un utilisateur
   */
  async getUserResources(userId: number): Promise<string[]> {
    const userPermissions = await this.getUserPermissions(userId);
    return userPermissions ? Object.keys(userPermissions.permissions) : [];
  }

  /**
   * Invalide le cache des permissions d'un utilisateur
   */
  invalidateUserCache(userId: number): void {
    this.permissionsCache.delete(userId);
    this.logger.debug(`Cache des permissions invalidé pour l'utilisateur ${userId}`);
  }

  /**
   * Invalide tout le cache (utile après des changements de rôles/permissions)
   */
  invalidateAllCache(): void {
    this.permissionsCache.clear();
    this.logger.debug('Cache des permissions totalement invalidé');
  }

  /**
   * Statistiques du cache
   */
  getCacheStats(): { size: number; users: number[] } {
    return {
      size: this.permissionsCache.size,
      users: Array.from(this.permissionsCache.keys())
    };
  }

  /**
   * Méthode pour vérifier les permissions avec log (debug)
   */
  async checkPermissionWithLog(
    userId: number,
    resource: string,
    action: string
  ): Promise<boolean> {
    const hasPermission = await this.hasPermission(userId, resource, action);

    this.logger.debug(
      `Vérification permission: User ${userId} - ${resource}:${action} = ${hasPermission ? 'AUTORISÉ' : 'REFUSÉ'}`
    );

    return hasPermission;
  }
}
