// src/payments/payment.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PaymentController } from './controllers/payment.controller';
import { PaymentAdminController } from './controllers/payment-admin.controller';
import { PaymentService } from './services/payment.service';
import { PayDunyaProvider } from './providers/paydunya.provider';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule
  ],
  controllers: [
    PaymentController,
    PaymentAdminController
  ],
  providers: [
    PaymentService,
    PayDunyaProvider
  ],
  exports: [PaymentService],
})
export class PaymentModule {}