import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';


// Controllers
import { RewardsController } from './rewards.controller';

// Services

import { XpService } from './services/xp.service';
import { BadgesService } from './services/badges.service';
import { ConfigService } from './services/config.service';
import { RewardCalculatorService } from './services/reward-calculator.service';

// Hooks et Intégrations
import { SurveyCompletionHook } from './hooks/survey-completion.hook';
import { ReferralHook } from './hooks/referral.hook';
import { XpAttributionInterceptor } from './interceptors/xp-attribution.interceptor';
import { DailyLoginMiddleware } from './middleware/daily-login.middleware';
import { XpController } from './xp.controller';
import { BadgesController } from './badges.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { RewardsService } from './services/rewards.service';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';

@Module({
  imports: [PrismaModule,  CloudinaryModule,],
  controllers: [
    RewardsController,
    XpController,
    BadgesController,
  ],
  providers: [
    // Services principaux
    RewardsService,
    XpService,
    BadgesService,
    ConfigService,
    RewardCalculatorService,

    // ✅ NOUVEAUX : Hooks et intégrations
    SurveyCompletionHook,
    ReferralHook,
   // XpAttributionInterceptor,
    DailyLoginMiddleware,
  ],
  exports: [
    // Services exportés pour les autres modules
    RewardsService,
    XpService,
    BadgesService,

    // ✅ NOUVEAUX : Hooks exportés
    SurveyCompletionHook,
    ReferralHook,
  ],
})
export class RewardsModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // ✅ Middleware pour attribution automatique daily login
    consumer
      .apply(DailyLoginMiddleware)
      .forRoutes('*'); // Appliqué sur toutes les routes pour détecter les connexions
  }
}
