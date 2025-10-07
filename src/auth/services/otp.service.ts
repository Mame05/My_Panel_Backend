// ===== src/auth/services/otp.service.ts =====
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { SmsService } from './sms.service';
import { OtpType, OtpResult } from '../types/otp.types';
import * as crypto from 'crypto';

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly OTP_EXPIRY_MINUTES = 15;
  private readonly MAX_ATTEMPTS = 5;
  private readonly MAX_RESEND = 3;

  constructor(
    private prisma: PrismaService,
    private smsService: SmsService
  ) {}

  async sendPhoneOtp(
    phone: string,
    type: OtpType,
    userId?: number
  ): Promise<OtpResult> {
    try {
      const canSend = await this.smsService.canSendSms(phone, 'otp');
      if (!canSend.allowed) {
        throw new BadRequestException(canSend.reason);
      }

      const resendCount = await this.countResendToday(phone, type);
      if (resendCount >= this.MAX_RESEND) {
        throw new BadRequestException(
          `Limite de ${this.MAX_RESEND} renvois par jour atteinte. Réessayez demain.`
        );
      }

      await this.invalidateOldOtps(phone, type);

      const code = this.smsService.generateOtpCode();
      const expiresAt = new Date(Date.now() + this.OTP_EXPIRY_MINUTES * 60 * 1000);

      const hashedCode = this.hashOtp(code);

      await this.prisma.otpCode.create({
        data: {
          phone,
          code: hashedCode,
          type,
          user_id: userId || null,
          expires_at: expiresAt,
          attempts: 0,
          is_used: false
        }
      });

      const smsResult = await this.smsService.sendOtp(
        phone,
        code,
        type === 'password_reset' ? 'reset_password' : 'verification'
      );

      if (!smsResult.success) {
        throw new BadRequestException('Échec de l\'envoi du code SMS');
      }

      this.logger.log(`OTP envoyé à ${phone} pour ${type}`);

      return {
        success: true,
        message: 'Code de vérification envoyé par SMS',
        expiresAt
      };

    } catch (error) {
      this.logger.error(`Erreur envoi OTP: ${error.message}`);
      throw error;
    }
  }

  async verifyOtp(
    phone: string,
    code: string,
    type: OtpType
  ): Promise<OtpResult> {
    try {
      const otpRecord = await this.prisma.otpCode.findFirst({
        where: {
          phone,
          type,
          is_used: false,
          expires_at: { gte: new Date() }
        },
        orderBy: { created_at: 'desc' }
      });

      if (!otpRecord) {
        throw new BadRequestException('Code invalide ou expiré');
      }

      if (otpRecord.attempts >= this.MAX_ATTEMPTS) {
        await this.prisma.otpCode.update({
          where: { id: otpRecord.id },
          data: { is_used: true }
        });
        throw new BadRequestException('Trop de tentatives. Demandez un nouveau code.');
      }

      const hashedCode = this.hashOtp(code);
      const isValid = hashedCode === otpRecord.code;

      if (!isValid) {
        await this.prisma.otpCode.update({
          where: { id: otpRecord.id },
          data: { attempts: { increment: 1 } }
        });

        const attemptsRemaining = this.MAX_ATTEMPTS - (otpRecord.attempts + 1);

        throw new BadRequestException(
          `Code incorrect. ${attemptsRemaining} tentative(s) restante(s)`
        );
      }

      await this.prisma.otpCode.update({
        where: { id: otpRecord.id },
        data: {
          is_used: true,
          verified_at: new Date()
        }
      });

      if (type === 'phone_verification' && otpRecord.user_id) {
        await this.prisma.user.update({
          where: { id: otpRecord.user_id },
          data: {
            phone_verified: true,
            phone_verified_at: new Date()
          }
        });
      }

      this.logger.log(`OTP vérifié avec succès pour ${phone} (${type})`);

      return {
        success: true,
        message: 'Code vérifié avec succès'
      };

    } catch (error) {
      this.logger.error(`Erreur vérification OTP: ${error.message}`);
      throw error;
    }
  }

  async checkOtpValidity(
    phone: string,
    code: string,
    type: OtpType
  ): Promise<boolean> {
    try {
      const otpRecord = await this.prisma.otpCode.findFirst({
        where: {
          phone,
          type,
          is_used: false,
          expires_at: { gte: new Date() },
          attempts: { lt: this.MAX_ATTEMPTS }
        },
        orderBy: { created_at: 'desc' }
      });

      if (!otpRecord) {
        return false;
      }

      const hashedCode = this.hashOtp(code);
      return hashedCode === otpRecord.code;

    } catch (error) {
      this.logger.error(`Erreur check OTP: ${error.message}`);
      return false;
    }
  }

  async invalidateOldOtps(phone: string, type: OtpType): Promise<void> {
    await this.prisma.otpCode.updateMany({
      where: {
        phone,
        type,
        is_used: false
      },
      data: { is_used: true }
    });
  }

  private async countResendToday(phone: string, type: OtpType): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return await this.prisma.otpCode.count({
      where: {
        phone,
        type,
        created_at: { gte: today }
      }
    });
  }

  private hashOtp(code: string): string {
    return crypto
      .createHash('sha256')
      .update(code)
      .digest('hex');
  }

  async cleanupExpiredOtps(): Promise<number> {
    const result = await this.prisma.otpCode.deleteMany({
      where: {
        OR: [
          { expires_at: { lt: new Date() } },
          {
            created_at: {
              lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
            }
          }
        ]
      }
    });

    this.logger.log(`${result.count} codes OTP expirés supprimés`);
    return result.count;
  }

  async getOtpStats(days: number = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const [total, verified, expired, failed] = await Promise.all([
      this.prisma.otpCode.count({
        where: { created_at: { gte: startDate } }
      }),
      this.prisma.otpCode.count({
        where: {
          created_at: { gte: startDate },
          is_used: true,
          verified_at: { not: null }
        }
      }),
      this.prisma.otpCode.count({
        where: {
          created_at: { gte: startDate },
          expires_at: { lt: new Date() },
          is_used: false
        }
      }),
      this.prisma.otpCode.count({
        where: {
          created_at: { gte: startDate },
          attempts: { gte: this.MAX_ATTEMPTS },
          is_used: false
        }
      })
    ]);

    const verificationRate = total > 0 ? ((verified / total) * 100).toFixed(2) : '0';

    return {
      period: { days, startDate, endDate: new Date() },
      total,
      verified,
      expired,
      failed,
      verificationRate: `${verificationRate}%`,
      byType: await this.getOtpStatsByType(startDate)
    };
  }

  private async getOtpStatsByType(startDate: Date) {
    const types: OtpType[] = [
      'phone_verification',
      'email_verification',
      'password_reset',
      'login_2fa',
      'account_activation'
    ];

    const stats: Record<string, number> = {};
    for (const type of types) {
      stats[type] = await this.prisma.otpCode.count({
        where: {
          type,
          created_at: { gte: startDate }
        }
      });
    }

    return stats;
  }
}