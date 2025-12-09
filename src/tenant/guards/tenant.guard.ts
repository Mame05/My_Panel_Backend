// src/tenant/guards/tenant.guard.ts
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/**
 * Guard de base pour vérifier qu'un tenant est présent et actif
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Vérifier si la route skip le check tenant
    const skipCheck = this.reflector.get<boolean>(
      'skipTenantCheck',
      context.getHandler(),
    );
    if (skipCheck) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const tenant = request.tenant;

    if (!tenant) {
      throw new ForbiddenException('Tenant non identifié');
    }

    if (tenant.status !== 'active') {
      throw new ForbiddenException(
        `Ce service est temporairement indisponible (statut: ${tenant.status})`,
      );
    }

    return true;
  }
}

/**
 * Guard pour vérifier qu'un module spécifique est activé
 * Utiliser avec le décorateur @RequireModule('module_type')
 */
@Injectable()
export class ModuleEnabledGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredModule = this.reflector.get<string>(
      'requiredModule',
      context.getHandler(),
    );

    // Si aucun module n'est requis, autoriser
    if (!requiredModule) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const tenant = request.tenant;

    if (!tenant) {
      throw new ForbiddenException('Tenant non identifié');
    }

    // Vérifier si le module est activé
    const modules = tenant.modules || [];
    const isEnabled = modules.some(
      (m: any) => m.module_type === requiredModule && m.is_enabled,
    );

    if (!isEnabled) {
      throw new ForbiddenException(
        `Le module "${requiredModule}" n'est pas disponible`,
      );
    }

    return true;
  }
}

/**
 * Guard pour les routes réservées au tenant master
 * Utiliser avec le décorateur @MasterOnly()
 */
@Injectable()
export class MasterOnlyGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const masterOnly = this.reflector.get<boolean>(
      'masterOnly',
      context.getHandler(),
    );

    // Si la route n'est pas master only, autoriser
    if (!masterOnly) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const tenant = request.tenant;

    if (!tenant) {
      throw new ForbiddenException('Tenant non identifié');
    }

    if (!tenant.is_master) {
      throw new ForbiddenException(
        'Cette fonctionnalité est réservée à la plateforme principale',
      );
    }

    return true;
  }
}

/**
 * Guard combiné : Tenant + Authentification + Module
 * Vérifie tout en un seul guard
 */
@Injectable()
export class FullTenantGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const tenant = request.tenant;
    const user = request.user;

    // 1. Vérifier le tenant
    const skipTenantCheck = this.reflector.get<boolean>(
      'skipTenantCheck',
      context.getHandler(),
    );

    if (!skipTenantCheck) {
      if (!tenant) {
        throw new ForbiddenException('Tenant non identifié');
      }
      if (tenant.status !== 'active') {
        throw new ForbiddenException('Service temporairement indisponible');
      }
    }

    // 2. Vérifier le module requis
    const requiredModule = this.reflector.get<string>(
      'requiredModule',
      context.getHandler(),
    );

    if (requiredModule && tenant) {
      const modules = tenant.modules || [];
      const isEnabled = modules.some(
        (m: any) => m.module_type === requiredModule && m.is_enabled,
      );
      if (!isEnabled) {
        throw new ForbiddenException(
          `Le module "${requiredModule}" n'est pas disponible`,
        );
      }
    }

    // 3. Vérifier si master only
    const masterOnly = this.reflector.get<boolean>(
      'masterOnly',
      context.getHandler(),
    );

    if (masterOnly && tenant && !tenant.is_master) {
      throw new ForbiddenException(
        'Fonctionnalité réservée à la plateforme principale',
      );
    }

    return true;
  }
}
