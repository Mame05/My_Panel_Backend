// ========================================================================================
// MODULE REWARDS COMPLET + SCRIPT DE TEST
// ========================================================================================

// ===== src/rewards/rewards.module.ts =====
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';

// Services
import { RewardsService } from './rewards.service';
import { PointsService } from './services/points.service';
import { XpService } from './services/xp.service';
import { BadgesService } from './services/badges.service';

// Controllers
import { RewardsController } from './rewards.controller';
import { PointsController } from './points.controller';
import { XpController } from './xp.controller';
import { BadgesController } from './badges.controller';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
  ],
  controllers: [
    RewardsController,
    PointsController,
    XpController,
    BadgesController,
  ],
  providers: [
    RewardsService,
    PointsService,
    XpService,
    BadgesService,
  ],
  exports: [
    RewardsService,
    PointsService,
    XpService,
    BadgesService,
  ],
})
export class RewardsModule {}
