// src/payments/services/payment.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { PayDunyaProvider } from '../providers/paydunya.provider';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PaymentService {
  constructor(
    private prisma: PrismaService,
    private paydunya: PayDunyaProvider,
  ) {}

  // ✅ CORRECTION: Vérifier null et conversion points
  async requestPayment(userId: number, amount: number, methodId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId }
    });

    if (!user) {
      throw new BadRequestException('Utilisateur non trouvé');
    }

    const pointsNeeded = Math.round(amount / 10); // ✅ Arrondir

    if (user.available_points < pointsNeeded) {
      throw new BadRequestException(
        `Points insuffisants. Vous avez ${user.available_points} points, il en faut ${pointsNeeded}`
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { available_points: { decrement: pointsNeeded }}
      });

      return tx.paymentRequest.create({
        data: {
          user_id: userId,
          payment_method_id: methodId,
          amount_requested: amount, // ✅ Déjà en centimes
          reference: this.generateReference(),
          status: 'pending',
          metadata: {
            points_used: pointsNeeded,
            created_at: new Date()
          }
        }
      });
    });
  }

  // ✅ CORRECTION: Ajouter include et meilleure structure
  async getUserPayments(userId: number, page: number = 1, limit: number = 10) {
    const [data, total] = await Promise.all([
      this.prisma.paymentRequest.findMany({
        where: { user_id: userId },
        include: {
          payment_method: {
            select: { name: true, provider: true }
          }
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { requested_at: 'desc' }
      }),
      this.prisma.paymentRequest.count({ where: { user_id: userId }})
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

  // ✅ CORRECTION: Ajouter select pour optimisation
  async getPendingPayments(page: number = 1, limit: number = 20) {
    const [data, total] = await Promise.all([
      this.prisma.paymentRequest.findMany({
        where: { status: 'pending' },
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
              phone: true
            }
          },
          payment_method: true
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { requested_at: 'asc' } // ✅ Plus ancien en premier
      }),
      this.prisma.paymentRequest.count({ where: { status: 'pending' }})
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

  // ✅ CORRECTION: Gestion d'erreur et structure PayDunya
  async processPayment(paymentId: number, adminId: number) {
    const payment = await this.prisma.paymentRequest.findUnique({
      where: { id: paymentId },
      include: {
        user: {
          include: { country: true }
        },
        payment_method: true
      }
    });

    if (!payment) {
      throw new BadRequestException('Paiement non trouvé');
    }

    if (payment.status !== 'pending') {
      throw new BadRequestException(`Ce paiement est déjà ${payment.status}`);
    }

    if (!payment.user.phone) {
      throw new BadRequestException('Numéro de téléphone manquant');
    }

    // ✅ FIX: Gérer le null correctement
    const countryCode = payment.user.country?.code ?? undefined;
    const phone = this.paydunya.extractPhoneNumber(
      payment.user.phone,
      countryCode  // Maintenant string | undefined
    );

    const withdrawMode = this.paydunya.mapWithdrawMode(payment.payment_method.name);

    if (!withdrawMode) {
      throw new BadRequestException(
        `Provider "${payment.payment_method.name}" non supporté par PayDunya`
      );
    }

    try {
      const invoice = await this.paydunya.createDisbursement({
        accountAlias: phone,
        amount: payment.amount_requested / 100,
        withdrawMode,
        reference: payment.reference ?? undefined  // ✅ FIX: Convertir null en undefined
      });

      if (!invoice.disburse_token) {
        throw new Error('Token PayDunya non reçu');
      }

      const result = await this.paydunya.submitDisbursement(invoice.disburse_token);

      return this.prisma.paymentRequest.update({
        where: { id: paymentId },
        data: {
          status: result.status === 'success' ? 'completed' : 'processing',
          processed_at: new Date(),
          amount_final: payment.amount_requested,
          metadata: {
            ...payment.metadata as any,
            paydunya_token: invoice.disburse_token,
            paydunya_response: result,
            approved_by: adminId,
            approved_at: new Date()
          }
        }
      });
    } catch (error: any) {
      await this.prisma.paymentRequest.update({
        where: { id: paymentId },
        data: {
          failure_reason: error.message,
          metadata: {
            ...payment.metadata as any,
            error: error.message,
            error_at: new Date()
          }
        }
      });
      throw new BadRequestException(`Erreur PayDunya: ${error.message}`);
    }
  }

  // ✅ CORRECTION: Transaction pour cohérence
  async rejectPayment(paymentId: number, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.paymentRequest.findUnique({
        where: { id: paymentId }
      });

      if (!payment) {
        throw new BadRequestException('Paiement non trouvé');
      }

      if (payment.status !== 'pending') {
        throw new BadRequestException('Seuls les paiements en attente peuvent être rejetés');
      }

      // Restaurer les points
      const pointsToRestore = Math.round(payment.amount_requested / 10);

      await tx.user.update({
        where: { id: payment.user_id },
        data: {
          available_points: { increment: pointsToRestore }
        }
      });

      return tx.paymentRequest.update({
        where: { id: paymentId },
        data: {
          status: 'rejected',
          failure_reason: reason,
          metadata: {
            ...payment.metadata as any,
            rejected_at: new Date(),
            points_restored: pointsToRestore
          }
        }
      });
    });
  }

  // ✅ Stats améliorées
  async getDashboardStats() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [pending, completed, rejected, todayTotal] = await Promise.all([
      this.prisma.paymentRequest.count({
        where: { status: 'pending' }
      }),
      this.prisma.paymentRequest.count({
        where: { status: 'completed' }
      }),
      this.prisma.paymentRequest.count({
        where: { status: 'rejected' }
      }),
      this.prisma.paymentRequest.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: today }
        },
        _sum: { amount_final: true }
      })
    ]);

    return {
      counts: {
        pending,
        completed,
        rejected,
        total: pending + completed + rejected
      },
      amounts: {
        todayTotal: todayTotal._sum.amount_final || 0,
        todayFormatted: `${(todayTotal._sum.amount_final || 0) / 100} FCFA`
      }
    };
  }

  // ✅ Méthode helper
  private generateReference(): string {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `PAY-${date}-${random}`;
  }


  // Dans payment.service.ts, ajouter:
  async getPaymentDetails(id: number) {
    const payment = await this.prisma.paymentRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
            phone: true,
            available_points: true,
          }
        },
        payment_method: true,
      }
    });

    if (!payment) {
      throw new BadRequestException('Paiement non trouvé');
    }

    return payment;
  }


}