// src/activity/activity.module.ts

import { Module } from '@nestjs/common';
import { ActivityController } from './activity.controller';
import { ActivityService } from './activity.service';
import { RewardsModule } from '../rewards/rewards.module';
import { PrismaModule } from '../../prisma/prisma.module'; // ✅ Pour XpTenantService + BadgesService

@Module({
  imports: [
    PrismaModule,
    RewardsModule, // ✅ Exporte XpTenantService et BadgesService
  ],
  controllers: [ActivityController],
  providers: [ActivityService],
  exports: [ActivityService],
})
export class ActivityModule {}
