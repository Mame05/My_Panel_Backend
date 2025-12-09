// ===== src/app.module.ts =====
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt'; // ← AJOUT: Import nécessaire
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config'; // ← AJOUT: ConfigService
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '../prisma/prisma.module';
import { ActivityTrackingMiddleware } from './middleware/activity-tracking.middleware';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';

import { UsersModule } from './users';
import { ValidationPipe } from '@nestjs/common';
import { SurveysModule } from './surveys';
import { RewardsModule } from './rewards/rewards.module';
import { SocialModule } from './social/social.module';
import { RbacModule } from './rbac/rbac.module';
import { SecurityModule } from './security/security.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { PaymentModule } from './payments/payment.module';
import { ReferenceDataModule } from './reference-data/reference-data.module';
import { AnalysisModule } from './survey-analysis/analysis.module';
import { SmsModule } from './sms/sms.module';
import { TenantModule } from './tenant';
import { NewsModule } from './news/news.module';
import { ActivityModule } from './activity/activity.module';
// import { SurveysModule } from './surveys'; // ← Décommentez quand vous créerez ce module

@Module({
  imports: [
    // Configuration globale
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    // JWT Module pour le middleware - CORRECTION DU PROBLÈME
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>('JWT_EXPIRES_IN') || '24h',
        },
      }),
      inject: [ConfigService],
    }),

    // Prisma globalement disponible
    PrismaModule,

    // Scheduler pour les tâches automatiques
    ScheduleModule.forRoot(),

    // Modules business
    AuthModule,
    UsersModule,
    SurveysModule,
    RewardsModule,
    SocialModule,
    RbacModule,
    SecurityModule, // Ajouter ici
    DashboardModule,
    PaymentModule,
    ReferenceDataModule,
    AnalysisModule,
    SmsModule,
    TenantModule,
    NewsModule,
    ActivityModule,


  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // RBACGuard est injecté manuellement dans les contrôleurs qui en ont besoin
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(ActivityTrackingMiddleware)
      .forRoutes('*'); // Applique sur TOUTES les routes
  }
}
