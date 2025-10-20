// ================================================================
// PAYMENT SERVICE - VERSION SÉCURISÉE COMPLÈTE
// src/payments/services/payment.service.ts
// ================================================================

import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PayDunyaProvider } from '../providers/paydunya.provider';
import { PrismaService } from '../../../prisma/prisma.service';
import { SecurityService } from '../../auth/services/security.service';
import { FraudDetectionService } from '../../auth/services/fraud-detection.service';

// ================================================================
// CONFIGURATION
// ================================================================

const PAYMENT_CONFIG = {
  MIN_WITHDRAWAL_POINTS: 5000,        // 5000 FCFA minimum
  MAX_WITHDRAWAL_POINTS: 500000,      // 500 000 FCFA maximum
  MAX_REQUESTS_PER_DAY: 3,            // 3 demandes max par jour
  MIN_ACCOUNT_AGE_DAYS: 7,            // 7 jours minimum
  MAX_AMOUNT_NEW_ACCOUNT: 10000,      // 10 000 FCFA max pour compte récent
  HIGH_FRAUD_THRESHOLD: 0.7,          // Score fraude >= 0.7 = blocage
  CONVERSION_RATE: 1,                 // 1 point = 1 FCFA
};

// ================================================================
// INTERFACES
// ================================================================

interface ClientInfo {
  ip_address: string;
  user_agent: string;
  type: string;           // ✅ REQUIS (matching SecurityService)
  browser: string;        // ✅ REQUIS (matching SecurityService)
  os: string;             // ✅ REQUIS (matching SecurityService)
  device_id?: string;     // ✅ OPTIONNEL
  [key: string]: any;     // ✅ Index signature pour Prisma JSON
}

interface SecurityCheck {
  allowed: boolean;
  warnings: string[];
  reasons: string[];
  severity: 'low' | 'medium' | 'high' | 'critical';
}

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private prisma: PrismaService,
    private paydunya: PayDunyaProvider,
    private securityService: SecurityService,
    private fraudService: FraudDetectionService,
  ) {}

  // ================================================================
  // DEMANDE DE PAIEMENT - AVEC SÉCURITÉ COMPLÈTE
  // ================================================================

  async requestPayment(
    userId: number,
    amount: number,
    methodId: number,
    clientInfo: ClientInfo
  ) {
    this.logger.log(`Payment request: user=${userId}, amount=${amount}, method=${methodId}`);

    // ============================================================
    // ÉTAPE 1 : VALIDATIONS DE BASE
    // ============================================================

    // 1.1 Vérifier le montant minimum
    if (amount < PAYMENT_CONFIG.MIN_WITHDRAWAL_POINTS) {
      throw new BadRequestException(
        `Montant minimum requis : ${PAYMENT_CONFIG.MIN_WITHDRAWAL_POINTS} FCFA`
      );
    }

    // 1.2 Vérifier le montant maximum
    if (amount > PAYMENT_CONFIG.MAX_WITHDRAWAL_POINTS) {
      throw new BadRequestException(
        `Montant maximum autorisé : ${PAYMENT_CONFIG.MAX_WITHDRAWAL_POINTS} FCFA`
      );
    }

    // ============================================================
    // ÉTAPE 2 : RÉCUPÉRER L'UTILISATEUR AVEC RELATIONS
    // ============================================================

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        country: true,
        payment_requests: {
          where: {
            requested_at: {
              gte: new Date(Date.now() - 24 * 60 * 60 * 1000) // Dernières 24h
            }
          },
          orderBy: { requested_at: 'desc' }
        }
      }
    });

    if (!user) {
      throw new BadRequestException('Utilisateur non trouvé');
    }

    // ============================================================
    // ÉTAPE 3 : VÉRIFICATIONS UTILISATEUR
    // ============================================================

    // 3.1 Vérifier le téléphone
    if (!user.phone) {
      throw new BadRequestException(
        'Vous devez ajouter un numéro de téléphone à votre profil'
      );
    }

    if (!user.phone_verified) {
      throw new BadRequestException(
        'Vous devez vérifier votre numéro de téléphone avant de faire une demande de paiement'
      );
    }

    // 3.2 Vérifier le statut du compte
    if (user.status !== 'active') {
      throw new BadRequestException(
        `Votre compte est ${user.status}. Contactez le support.`
      );
    }

    // 3.3 Calculer les points nécessaires (1 point = 1 FCFA)
    const pointsNeeded = amount * PAYMENT_CONFIG.CONVERSION_RATE;

    if (user.available_points < pointsNeeded) {
      throw new BadRequestException(
        `Points insuffisants. Vous avez ${user.available_points} points, il en faut ${pointsNeeded}`
      );
    }

    // ============================================================
    // ÉTAPE 4 : ANALYSE DE SÉCURITÉ COMPLÈTE
    // ============================================================

    const securityCheck = await this.analyzePaymentSecurity(
      user,
      amount,
      clientInfo
    );

    // 4.1 Bloquer si critique
    if (!securityCheck.allowed) {
      // Logger l'événement de blocage
      await this.securityService.logEvent({
        user_id: userId,
        event_type: 'payment_blocked',
        severity: 'critical',
        description: `Demande de paiement bloquée: ${securityCheck.reasons.join(', ')}`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
        metadata: {
          amount,
          methodId,
          reasons: securityCheck.reasons,
          warnings: securityCheck.warnings
        }
      });

      throw new BadRequestException(
        `Demande refusée pour des raisons de sécurité: ${securityCheck.reasons[0]}`
      );
    }

    // 4.2 Logger les warnings (même si autorisé)
    if (securityCheck.warnings.length > 0) {
      await this.securityService.logEvent({
        user_id: userId,
        event_type: 'payment_warning',
        severity: securityCheck.severity,
        description: `Demande de paiement avec warnings: ${securityCheck.warnings.join(', ')}`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
        metadata: {
          amount,
          methodId,
          warnings: securityCheck.warnings
        }
      });
    }

    // ============================================================
    // ÉTAPE 5 : VÉRIFIER LA MÉTHODE DE PAIEMENT
    // ============================================================

    const paymentMethod = await this.prisma.paymentMethod.findUnique({
      where: { id: methodId },
      include: { country: true }
    });

    if (!paymentMethod) {
      throw new BadRequestException('Méthode de paiement non trouvée');
    }

    if (!paymentMethod.is_active) {
      throw new BadRequestException('Méthode de paiement non disponible');
    }

    // 5.1 Vérifier la compatibilité avec le pays
    if (paymentMethod.country_id && paymentMethod.country_id !== user.country_id) {
      throw new BadRequestException(
        `${paymentMethod.name} n'est pas disponible dans votre pays`
      );
    }

    // 5.2 Vérifier les limites de la méthode
    if (paymentMethod.min_amount && amount < paymentMethod.min_amount) {
      throw new BadRequestException(
        `Montant minimum pour ${paymentMethod.name}: ${paymentMethod.min_amount} FCFA`
      );
    }

    if (paymentMethod.max_amount && amount > paymentMethod.max_amount) {
      throw new BadRequestException(
        `Montant maximum pour ${paymentMethod.name}: ${paymentMethod.max_amount} FCFA`
      );
    }

    // ============================================================
    // ÉTAPE 6 : CRÉER LA DEMANDE EN TRANSACTION
    // ============================================================

    const payment = await this.prisma.$transaction(async (tx) => {
      // 6.1 Déduire les points
      await tx.user.update({
        where: { id: userId },
        data: {
          available_points: { decrement: pointsNeeded }
        }
      });

      // 6.2 Créer la demande
      const request = await tx.paymentRequest.create({
        data: {
          user_id: userId,
          payment_method_id: methodId,
          amount_requested: amount,
          fees: 0, // Calculé plus tard
          reference: this.generateReference(),
          status: 'pending',
          ip_address: clientInfo.ip_address,
          metadata: {
            points_used: pointsNeeded,
            user_country: user.country?.name,
            user_phone: user.phone,
            security_warnings: securityCheck.warnings,
            created_at: new Date(),
            client_info: clientInfo
          }
        },
        include: {
          payment_method: true
        }
      });

      // 6.3 Logger l'action
      await tx.actionLog.create({
        data: {
          user_id: userId,
          action: 'payment_requested',
          resource: 'payment',
          resource_id: request.id,
          ip_address: clientInfo.ip_address,
          user_agent: clientInfo.user_agent,
          details: {
            amount,
            method: paymentMethod.name,
            points_deducted: pointsNeeded,
            security_level: securityCheck.severity
          }
        }
      });

      return request;
    });

    // ============================================================
    // ÉTAPE 7 : LOGGER L'ÉVÉNEMENT DE SÉCURITÉ
    // ============================================================

    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'payment_requested',
      severity: 'medium',
      description: `Demande de paiement créée: ${amount} FCFA via ${paymentMethod.name}`,
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata: {
        payment_id: payment.id,
        reference: payment.reference,
        amount,
        method: paymentMethod.name
      }
    });

    // ============================================================
    // ÉTAPE 8 : ALERTES AUTOMATIQUES SI SUSPECT
    // ============================================================

    if (securityCheck.warnings.length >= 2) {
      await this.sendSecurityAlert(payment, securityCheck);
    }

    this.logger.log(`Payment request created: id=${payment.id}, ref=${payment.reference}`);

    return payment;
  }

  // ================================================================
  // ANALYSE DE SÉCURITÉ DU PAIEMENT
  // ================================================================

  private async analyzePaymentSecurity(
    user: any,
    amount: number,
    clientInfo: ClientInfo
  ): Promise<SecurityCheck> {
    const warnings: string[] = [];
    const reasons: string[] = [];
    let severity: SecurityCheck['severity'] = 'low';

    // ============================================================
    // 1. VÉRIFIER LE FRAUD SCORE
    // ============================================================

    if (user.fraud_score >= PAYMENT_CONFIG.HIGH_FRAUD_THRESHOLD) {
      return {
        allowed: false,
        warnings: [],
        reasons: [`Score de fraude trop élevé (${user.fraud_score})`],
        severity: 'critical'
      };
    } else if (user.fraud_score >= 0.5) {
      warnings.push(`Score de fraude élevé: ${user.fraud_score}`);
      severity = 'high';
    }

    // ============================================================
    // 2. VÉRIFIER L'ÂGE DU COMPTE
    // ============================================================

    const accountAge = Date.now() - user.created_at.getTime();
    const daysSinceCreation = accountAge / (1000 * 60 * 60 * 24);

    if (daysSinceCreation < PAYMENT_CONFIG.MIN_ACCOUNT_AGE_DAYS) {
      warnings.push(`Compte récent (${Math.floor(daysSinceCreation)} jours)`);

      // Bloquer les gros montants pour nouveaux comptes
      if (amount > PAYMENT_CONFIG.MAX_AMOUNT_NEW_ACCOUNT) {
        return {
          allowed: false,
          warnings,
          reasons: [
            `Montant trop élevé pour un compte récent. Maximum: ${PAYMENT_CONFIG.MAX_AMOUNT_NEW_ACCOUNT} FCFA`
          ],
          severity: 'high'
        };
      }

      severity = 'medium';
    }

    // ============================================================
    // 3. VÉRIFIER LA VÉLOCITÉ (RATE LIMITING)
    // ============================================================

    const recentRequests = user.payment_requests || [];

    if (recentRequests.length >= PAYMENT_CONFIG.MAX_REQUESTS_PER_DAY) {
      return {
        allowed: false,
        warnings,
        reasons: [
          `Limite de demandes atteinte (${PAYMENT_CONFIG.MAX_REQUESTS_PER_DAY} par jour)`
        ],
        severity: 'high'
      };
    } else if (recentRequests.length >= 2) {
      warnings.push(`${recentRequests.length} demandes dans les 24h`);
      severity = 'medium';
    }

    // Vérifier intervalle avec dernière demande
    if (recentRequests.length > 0) {
      const lastRequest = recentRequests[0];
      const timeSinceLastMs = Date.now() - new Date(lastRequest.requested_at).getTime();
      const minutesSinceLast = timeSinceLastMs / (1000 * 60);

      if (minutesSinceLast < 30) {
        return {
          allowed: false,
          warnings,
          reasons: ['Veuillez attendre au moins 30 minutes entre chaque demande'],
          severity: 'medium'
        };
      }
    }

    // ============================================================
    // 4. DÉTECTER LES PATTERNS SUSPECTS
    // ============================================================

    const patternWarnings = this.detectSuspiciousPatterns(user, amount, recentRequests);
    warnings.push(...patternWarnings);

    if (patternWarnings.length >= 3) {
      severity = 'high';
    }

    // ============================================================
    // 5. ANALYSER L'IP
    // ============================================================

    const ipCheck = await this.securityService.checkLoginSecurity(
      user.id,
      clientInfo
    );

    if (ipCheck.riskScore >= 0.7) {
      return {
        allowed: false,
        warnings,
        reasons: ['Connexion suspecte détectée'],
        severity: 'critical'
      };
    } else if (ipCheck.riskScore >= 0.4) {
      warnings.push('IP suspecte ou nouvelle');
      severity = 'high';
    }

    // ============================================================
    // 6. VÉRIFIER LE COMPTE VERROUILLÉ
    // ============================================================

    if (user.account_locked_until && user.account_locked_until > new Date()) {
      return {
        allowed: false,
        warnings,
        reasons: ['Compte temporairement verrouillé'],
        severity: 'high'
      };
    }

    // ============================================================
    // DÉCISION FINALE
    // ============================================================

    return {
      allowed: true,
      warnings,
      reasons: [],
      severity
    };
  }

  // ================================================================
  // DÉTECTION DE PATTERNS SUSPECTS
  // ================================================================

  private detectSuspiciousPatterns(
    user: any,
    amount: number,
    recentRequests: any[]
  ): string[] {
    const warnings: string[] = [];

    // 1. Montants ronds suspects
    if (amount % 10000 === 0 && amount >= 50000) {
      warnings.push('Montant rond élevé');
    }

    // 2. Toutes les demandes au même montant (pattern bot)
    if (recentRequests.length >= 2) {
      const amounts = recentRequests.map(r => r.amount_requested);
      const uniqueAmounts = new Set(amounts);

      if (uniqueAmounts.size === 1 && amounts[0] === amount) {
        warnings.push('Toutes les demandes au même montant (suspect)');
      }
    }

    // 3. Ratio points/demandes anormal
    const totalRequested = recentRequests.reduce(
      (sum, req) => sum + req.amount_requested,
      amount
    );

    if (totalRequested > user.total_points * 1.5) {
      warnings.push('Plus de demandes que de points gagnés');
    }

    // 4. Progression anormale des montants
    if (recentRequests.length >= 2) {
      const previousAmount = recentRequests[0].amount_requested;

      if (amount > previousAmount * 3) {
        warnings.push('Augmentation brutale du montant demandé');
      }
    }

    // 5. Toujours le même provider
    if (recentRequests.length >= 2) {
      const providers = recentRequests.map(r => r.payment_method_id);
      const uniqueProviders = new Set(providers);

      if (uniqueProviders.size === 1 && recentRequests.length >= 3) {
        warnings.push('Toujours la même méthode de paiement');
      }
    }

    return warnings;
  }

  // ================================================================
  // ENVOYER ALERTE DE SÉCURITÉ
  // ================================================================

  private async sendSecurityAlert(payment: any, securityCheck: SecurityCheck) {
    await this.prisma.securityEvent.create({
      data: {
        user_id: payment.user_id,
        event_type: 'suspicious_payment',
        severity: securityCheck.severity,
        description: `Demande de paiement suspecte détectée: ${securityCheck.warnings.join(', ')}`,
        ip_address: payment.ip_address,
        metadata: {
          payment_id: payment.id,
          reference: payment.reference,
          amount: payment.amount_requested,
          warnings: securityCheck.warnings,
          auto_flagged: true
        }
      }
    });

    // TODO: Envoyer notification email/SMS à l'admin
    this.logger.warn(`Suspicious payment detected: payment_id=${payment.id}`, {
      warnings: securityCheck.warnings
    });
  }

  // ================================================================
  // RÉCUPÉRER LES PAIEMENTS UTILISATEUR
  // ================================================================

  async getUserPayments(userId: number, page: number = 1, limit: number = 10) {
    const [data, total] = await Promise.all([
      this.prisma.paymentRequest.findMany({
        where: { user_id: userId },
        include: {
          payment_method: {
            select: { name: true, provider: true, type: true }
          }
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { requested_at: 'desc' }
      }),
      this.prisma.paymentRequest.count({ where: { user_id: userId } })
    ]);

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  // ================================================================
  // AUTRES MÉTHODES (getPendingPayments, processPayment, etc.)
  // ================================================================

  // ... Vos méthodes existantes restent inchangées ...
  // getPendingPayments, processPayment, rejectPayment, getDashboardStats, etc.

  // ================================================================
  // HELPER : GÉNÉRER RÉFÉRENCE
  // ================================================================

  private generateReference(): string {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `PAY-${date}-${random}`;
  }
}