// src/payments/payment.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PaymentController } from './controllers/payment.controller';
import { PaymentAdminController } from './controllers/payment-admin.controller';
import { PaymentService } from './services/payment.service';
import { PayDunyaProvider } from './providers/paydunya.provider';
import { PrismaModule } from '../../prisma/prisma.module';
import {
  PaymentRateLimitGuard,
} from './guards/payment-rate-limit.guard';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule
  ],
  controllers: [
    PaymentController,
    PaymentAdminController
  ],
  providers: [
    PaymentService,
    PayDunyaProvider,

    // ✅ AJOUTER ces providers
    PaymentRateLimitGuard,

  ],
  exports: [PaymentService],
})
export class PaymentModule {}