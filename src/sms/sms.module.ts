// ===== src/sms/sms.module.ts =====
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SmsService } from './sms.service';
import { SmsAdminController } from './sms-admin.controller';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule, ConfigModule],
  controllers: [SmsAdminController],
  providers: [SmsService],
  exports: [SmsService],
})
export class SmsModule {}
