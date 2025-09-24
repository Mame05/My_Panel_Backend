// src/payments/controllers/payment-admin.controller.ts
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
import { PayDunyaProvider } from '../providers/paydunya.provider';
import { PrismaService } from '../../../prisma/prisma.service';

@Controller('admin/payments')
@UseGuards(JwtAuthGuard, RBACGuard)
export class PaymentAdminController {
  constructor(
    private paymentService: PaymentService,
    private prisma: PrismaService,
    private paydunya: PayDunyaProvider,
  ) {}

  /**
   * Dashboard avec stats
   */
  @Get('dashboard')
  @RequirePermissions('payments', ['read'])
  async getDashboard() {
    return this.paymentService.getDashboardStats();
  }

  /**
   * ✅ NOUVEAU - Liste de TOUS les paiements avec filtres
   * GET /admin/payments
   */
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
  ) {
    // Construire les conditions de filtrage
    const where: any = {};

    // Filtre par statut
    if (status && ['pending', 'processing', 'completed', 'failed', 'cancelled'].includes(status)) {
      where.status = status;
    }

    // Filtre par utilisateur
    if (user_id) {
      where.user_id = user_id;
    }

    // Filtre par méthode de paiement
    if (payment_method_id) {
      where.payment_method_id = payment_method_id;
    }

    // Filtre par dates
    if (date_from || date_to) {
      where.requested_at = {};
      if (date_from) {
        where.requested_at.gte = new Date(date_from);
      }
      if (date_to) {
        where.requested_at.lte = new Date(date_to);
      }
    }

    // Recherche textuelle (email, nom, référence)
    if (search) {
      where.OR = [
        { reference: { contains: search, mode: 'insensitive' } },
        { external_ref: { contains: search, mode: 'insensitive' } },
        {
          user: {
            OR: [
              { email: { contains: search, mode: 'insensitive' } },
              { firstname: { contains: search, mode: 'insensitive' } },
              { lastname: { contains: search, mode: 'insensitive' } },
            ]
          }
        }
      ];
    }

    // Récupération des données avec pagination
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
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * Liste des paiements en attente
   */
  @Get('pending')
  @RequirePermissions('payments', ['read'])
  async getPending(
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit: number = 20,
  ) {
    return this.paymentService.getPendingPayments(page, limit);
  }

  /**
   * Détail d'un paiement
   */
  @Get(':id')
  @RequirePermissions('payments', ['read'])
  async getPaymentDetails(@Param('id', ParseIntPipe) id: number) {
    return this.paymentService.getPaymentDetails(id);
  }

  /**
   * Approuver un paiement
   */
  @Post(':id/approve')
  @RequirePermissions('payments', ['update'])
  async approve(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: any,
  ) {
    const adminId = admin.sub || admin.id;
    return this.paymentService.processPayment(id, adminId);
  }

  /**
   * Rejeter un paiement
   */
  @Post(':id/reject')
  @RequirePermissions('payments', ['update'])
  async reject(
    @Param('id', ParseIntPipe) id: number,
    @Body('reason') reason: string,
  ) {
    if (!reason) {
      throw new BadRequestException('Raison requise');
    }
    return this.paymentService.rejectPayment(id, reason);
  }

  /**
   * Traitement en masse
   */
  @Post('bulk-process')
  @RequirePermissions('payments', ['update'])
  async bulkProcess(
    @Body() dto: { ids: number[]; action: 'approve' | 'reject'; reason?: string },
    @CurrentUser() admin: any,
  ) {
    const adminId = admin.sub || admin.id;
    const results: {
      success: number[];
      failed: { id: number; error: string }[];
    } = {
      success: [],
      failed: [],
    };

    for (const id of dto.ids) {
      try {
        if (dto.action === 'approve') {
          await this.paymentService.processPayment(id, adminId);
        } else {
          await this.paymentService.rejectPayment(id, dto.reason || 'Rejet groupé');
        }
        results.success.push(id);
      } catch (error) {
        results.failed.push({ id, error: error.message });
      }
    }

    return results;
  }

  /**
   * Vérifier le statut d'un paiement PayDunya
   */
  @Post('check-status/:id')
  @RequirePermissions('payments', ['update'])
  async checkPaymentStatus(@Param('id', ParseIntPipe) id: number) {
    const payment = await this.prisma.paymentRequest.findUnique({
      where: { id },
    });

    if (!payment) {
      throw new BadRequestException('Paiement non trouvé');
    }

    // Vérifier si on a un token PayDunya dans metadata
    const metadata = payment.metadata as any;
    if (!metadata?.paydunya_token) {
      throw new BadRequestException('Token PayDunya non trouvé');
    }

    const status = await this.paydunya.checkStatus(metadata.paydunya_token);

    if (status.response_code === '00' && status.status === 'success') {
      await this.prisma.paymentRequest.update({
        where: { id },
        data: {
          status: 'completed',
          completed_at: new Date()
        }
      });
    }

    return status;
  }

  /**
   * Vérifier tous les paiements en attente
   */
  @Post('check-all-pending')
  @RequirePermissions('payments', ['update'])
  async checkAllPending() {
    const pendingPayments = await this.prisma.paymentRequest.findMany({
      where: {
        status: 'processing',
        NOT: {
          metadata: {
            equals: {}
          }
        }
      },
      take: 50
    });

    const results: Array<{ id: number; status?: string; error?: string }> = [];

    for (const payment of pendingPayments) {
      const metadata = payment.metadata as any;
      if (metadata?.paydunya_token) {
        try {
          const status = await this.paydunya.checkStatus(metadata.paydunya_token);

          if (status.response_code === '00') {
            if (status.status === 'success') {
              await this.prisma.paymentRequest.update({
                where: { id: payment.id },
                data: {
                  status: 'completed',
                  completed_at: new Date()
                }
              });
              results.push({ id: payment.id, status: 'completed' });
            } else if (status.status === 'failed') {
              await this.prisma.paymentRequest.update({
                where: { id: payment.id },
                data: {
                  status: 'failed',
                  failure_reason: 'Paiement échoué chez PayDunya'
                }
              });
              results.push({ id: payment.id, status: 'failed' });
            }
          }
        } catch (error: any) {
          results.push({ id: payment.id, error: error.message });
        }
      }
    }

    return {
      checked: pendingPayments.length,
      updated: results.length,
      results
    };
  }
}