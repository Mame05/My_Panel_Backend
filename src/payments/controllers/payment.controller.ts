// src/payments/controllers/payment.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Query,
  ParseIntPipe,
  Param,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PaymentService } from '../services/payment.service';

@Controller('payments')
@UseGuards(JwtAuthGuard) // Auth requise pour tout
export class PaymentController {
  constructor(private paymentService: PaymentService) {}

  @Post('request')
  async requestPayment(
    @CurrentUser() user: any,
    @Body() dto: { amount: number; payment_method_id: number }
  ) {
    const userId = user.sub || user.id;
    return this.paymentService.requestPayment(userId, dto.amount, dto.payment_method_id);
  }

  @Get('my-payments')
  async getMyPayments(
    @CurrentUser() user: any,
    @Query('page', ParseIntPipe) page: number = 1
  ) {
    const userId = user.sub || user.id;
    return this.paymentService.getUserPayments(userId, page);
  }
}

// src/payments/controllers/payment-admin.controller.ts
import { RBACGuard } from '../../guards/rbac.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';

@Controller('admin/payments')
@UseGuards(JwtAuthGuard, RBACGuard) // Comme SurveysController
export class PaymentAdminController {
  constructor(private paymentService: PaymentService) {}

  @Get('pending')
  @RequirePermissions('payments', ['read'])
  async getPending(@Query('page', ParseIntPipe) page: number = 1) {
    return this.paymentService.getPendingPayments(page);
  }

  @Post(':id/approve')
  @RequirePermissions('payments', ['update'])
  async approve(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: any
  ) {
    const adminId = admin.sub || admin.id;
    return this.paymentService.processPayment(id, adminId);
  }

  @Post(':id/reject')
  @RequirePermissions('payments', ['update'])
  async reject(
    @Param('id', ParseIntPipe) id: number,
    @Body('reason') reason: string
  ) {
    return this.paymentService.rejectPayment(id, reason);
  }

  @Get('dashboard')
  @RequirePermissions('payments', ['read'])
  async getDashboard() {
    return this.paymentService.getDashboardStats();
  }
}