// ===== src/auth/services/sms.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { SmsResponse } from '../types/otp.types';
import axios from 'axios';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly clientId: string;
  private readonly apiKey: string;
  private readonly baseUrl = 'https://api.afriksms.com/api/web/web_v1/outbounds/send';

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService
  ) {
    this.clientId = this.configService.get<string>('AFRIKSMS_CLIENT_ID') || '44625604';
    this.apiKey = this.configService.get<string>('AFRIKSMS_API_KEY') || 'cHPs2YD8eg3Z_B1fSZeKWrS5ENcVtcw1';
  }

  async sendSms(phone: string, message: string): Promise<SmsResponse> {
    try {
      const senderId = this.getSenderIdByCountry(phone);

      const url = `${this.baseUrl}?ClientId=${this.clientId}&ApiKey=${this.apiKey}&SenderId=${encodeURIComponent(senderId)}&Message=${encodeURIComponent(message)}&MobileNumbers=${phone}`;

      this.logger.log(`Envoi SMS vers ${phone} avec SenderId: ${senderId}`);

      const response = await axios.get(url, {
        timeout: 30000,
        headers: {
          'User-Agent': 'AfrikSurvey-V2/1.0'
        }
      });

      if (response.data && response.data.code === 100 && response.data.message === 'Success operation') {
        this.logger.log(`SMS envoyé avec succès: ${response.data.resourceId}`);

        await this.saveHistoric({
          type: 'sms',
          phone,
          message,
          send_code: response.data.code,
          send_message: response.data.message,
          resource_id: response.data.resourceId || '-',
          response: JSON.stringify(response.data),
          status: 'success'
        });

        return {
          success: true,
          code: response.data.code,
          message: response.data.message,
          resourceId: response.data.resourceId
        };
      } else {
        this.logger.error('Échec envoi SMS:', response.data);

        await this.saveHistoric({
          type: 'sms',
          phone,
          message,
          send_code: response.data?.code || 0,
          send_message: response.data?.message || 'Unknown error',
          resource_id: '-',
          response: JSON.stringify(response.data),
          status: 'failed'
        });

        return {
          success: false,
          error: response.data?.message || 'Échec envoi SMS'
        };
      }

    } catch (error) {
      this.logger.error('Erreur lors de l\'envoi du SMS:', error.message);

      await this.saveHistoric({
        type: 'sms',
        phone,
        message,
        send_code: 0,
        send_message: error.message,
        resource_id: '-',
        response: JSON.stringify({ error: error.message }),
        status: 'error'
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  async sendOtp(phone: string, code: string, type: 'verification' | 'reset_password'): Promise<SmsResponse> {
    let message: string;

    switch (type) {
      case 'verification':
        message = `Votre code de vérification AfrikSurvey est: ${code}. Valide pendant 10 minutes.`;
        break;
      case 'reset_password':
        message = `Code de réinitialisation AfrikSurvey: ${code}. Ne partagez ce code avec personne. Valide 15 min.`;
        break;
      default:
        message = `Votre code AfrikSurvey: ${code}`;
    }

    return this.sendSms(phone, message);
  }

  private getSenderIdByCountry(phone: string): string {
    const countryCode = phone.startsWith('+') ? phone.substring(1, 4) : phone.substring(0, 3);

    const senderMapping = {
      '226': 'PANEL BF',
      '229': 'PANEL BJ',
      '221': 'PANEL SN',
      '228': 'PANEL TG',
      '225': 'PANEL CI',
      '223': 'PANEL ML',
      '224': 'PANEL GN',
    };

    return senderMapping[countryCode] || 'AFRIKSURVEY';
  }

  private async saveHistoric(data: {
    type: string;
    phone: string;
    message: string;
    send_code: number;
    send_message: string;
    resource_id: string;
    response: string;
    status: string;
  }) {
    try {
      await this.prisma.smsLog.create({
        data: {
          phone: data.phone,
          message: data.message,
          status: data.status,
          provider: 'afriksms',
          provider_response: data.response,
          resource_id: data.resource_id,
          sender_id: this.getSenderIdByCountry(data.phone),
          sent_at: new Date()
        }
      });
    } catch (error) {
      this.logger.error('Erreur sauvegarde historique SMS:', error.message);
    }
  }

  async canSendSms(phone: string, type: string = 'general'): Promise<{ allowed: boolean; reason?: string }> {
    try {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const recentSmsCount = await this.prisma.smsLog.count({
        where: {
          phone,
          sent_at: { gte: oneHourAgo }
        }
      });

      if (recentSmsCount >= 5) {
        return {
          allowed: false,
          reason: 'Limite d\'envoi SMS dépassée. Réessayez dans 1 heure.'
        };
      }

      if (type === 'otp') {
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
        const recentOtpCount = await this.prisma.smsLog.count({
          where: {
            phone,
            message: { contains: 'code' },
            sent_at: { gte: fiveMinutesAgo }
          }
        });

        if (recentOtpCount >= 2) {
          return {
            allowed: false,
            reason: 'Trop de codes envoyés. Réessayez dans 5 minutes.'
          };
        }
      }

      return { allowed: true };
    } catch (error) {
      this.logger.error('Erreur vérification rate limit SMS:', error);
      return { allowed: true };
    }
  }

  generateOtpCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  async getSmsStats(days: number = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const [total, success, failed] = await Promise.all([
      this.prisma.smsLog.count({
        where: { sent_at: { gte: startDate } }
      }),
      this.prisma.smsLog.count({
        where: {
          sent_at: { gte: startDate },
          status: 'success'
        }
      }),
      this.prisma.smsLog.count({
        where: {
          sent_at: { gte: startDate },
          status: { in: ['failed', 'error'] }
        }
      })
    ]);

    const successRate = total > 0 ? ((success / total) * 100).toFixed(2) : '0';

    return {
      period: { days, startDate, endDate: new Date() },
      total,
      success,
      failed,
      successRate: `${successRate}%`
    };
  }
}