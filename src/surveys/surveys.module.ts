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

@Module({
  imports: [
    PrismaModule,        // Pour l'accès à la base de données
    AuthModule,  // ← MANQUANT pour les Guards
    RewardsModule,
  ],
  controllers: [SurveysController],
  providers: [SurveysService],
  exports: [SurveysService],     // Exporter le service pour usage dans d'autres modules
})
export class SurveysModule {}
