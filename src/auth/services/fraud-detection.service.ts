// ===== src/auth/services/fraud-detection.service.ts =====
import { Injectable, Logger } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';

export interface FraudAnalysisResult {
  fraudScore: number;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  recommendedAction: 'allow' | 'require_verification' | 'require_review' | 'block';
  reasons: string[];
  details: {
    ipRisk: number;
    deviceRisk: number;
    behaviorRisk: number;
    dataQualityRisk: number;
    velocityRisk: number;
  };
}

interface ClientInfo {
  ip_address: string;
  user_agent: string;
  device_type?: string;
  browser?: string;
  os?: string;
  country?: string;
  city?: string;
}

@Injectable()
export class FraudDetectionService {
  private readonly logger = new Logger(FraudDetectionService.name);

  // Domaines jetables connus
  private readonly disposableEmailDomains = [
    '10minutemail.com', 'guerrillamail.com', 'mailinator.com', 'tempmail.org',
    'yopmail.com', 'temp-mail.org', 'throwaway.email', 'sharklasers.com',
    'guerrillamailblock.com', 'pokemail.net', 'spam4.me', 'tempail.com',
    'zzz.com', 'mailnesia.com', 'mintemail.com', 'mailhog.example'
  ];

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService
  ) {}

  /**
   * Analyse complète de fraude pour une inscription
   */
  async analyzeRegistrationFraud(
    registerData: any,
    clientInfo: ClientInfo
  ): Promise<FraudAnalysisResult> {
    const analysis = {
      ipRisk: 0,
      deviceRisk: 0,
      behaviorRisk: 0,
      dataQualityRisk: 0,
      velocityRisk: 0
    };

    const reasons: string[] = [];

    // 1. Analyse IP (25% du score)
    analysis.ipRisk = await this.analyzeIpRisk(clientInfo.ip_address, reasons);

    // 2. Analyse Device (20% du score)
    analysis.deviceRisk = await this.analyzeDeviceRisk(clientInfo, reasons);

    // 3. Analyse Comportement (15% du score)
    analysis.behaviorRisk = await this.analyzeBehaviorRisk(registerData, clientInfo, reasons);

    // 4. Analyse Qualité des Données (30% du score - le plus important)
    analysis.dataQualityRisk = await this.analyzeDataQuality(registerData, reasons);

    // 5. Analyse Vélocité (10% du score)
    analysis.velocityRisk = await this.analyzeVelocity(clientInfo.ip_address, reasons);

    // Calcul du score final pondéré
    const fraudScore =
      (analysis.ipRisk * 0.25) +
      (analysis.deviceRisk * 0.20) +
      (analysis.behaviorRisk * 0.15) +
      (analysis.dataQualityRisk * 0.30) +
      (analysis.velocityRisk * 0.10);

    // Détermination du niveau de risque et action recommandée
    let riskLevel: FraudAnalysisResult['riskLevel'];
    let recommendedAction: FraudAnalysisResult['recommendedAction'];

    if (fraudScore >= 0.75) { // ← CHANGÉ: 0.6 vers 0.75 (plus strict)
      riskLevel = 'critical';
      recommendedAction = 'block';
    } else if (fraudScore >= 0.55) { // ← CHANGÉ: 0.4 vers 0.55
      riskLevel = 'high';
      recommendedAction = 'require_review';
    } else if (fraudScore >= 0.35) { // ← CHANGÉ: 0.25 vers 0.35
      riskLevel = 'medium';
      recommendedAction = 'require_verification';
    } else {
      riskLevel = 'low';
      recommendedAction = 'allow';
    }

    this.logger.debug(`Analyse fraude: Score ${fraudScore.toFixed(3)} - ${riskLevel} - ${recommendedAction}`, {
      email: registerData.email,
      ip: clientInfo.ip_address,
      reasons
    });

    return {
      fraudScore: Math.round(fraudScore * 1000) / 1000, // 3 décimales
      riskLevel,
      recommendedAction,
      reasons,
      details: analysis
    };
  }

  /**
   * Analyse des risques liés à l'IP
   */
  private async analyzeIpRisk(ip: string, reasons: string[]): Promise<number> {
    let risk = 0;

    // Compter les comptes existants pour cette IP
    const existingAccounts = await this.prisma.user.count({
      where: { registration_ip: ip }
    });

    if (existingAccounts >= 5) {
      risk += 0.6;
      reasons.push(`${existingAccounts} comptes déjà créés depuis cette IP`);
    } else if (existingAccounts >= 3) {
      risk += 0.3;
      reasons.push(`${existingAccounts} comptes depuis cette IP (suspect)`);
    } else if (existingAccounts >= 2) {
      risk += 0.2;
      reasons.push(`${existingAccounts} comptes depuis cette IP`);
    }

    // Vérifier les tentatives de connexion échouées récentes
    const recentFailures = await this.prisma.securityEvent.count({
      where: {
        ip_address: ip,
        event_type: 'login_failed',
        created_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } // 24h
      }
    });

    if (recentFailures >= 10) {
      risk += 0.6;
      reasons.push(`${recentFailures} tentatives de connexion échouées en 24h`);
    } else if (recentFailures >= 5) {
      risk += 0.3;
      reasons.push(`${recentFailures} tentatives de connexion échouées récentes`);
    }

    // TODO: Vérifier si IP est dans une blacklist
    // TODO: Détecter les proxys/VPN

    return Math.min(risk, 1.0);
  }

  /**
   * Analyse des risques liés au device
   */
  private async analyzeDeviceRisk(clientInfo: ClientInfo, reasons: string[]): Promise<number> {
    let risk = 0;

    // Générer un fingerprint basique du device
    const deviceFingerprint = this.generateDeviceFingerprint(clientInfo);

    // Vérifier si ce device a déjà été utilisé
    const existingDevice = await this.prisma.deviceFingerprint.findFirst({
      where: { fingerprint_hash: deviceFingerprint }
    });

    if (existingDevice) {
      const userCount = await this.prisma.user.count({
        where: { device_fingerprint_id: existingDevice.id }
      });

      if (userCount >= 3) {
        risk += 0.7;
        reasons.push(`${userCount} comptes utilisent le même appareil`);
      } else if (userCount >= 2) {
        risk += 0.4;
        reasons.push(`${userCount} comptes sur cet appareil`);
      }
    }

    // Détecter les User-Agent suspects
    if (this.isSuspiciousUserAgent(clientInfo.user_agent)) {
      risk += 0.5;
      reasons.push('User-Agent suspect (bot possible)');
    }

    return Math.min(risk, 1.0);
  }

  /**
   * Analyse des patterns comportementaux
   */
  private async analyzeBehaviorRisk(registerData: any, clientInfo: ClientInfo, reasons: string[]): Promise<number> {
    let risk = 0;

    // Vérifier les noms similaires
    const similarNames = await this.findSimilarNames(registerData.firstname, registerData.lastname);
    if (similarNames > 2) {
      risk += 0.4;
      reasons.push(`${similarNames} noms similaires trouvés`);
    }

    // Patterns d'email suspects
    if (this.hasSuspiciousEmailPattern(registerData.email)) {
      risk += 0.3;
      reasons.push('Pattern d\'email suspect');
    }

    // Numéros de téléphone séquentiels
    if (registerData.phone && await this.hasSequentialPhone(registerData.phone)) {
      risk += 0.4;
      reasons.push('Numéro de téléphone séquentiel détecté');
    }

    // Incohérence géographique (si disponible)
    if (clientInfo.country && registerData.countryId) {
      const expectedCountry = await this.prisma.country.findUnique({
        where: { id: registerData.countryId }
      });

      if (expectedCountry && expectedCountry.code !== clientInfo.country) {
        risk += 0.2;
        reasons.push('Incohérence géographique IP/pays sélectionné');
      }
    }

    return Math.min(risk, 1.0);
  }

  /**
   * Analyse de la qualité des données
   */
  private async analyzeDataQuality(registerData: any, reasons: string[]): Promise<number> {
    let risk = 0;

    // Email jetable/temporaire
    if (this.isDisposableEmail(registerData.email)) {
      risk += 0.95;
      reasons.push('Email temporaire/jetable détecté');
    }

    // Email déjà utilisé
    const existingEmail = await this.prisma.user.findFirst({
      where: { email: registerData.email }
    });
    if (existingEmail) {
      risk += 0.9;
      reasons.push('Email déjà utilisé');
    }

    // Téléphone déjà utilisé
    if (registerData.phone) {
      const existingPhone = await this.prisma.user.findFirst({
        where: { phone: registerData.phone }
      });
      if (existingPhone) {
        risk += 0.8;
        reasons.push('Numéro de téléphone déjà utilisé');
      }
    }

    // Noms suspects
    if (this.hasSuspiciousNames(registerData.firstname, registerData.lastname)) {
      risk += 0.7;
      reasons.push('Noms suspects (pattern bot détecté)');
    }

    // Âge incohérent
    if (registerData.birthDate) {
      const age = this.calculateAge(new Date(registerData.birthDate));
      if (age < 13 || age > 100) {
        risk += 0.8; // ← CHANGÉ: était 0.5, maintenant 0.8
        reasons.push(`Âge incohérent: ${age} ans`);
      } else if (age < 16) {
        risk += 0.4; // Ajouter un seuil intermédiaire
        reasons.push(`Âge suspect: ${age} ans (mineur)`);
      }
    }

    return Math.min(risk, 1.0);
  }

  /**
   * Analyse de la vélocité d'inscription
   */
  private async analyzeVelocity(ip: string, reasons: string[]): Promise<number> {
    let risk = 0;
    const now = new Date();

    // Compter les inscriptions de la dernière heure
    const lastHour = new Date(now.getTime() - 60 * 60 * 1000);
    const registrationsLastHour = await this.prisma.user.count({
      where: {
        registration_ip: ip,
        created_at: { gte: lastHour }
      }
    });

    if (registrationsLastHour >= 3) {
      risk += 0.8;
      reasons.push(`${registrationsLastHour} inscriptions en 1 heure depuis cette IP`);
    } else if (registrationsLastHour >= 2) {
      risk += 0.4;
      reasons.push(`${registrationsLastHour} inscriptions récentes depuis cette IP`);
    }

    // Compter les inscriptions du jour
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const registrationsToday = await this.prisma.user.count({
      where: {
        registration_ip: ip,
        created_at: { gte: today }
      }
    });

    if (registrationsToday >= 5) {
      risk += 0.6;
      reasons.push(`${registrationsToday} inscriptions aujourd'hui depuis cette IP`);
    }

    // Vérifier l'intervalle avec la dernière inscription
    const lastRegistration = await this.prisma.user.findFirst({
      where: { registration_ip: ip },
      orderBy: { created_at: 'desc' }
    });

    if (lastRegistration) {
      const timeDiff = now.getTime() - lastRegistration.created_at.getTime();
      if (timeDiff < 60 * 1000) { // Moins de 1 minute
        risk += 0.7;
        reasons.push('Inscription trop rapide après la précédente');
      } else if (timeDiff < 5 * 60 * 1000) { // Moins de 5 minutes
        risk += 0.3;
        reasons.push('Inscriptions rapprochées détectées');
      }
    }

    // Détecter les inscriptions nocturnes (indicateur faible)
    const hour = now.getHours();
    if (hour >= 2 && hour <= 6) {
      risk += 0.1;
      reasons.push('Inscription nocturne (2h-6h)');
    }

    return Math.min(risk, 1.0);
  }

  // ===== MÉTHODES UTILITAIRES =====

  private generateDeviceFingerprint(clientInfo: ClientInfo): string {
    const data = `${clientInfo.user_agent}|${clientInfo.device_type}|${clientInfo.browser}|${clientInfo.os}`;
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  private isDisposableEmail(email: string): boolean {
    const domain = email.split('@')[1]?.toLowerCase();
    return this.disposableEmailDomains.includes(domain);
  }

  private isSuspiciousUserAgent(userAgent: string): boolean {
    const suspiciousPatterns = [
      /bot/i, /crawler/i, /spider/i, /scraper/i,
      /automated/i, /python/i, /curl/i, /wget/i
    ];
    return suspiciousPatterns.some(pattern => pattern.test(userAgent));
  }

  private hasSuspiciousEmailPattern(email: string): boolean {
    const suspiciousPatterns = [
      /^[a-z]+\d+@/, // Pattern: lettre + chiffres
      /^test\d*@/i,
      /^admin\d*@/i,
      /^user\d*@/i,
      /\+.*\+/, // Multiples + dans l'email
      /\.{2,}/, // Points consécutifs
    ];
    return suspiciousPatterns.some(pattern => pattern.test(email));
  }

  private hasSuspiciousNames(firstname: string, lastname: string): boolean {
    const suspiciousPatterns = [
      /^(test|admin|user|demo)\d*$/i,
      /^[a-z]+\d+$/i, // Pattern: lettres + chiffres (test123, user456)
      /^(.)\1{3,}$/, // Caractère répété (aaaa, bbbb)
      /^(firstname|lastname|name)$/i,
      /^(bot|fake|spam|temp)/i // Ajouter ces patterns
    ];

    return suspiciousPatterns.some(pattern =>
      pattern.test(firstname) || pattern.test(lastname)
    );
  }

  private async findSimilarNames(firstname: string, lastname: string): Promise<number> {
    // Recherche simplifiée de noms similaires
    const similar = await this.prisma.user.count({
      where: {
        OR: [
          { firstname: { contains: firstname, mode: 'insensitive' } },
          { lastname: { contains: lastname, mode: 'insensitive' } },
          { firstname: lastname },
          { lastname: firstname }
        ]
      }
    });
    return similar;
  }

  private async hasSequentialPhone(phone: string): Promise<number> {
    const digits = phone.replace(/\D/g, '');
    const lastFour = digits.slice(-4);

    // Chercher des numéros avec les 4 derniers chiffres séquentiels
    const pattern = `%${lastFour}`;
    const sequential = await this.prisma.user.count({
      where: {
        phone: { endsWith: lastFour }
      }
    });

    return sequential;
  }

  private calculateAge(birthDate: Date): number {
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }

    return age;
  }
}
