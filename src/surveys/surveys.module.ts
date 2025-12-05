// ========================================================================================
// 🚀 SURVEYS MODULE - MODULE PRINCIPAL
// ========================================================================================
// Fichier: src/surveys/surveys.module.ts
// ========================================================================================

import { Module } from '@nestjs/common';

import { SurveysController } from './surveys.controller';
import { SurveysService } from './surveys.service';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { RewardsModule } from '../rewards/rewards.module';
import { PanelistSurveysController } from './panelist-surveys.controller';
import { PanelistSurveysService } from './panelist-surveys.service';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';
import { CrossExportService } from './services/cross-export.service';
import { PanelistMatrixExportService } from './services/panelist-matrix-export.service';

@Module({
  imports: [
    PrismaModule,        // Pour l'accès à la base de données
    AuthModule,  // ← MANQUANT pour les Guards
    RewardsModule,
    CloudinaryModule,
  ],
  controllers: [SurveysController, PanelistSurveysController],
  providers: [SurveysService, PanelistSurveysService, CrossExportService, PanelistMatrixExportService  ],
  exports: [SurveysService, PanelistSurveysService],     // Exporter le service pour usage dans d'autres modules
})
export class SurveysModule {}
