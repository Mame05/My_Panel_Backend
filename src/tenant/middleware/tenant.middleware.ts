// src/tenant/middleware/tenant.middleware.ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { TenantService } from '../tenant.service';

// Étendre le type Request pour inclure le tenant
declare global {
  namespace Express {
    interface Request {
      tenant?: any;
      tenantId?: number;
    }
  }
}

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private tenantService: TenantService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    try {
      let tenant: any = null;

      // ============================================================
      // 1. Vérifier le header X-Tenant-Code (priorité haute)
      // ============================================================
      const tenantCode = req.headers['x-tenant-code'] as string;
      if (tenantCode) {
        tenant = await this.tenantService.findByCode(tenantCode);
      }

      // ============================================================
      // 2. Vérifier le subdomain (ex: larcher.panel.sn)
      // ============================================================
      if (!tenant) {
        const host = req.headers.host || '';
        const subdomain = this.extractSubdomain(host);

        if (subdomain && !['www', 'api', 'admin'].includes(subdomain)) {
          tenant = await this.tenantService.findByCode(subdomain);
        }
      }

      // ============================================================
      // 3. Vérifier le domaine custom (ex: sondages.larcher.com)
      // ============================================================
      if (!tenant) {
        const host = req.headers.host || '';
        tenant = await this.tenantService.findByDomain(host);
      }

      // ============================================================
      // 4. Fallback sur le tenant Master (PANEL)
      // ============================================================
      if (!tenant) {
        tenant = await this.tenantService.getMasterTenant();
      }

      // Injecter le tenant dans la requête
      req.tenant = tenant;
      req.tenantId = tenant?.id;

      next();
    } catch (error) {
      // En cas d'erreur, continuer sans tenant (sera géré par le guard)
      console.error('TenantMiddleware error:', error.message);
      next();
    }
  }

  /**
   * Extraire le subdomain depuis le host
   * Exemple: "larcher.panel.sn" → "larcher"
   * Exemple: "panel.sn" → null
   * Exemple: "localhost:3000" → null
   */
  private extractSubdomain(host: string): string | null {
    // Retirer le port si présent
    const hostname = host.split(':')[0];

    // Ignorer localhost
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return null;
    }

    const parts = hostname.split('.');

    // Pour un domaine comme "larcher.panel.sn" (3 parties)
    if (parts.length >= 3) {
      return parts[0];
    }

    return null;
  }
}
