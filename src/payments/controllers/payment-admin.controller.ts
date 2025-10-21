// ================================================================
// PAYMENT ADMIN CONTROLLER - VERSION ENRICHIE
// src/payments/controllers/payment-admin.controller.ts
// ================================================================

import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  BadRequestException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../../guards/rbac.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PaymentService } from '../services/payment.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { PayDunyaProvider } from '../providers/paydunya.provider';

@Controller('admin/payments')
@UseGuards(JwtAuthGuard, RBACGuard)
export class PaymentAdminController {
  constructor(
    private paymentService: PaymentService,
    private prisma: PrismaService,
    private paydunya: PayDunyaProvider,
  ) {}

  // ================================================================
  // DASHBOARD AVEC STATS
  // ================================================================

  @Get('dashboard')
  @RequirePermissions('payments', ['read'])
  async getDashboard() {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      pendingCount,
      processingCount,
      completedCount,
      failedCount,
      todayTotal,
      monthTotal,
      suspiciousPayments,
      avgProcessingTime  // ✅ SQL brut
    ] = await Promise.all([
      this.prisma.paymentRequest.count({ where: { status: 'pending' } }),
      this.prisma.paymentRequest.count({ where: { status: 'processing' } }),
      this.prisma.paymentRequest.count({ where: { status: 'completed' } }),
      this.prisma.paymentRequest.count({ where: { status: 'failed' } }),

      this.prisma.paymentRequest.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: today }
        },
        _sum: { amount_final: true },
        _count: true
      }),

      this.prisma.paymentRequest.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: thisMonth }
        },
        _sum: { amount_final: true },
        _count: true
      }),

      this.prisma.paymentRequest.count({
        where: {
          status: 'pending',
          user: {
            fraud_score: { gte: 0.5 }
          }
        }
      }),

      // ✅ SQL brut pour calculer la moyenne
      this.prisma.$queryRaw<any[]>`
      SELECT 
        AVG(EXTRACT(EPOCH FROM (completed_at - requested_at)) / 3600)::numeric as avg_hours,
        COUNT(*)::integer as total_count
      FROM payment_requests
      WHERE status = 'completed'
        AND processed_at IS NOT NULL
        AND completed_at IS NOT NULL
        AND requested_at IS NOT NULL
    `.then(result => result[0] || { avg_hours: 0, total_count: 0 })
    ]);

    return {
      counts: {
        pending: pendingCount,
        processing: processingCount,
        completed: completedCount,
        failed: failedCount,
        suspicious: suspiciousPayments,
        total: pendingCount + processingCount + completedCount + failedCount
      },
      amounts: {
        today: {
          total: todayTotal._sum.amount_final || 0,
          count: todayTotal._count,
          formatted: `${((todayTotal._sum.amount_final || 0) / 100).toLocaleString('fr-FR')} FCFA`
        },
        month: {
          total: monthTotal._sum.amount_final || 0,
          count: monthTotal._count,
          formatted: `${((monthTotal._sum.amount_final || 0) / 100).toLocaleString('fr-FR')} FCFA`
        }
      },
      performance: {
        suspicious_ratio: (suspiciousPayments / (pendingCount || 1)) * 100,
        completion_rate: (completedCount / ((completedCount + failedCount) || 1)) * 100,
        average_processing_hours: parseFloat(avgProcessingTime.avg_hours) || 0,  // ✅ NOUVEAU
        processed_payments: avgProcessingTime.total_count  // ✅ NOUVEAU
      }
    };
  }


  // ================================================================
// LISTE DES PAIEMENTS EN ATTENTE
// ================================================================

  @Get('pending')
  @RequirePermissions('payments', ['read'])
  async getPending(
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20
  ) {
    const where = {
      status: 'pending'
    };

    const [data, total] = await Promise.all([
      this.prisma.paymentRequest.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
              phone: true,
              fraud_score: true,
              country: {
                select: {
                  id: true,
                  name: true,
                  code: true
                }
              }
            }
          },
          payment_method: {
            select: {
              id: true,
              name: true,
              type: true,
              provider: true
            }
          }
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { requested_at: 'desc' }
      }),
      this.prisma.paymentRequest.count({ where })
    ]);

    return {
      data: data.map(payment => ({
        ...payment,
        security_warnings: payment.metadata?.['security_warnings'] || [],
        risk_level: this.calculateRiskLevel(payment)
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }


  // ================================================================
  // ✅ NOUVEAU : PAIEMENTS SUSPECTS
  // ================================================================

  @Get('suspicious')
  @RequirePermissions('payments', ['read'])
  async getSuspiciousPayments(
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20
  ) {
    const where = {
      status: 'pending',
      OR: [
        { user: { fraud_score: { gte: 0.5 } } },
        {
          metadata: {
            path: ['security_warnings'],
            array_contains: [] // A des warnings
          }
        }
      ]
    };

    const [data, total] = await Promise.all([
      this.prisma.paymentRequest.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
              phone: true,
              fraud_score: true,
              created_at: true
            }
          },
          payment_method: true
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { requested_at: 'desc' }
      }),
      this.prisma.paymentRequest.count({ where })
    ]);

    return {
      data: data.map(payment => ({
        ...payment,
        security_warnings: payment.metadata?.['security_warnings'] || [],
        risk_level: this.calculateRiskLevel(payment)
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  // ================================================================
  // ✅ NOUVEAU : ÉVÉNEMENTS DE SÉCURITÉ LIÉS AUX PAIEMENTS
  // ================================================================

  @Get('security-events')
  @RequirePermissions('payments', ['read'])
  async getPaymentSecurityEvents(
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20
  ) {
    const events = await this.prisma.securityEvent.findMany({
      where: {
        event_type: {
          in: [
            'payment_requested',
            'payment_blocked',
            'payment_warning',
            'suspicious_payment'
          ]
        }
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstname: true,
            lastname: true
          }
        }
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { created_at: 'desc' }
    });

    const total = await this.prisma.securityEvent.count({
      where: {
        event_type: {
          in: [
            'payment_requested',
            'payment_blocked',
            'payment_warning',
            'suspicious_payment'
          ]
        }
      }
    });

    return {
      events,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  // ================================================================
  // LISTE DE TOUS LES PAIEMENTS AVEC FILTRES
  // ================================================================

  @Get()
  @RequirePermissions('payments', ['read'])
  async getAllPayments(
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20,
    @Query('status') status?: string,
    @Query('user_id', new ParseIntPipe({ optional: true })) user_id?: number,
    @Query('payment_method_id', new ParseIntPipe({ optional: true })) payment_method_id?: number,
    @Query('date_from') date_from?: string,
    @Query('date_to') date_to?: string,
    @Query('search') search?: string,
    @Query('suspicious') suspicious?: string // ✅ NOUVEAU filtre
  ) {
    const where: any = {};

    if (status && ['pending', 'processing', 'completed', 'failed', 'cancelled'].includes(status)) {
      where.status = status;
    }

    if (user_id) {
      where.user_id = user_id;
    }

    if (payment_method_id) {
      where.payment_method_id = payment_method_id;
    }

    if (date_from || date_to) {
      where.requested_at = {};
      if (date_from) where.requested_at.gte = new Date(date_from);
      if (date_to) where.requested_at.lte = new Date(date_to);
    }

    if (search) {
      where.OR = [
        { reference: { contains: search, mode: 'insensitive' } },
        { external_ref: { contains: search, mode: 'insensitive' } },
        {
          user: {
            OR: [
              { email: { contains: search, mode: 'insensitive' } },
              { firstname: { contains: search, mode: 'insensitive' } },
              { lastname: { contains: search, mode: 'insensitive' } }
            ]
          }
        }
      ];
    }

    // ✅ NOUVEAU : Filtre par suspicion
    if (suspicious === 'true') {
      where.user = {
        fraud_score: { gte: 0.5 }
      };
    }

    const [data, total] = await Promise.all([
      this.prisma.paymentRequest.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
              phone: true,
              fraud_score: true, // ✅ NOUVEAU
              country: {
                select: { id: true, name: true, code: true }
              }
            }
          },
          payment_method: true
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { requested_at: 'desc' }
      }),
      this.prisma.paymentRequest.count({ where })
    ]);

    return {
      data: data.map(payment => ({
        ...payment,
        security_warnings: payment.metadata?.['security_warnings'] || [], // ✅ NOUVEAU
        risk_level: this.calculateRiskLevel(payment) // ✅ NOUVEAU
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  // ================================================================
  // ... AUTRES MÉTHODES EXISTANTES ...
  // ================================================================

  // getPending, approve, reject, processPayment, etc.
  // (Gardez vos méthodes existantes)

  // ================================================================
  // ✅ HELPER : CALCULER LE NIVEAU DE RISQUE
  // ================================================================

  private calculateRiskLevel(payment: any): 'low' | 'medium' | 'high' | 'critical' {
    const fraudScore = payment.user?.fraud_score || 0;
    const warnings = payment.metadata?.['security_warnings'] || [];

    if (fraudScore >= 0.7 || warnings.length >= 4) {
      return 'critical';
    } else if (fraudScore >= 0.5 || warnings.length >= 3) {
      return 'high';
    } else if (fraudScore >= 0.3 || warnings.length >= 2) {
      return 'medium';
    } else {
      return 'low';
    }
  }
}