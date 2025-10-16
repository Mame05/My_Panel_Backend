// ================================================================
// PAYMENT RATE LIMIT GUARD
// src/payments/guards/payment-rate-limit.guard.ts
// ================================================================

import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PaymentRateLimitGuard implements CanActivate {
  private readonly logger = new Logger(PaymentRateLimitGuard.name);
  private readonly MAX_REQUESTS_PER_DAY = 3;
  private readonly MAX_REQUESTS_PER_HOUR = 2;

  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId = request.user?.id || request.user?.sub;

    if (!userId) {
      throw new HttpException(
        'Authentification requise',
        HttpStatus.UNAUTHORIZED
      );
    }

    // ============================================================
    // 1. VÉRIFIER LES DEMANDES DES DERNIÈRES 24H
    // ============================================================

    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const requestsLast24h = await this.prisma.paymentRequest.count({
      where: {
        user_id: userId,
        requested_at: { gte: last24h }
      }
    });

    if (requestsLast24h >= this.MAX_REQUESTS_PER_DAY) {
      this.logger.warn(`Rate limit exceeded: user=${userId}, requests=${requestsLast24h}`);

      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Limite de demandes atteinte. Maximum ${this.MAX_REQUESTS_PER_DAY} demandes par jour.`,
          error: 'Rate Limit Exceeded',
          retry_after: this.getRetryAfter(userId)
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    // ============================================================
    // 2. VÉRIFIER LES DEMANDES DE LA DERNIÈRE HEURE
    // ============================================================

    const lastHour = new Date(Date.now() - 60 * 60 * 1000);

    const requestsLastHour = await this.prisma.paymentRequest.count({
      where: {
        user_id: userId,
        requested_at: { gte: lastHour }
      }
    });

    if (requestsLastHour >= this.MAX_REQUESTS_PER_HOUR) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Trop de demandes. Maximum ${this.MAX_REQUESTS_PER_HOUR} demandes par heure.`,
          error: 'Rate Limit Exceeded',
          retry_after: 60 // minutes
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    // ============================================================
    // 3. VÉRIFIER L'INTERVALLE MINIMUM (30 MINUTES)
    // ============================================================

    const lastRequest = await this.prisma.paymentRequest.findFirst({
      where: { user_id: userId },
      orderBy: { requested_at: 'desc' }
    });

    if (lastRequest) {
      const timeSinceLastMs = Date.now() - new Date(lastRequest.requested_at).getTime();
      const minutesSinceLast = timeSinceLastMs / (1000 * 60);

      if (minutesSinceLast < 30) {
        const waitMinutes = Math.ceil(30 - minutesSinceLast);

        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: `Veuillez attendre ${waitMinutes} minutes avant de faire une nouvelle demande.`,
            error: 'Rate Limit Exceeded',
            retry_after: waitMinutes
          },
          HttpStatus.TOO_MANY_REQUESTS
        );
      }
    }

    return true;
  }

  /**
   * Calculer le temps d'attente avant la prochaine demande
   */
  private async getRetryAfter(userId: number): Promise<number> {
    const oldest = await this.prisma.paymentRequest.findFirst({
      where: {
        user_id: userId,
        requested_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      },
      orderBy: { requested_at: 'asc' }
    });

    if (!oldest) return 0;

    const resetTime = new Date(oldest.requested_at).getTime() + 24 * 60 * 60 * 1000;
    const now = Date.now();
    const minutesUntilReset = Math.ceil((resetTime - now) / (1000 * 60));

    return Math.max(minutesUntilReset, 0);
  }
}

// ================================================================
// PAYMENT SECURITY GUARD (OPTIONNEL - PLUS STRICT)
// src/payments/guards/payment-security.guard.ts
// ================================================================

@Injectable()
export class PaymentSecurityGuard implements CanActivate {
  private readonly logger = new Logger(PaymentSecurityGuard.name);

  constructor(
    private prisma: PrismaService,
    private securityService: any // SecurityService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId = request.user?.id || request.user?.sub;

    if (!userId) {
      throw new HttpException(
        'Authentification requise',
        HttpStatus.UNAUTHORIZED
      );
    }

    // Récupérer l'utilisateur
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        fraud_score: true,
        phone_verified: true,
        account_locked_until: true
      }
    });

    if (!user) {
      throw new HttpException('Utilisateur non trouvé', HttpStatus.NOT_FOUND);
    }

    // ============================================================
    // VÉRIFICATIONS DE SÉCURITÉ
    // ============================================================

    // 1. Compte verrouillé
    if (user.account_locked_until && user.account_locked_until > new Date()) {
      const remainingMinutes = Math.ceil(
        (user.account_locked_until.getTime() - Date.now()) / (1000 * 60)
      );

      throw new HttpException(
        `Compte temporairement verrouillé. Réessayez dans ${remainingMinutes} minutes.`,
        HttpStatus.FORBIDDEN
      );
    }

    // 2. Compte inactif
    if (user.status !== 'active') {
      throw new HttpException(
        `Votre compte est ${user.status}. Contactez le support.`,
        HttpStatus.FORBIDDEN
      );
    }

    // 3. Téléphone non vérifié
    if (!user.phone_verified) {
      throw new HttpException(
        'Vous devez vérifier votre numéro de téléphone avant de faire une demande de paiement.',
        HttpStatus.FORBIDDEN
      );
    }

    // 4. Score de fraude élevé
    if (user.fraud_score >= 0.7) {
      this.logger.warn(`Payment blocked - High fraud score: user=${userId}, score=${user.fraud_score}`);

      throw new HttpException(
        'Votre demande ne peut pas être traitée. Contactez le support.',
        HttpStatus.FORBIDDEN
      );
    }

    return true;
  }
}