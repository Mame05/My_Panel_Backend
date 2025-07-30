// ===== src/middleware/activity-tracking.middleware.ts =====
import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express'; // ← Correction: suppression de 'bind'
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';

// Extension de l'interface Request pour nos données custom
declare global {
  namespace Express {
    interface Request {
      clientInfo?: {
        ip_address: string;
        user_agent: string;
        type: 'desktop' | 'mobile' | 'tablet' | 'unknown';
        browser: string;
        os: string;
        device_id?: string;
        country?: string;
        city?: string;
      };
      user?: {
        userId: number;
        email: string;
        role: string;
        tokenId?: string;
      };
      startTime?: number;
    }
  }
}

@Injectable()
export class ActivityTrackingMiddleware implements NestMiddleware {
  private readonly logger = new Logger(ActivityTrackingMiddleware.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const startTime = Date.now();
    req.startTime = startTime;

    try {
      // 1. Extraire les informations client
      const clientInfo = this.extractClientInfo(req);
      req.clientInfo = clientInfo;

      // 2. Extraire l'utilisateur du token JWT (si présent)
      const userInfo = await this.extractUserFromToken(req);
      if (userInfo) {
        req.user = userInfo;
      }

      // 3. Logger la requête entrante
      this.logIncomingRequest(req, clientInfo, userInfo);

      // 4. Mettre à jour l'activité de session (si utilisateur connecté)
      if (userInfo?.tokenId) {
        await this.updateSessionActivity(userInfo.tokenId, clientInfo);
      }

      // 5. Middleware pour capturer la réponse
      const originalSend = res.send;
      const middleware = this; // ← Correction: référence au middleware

      res.send = function(body) {
        // Calculer le temps de réponse
        const responseTime = Date.now() - startTime;

        // Logger la réponse (async, ne bloque pas)
        setImmediate(() => {
          middleware.logResponse(req, res, body, responseTime, clientInfo, userInfo);
        });

        // Appeler la méthode originale
        return originalSend.call(this, body);
      };

    } catch (error) {
      this.logger.error('Erreur dans ActivityTrackingMiddleware:', error);
    }

    next();
  }

  /**
   * Extraire les informations client de la requête (version simplifiée sans UAParser)
   */
  private extractClientInfo(req: Request) {
    const userAgent = req.get('User-Agent') || 'unknown';

    // Obtenir l'IP réelle (gestion reverse proxy)
    const ip = this.getClientIP(req);

    // Détection simple sans UAParser
    const deviceInfo = this.parseUserAgentSimple(userAgent);

    // Créer un ID unique d'appareil basé sur headers
    const deviceId = this.generateDeviceId(req, userAgent);

    return {
      ip_address: ip,
      user_agent: userAgent,
      type: deviceInfo.type,
      browser: deviceInfo.browser,
      os: deviceInfo.os,
      device_id: deviceId,
      // Géolocalisation (pourrait être ajoutée via service externe)
      country: req.get('CF-IPCountry') || req.get('X-Country') || undefined,
      city: req.get('CF-IPCity') || req.get('X-City') || undefined,
    };
  }

  /**
   * Parser User-Agent de manière simple (sans UAParser)
   */
  private parseUserAgentSimple(userAgent: string) {
    const ua = userAgent.toLowerCase();

    // Détection du type d'appareil
    let type: 'desktop' | 'mobile' | 'tablet' | 'unknown' = 'desktop';
    if (/mobile|android|iphone|ipod|blackberry|windows phone/i.test(userAgent)) {
      type = 'mobile';
    } else if (/tablet|ipad/i.test(userAgent)) {
      type = 'tablet';
    }

    // Détection du navigateur
    let browser = 'Unknown';
    if (ua.includes('chrome') && !ua.includes('edge')) {
      browser = 'Chrome';
    } else if (ua.includes('firefox')) {
      browser = 'Firefox';
    } else if (ua.includes('safari') && !ua.includes('chrome')) {
      browser = 'Safari';
    } else if (ua.includes('edge')) {
      browser = 'Edge';
    } else if (ua.includes('opera') || ua.includes('opr')) {
      browser = 'Opera';
    }

    // Détection de l'OS
    let os = 'Unknown';
    if (ua.includes('windows')) {
      os = 'Windows';
    } else if (ua.includes('mac') && !ua.includes('iphone') && !ua.includes('ipad')) {
      os = 'macOS';
    } else if (ua.includes('linux')) {
      os = 'Linux';
    } else if (ua.includes('android')) {
      os = 'Android';
    } else if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) {
      os = 'iOS';
    }

    return { type, browser, os };
  }

  /**
   * Obtenir l'IP réelle du client
   */
  private getClientIP(req: Request): string {
    return (
      req.get('CF-Connecting-IP') ||        // Cloudflare
      req.get('X-Forwarded-For')?.split(',')[0]?.trim() || // Proxy
      req.get('X-Real-IP') ||               // Nginx
      req.get('X-Client-IP') ||             // Apache
      req.connection?.remoteAddress ||       // Direct
      req.socket?.remoteAddress ||          // Socket
      'unknown'
    );
  }

  /**
   * Générer un ID unique d'appareil (version simplifiée)
   */
  private generateDeviceId(req: Request, userAgent: string): string {
    const components = [
      userAgent,
      req.get('Accept-Language') || 'unknown',
      req.get('Accept-Encoding') || 'unknown',
    ];

    // Créer un hash simple (pas cryptographique, juste pour identifier)
    const data = components.join('|');
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }

    return Math.abs(hash).toString(16);
  }

  /**
   * Extraire l'utilisateur du token JWT
   */
  private async extractUserFromToken(req: Request) {
    try {
      const authHeader = req.get('Authorization');
      if (!authHeader?.startsWith('Bearer ')) {
        return null;
      }

      const token = authHeader.substring(7);
      const payload = this.jwtService.verify(token);

      return {
        userId: payload.sub,
        email: payload.email,
        role: payload.role,
        tokenId: payload.tokenId,
      };
    } catch (error) {
      // Token invalide ou expiré - pas d'erreur, c'est normal
      return null;
    }
  }

  /**
   * Logger la requête entrante
   */
  private logIncomingRequest(req: Request, clientInfo: any, userInfo: any) {
    const logData = {
      method: req.method,
      url: req.originalUrl,
      ip: clientInfo.ip_address,
      userAgent: clientInfo.user_agent,
      deviceType: clientInfo.type,
      userId: userInfo?.userId || null,
      timestamp: new Date().toISOString(),
    };

    // Logger différemment selon le niveau
    if (this.isSensitiveRoute(req.originalUrl)) {
      this.logger.warn(`[SENSITIVE] ${req.method} ${req.originalUrl}`, logData);
    } else if (userInfo) {
      this.logger.log(`[AUTH] ${req.method} ${req.originalUrl} - User ${userInfo.userId}`, logData);
    } else {
      this.logger.debug(`[PUBLIC] ${req.method} ${req.originalUrl}`, logData);
    }
  }

  /**
   * Logger la réponse
   */
  private async logResponse(
    req: Request,
    res: Response,
    body: any,
    responseTime: number,
    clientInfo: any,
    userInfo: any
  ) {
    try {
      const statusCode = res.statusCode;
      const isError = statusCode >= 400;
      const isSuccess = statusCode >= 200 && statusCode < 300;

      // Déterminer le niveau de log
      let logLevel: 'log' | 'warn' | 'error' = 'log';
      if (statusCode >= 500) logLevel = 'error';
      else if (statusCode >= 400) logLevel = 'warn';

      const logData = {
        method: req.method,
        url: req.originalUrl,
        statusCode,
        responseTime,
        ip: clientInfo.ip_address,
        userId: userInfo?.userId || null,
        success: isSuccess,
        timestamp: new Date().toISOString(),
      };

      // Logger avec le bon niveau
      this.logger[logLevel](`${req.method} ${req.originalUrl} - ${statusCode} (${responseTime}ms)`, logData);

      // Sauvegarder les activités importantes en base
      if (this.shouldTrackInDatabase(req, res, userInfo)) {
        await this.saveActivityToDatabase(req, res, responseTime, clientInfo, userInfo);
      }

      // Enregistrer les événements de sécurité
      if (isError && this.isSecurityRelevant(req, res)) {
        await this.recordSecurityEvent(req, res, clientInfo, userInfo);
      }

    } catch (error) {
      this.logger.error('Erreur lors du logging de réponse:', error);
    }
  }

  /**
   * Déterminer si cette route est sensible
   */
  private isSensitiveRoute(url: string): boolean {
    const sensitivePatterns = [
      '/auth/login',
      '/auth/register',
      '/auth/forgot-password',
      '/auth/reset-password',
      '/auth/change-password',
      '/admin/',
      '/users/',
      '/payments/',
    ];

    return sensitivePatterns.some(pattern => url.includes(pattern));
  }

  /**
   * Déterminer si on doit tracker en base
   */
  private shouldTrackInDatabase(req: Request, res: Response, userInfo: any): boolean {
    // Tracker seulement si utilisateur connecté
    if (!userInfo?.userId) return false;

    // Tracker les actions importantes
    const importantRoutes = [
      '/auth/',
      '/surveys/',
      '/user-surveys/',
      '/payments/',
      '/admin/',
    ];

    const isImportantRoute = importantRoutes.some(route => req.originalUrl.includes(route));
    const isWriteOperation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const isSuccess = res.statusCode >= 200 && res.statusCode < 300;

    return isImportantRoute && (isWriteOperation || res.statusCode >= 400) && isSuccess;
  }

  /**
   * Déterminer si c'est pertinent pour la sécurité
   */
  private isSecurityRelevant(req: Request, res: Response): boolean {
    const securityStatuses = [401, 403, 429, 409]; // Unauthorized, Forbidden, Rate Limited, Conflict
    const securityRoutes = ['/auth/', '/admin/', '/users/'];

    return securityStatuses.includes(res.statusCode) ||
      securityRoutes.some(route => req.originalUrl.includes(route));
  }

  /**
   * Sauvegarder l'activité en base de données
   */
  private async saveActivityToDatabase(
    req: Request,
    res: Response,
    responseTime: number,
    clientInfo: any,
    userInfo: any
  ) {
    try {
      // Déterminer le type d'action
      const action = this.getActionType(req);
      const resource = this.getResourceType(req);

      // ← Correction: utiliser actionLog au lieu de auditLog
      await this.prisma.actionLog.create({
        data: {
          user_id: userInfo.userId,
          action,
          resource: resource,
          resource_id: this.extractResourceId(req),
          ip_address: clientInfo.ip_address,
          user_agent: clientInfo.user_agent,
          details: {
            method: req.method,
            url: req.originalUrl,
            statusCode: res.statusCode,
            responseTime,
            deviceType: clientInfo.type,
            browser: clientInfo.browser,
            os: clientInfo.os,
            success: res.statusCode >= 200 && res.statusCode < 300,
          },
        },
      });
    } catch (error) {
      this.logger.error('Erreur sauvegarde activité:', error);
    }
  }

  /**
   * Enregistrer un événement de sécurité
   */
  private async recordSecurityEvent(
    req: Request,
    res: Response,
    clientInfo: any,
    userInfo: any
  ) {
    try {
      let eventType: string;
      let severity: 'low' | 'medium' | 'high' | 'critical' = 'medium';
      let description: string;

      switch (res.statusCode) {
        case 401:
          eventType = 'unauthorized_access';
          severity = 'medium';
          description = `Tentative d'accès non autorisé à ${req.originalUrl}`;
          break;
        case 403:
          eventType = 'forbidden_access';
          severity = 'high';
          description = `Accès interdit à ${req.originalUrl}`;
          break;
        case 429:
          eventType = 'rate_limit_exceeded';
          severity = 'high';
          description = `Limite de taux dépassée pour ${req.originalUrl}`;
          break;
        case 409:
          eventType = 'conflict_detected';
          severity = 'low';
          description = `Conflit détecté sur ${req.originalUrl}`;
          break;
        default:
          eventType = 'security_anomaly';
          description = `Anomalie de sécurité détectée (${res.statusCode})`;
      }

      await this.prisma.securityEvent.create({
        data: {
          user_id: userInfo?.userId || null,
          event_type: eventType,
          severity,
          ip_address: clientInfo.ip_address,
          user_agent: clientInfo.user_agent,
          description,
          metadata: {
            method: req.method,
            url: req.originalUrl,
            statusCode: res.statusCode,
            deviceType: clientInfo.type,
            browser: clientInfo.browser,
            os: clientInfo.os,
            timestamp: new Date().toISOString(),
          },
        },
      });
    } catch (error) {
      this.logger.error('Erreur enregistrement événement sécurité:', error);
    }
  }

  /**
   * Mettre à jour l'activité de session
   */
  private async updateSessionActivity(tokenId: string, clientInfo: any) {
    try {
      await this.prisma.userSession.updateMany({
        where: {
          token_id: tokenId,
          is_active: true
        },
        data: {
          last_activity: new Date(),
          // Mettre à jour l'IP si elle a changé (utilisateur mobile)
          ip_address: clientInfo.ip_address,
        },
      });
    } catch (error) {
      // Ne pas faire planter l'app si erreur de tracking
      this.logger.debug('Erreur mise à jour session:', error);
    }
  }

  /**
   * Déterminer le type d'action
   */
  private getActionType(req: Request): string {
    const method = req.method.toLowerCase();
    const url = req.originalUrl.toLowerCase();

    if (url.includes('/login')) return 'login';
    if (url.includes('/logout')) return 'logout';
    if (url.includes('/register')) return 'register';
    if (url.includes('/password')) return 'password_change';

    switch (method) {
      case 'get': return 'read';
      case 'post': return 'create';
      case 'put':
      case 'patch': return 'update';
      case 'delete': return 'delete';
      default: return 'unknown';
    }
  }

  /**
   * Déterminer le type de ressource
   */
  private getResourceType(req: Request): string {
    const url = req.originalUrl.toLowerCase();

    if (url.includes('/auth')) return 'auth';
    if (url.includes('/users')) return 'user';
    if (url.includes('/surveys')) return 'survey';
    if (url.includes('/payments')) return 'payment';
    if (url.includes('/admin')) return 'admin';

    return 'unknown';
  }

  /**
   * Extraire l'ID de ressource de l'URL
   */
  private extractResourceId(req: Request): number | null {
    const matches = req.originalUrl.match(/\/(\d+)(?:\/|$)/);
    return matches ? parseInt(matches[1]) : null;
  }
}
