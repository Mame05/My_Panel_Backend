// ===== src/auth/services/security.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Request } from 'express';
// Suppression de UAParser - utilisation d'une détection simple

export interface SecurityEventData {
  user_id?: number;
  event_type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  ip_address: string;
  user_agent?: string;
  metadata?: Record<string, any>;
}

interface DeviceInfo {
  type: string;
  browser: string;
  os: string;
  device_id?: string;
}

interface SecurityCheck {
  isAllowed: boolean;
  riskScore: number;
  reasons: string[];
  requiresAction?: 'captcha' | 'sms_verification' | 'account_lock';
}

interface ClientInfo {
  ip_address: string;
  user_agent: string;
  type: string;
  browser: string;
  os: string;
  device_id?: string;
}

@Injectable()
export class SecurityService {
  private readonly logger = new Logger(SecurityService.name);
  private readonly MAX_FAILED_ATTEMPTS = 5;
  private readonly LOCKOUT_DURATION = 30; // minutes
  private readonly HIGH_RISK_THRESHOLD = 0.7;
  private readonly MEDIUM_RISK_THRESHOLD = 0.4;

  constructor(private prisma: PrismaService) {}

  /**
   * Enregistre un événement de sécurité - MÉTHODE PRINCIPALE
   */
  async logEvent(eventData: SecurityEventData): Promise<void> {
    try {
      await this.prisma.securityEvent.create({
        data: {
          user_id: eventData.user_id,
          event_type: eventData.event_type,
          severity: eventData.severity,
          description: eventData.description,
          ip_address: eventData.ip_address,
          user_agent: eventData.user_agent,
          metadata: eventData.metadata || {},
          created_at: new Date()
        }
      });

      // Logger selon la sévérité
      const logMessage = `[${eventData.severity.toUpperCase()}] ${eventData.event_type}: ${eventData.description}`;

      switch (eventData.severity) {
        case 'critical':
        case 'high':
          this.logger.error(logMessage, { ...eventData });
          break;
        case 'medium':
          this.logger.warn(logMessage, { ...eventData });
          break;
        default:
          this.logger.log(logMessage, { ...eventData });
      }

    } catch (error) {
      this.logger.error('Erreur lors de l\'enregistrement de l\'événement de sécurité', {
        error: error.message,
        eventData
      });
    }
  }

  /**
   * Extraire toutes les informations du client depuis la requête HTTP
   */
  extractClientInfo(request: Request): ClientInfo {
    const ip = this.getClientIP(request);
    const userAgent = request.headers['user-agent'] || '';
    const deviceInfo = this.parseUserAgent(userAgent);

    return {
      ip_address: ip,
      user_agent: userAgent,
      ...deviceInfo
    };
  }

  /**
   * Obtenir l'adresse IP réelle du client (gestion des proxies)
   */
  private getClientIP(request: Request): string {
    // Priorité aux headers de proxy/load balancer
    const forwarded = request.headers['x-forwarded-for'] as string;
    const realIP = request.headers['x-real-ip'] as string;
    const cfConnectingIP = request.headers['cf-connecting-ip'] as string; // Cloudflare

    if (cfConnectingIP) {
      return cfConnectingIP;
    }

    if (forwarded) {
      // X-Forwarded-For peut contenir plusieurs IPs séparées par des virgules
      return forwarded.split(',')[0].trim();
    }

    if (realIP) {
      return realIP;
    }

    // Fallback sur l'IP de connexion directe
    return request.connection?.remoteAddress ||
      request.socket?.remoteAddress ||
      request.ip ||
      '0.0.0.0';
  }

  /**
   * Parser le User-Agent pour extraire les informations d'appareil
   * Version simplifiée sans UAParser
   */
  private parseUserAgent(userAgent: string): DeviceInfo {
    try {
      // Détection simple sans dépendance externe
      const ua = userAgent.toLowerCase();

      // Détection du type d'appareil
      let deviceType = 'desktop';
      if (/mobile|android|iphone|ipod|blackberry|windows phone/i.test(userAgent)) {
        deviceType = 'mobile';
      } else if (/tablet|ipad/i.test(userAgent)) {
        deviceType = 'tablet';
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

      return {
        type: deviceType,
        browser,
        os,
        device_id: this.generateSimpleFingerprint(userAgent)
      };
    } catch (error) {
      this.logger.warn('Erreur parsing User-Agent', { userAgent, error: error.message });
      return {
        type: 'unknown',
        browser: 'Unknown',
        os: 'Unknown',
        device_id: this.generateSimpleFingerprint(userAgent)
      };
    }
  }

  /**
   * Déterminer le type d'appareil (méthode supprimée car intégrée ci-dessus)
   */

  /**
   * Générer un fingerprint unique de l'appareil (version simplifiée)
   */
  private generateDeviceFingerprint(result: any, userAgent: string): string {
    // Version simplifiée
    return this.generateSimpleFingerprint(userAgent);
  }

  /**
   * Générer un fingerprint simple si UAParser échoue
   */
  private generateSimpleFingerprint(userAgent: string): string {
    return Buffer.from(userAgent).toString('base64').substring(0, 32);
  }

  /**
   * Vérifier la sécurité d'une tentative de connexion
   */
  async checkLoginSecurity(userId: number, clientInfo: ClientInfo): Promise<SecurityCheck> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        sessions: {
          where: { is_active: true },
          orderBy: { last_activity: 'desc' },
          take: 20 // Dernières 20 sessions
        },
        security_events: {
          where: {
            created_at: {
              gte: new Date(Date.now() - 24 * 60 * 60 * 1000) // 24h
            }
          },
          orderBy: { created_at: 'desc' }
        }
      }
    });

    if (!user) {
      return {
        isAllowed: false,
        riskScore: 1.0,
        reasons: ['Utilisateur non trouvé']
      };
    }

    let riskScore = 0;
    const reasons: string[] = [];

    // 1. Vérifier le verrouillage de compte
    if (user.account_locked_until && user.account_locked_until > new Date()) {
      const remainingMinutes = Math.ceil(
        (user.account_locked_until.getTime() - Date.now()) / (1000 * 60)
      );
      return {
        isAllowed: false,
        riskScore: 1.0,
        reasons: [`Compte verrouillé pour ${remainingMinutes} minutes`],
        requiresAction: 'account_lock'
      };
    }

    // 2. Vérifier les tentatives de connexion échouées
    if (user.failed_login_attempts >= this.MAX_FAILED_ATTEMPTS) {
      riskScore += 0.5;
      reasons.push(`${user.failed_login_attempts} tentatives échouées`);
    } else if (user.failed_login_attempts >= 3) {
      riskScore += 0.2;
      reasons.push(`${user.failed_login_attempts} tentatives échouées récentes`);
    }

    // 3. Analyser l'historique des IP
    const ipRisk = this.analyzeIPHistory(user.sessions, clientInfo.ip_address);
    riskScore += ipRisk.score;
    reasons.push(...ipRisk.reasons);

    // 4. Analyser l'historique des appareils
    const deviceRisk = this.analyzeDeviceHistory(user.sessions, clientInfo.device_id);
    riskScore += deviceRisk.score;
    reasons.push(...deviceRisk.reasons);

    // 5. Analyser les patterns temporels
    const timeRisk = this.analyzeTimePatterns(user.sessions);
    riskScore += timeRisk.score;
    reasons.push(...timeRisk.reasons);

    // 6. Analyser les événements de sécurité récents
    const securityEventsRisk = this.analyzeRecentSecurityEvents(user.security_events);
    riskScore += securityEventsRisk.score;
    reasons.push(...securityEventsRisk.reasons);

    // 7. Vérifier la géolocalisation (basique)
    const locationRisk = await this.analyzeLocationRisk(clientInfo.ip_address, user.sessions);
    riskScore += locationRisk.score;
    reasons.push(...locationRisk.reasons);

    // Déterminer l'action requise
    let requiresAction: 'captcha' | 'sms_verification' | 'account_lock' | undefined;
    if (riskScore >= 0.9) {
      requiresAction = 'account_lock';
    } else if (riskScore >= this.HIGH_RISK_THRESHOLD) {
      requiresAction = 'sms_verification';
    } else if (riskScore >= this.MEDIUM_RISK_THRESHOLD) {
      requiresAction = 'captcha';
    }

    return {
      isAllowed: riskScore < 0.9,
      riskScore: Math.min(riskScore, 1.0),
      reasons: this.deduplicateReasons(reasons),
      requiresAction
    };
  }

  /**
   * Analyser l'historique des adresses IP
   */
  private analyzeIPHistory(sessions: any[], currentIP: string) {
    if (sessions.length === 0) {
      return { score: 0.2, reasons: ['Première connexion - nouvelle IP'] };
    }

    const ipHistory = sessions.map(s => s.ip_address);
    const uniqueIPs = [...new Set(ipHistory)];
    const isKnownIP = uniqueIPs.includes(currentIP);

    if (!isKnownIP) {
      // Nouvelle IP - analyser la fréquence de changement d'IP
      if (uniqueIPs.length > 10) {
        return { score: 0.4, reasons: ['IP inconnue avec historique IP instable'] };
      } else if (uniqueIPs.length > 5) {
        return { score: 0.3, reasons: ['IP inconnue avec changements fréquents'] };
      }
      return { score: 0.2, reasons: ['Nouvelle adresse IP'] };
    }

    // IP connue - analyser la fréquence d'utilisation
    const ipUsageCount = ipHistory.filter(ip => ip === currentIP).length;
    const usagePercentage = ipUsageCount / sessions.length;

    if (usagePercentage < 0.1) {
      return { score: 0.1, reasons: ['IP rarement utilisée'] };
    }

    return { score: 0, reasons: [] };
  }

  /**
   * Analyser l'historique des appareils
   */
  private analyzeDeviceHistory(sessions: any[], currentDeviceId?: string) {
    if (!currentDeviceId || sessions.length === 0) {
      return { score: 0.1, reasons: [] };
    }

    const deviceHistory = sessions.map(s => s.device_id).filter(Boolean);
    const uniqueDevices = [...new Set(deviceHistory)];
    const isKnownDevice = uniqueDevices.includes(currentDeviceId);

    if (!isKnownDevice) {
      if (uniqueDevices.length > 5) {
        return { score: 0.3, reasons: ['Nouvel appareil avec historique instable'] };
      }
      return { score: 0.2, reasons: ['Nouvel appareil'] };
    }

    const deviceUsageCount = deviceHistory.filter(d => d === currentDeviceId).length;
    const usagePercentage = deviceUsageCount / sessions.length;

    if (usagePercentage < 0.2) {
      return { score: 0.1, reasons: ['Appareil rarement utilisé'] };
    }

    return { score: 0, reasons: [] };
  }

  /**
   * Analyser les patterns temporels
   */
  private analyzeTimePatterns(sessions: any[]) {
    const currentHour = new Date().getHours();

    // Heures suspectes (2h-6h du matin)
    if (currentHour >= 2 && currentHour <= 6) {
      const nightSessions = sessions.filter(s => {
        const hour = new Date(s.login_at).getHours();
        return hour >= 2 && hour <= 6;
      });

      if (nightSessions.length === 0) {
        return { score: 0.2, reasons: ['Connexion inhabituelle en pleine nuit'] };
      }
    }

    // Analyser la fréquence de connexion
    const now = new Date();
    const last24h = sessions.filter(s =>
      new Date(s.login_at) > new Date(now.getTime() - 24 * 60 * 60 * 1000)
    );

    if (last24h.length > 10) {
      return { score: 0.3, reasons: ['Connexions très fréquentes (>10 en 24h)'] };
    } else if (last24h.length > 5) {
      return { score: 0.1, reasons: ['Connexions fréquentes'] };
    }

    return { score: 0, reasons: [] };
  }

  /**
   * Analyser les événements de sécurité récents
   */
  private analyzeRecentSecurityEvents(securityEvents: any[]) {
    if (securityEvents.length === 0) {
      return { score: 0, reasons: [] };
    }

    const highSeverityEvents = securityEvents.filter(e =>
      e.severity === 'high' || e.severity === 'critical'
    );

    if (highSeverityEvents.length > 0) {
      return {
        score: 0.4,
        reasons: [`${highSeverityEvents.length} événements sécurité critiques récents`]
      };
    }

    const mediumSeverityEvents = securityEvents.filter(e => e.severity === 'medium');
    if (mediumSeverityEvents.length >= 3) {
      return {
        score: 0.2,
        reasons: [`${mediumSeverityEvents.length} événements sécurité moyens récents`]
      };
    }

    return { score: 0, reasons: [] };
  }

  /**
   * Analyser le risque géographique (basique)
   */
  private async analyzeLocationRisk(ip: string, sessions: any[]) {
    // TODO: Intégrer un service de géolocalisation IP comme MaxMind ou ipapi
    // Pour l'instant, analyse basique

    if (this.isPrivateIP(ip)) {
      return { score: 0.1, reasons: ['IP privée/locale'] };
    }

    // Analyser les changements de pays/région (simulation)
    // Dans une vraie implémentation, vous utiliseriez un service de géolocalisation
    return { score: 0, reasons: [] };
  }

  /**
   * Créer une nouvelle session utilisateur
   */
  async createSession(
    userId: number,
    tokenId: string,
    clientInfo: ClientInfo,
    riskScore: number = 0
  ) {
    return this.prisma.userSession.create({
      data: {
        user_id: userId,
        token_id: tokenId,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
        device_type: clientInfo.type,
        browser: clientInfo.browser,
        os: clientInfo.os,
        device_id: clientInfo.device_id,
        risk_score: riskScore,
        is_suspicious: riskScore >= this.HIGH_RISK_THRESHOLD,
        login_at: new Date(),
        last_activity: new Date()
      }
    });
  }

  /**
   * Mettre à jour l'activité d'une session
   */
  async updateSessionActivity(tokenId: string) {
    await this.prisma.userSession.updateMany({
      where: {
        token_id: tokenId,
        is_active: true
      },
      data: {
        last_activity: new Date()
      }
    });
  }

  /**
   * Terminer une session
   */
  async endSession(tokenId: string) {
    await this.prisma.userSession.updateMany({
      where: {
        token_id: tokenId,
        is_active: true
      },
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });
  }

  /**
   * Enregistrer un événement de sécurité (méthode alternative)
   */
  async recordSecurityEvent(
    userId: number | null,
    eventType: string,
    severity: 'low' | 'medium' | 'high' | 'critical',
    description: string,
    clientInfo: ClientInfo,
    metadata: any = {}
  ) {
    return this.logEvent({
      user_id: userId || undefined, // ← Correction: null -> undefined
      event_type: eventType,
      severity,
      description,
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata
    });
  }

  /**
   * Incrémenter les tentatives de connexion échouées
   */
  async incrementFailedAttempts(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { failed_login_attempts: true }
    });

    const newAttempts = (user?.failed_login_attempts || 0) + 1;
    const shouldLock = newAttempts >= this.MAX_FAILED_ATTEMPTS;
    const lockUntil = shouldLock
      ? new Date(Date.now() + this.LOCKOUT_DURATION * 60 * 1000)
      : null;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failed_login_attempts: newAttempts,
        account_locked_until: lockUntil
      }
    });

    return {
      attempts: newAttempts,
      isLocked: shouldLock,
      lockUntil
    };
  }

  /**
   * Réinitialiser les tentatives de connexion échouées
   */
  async resetFailedAttempts(userId: number) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failed_login_attempts: 0,
        account_locked_until: null
      }
    });
  }

  /**
   * Obtenir les sessions d'un utilisateur
   */
  async getUserSessions(userId: number) {
    return this.prisma.userSession.findMany({
      where: { user_id: userId },
      orderBy: { last_activity: 'desc' },
      select: {
        id: true,
        ip_address: true,
        device_type: true,
        browser: true,
        os: true,
        country: true,
        city: true,
        is_active: true,
        login_at: true,
        last_activity: true,
        logout_at: true,
        is_suspicious: true,
        risk_score: true
      }
    });
  }

  /**
   * Terminer une session spécifique
   */
  async terminateSession(userId: number, sessionId: number): Promise<boolean> {
    const session = await this.prisma.userSession.findFirst({
      where: {
        id: sessionId,
        user_id: userId,
        is_active: true
      }
    });

    if (session) {
      await this.endSession(session.token_id);
      return true;
    }
    return false;
  }

  /**
   * Terminer toutes les sessions d'un utilisateur
   */
  async terminateAllSessions(userId: number, exceptTokenId?: string) {
    const where: any = {
      user_id: userId,
      is_active: true
    };

    if (exceptTokenId) {
      where.token_id = { not: exceptTokenId };
    }

    const result = await this.prisma.userSession.updateMany({
      where,
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });

    return result.count;
  }

  /**
   * Nettoyer les sessions expirées
   */
  async cleanupExpiredSessions() {
    const expiredSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 jours

    const result = await this.prisma.userSession.updateMany({
      where: {
        last_activity: { lt: expiredSince },
        is_active: true
      },
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });

    return result.count;
  }

  /**
   * Analyser un utilisateur spécifique pour détecter des anomalies
   */
  async analyzeUserSecurity(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        sessions: {
          orderBy: { login_at: 'desc' },
          take: 50
        },
        security_events: {
          orderBy: { created_at: 'desc' },
          take: 20
        }
      }
    });

    if (!user) {
      throw new Error('Utilisateur non trouvé');
    }

    // Analyser les patterns de connexion
    const ipAnalysis = this.analyzeUserIPs(user.sessions);
    const deviceAnalysis = this.analyzeUserDevices(user.sessions);
    const timeAnalysis = this.analyzeUserTimePatterns(user.sessions);

    return {
      user_id: userId,
      risk_score: user.fraud_score || 0,
      failed_attempts: user.failed_login_attempts,
      account_locked: !!user.account_locked_until,
      total_sessions: user.sessions.length,
      suspicious_sessions: user.sessions.filter(s => s.is_suspicious).length,
      security_events: user.security_events.length,
      ip_analysis: ipAnalysis,
      device_analysis: deviceAnalysis,
      time_analysis: timeAnalysis,
      recommendations: this.generateSecurityRecommendations(user)
    };
  }

  // Méthodes utilitaires privées

  private analyzeUserIPs(sessions: any[]) {
    const ips = sessions.map(s => s.ip_address);
    const uniqueIPs = [...new Set(ips)];

    return {
      unique_ips: uniqueIPs.length,
      most_used_ip: this.getMostFrequent(ips),
      ip_changes: this.countIPChanges(sessions),
      suspicious_ips: uniqueIPs.filter(ip => this.isIPSuspicious(ip, sessions))
    };
  }

  private analyzeUserDevices(sessions: any[]) {
    const devices = sessions.map(s => s.device_id).filter(Boolean);
    const uniqueDevices = [...new Set(devices)];

    return {
      unique_devices: uniqueDevices.length,
      device_types: this.groupBy(sessions, 'device_type'),
      browsers: this.groupBy(sessions, 'browser'),
      operating_systems: this.groupBy(sessions, 'os')
    };
  }

  private analyzeUserTimePatterns(sessions: any[]) {
    const hours = sessions.map(s => new Date(s.login_at).getHours());
    const days = sessions.map(s => new Date(s.login_at).getDay());

    return {
      peak_hours: this.getMostFrequentHours(hours),
      peak_days: this.getMostFrequentDays(days),
      night_sessions: hours.filter(h => h >= 22 || h <= 6).length,
      weekend_sessions: days.filter(d => d === 0 || d === 6).length
    };
  }

  private generateSecurityRecommendations(user: any): string[] {
    const recommendations: string[] = [];

    if (user.failed_login_attempts >= 3) {
      recommendations.push('Considérer un changement de mot de passe');
    }

    if (user.sessions.filter(s => s.is_suspicious).length > 2) {
      recommendations.push('Activer l\'authentification à deux facteurs');
    }

    const uniqueIPs = [...new Set(user.sessions.map(s => s.ip_address))];
    if (uniqueIPs.length > 10) {
      recommendations.push('Surveillance accrue des connexions');
    }

    if (!user.email_verified) {
      recommendations.push('Vérifier l\'adresse email');
    }

    if (!user.phone_verified) {
      recommendations.push('Vérifier le numéro de téléphone');
    }

    return recommendations;
  }

  private deduplicateReasons(reasons: string[]): string[] {
    return [...new Set(reasons)];
  }

  private isPrivateIP(ip: string): boolean {
    const privateRanges = [
      /^127\./,
      /^192\.168\./,
      /^10\./,
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
      /^::1$/,
      /^localhost$/i
    ];

    return privateRanges.some(range => range.test(ip));
  }

  private isIPSuspicious(ip: string, sessions: any[]): boolean {
    const ipSessions = sessions.filter(s => s.ip_address === ip);
    return ipSessions.some(s => s.is_suspicious);
  }

  private getMostFrequent(arr: string[]): string | null {
    if (arr.length === 0) return null;

    const frequency = {};
    arr.forEach(item => {
      frequency[item] = (frequency[item] || 0) + 1;
    });

    return Object.keys(frequency).reduce((a, b) =>
      frequency[a] > frequency[b] ? a : b
    );
  }

  private countIPChanges(sessions: any[]): number {
    if (sessions.length <= 1) return 0;

    let changes = 0;
    for (let i = 1; i < sessions.length; i++) {
      if (sessions[i].ip_address !== sessions[i - 1].ip_address) {
        changes++;
      }
    }
    return changes;
  }

  private groupBy(arr: any[], key: string): Record<string, number> {
    return arr.reduce((groups, item) => {
      const value = item[key] || 'Unknown';
      groups[value] = (groups[value] || 0) + 1;
      return groups;
    }, {});
  }

  private getMostFrequentHours(hours: number[]): number[] {
    const frequency = this.groupBy(hours.map(h => ({ hour: h })), 'hour');
    return Object.entries(frequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([hour]) => parseInt(hour));
  }

  private getMostFrequentDays(days: number[]): string[] {
    const dayNames = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    const frequency = this.groupBy(days.map(d => ({ day: dayNames[d] })), 'day');
    return Object.entries(frequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([day]) => day);
  }
}
