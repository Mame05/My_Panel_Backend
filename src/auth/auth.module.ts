// ===== src/auth/auth.module.ts =====
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RBACService } from './services/rbac.service';
import { SecurityService } from './services/security.service';
import { FraudDetectionService } from './services/fraud-detection.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { PasswordAdapterService } from './services/password-adapter.service';
import { OtpService } from './services/otp.service';
import { SmsModule } from '../sms/sms.module';
import { RewardsModule } from '../rewards/rewards.module';

@Module({
  imports: [
    SmsModule,
    RewardsModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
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
    PrismaModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    JwtAuthGuard,
    RBACService,
    SecurityService,
    FraudDetectionService,
    PasswordAdapterService,
    OtpService,           // ✅ Service OTP
  ],
  exports: [
    AuthService,
    JwtStrategy,
    JwtAuthGuard,
    RBACService,
    SecurityService,
    FraudDetectionService,
    PassportModule
  ],
})
export class AuthModule {}
