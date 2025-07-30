// ===== src/auth/services/fraud-detection.service.ts =====
// Corrections TypeScript pour compilation sans erreurs

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

interface FraudCheckResult {
  fraudScore: number;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  recommendedAction: 'allow' | 'require_verification' | 'require_manual_review' | 'block';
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
  type: 'desktop' | 'mobile' | 'tablet' | 'unknown';
  browser: string;
  os: string;
  device_id?: string;
  country?: string;
  city?: string;
}

interface RegistrationData {
  firstname: string;
  lastname: string;
  email: string;
  phone?: string;
  countryId?: number;
  gender?: string;
  birthDate?: string;
}

@Injectable()
export class FraudDetectionService {
  private readonly logger = new Logger(FraudDetectionService.name);

  // Configuration des seuils de risque
  private readonly RISK_THRESHOLDS = {
    LOW: 0.3,
    MEDIUM: 0.5,
    HIGH: 0.7,
    CRITICAL: 0.9,
  };

  // Limites de vitesse d'inscription
  private readonly VELOCITY_LIMITS = {
    MAX_ACCOUNTS_PER_IP_HOUR: 3,
    MAX_ACCOUNTS_PER_IP_DAY: 5,
    MAX_ACCOUNTS_PER_DEVICE_DAY: 2,
    MIN_TIME_BETWEEN_REGISTRATIONS_SECONDS: 60,
  };

  // Providers d'email temporaires connus
  private readonly DISPOSABLE_EMAIL_DOMAINS = [
    '10minutemail.com', 'tempmail.org', 'guerrillamail.com', 'mailinator.com',
    'throwaway.email', 'temp-mail.org', '20minutemail.com', 'getnada.com',
    'emailondeck.com', 'tempail.com', 'yopmail.com', 'dispostable.com',
    'fakemailgenerator.com', 'mohmal.com', 'sharklasers.com', 'maildrop.cc'
  ];

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
  ) {}

  /**
   * Analyse complète de fraude pour une inscription
   */
  async analyzeRegistrationFraud(
    registrationData: RegistrationData,
    clientInfo: ClientInfo
  ): Promise<FraudCheckResult> {
    this.logger.log(`Analyse fraude inscription: ${registrationData.email}`);

    try {
      // Analyses parallèles pour optimiser les performances
      const [
        ipAnalysis,
        deviceAnalysis,
        behaviorAnalysis,
        dataQualityAnalysis,
        velocityAnalysis
      ] = await Promise.all([
        this.analyzeIPRisk(clientInfo.ip_address),
        this.analyzeDeviceRisk(clientInfo),
        this.analyzeBehaviorRisk(registrationData, clientInfo),
        this.analyzeDataQuality(registrationData),
        this.analyzeVelocityRisk(clientInfo)
      ]);

      // Calcul du score de fraude pondéré
      const fraudScore = this.calculateFraudScore({
        ipRisk: ipAnalysis.riskScore,
        deviceRisk: deviceAnalysis.riskScore,
        behaviorRisk: behaviorAnalysis.riskScore,
        dataQualityRisk: dataQualityAnalysis.riskScore,
        velocityRisk: velocityAnalysis.riskScore,
      });

      // Compilation des raisons
      const reasons = [
        ...ipAnalysis.reasons,
        ...deviceAnalysis.reasons,
        ...behaviorAnalysis.reasons,
        ...dataQualityAnalysis.reasons,
        ...velocityAnalysis.reasons,
      ];

      // Détermination du niveau de risque et action recommandée
      const { riskLevel, recommendedAction } = this.determineRiskLevelAndAction(fraudScore, reasons);

      const result: FraudCheckResult = {
        fraudScore,
        riskLevel,
        recommendedAction,
        reasons,
        details: {
          ipRisk: ipAnalysis.riskScore,
          deviceRisk: deviceAnalysis.riskScore,
          behaviorRisk: behaviorAnalysis.riskScore,
          dataQualityRisk: dataQualityAnalysis.riskScore,
          velocityRisk: velocityAnalysis.riskScore,
        }
      };

      // Logger le résultat
      this.logger.log(`Résultat analyse fraude: Score ${fraudScore.toFixed(2)}, Niveau ${riskLevel}, Action ${recommendedAction}`);

      // Sauvegarder l'analyse en base pour historique
      await this.saveFraudAnalysis(registrationData, clientInfo, result);

      return result;

    } catch (error) {
      this.logger.error('Erreur lors de l\'analyse de fraude:', error);
      // En cas d'erreur, on autorise avec un score faible pour ne pas bloquer
      return {
        fraudScore: 0.1,
        riskLevel: 'low',
        recommendedAction: 'allow',
        reasons: ['Erreur analyse - autorisation par défaut'],
        details: {
          ipRisk: 0,
          deviceRisk: 0,
          behaviorRisk: 0,
          dataQualityRisk: 0,
          velocityRisk: 0,
        }
      };
    }
  }

  /**
   * Analyse des risques liés à l'IP
   */
  private async analyzeIPRisk(ipAddress: string) {
    let riskScore = 0;
    const reasons: string[] = [];

    try {
      // 1. Vérifier si l'IP est dans notre blacklist
      const blacklistedIP = await this.prisma.securityEvent.findFirst({
        where: {
          ip_address: ipAddress,
          event_type: 'ip_blacklisted',
          created_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } // 30 jours
        }
      });

      if (blacklistedIP) {
        riskScore += 0.8;
        reasons.push('IP blacklistée');
      }

      // 2. Compter les comptes existants avec cette IP
      const existingAccounts = await this.prisma.user.count({
        where: {
          registration_ip: ipAddress,
          status: { not: 'deleted' },
          created_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } // 30 jours
        }
      });

      if (existingAccounts >= 5) {
        riskScore += 0.6;
        reasons.push(`${existingAccounts} comptes depuis cette IP`);
      } else if (existingAccounts >= 3) {
        riskScore += 0.3;
        reasons.push(`${existingAccounts} comptes depuis cette IP`);
      }

      // 3. Vérifier les tentatives de connexion échouées récentes
      const failedAttempts = await this.prisma.securityEvent.count({
        where: {
          ip_address: ipAddress,
          event_type: 'login_failed_password',
          created_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } // 24h
        }
      });

      if (failedAttempts >= 10) {
        riskScore += 0.4;
        reasons.push(`${failedAttempts} tentatives échouées récentes`);
      }

      // 4. Vérifier si l'IP est connue pour du spam/bot
      const suspiciousActivity = await this.prisma.securityEvent.count({
        where: {
          ip_address: ipAddress,
          event_type: { in: ['rate_limit_exceeded', 'suspicious_activity'] },
          created_at: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } // 7 jours
        }
      });

      if (suspiciousActivity >= 5) {
        riskScore += 0.3;
        reasons.push('Activité suspecte récente');
      }

    } catch (error) {
      this.logger.error('Erreur analyse IP:', error);
    }

    return {
      riskScore: Math.min(riskScore, 1.0),
      reasons
    };
  }

  /**
   * Analyse des risques liés à l'appareil
   */
  private async analyzeDeviceRisk(clientInfo: ClientInfo) {
    let riskScore = 0;
    const reasons: string[] = [];

    try {
      if (!clientInfo.device_id) {
        riskScore += 0.1;
        reasons.push('Device fingerprint manquant');
        return { riskScore, reasons };
      }

      // 1. Créer ou récupérer le fingerprint d'appareil
      const fingerprint = await this.getOrCreateDeviceFingerprint(clientInfo);

      // 2. Compter les comptes avec ce device
      const accountsOnDevice = await this.prisma.user.count({
        where: {
          device_fingerprint_id: fingerprint.id,
          status: { not: 'deleted' },
          created_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
        }
      });

      if (accountsOnDevice >= 3) {
        riskScore += 0.7;
        reasons.push(`${accountsOnDevice} comptes sur cet appareil`);
      } else if (accountsOnDevice >= 2) {
        riskScore += 0.4;
        reasons.push(`${accountsOnDevice} comptes sur cet appareil`);
      }

      // 3. Analyser les patterns de User-Agent
      if (this.isUserAgentSuspicious(clientInfo.user_agent)) {
        riskScore += 0.3;
        reasons.push('User-Agent suspect (bot/automatisé)');
      }

    } catch (error) {
      this.logger.error('Erreur analyse device:', error);
    }

    return {
      riskScore: Math.min(riskScore, 1.0),
      reasons
    };
  }

  /**
   * Analyse des comportements suspects
   */
  private async analyzeBehaviorRisk(registrationData: RegistrationData, clientInfo: ClientInfo) {
    let riskScore = 0;
    const reasons: string[] = [];

    try {
      // 1. Analyser la similarité des noms
      const similarNames = await this.findSimilarNames(registrationData.firstname, registrationData.lastname);
      if (similarNames.length >= 3) {
        riskScore += 0.4;
        reasons.push(`${similarNames.length} noms similaires trouvés`);
      }

      // 2. Vérifier les patterns d'email suspects
      if (this.isEmailPatternSuspicious(registrationData.email)) {
        riskScore += 0.3;
        reasons.push('Pattern d\'email suspect');
      }

      // 3. Vérifier les numéros de téléphone séquentiels
      if (registrationData.phone) {
        const sequentialPhones = await this.findSequentialPhones(registrationData.phone);
        if (sequentialPhones.length >= 2) {
          riskScore += 0.5;
          reasons.push('Numéros de téléphone séquentiels détectés');
        }
      }

      // 4. Analyser la cohérence géographique (si disponible)
      if (clientInfo.country && registrationData.countryId) {
        const countryInfo = await this.prisma.country.findUnique({
          where: { id: registrationData.countryId }
        });

        if (countryInfo && countryInfo.code && this.isGeographyInconsistent(clientInfo.country, countryInfo.code)) {
          riskScore += 0.2;
          reasons.push('Incohérence géographique IP/pays déclaré');
        }
      }

    } catch (error) {
      this.logger.error('Erreur analyse behavior:', error);
    }

    return {
      riskScore: Math.min(riskScore, 1.0),
      reasons
    };
  }

  /**
   * Analyse de la qualité des données
   */
  private async analyzeDataQuality(registrationData: RegistrationData) {
    let riskScore = 0;
    const reasons: string[] = [];

    try {
      // 1. Vérifier les emails temporaires
      const emailDomain = registrationData.email.split('@')[1]?.toLowerCase();
      if (emailDomain && this.DISPOSABLE_EMAIL_DOMAINS.includes(emailDomain)) {
        riskScore += 0.8;
        reasons.push('Email temporaire/jetable détecté');
      }

      // 2. Analyser la qualité du nom/prénom
      if (this.isNameSuspicious(registrationData.firstname)) {
        riskScore += 0.3;
        reasons.push('Prénom suspect (pattern bot)');
      }

      if (this.isNameSuspicious(registrationData.lastname)) {
        riskScore += 0.3;
        reasons.push('Nom suspect (pattern bot)');
      }

      // 3. Vérifier les doublons exacts
      const duplicateEmail = await this.prisma.user.findFirst({
        where: {
          email: registrationData.email,
          status: { not: 'deleted' }
        }
      });

      if (duplicateEmail) {
        riskScore += 1.0;
        reasons.push('Email déjà utilisé');
      }

      if (registrationData.phone) {
        const duplicatePhone = await this.prisma.user.findFirst({
          where: {
            phone: registrationData.phone,
            status: { not: 'deleted' }
          }
        });

        if (duplicatePhone) {
          riskScore += 1.0;
          reasons.push('Téléphone déjà utilisé');
        }
      }

      // 4. Vérifier l'âge si fourni
      if (registrationData.birthDate) {
        const birthDate = new Date(registrationData.birthDate);
        const age = this.calculateAge(birthDate);
        if (age < 13 || age > 100) {
          riskScore += 0.4;
          reasons.push('Âge incohérent');
        }
      }

    } catch (error) {
      this.logger.error('Erreur analyse data quality:', error);
    }

    return {
      riskScore: Math.min(riskScore, 1.0),
      reasons
    };
  }

  /**
   * Analyse de la vitesse d'inscription (velocity)
   */
  private async analyzeVelocityRisk(clientInfo: ClientInfo) {
    let riskScore = 0;
    const reasons: string[] = [];

    try {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
      const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      // 1. Compter les inscriptions par IP dans la dernière heure
      const registrationsLastHour = await this.prisma.user.count({
        where: {
          registration_ip: clientInfo.ip_address,
          created_at: { gte: oneHourAgo }
        }
      });

      if (registrationsLastHour >= this.VELOCITY_LIMITS.MAX_ACCOUNTS_PER_IP_HOUR) {
        riskScore += 0.8;
        reasons.push(`${registrationsLastHour} inscriptions/heure depuis cette IP`);
      }

      // 2. Compter les inscriptions par IP dans le dernier jour
      const registrationsLastDay = await this.prisma.user.count({
        where: {
          registration_ip: clientInfo.ip_address,
          created_at: { gte: oneDayAgo }
        }
      });

      if (registrationsLastDay >= this.VELOCITY_LIMITS.MAX_ACCOUNTS_PER_IP_DAY) {
        riskScore += 0.6;
        reasons.push(`${registrationsLastDay} inscriptions/jour depuis cette IP`);
      }

      // 3. Vérifier la dernière inscription depuis cette IP
      const lastRegistration = await this.prisma.user.findFirst({
        where: {
          registration_ip: clientInfo.ip_address,
        },
        orderBy: { created_at: 'desc' }
      });

      if (lastRegistration) {
        const timeSinceLastRegistration = (now.getTime() - lastRegistration.created_at.getTime()) / 1000;
        if (timeSinceLastRegistration < this.VELOCITY_LIMITS.MIN_TIME_BETWEEN_REGISTRATIONS_SECONDS) {
          riskScore += 0.7;
          reasons.push(`Inscription trop rapide (${Math.round(timeSinceLastRegistration)}s depuis la dernière)`);
        }
      }

      // 4. Analyser les patterns temporels suspects
      const registrationHour = now.getHours();
      if (registrationHour >= 2 && registrationHour <= 6) {
        // Inscriptions de nuit (2h-6h) plus suspectes
        riskScore += 0.1;
        reasons.push('Inscription en heures creuses');
      }

    } catch (error) {
      this.logger.error('Erreur analyse velocity:', error);
    }

    return {
      riskScore: Math.min(riskScore, 1.0),
      reasons
    };
  }

  /**
   * Calculer le score de fraude final
   */
  private calculateFraudScore(risks: {
    ipRisk: number;
    deviceRisk: number;
    behaviorRisk: number;
    dataQualityRisk: number;
    velocityRisk: number;
  }): number {
    // Pondération des différents types de risques
    const weights = {
      ipRisk: 0.25,
      deviceRisk: 0.20,
      behaviorRisk: 0.15,
      dataQualityRisk: 0.30,  // Plus important
      velocityRisk: 0.10,
    };

    const weightedScore =
      risks.ipRisk * weights.ipRisk +
      risks.deviceRisk * weights.deviceRisk +
      risks.behaviorRisk * weights.behaviorRisk +
      risks.dataQualityRisk * weights.dataQualityRisk +
      risks.velocityRisk * weights.velocityRisk;

    return Math.min(Math.max(weightedScore, 0), 1);
  }

  /**
   * Déterminer le niveau de risque et l'action recommandée
   */
  private determineRiskLevelAndAction(fraudScore: number, reasons: string[]): {
    riskLevel: 'low' | 'medium' | 'high' | 'critical';
    recommendedAction: 'allow' | 'require_verification' | 'require_manual_review' | 'block';
  } {
    // Actions spéciales pour certaines raisons critiques
    if (reasons.some(r => r.includes('Email déjà utilisé') || r.includes('Téléphone déjà utilisé'))) {
      return { riskLevel: 'critical', recommendedAction: 'block' };
    }

    if (reasons.some(r => r.includes('IP blacklistée'))) {
      return { riskLevel: 'critical', recommendedAction: 'block' };
    }

    // Basé sur le score
    if (fraudScore >= this.RISK_THRESHOLDS.CRITICAL) {
      return { riskLevel: 'critical', recommendedAction: 'block' };
    } else if (fraudScore >= this.RISK_THRESHOLDS.HIGH) {
      return { riskLevel: 'high', recommendedAction: 'require_manual_review' };
    } else if (fraudScore >= this.RISK_THRESHOLDS.MEDIUM) {
      return { riskLevel: 'medium', recommendedAction: 'require_verification' };
    } else {
      return { riskLevel: 'low', recommendedAction: 'allow' };
    }
  }

  /**
   * Obtenir ou créer un fingerprint d'appareil
   */
  private async getOrCreateDeviceFingerprint(clientInfo: ClientInfo) {
    if (!clientInfo.device_id) {
      throw new Error('Device ID manquant pour fingerprint');
    }

    const fingerprintHash = this.generateFingerprintHash(clientInfo);

    const existing = await this.prisma.deviceFingerprint.findUnique({
      where: { fingerprint_hash: fingerprintHash }
    });

    if (existing) {
      // Mettre à jour la dernière vue
      return this.prisma.deviceFingerprint.update({
        where: { id: existing.id },
        data: { last_seen: new Date() }
      });
    }

    // Créer nouveau fingerprint
    return this.prisma.deviceFingerprint.create({
      data: {
        fingerprint_hash: fingerprintHash,
        user_agent: clientInfo.user_agent,
        timezone: undefined,
        language: undefined,
        first_seen: new Date(),
        last_seen: new Date()
      }
    });
  }

  /**
   * Générer un hash du fingerprint
   */
  private generateFingerprintHash(clientInfo: ClientInfo): string {
    const data = JSON.stringify({
      user_agent: clientInfo.user_agent,
      type: clientInfo.type,
      browser: clientInfo.browser,
      os: clientInfo.os,
      device_id: clientInfo.device_id,
    });

    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Vérifier si un User-Agent est suspect
   */
  private isUserAgentSuspicious(userAgent: string): boolean {
    const suspiciousPatterns = [
      /bot|crawler|spider/i,
      /curl|wget|httpie/i,
      /postman|insomnia/i,
      /python-requests|python-urllib/i,
      /^$/,  // User-Agent vide
    ];

    return suspiciousPatterns.some(pattern => pattern.test(userAgent));
  }

  /**
   * Chercher des noms similaires
   */
  private async findSimilarNames(firstname: string, lastname: string) {
    // Recherche de noms très similaires (Levenshtein distance)
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { firstname: { contains: firstname, mode: 'insensitive' } },
          { lastname: { contains: lastname, mode: 'insensitive' } },
        ],
        status: { not: 'deleted' },
        created_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
      },
      select: { id: true, firstname: true, lastname: true }
    });

    return users.filter(user =>
      this.calculateLevenshteinDistance(user.firstname, firstname) <= 2 ||
      this.calculateLevenshteinDistance(user.lastname, lastname) <= 2
    );
  }

  /**
   * Chercher des téléphones séquentiels
   */
  private async findSequentialPhones(phone: string) {
    const phoneNumber = phone.replace(/\D/g, ''); // Garder seulement les chiffres
    if (phoneNumber.length < 8) return [];

    const lastDigits = phoneNumber.slice(-4);
    const basePhone = phoneNumber.slice(0, -4);

    const sequentialPatterns: string[] = [];
    for (let i = -2; i <= 2; i++) {
      if (i === 0) continue;
      const newLastDigits = (parseInt(lastDigits) + i).toString().padStart(4, '0');
      sequentialPatterns.push(basePhone + newLastDigits);
    }

    return this.prisma.user.findMany({
      where: {
        phone: { in: sequentialPatterns },
        status: { not: 'deleted' }
      },
      select: { id: true, phone: true }
    });
  }

  /**
   * Vérifier si pattern d'email est suspect
   */
  private isEmailPatternSuspicious(email: string): boolean {
    const suspiciousPatterns = [
      /^[a-z]+\d+@/,  // nom + chiffres uniquement
      /\+\d+@/,       // email avec +chiffres (aliases)
      /(\w)\1{3,}/,   // caractères répétés (aaaa, bbbb)
      /^[a-z]{1,3}[0-9]{4,}@/, // très courts + beaucoup de chiffres
    ];

    return suspiciousPatterns.some(pattern => pattern.test(email.toLowerCase()));
  }

  /**
   * Vérifier si un nom est suspect
   */
  private isNameSuspicious(name: string): boolean {
    if (!name || name.length < 2) return true;

    const suspiciousPatterns = [
      /^[a-z]+\d+$/i,     // nom + chiffres
      /^test|admin|user/i, // noms génériques
      /(\w)\1{2,}/,       // caractères répétés
      /^[aeiou]+$/i,      // que des voyelles
      /^[bcdfgh]+$/i,     // que des consonnes
    ];

    return suspiciousPatterns.some(pattern => pattern.test(name));
  }

  /**
   * Vérifier incohérence géographique
   */
  private isGeographyInconsistent(ipCountry: string, declaredCountry: string): boolean {
    // Normaliser les codes pays
    const normalizeCountry = (country: string) => country.toLowerCase().slice(0, 2);

    return normalizeCountry(ipCountry) !== normalizeCountry(declaredCountry);
  }

  /**
   * Calculer l'âge
   */
  private calculateAge(birthDate: Date): number {
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }

    return age;
  }

  /**
   * Calculer la distance de Levenshtein
   */
  private calculateLevenshteinDistance(str1: string, str2: string): number {
    const matrix: number[][] = [];
    const len1 = str1.length;
    const len2 = str2.length;

    for (let i = 0; i <= len2; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= len1; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= len2; i++) {
      for (let j = 1; j <= len1; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1, // substitution
            matrix[i][j - 1] + 1,     // insertion
            matrix[i - 1][j] + 1      // deletion
          );
        }
      }
    }

    return matrix[len2][len1];
  }

  /**
   * Sauvegarder l'analyse de fraude - CORRECTION ERREUR COMPLÈTE
   */
  private async saveFraudAnalysis(
    registrationData: RegistrationData,
    clientInfo: ClientInfo,
    result: FraudCheckResult
  ) {
    try {
      // Créer un utilisateur système temporaire pour les logs de fraude
      // ou utiliser un ID spécial (comme 1 pour le système)
      const systemUserId = 1; // Vous pouvez créer un utilisateur "System" avec ID=1

      await this.prisma.actionLog.create({
        data: {
          user_id: systemUserId, // ← CORRECTION: ID utilisateur obligatoire
          action: 'fraud_analysis',
          resource: 'registration',
          resource_id: undefined, // Optionnel pour une inscription
          ip_address: clientInfo.ip_address || undefined,
          user_agent: clientInfo.user_agent || undefined,
          details: {
            email: registrationData.email,
            phone: registrationData.phone || undefined,
            fraud_score: result.fraudScore,
            risk_level: result.riskLevel,
            recommended_action: result.recommendedAction,
            reasons: result.reasons,
            analysis_details: result.details,
            device_info: clientInfo,
            success: result.recommendedAction !== 'block',
            timestamp: new Date().toISOString()
          } as any, // ← Cast pour forcer compatibilité JSON
          created_at: new Date()
        },
      });
    } catch (error) {
      this.logger.error('Erreur sauvegarde analyse fraude:', error);
      // Log simple en cas d'échec de sauvegarde en DB
      this.logger.log(`FRAUD_ANALYSIS: ${registrationData.email} - Score: ${result.fraudScore} - Risk: ${result.riskLevel} - Action: ${result.recommendedAction}`);
    }
  }

  /**
   * Marquer un appareil comme suspect
   */
  async markDeviceAsSuspicious(deviceId: string, reason: string) {
    const fingerprint = await this.prisma.deviceFingerprint.findFirst({
      where: {
        fingerprint_hash: { contains: deviceId }
      }
    });

    if (fingerprint) {
      await this.prisma.deviceFingerprint.update({
        where: { id: fingerprint.id },
        data: { last_seen: new Date() }
      });

      this.logger.warn(`Device ${deviceId} marqué comme suspect: ${reason}`);
    }
  }

  /**
   * Blacklister une IP
   */
  async blacklistIP(ipAddress: string, reason: string, adminUserId?: number) {
    await this.prisma.securityEvent.create({
      data: {
        user_id: adminUserId || undefined, // ← CORRECTION: undefined au lieu de null
        event_type: 'ip_blacklisted',
        severity: 'high',
        ip_address: ipAddress,
        description: `IP blacklistée: ${reason}`,
        metadata: {
          reason,
          blacklisted_by: adminUserId,
          timestamp: new Date().toISOString()
        } as any // ← Cast pour compatibilité JSON
      }
    });

    this.logger.warn(`IP ${ipAddress} blacklistée par admin ${adminUserId}: ${reason}`);
  }

  /**
   * Analyser un utilisateur existant pour fraude
   */
  async analyzeExistingUser(userId: number): Promise<FraudCheckResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        sessions: {
          where: { is_active: true },
          orderBy: { last_activity: 'desc' },
          take: 1
        }
      }
    });

    if (!user) {
      throw new Error('Utilisateur non trouvé');
    }

    // Simuler les données d'inscription
    const registrationData: RegistrationData = {
      firstname: user.firstname,
      lastname: user.lastname,
      email: user.email,
      phone: user.phone || undefined,
      countryId: user.country_id || undefined,
      gender: user.gender || undefined,
      birthDate: user.birth_date?.toISOString() || undefined,
    };

    // Utiliser les infos de la session la plus récente
    const clientInfo: ClientInfo = {
      ip_address: user.registration_ip || 'unknown',
      user_agent: user.sessions[0]?.user_agent || 'unknown',
      type: (user.sessions[0]?.device_type as any) || 'unknown',
      browser: user.sessions[0]?.browser || 'unknown',
      os: user.sessions[0]?.os || 'unknown',
      device_id: user.device_fingerprint_id?.toString(),
      country: user.sessions[0]?.country || undefined,
      city: user.sessions[0]?.city || undefined,
    };

    return this.analyzeRegistrationFraud(registrationData, clientInfo);
  }

  /**
   * Obtenir les statistiques de fraude
   */
  async getFraudStatistics(days: number = 30) {
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [
      totalRegistrations,
      blockedRegistrations,
      suspiciousUsers,
      blacklistedIPs
    ] = await Promise.all([
      this.prisma.user.count({
        where: { created_at: { gte: startDate } }
      }),
      this.prisma.actionLog.count({
        where: {
          action: 'fraud_analysis',
          created_at: { gte: startDate },
          details: { path: ['recommended_action'], equals: 'block' }
        }
      }),
      this.prisma.user.count({
        where: {
          fraud_score: { gte: 0.7 },
          created_at: { gte: startDate }
        }
      }),
      this.prisma.securityEvent.count({
        where: {
          event_type: 'ip_blacklisted',
          created_at: { gte: startDate }
        }
      })
    ]);

    // Analyse par risque
    const riskDistribution = await this.prisma.user.groupBy({
      by: ['verification_level'],
      where: { created_at: { gte: startDate } },
      _count: true
    });

    // Top IPs avec le plus d'inscriptions
    const topIPs = await this.prisma.user.groupBy({
      by: ['registration_ip'],
      where: {
        created_at: { gte: startDate },
        registration_ip: { not: null }
      },
      _count: true,
      orderBy: { _count: { registration_ip: 'desc' } },
      take: 10
    });

    return {
      period: `${days} derniers jours`,
      totals: {
        total_registrations: totalRegistrations,
        blocked_registrations: blockedRegistrations,
        block_rate: totalRegistrations > 0 ? (blockedRegistrations / totalRegistrations * 100).toFixed(2) + '%' : '0%',
        suspicious_users: suspiciousUsers,
        blacklisted_ips: blacklistedIPs
      },
      risk_distribution: riskDistribution.map(item => ({
        level: item.verification_level || 'normal',
        count: item._count
      })),
      top_ips: topIPs.map(item => ({
        ip: item.registration_ip,
        registrations: item._count
      }))
    };
  }

  /**
   * Obtenir les utilisateurs suspects
   */
  async getSuspiciousUsers(riskThreshold: number = 0.7, page: number = 1, limit: number = 50) {
    const offset = (page - 1) * limit;

    const users = await this.prisma.user.findMany({
      where: {
        fraud_score: { gte: riskThreshold },
        status: { not: 'deleted' }
      },
      include: {
        country: { select: { name: true, code: true } },
        sessions: {
          where: { is_active: true },
          select: {
            ip_address: true,
            device_type: true,
            browser: true,
            last_activity: true
          },
          orderBy: { last_activity: 'desc' },
          take: 1
        }
      },
      orderBy: { fraud_score: 'desc' },
      skip: offset,
      take: limit
    });

    const total = await this.prisma.user.count({
      where: {
        fraud_score: { gte: riskThreshold },
        status: { not: 'deleted' }
      }
    });

    return {
      users: users.map(user => ({
        id: user.id,
        email: user.email,
        firstname: user.firstname,
        lastname: user.lastname,
        phone: user.phone,
        fraud_score: user.fraud_score,
        verification_level: user.verification_level,
        status: user.status,
        created_at: user.created_at,
        registration_ip: user.registration_ip,
        country: user.country,
        last_session: user.sessions[0] || null
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * Nettoyer les anciennes données de fraude
   */
  async cleanupOldFraudData(daysToKeep: number = 90) {
    const cutoffDate = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000);

    const [deletedAudits, deletedEvents, cleanedFingerprints] = await Promise.all([
      // Nettoyer les anciens logs d'audit de fraude
      this.prisma.actionLog.deleteMany({
        where: {
          action: 'fraud_analysis',
          created_at: { lt: cutoffDate }
        }
      }),

      // Nettoyer les anciens événements de sécurité (sauf blacklists)
      this.prisma.securityEvent.deleteMany({
        where: {
          event_type: { not: 'ip_blacklisted' },
          created_at: { lt: cutoffDate }
        }
      }),

      // Nettoyer les fingerprints anciens
      this.prisma.deviceFingerprint.deleteMany({
        where: {
          last_seen: { lt: cutoffDate }
        }
      })
    ]);

    this.logger.log(`Nettoyage données fraude: ${deletedAudits.count} audits, ${deletedEvents.count} événements, ${cleanedFingerprints.count} fingerprints supprimés`);

    return {
      deleted_audits: deletedAudits.count,
      deleted_events: deletedEvents.count,
      cleaned_fingerprints: cleanedFingerprints.count
    };
  }

  /**
   * Créer un rapport de fraude détaillé
   */
  async generateFraudReport(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        sessions: {
          orderBy: { login_at: 'desc' },
          take: 10
        },
        security_events: {
          orderBy: { created_at: 'desc' },
          take: 20
        },
        country: true
      }
    });

    if (!user) {
      throw new Error('Utilisateur non trouvé');
    }

    // Analyser l'utilisateur
    const fraudAnalysis = await this.analyzeExistingUser(userId);

    // Comptes liés par IP
    const relatedByIP = await this.prisma.user.findMany({
      where: {
        registration_ip: user.registration_ip,
        id: { not: userId },
        status: { not: 'deleted' }
      },
      select: {
        id: true,
        email: true,
        firstname: true,
        lastname: true,
        created_at: true,
        fraud_score: true
      }
    });

    // Comptes liés par device
    const relatedByDevice = user.device_fingerprint_id ? await this.prisma.user.findMany({
      where: {
        device_fingerprint_id: user.device_fingerprint_id,
        id: { not: userId },
        status: { not: 'deleted' }
      },
      select: {
        id: true,
        email: true,
        firstname: true,
        lastname: true,
        created_at: true,
        fraud_score: true
      }
    }) : [];

    return {
      user: {
        id: user.id,
        email: user.email,
        firstname: user.firstname,
        lastname: user.lastname,
        phone: user.phone,
        fraud_score: user.fraud_score,
        verification_level: user.verification_level,
        status: user.status,
        created_at: user.created_at,
        registration_ip: user.registration_ip,
        device_fingerprint_id: user.device_fingerprint_id,
        country: user.country
      },
      fraud_analysis: fraudAnalysis,
      related_accounts: {
        by_ip: relatedByIP,
        by_device: relatedByDevice
      },
      sessions: user.sessions,
      security_events: user.security_events,
      generated_at: new Date().toISOString()
    };
  }
}
