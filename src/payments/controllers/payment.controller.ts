// ================================================================
// PAYMENT CONTROLLER - VERSION SÉCURISÉE
// src/payments/controllers/payment.controller.ts
// ================================================================

import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Query,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  PaymentRateLimitGuard,
} from '../guards/payment-rate-limit.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PaymentService } from '../services/payment.service';
import { SecurityService } from '../../auth/services/security.service';
import { Request } from 'express';

@Controller('payments')
@UseGuards(JwtAuthGuard) // Authentification requise pour tout
export class PaymentController {
  constructor(
    private paymentService: PaymentService,
    private securityService: SecurityService
  ) {}

  // ================================================================
  // CRÉER UNE DEMANDE DE PAIEMENT
  // ================================================================

  @Post('request')
  @UseGuards(PaymentRateLimitGuard) // ✅ Guards de sécurité
  async requestPayment(
    @CurrentUser() user: any,
    @Body() dto: { amount: number; payment_method_id: number },
    @Req() request: Request
  ) {
    const userId = user.sub || user.id;

    // ✅ Extraire les informations du client (retourne le bon type ClientInfo)
    const clientInfo = this.securityService.extractClientInfo(request);

    // Créer la demande avec toute la sécurité
    return this.paymentService.requestPayment(
      userId,
      dto.amount,
      dto.payment_method_id,
      clientInfo
    );
  }

  // ================================================================
  // RÉCUPÉRER MES PAIEMENTS
  // ================================================================

  @Get('my-payments')
  async getMyPayments(
    @CurrentUser() user: any,
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20
  ) {
    const userId = user.sub || user.id;
    return this.paymentService.getUserPayments(userId, page, limit);
  }

  // ================================================================
  // RÉCUPÉRER MON SOLDE
  // ================================================================

  @Get('my-balance')
  async getMyBalance(@CurrentUser() user: any) {
    const userId = user.sub || user.id;

    const [userData, pendingAmount] = await Promise.all([
      this.paymentService['prisma'].user.findUnique({
        where: { id: userId },
        select: {
          available_points: true,
          total_points: true,
          phone_verified: true
        }
      }),
      this.paymentService['prisma'].paymentRequest.aggregate({
        where: {
          user_id: userId,
          status: 'pending'
        },
        _sum: { amount_requested: true }
      })
    ]);

    // 1 point = 1 FCFA
    const balance = userData?.available_points || 0;
    const pending = pendingAmount._sum.amount_requested || 0;
    const total_earned = userData?.total_points || 0;

    return {
      balance,
      pending,
      total_earned,
      phone_verified: userData?.phone_verified || false
    };
  }

  // ================================================================
  // RÉCUPÉRER LES MÉTHODES DE PAIEMENT DISPONIBLES
  // ================================================================

  @Get('methods')
  async getPaymentMethods(@CurrentUser() user: any) {
    const userId = user.sub || user.id;

    // Récupérer le pays de l'utilisateur
    const userData = await this.paymentService['prisma'].user.findUnique({
      where: { id: userId },
      select: { country_id: true }
    });

    if (!userData?.country_id) {
      // Retourner toutes les méthodes si pas de pays défini
      return this.paymentService['prisma'].paymentMethod.findMany({
        where: { is_active: true },
        orderBy: { name: 'asc' }
      });
    }

    // ✅ Filtrer par pays
    return this.paymentService['prisma'].paymentMethod.findMany({
      where: {
        is_active: true,
        country_id: userData.country_id
      },
      orderBy: { name: 'asc' }
    });
  }

  // ================================================================
  // CONFIGURATION DES PAIEMENTS
  // ================================================================

  @Get('config')
  async getPaymentConfig() {
    return {
      min_withdrawal: 5000,              // 5000 FCFA minimum
      max_withdrawal: 500000,            // 500 000 FCFA maximum
      max_requests_per_day: 3,           // 3 demandes max par jour
      min_account_age_days: 7,           // 7 jours minimum
      max_amount_new_account: 10000,     // 10 000 FCFA max pour compte récent
      conversion_rate: 1,                // 1 point = 1 FCFA
      phone_verification_required: true,
      min_interval_minutes: 30           // 30 minutes entre chaque demande
    };
  }
}