// ================================================================
// src/survey-analysis/analysis.module.ts
// ================================================================

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

// Controllers
import { AdminAnalysisController } from './controllers/admin-analysis.controller';
import { PanelistAnalysisController } from './controllers/panelist-analysis.controller';

// Services
import { AnalysisService } from './services/analysis.service';
import { AnalysisGeneratorService } from './services/analysis-generator.service';
import { AnalysisStatsService } from './services/analysis-stats.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    ConfigModule
  ],
  controllers: [
    AdminAnalysisController,
    PanelistAnalysisController
  ],
  providers: [
    AnalysisService,
    AnalysisGeneratorService,
    AnalysisStatsService
  ],
  exports: [
    AnalysisService,
    AnalysisGeneratorService
  ]
})
export class AnalysisModule {}