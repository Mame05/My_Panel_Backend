// ================================================================
// DASHBOARD MODULE - BACKEND
// ================================================================
// Fichier: src/dashboard/dashboard.module.ts

import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { DashboardService } from './dashboard.service';
import { PanelistDashboardController } from './panelist-dashboard.controller';
import { PanelistDashboardService } from './panelist-dashboard.service';
import { SurveysModule } from '../surveys';

@Module({
  imports: [PrismaModule, SurveysModule],
  controllers: [DashboardController, PanelistDashboardController],
  providers: [DashboardService, PanelistDashboardService],
  exports: [DashboardService, PanelistDashboardService],
})
export class DashboardModule {}