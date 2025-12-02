// ===== src/auth/services/otp.service.ts =====
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { SmsService } from '../../sms/sms.service';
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
    // 1) Transaction atomique pour OTP + activation
    const { userIdActivated, wasAlreadyActive } = await this.prisma.$transaction(async (tx) => {
      // Récupérer l'OTP valide le plus récent
      const otp = await tx.otpCode.findFirst({
        where: {
          phone,
          type,
          is_used: false,
          expires_at: { gte: new Date() }
        },
        orderBy: { created_at: 'desc' }
      });

      if (!otp) {
        throw new BadRequestException('Code invalide ou expiré');
      }

      // Vérifier la limite de tentatives
      if (otp.attempts >= otp.max_attempts) {
        await tx.otpCode.update({
          where: { id: otp.id },
          data: { is_used: true }
        });
        throw new BadRequestException('Trop de tentatives. Demandez un nouveau code.');
      }

      // Vérifier le code
      const isValid = this.hashOtp(code) === otp.code;
      if (!isValid) {
        await tx.otpCode.update({
          where: { id: otp.id },
          data: { attempts: { increment: 1 } }
        });
        const left = Math.max(otp.max_attempts - (otp.attempts + 1), 0);
        throw new BadRequestException(
          `Code incorrect. ${left} tentative(s) restante(s)`
        );
      }

      // Marquer l'OTP comme utilisé
      await tx.otpCode.update({
        where: { id: otp.id },
        data: {
          is_used: true,
          verified_at: new Date()
        }
      });

      // Invalider tous les autres OTP actifs pour ce phone/type
      await tx.otpCode.updateMany({
        where: {
          phone,
          type,
          is_used: false,
          id: { not: otp.id } // ✅ Éviter de re-update celui qu'on vient de marquer
        },
        data: { is_used: true }
      });

      let userIdActivated: number | null = null;
      let wasAlreadyActive = false;

      // Activer le compte si vérification téléphone
      if (type === 'phone_verification' && otp.user_id) {
        const user = await tx.user.findUnique({
          where: { id: otp.user_id },
          select: {
            id: true,
            status: true,
            phone_verified: true,
            is_verified_account: true
          }
        });

        if (!user) {
          throw new BadRequestException('Utilisateur introuvable');
        }

        // Vérifier si le compte est bloqué
        const isBlocked = ['blocked', 'suspended'].includes(String(user.status));
        if (isBlocked) {
          this.logger.warn(`❌ Tentative activation compte bloqué: ${user.id}`);
          throw new BadRequestException(
            'Votre compte est bloqué. Veuillez contacter le support.'
          );
        }

        // Vérifier si déjà activé (idempotence)
        const alreadyActive =
          user.phone_verified === true &&
          user.is_verified_account === true &&
          String(user.status) === 'active';

        if (alreadyActive) {
          this.logger.debug(`ℹ️ Utilisateur ${user.id} déjà activé (idempotent)`);
          userIdActivated = user.id;
          wasAlreadyActive = true;
        } else {
          // Activer le compte
          await tx.user.update({
            where: { id: user.id },
            data: {
              phone_verified: true,
              phone_verified_at: new Date(),
              status: 'active',
              is_verified_account: true,
              account_locked_until: null,
              failed_login_attempts: 0
            }
          });
          userIdActivated = user.id;
          wasAlreadyActive = false;
          this.logger.log(`✅ Compte activé: ${user.id}`);
        }
      }

      return { userIdActivated, wasAlreadyActive };
    });

    // 2) Attribution des récompenses (hors transaction principale)
    if (userIdActivated && !wasAlreadyActive) {
      try {
        await this.prisma.$transaction(async (tx) => {
          // Créer la transaction XP
          await tx.xpTransaction.create({
            data: {
              user_id: userIdActivated,
              amount: 20,
              action_type: 'phone_verification',
              source_type: 'system',
              description: 'Vérification du numéro de téléphone'
            }
          });

          // Mettre à jour l'XP et les points
          await tx.user.update({
            where: { id: userIdActivated },
            data: {
              xp: { increment: 20 },
              available_points: { increment: 100 }
            }
          });
        });

        this.logger.log(`🎁 Récompenses attribuées à l'utilisateur ${userIdActivated}`);
      } catch (error: any) {
        this.logger.warn(`⚠️ Erreur attribution récompenses: ${error?.message || error}`);
        // Ne bloque pas la vérification OTP
      }
    } else if (wasAlreadyActive) {
      this.logger.debug(`⏭️ Pas de récompenses (compte déjà actif)`);
    }

    // Message de retour dynamique
    const message = wasAlreadyActive
      ? 'Code vérifié avec succès.'
      : 'Téléphone vérifié. Compte activé avec succès !';

    this.logger.log(`✅ OTP vérifié pour ${phone} (${type})`);

    return {
      success: true,
      message
    };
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
