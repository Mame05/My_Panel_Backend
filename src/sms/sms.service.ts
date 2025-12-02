// ===== src/sms/sms.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import axios, { AxiosError } from 'axios';

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export interface SmsResponse {
  success: boolean;
  provider: string;
  messageId?: string;
  code?: number;
  message?: string;
  error?: string;
  details?: any;
}

export interface SmsProviderConfig {
  provider: 'lafricamobile' | 'afriksms';
  isActive: boolean;
  priority: number;
  config: {
    // L'Afrique Mobile
    accountId?: string;
    password?: string;
    apiUrl?: string;
    // AfrikSMS
    clientId?: string;
    apiKey?: string;
    baseUrl?: string;
  };
  defaultSender: string;
  senderMapping: Record<string, string>;
}

export interface SmsSettings {
  activeProvider: 'lafricamobile' | 'afriksms';
  fallbackEnabled: boolean;
  fallbackProvider?: 'lafricamobile' | 'afriksms';
  providers: {
    lafricamobile: SmsProviderConfig;
    afriksms: SmsProviderConfig;
  };
}

// ============================================================================
// SMS SERVICE - MULTI-PROVIDER
// ============================================================================

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private settings: SmsSettings | null = null;
  private settingsLoadedAt: Date | null = null;
  private readonly SETTINGS_TTL_MS = 5 * 60 * 1000; // 5 minutes cache

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
  ) {}

  // ==========================================================================
  // SETTINGS MANAGEMENT
  // ==========================================================================

  /**
   * Charge les paramètres SMS depuis AppSettings ou utilise les valeurs par défaut
   */
  async loadSettings(): Promise<SmsSettings> {
    // Vérifier le cache
    if (
      this.settings &&
      this.settingsLoadedAt &&
      Date.now() - this.settingsLoadedAt.getTime() < this.SETTINGS_TTL_MS
    ) {
      return this.settings;
    }

    try {
      // Charger depuis la base de données
      const dbSettings = await this.prisma.appSetting.findMany({
        where: {
          key: { startsWith: 'sms_' },
        },
      });

      const settingsMap = new Map<string, string>();
      dbSettings.forEach((s) => settingsMap.set(s.key, s.value));

      this.settings = {
        activeProvider:
          (settingsMap.get('sms_active_provider') as 'lafricamobile' | 'afriksms') ||
          'lafricamobile',
        fallbackEnabled: settingsMap.get('sms_fallback_enabled') === 'true',
        fallbackProvider:
          (settingsMap.get('sms_fallback_provider') as 'lafricamobile' | 'afriksms') || 'afriksms',
        providers: {
          lafricamobile: {
            provider: 'lafricamobile',
            isActive: settingsMap.get('sms_lam_active') !== 'false',
            priority: parseInt(settingsMap.get('sms_lam_priority') || '1'),
            config: {
              accountId:
                settingsMap.get('sms_lam_account_id') ||
                this.configService.get('LAM_ACCOUNT_ID') ||
                '',
              password:
                settingsMap.get('sms_lam_password') ||
                this.configService.get('LAM_PASSWORD') ||
                '',
              apiUrl:
                settingsMap.get('sms_lam_api_url') || 'https://lamsms.lafricamobile.com/api',
            },
            defaultSender: settingsMap.get('sms_lam_default_sender') || 'LAM',
            senderMapping: this.parseSenderMapping(
              settingsMap.get('sms_lam_sender_mapping') || '{}',
            ),
          },
          afriksms: {
            provider: 'afriksms',
            isActive: settingsMap.get('sms_afriksms_active') !== 'false',
            priority: parseInt(settingsMap.get('sms_afriksms_priority') || '2'),
            config: {
              clientId:
                settingsMap.get('sms_afriksms_client_id') ||
                this.configService.get('AFRIKSMS_CLIENT_ID') ||
                '',
              apiKey:
                settingsMap.get('sms_afriksms_api_key') ||
                this.configService.get('AFRIKSMS_API_KEY') ||
                '',
              baseUrl:
                settingsMap.get('sms_afriksms_base_url') ||
                'https://api.afriksms.com/api/web/web_v1/outbounds/send',
            },
            defaultSender: settingsMap.get('sms_afriksms_default_sender') || 'AFRIKSURVEY',
            senderMapping: this.parseSenderMapping(
              settingsMap.get('sms_afriksms_sender_mapping') ||
              JSON.stringify({
                '226': 'PANEL BF',
                '229': 'PANEL BJ',
                '221': 'PANEL SN',
                '228': 'PANEL TG',
                '225': 'PANEL CI',
                '223': 'PANEL ML',
                '224': 'PANEL GN',
              }),
            ),
          },
        },
      };

      this.settingsLoadedAt = new Date();
      this.logger.log(`SMS settings loaded. Active provider: ${this.settings.activeProvider}`);

      return this.settings;
    } catch (error) {
      this.logger.error('Error loading SMS settings, using defaults:', error);
      return this.getDefaultSettings();
    }
  }

  private parseSenderMapping(json: string): Record<string, string> {
    try {
      return JSON.parse(json);
    } catch {
      return {};
    }
  }

  private getDefaultSettings(): SmsSettings {
    return {
      activeProvider: 'lafricamobile',
      fallbackEnabled: true,
      fallbackProvider: 'afriksms',
      providers: {
        lafricamobile: {
          provider: 'lafricamobile',
          isActive: true,
          priority: 1,
          config: {
            accountId: this.configService.get('LAM_ACCOUNT_ID') || '',
            password: this.configService.get('LAM_PASSWORD') || '',
            apiUrl: 'https://lamsms.lafricamobile.com/api',
          },
          defaultSender: 'LAM',
          senderMapping: {
            '221': 'PANEL SN',
            '225': 'PANEL CI',
            '228': 'PANEL TG',
            '223': 'PANEL ML',
            '229': 'PANEL BJ',
            '226': 'PANEL BF',
            '243': 'PANEL CD',
          },
        },
        afriksms: {
          provider: 'afriksms',
          isActive: true,
          priority: 2,
          config: {
            clientId: this.configService.get('AFRIKSMS_CLIENT_ID') || '',
            apiKey: this.configService.get('AFRIKSMS_API_KEY') || '',
            baseUrl: 'https://api.afriksms.com/api/web/web_v1/outbounds/send',
          },
          defaultSender: 'AFRIKSURVEY',
          senderMapping: {
            '226': 'PANEL BF',
            '229': 'PANEL BJ',
            '221': 'PANEL SN',
            '228': 'PANEL TG',
            '225': 'PANEL CI',
            '223': 'PANEL ML',
            '224': 'PANEL GN',
          },
        },
      },
    };
  }

  /**
   * Invalide le cache pour forcer le rechargement
   */
  invalidateCache(): void {
    this.settings = null;
    this.settingsLoadedAt = null;
    this.logger.log('SMS settings cache invalidated');
  }

  // ==========================================================================
  // MAIN SEND METHODS
  // ==========================================================================

  /**
   * Envoie un SMS avec le provider actif et fallback si configuré
   */
  async sendSms(phone: string, message: string): Promise<SmsResponse> {
    const settings = await this.loadSettings();
    const normalizedPhone = this.normalizePhone(phone);

    // Essayer avec le provider principal
    const primaryProvider = settings.providers[settings.activeProvider];
    if (primaryProvider.isActive) {
      const result = await this.sendWithProvider(primaryProvider, normalizedPhone, message);

      if (result.success) {
        return result;
      }

      this.logger.warn(
        `Primary provider ${settings.activeProvider} failed: ${result.error}`,
      );

      // Essayer le fallback si activé
      if (settings.fallbackEnabled && settings.fallbackProvider) {
        const fallbackProvider = settings.providers[settings.fallbackProvider];
        if (fallbackProvider.isActive && fallbackProvider.provider !== primaryProvider.provider) {
          this.logger.log(`Trying fallback provider: ${settings.fallbackProvider}`);
          const fallbackResult = await this.sendWithProvider(
            fallbackProvider,
            normalizedPhone,
            message,
          );

          if (fallbackResult.success) {
            return {
              ...fallbackResult,
              message: `Sent via fallback (${settings.fallbackProvider})`,
            };
          }
        }
      }

      return result;
    }

    return {
      success: false,
      provider: settings.activeProvider,
      error: 'No active SMS provider configured',
    };
  }

  /**
   * Envoie via un provider spécifique
   */
  private async sendWithProvider(
    providerConfig: SmsProviderConfig,
    phone: string,
    message: string,
  ): Promise<SmsResponse> {
    switch (providerConfig.provider) {
      case 'lafricamobile':
        return this.sendViaLAfricaMobile(providerConfig, phone, message);
      case 'afriksms':
        return this.sendViaAfrikSms(providerConfig, phone, message);
      default:
        return {
          success: false,
          provider: providerConfig.provider,
          error: `Unknown provider: ${providerConfig.provider}`,
        };
    }
  }

  // ==========================================================================
  // L'AFRIQUE MOBILE PROVIDER
  // ==========================================================================

  /**
   * Envoie SMS via L'Afrique Mobile (LAMPUSH API)
   * Documentation: https://developers.lafricamobile.com/docs/sms/introduction
   * Méthode: GET avec paramètres URL
   */
  private async sendViaLAfricaMobile(
    config: SmsProviderConfig,
    phone: string,
    message: string,
  ): Promise<SmsResponse> {
    try {
      const { accountId, password, apiUrl } = config.config;

      if (!accountId || !password || !apiUrl) {
        return {
          success: false,
          provider: 'lafricamobile',
          error: "L'Afrique Mobile credentials not configured",
        };
      }

      const sender = this.getSenderForPhone(phone, config);

      // 👉 On formate le numéro pour qu’il ressemble à ton Postman : 221771323873
      const formattedPhone = phone.replace(/[^0-9]/g, ''); // garde seulement les chiffres
      // si ça commence par 00, on enlève les 2 premiers caractères
      const msisdn = formattedPhone.startsWith('00')
        ? formattedPhone.substring(2)
        : formattedPhone;

      const payload = {
        accountid: accountId,
        password,
        sender,
        to: [
          {
            // même clé que dans ton Postman
            ret_id_1: msisdn,
          },
        ],
        text: message,
      };

      this.logger.log(
        `[LAM] Sending SMS to ${msisdn} via ${apiUrl} with sender: ${sender}`,
      );
      this.logger.debug(`[LAM] Payload: ${JSON.stringify(payload)}`);

      const response = await axios.post(apiUrl, payload, {
        timeout: 30000,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'AfrikSurvey-V2/1.0',
        },
      });

      this.logger.log(`[LAM] Raw response: ${JSON.stringify(response.data)}`);

      let pushId: string | undefined;

      if (typeof response.data === 'string') {
        pushId = response.data.trim(); // ex: "692ed4a842e114"
      } else if (response.data?.push_id) {
        pushId = String(response.data.push_id);
      } else if (response.data?.id) {
        pushId = String(response.data.id);
      }

      if (pushId) {
        await this.saveLog({
          phone,
          message,
          status: 'success',
          provider: 'lafricamobile',
          resourceId: pushId,
          senderId: sender,
          response: JSON.stringify(response.data),
        });

        return {
          success: true,
          provider: 'lafricamobile',
          messageId: pushId,
          message: 'SMS envoyé avec succès',
        };
      }

      await this.saveLog({
        phone,
        message,
        status: 'unknown',
        provider: 'lafricamobile',
        senderId: sender,
        response: JSON.stringify(response.data),
      });

      return {
        success: false,
        provider: 'lafricamobile',
        error: "Impossible de récupérer l'ID du push depuis la réponse LAM",
        details: response.data,
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(
        `[LAM] HTTP error: ${axiosError.message} | status=${axiosError.response?.status}`,
      );
      this.logger.error(
        `[LAM] HTTP error body: ${
          axiosError.response?.data ? JSON.stringify(axiosError.response.data) : 'no body'
        }`,
      );

      await this.saveLog({
        phone,
        message,
        status: 'error',
        provider: 'lafricamobile',
        response: JSON.stringify({
          status: axiosError.response?.status,
          data: axiosError.response?.data,
          message: axiosError.message,
        }),
      });

      return {
        success: false,
        provider: 'lafricamobile',
        error: axiosError.message,
        details: {
          status: axiosError.response?.status,
          data: axiosError.response?.data,
        },
      };
    }
  }





  /**
   * Parse les erreurs L'Afrique Mobile
   */
  private parseLamError(response: string): string {
    if (response.includes('XML_PARSING_ERROR')) {
      return 'Erreur de format de requête';
    }
    if (response.includes('NOT_AUTHENTICATED')) {
      return 'Authentification échouée';
    }
    if (response.includes('NO_CREDIT')) {
      return 'Crédit insuffisant';
    }
    if (response.includes('BLACKLISTED')) {
      return 'Numéro sur liste noire';
    }
    if (response.includes('MESSAGE_TOO_LONG')) {
      return 'Message trop long (max 1600 caractères)';
    }
    return response;
  }

  /**
   * Envoie SMS via L'Afrique Mobile avec XML (méthode avancée)
   * Permet plus d'options comme le scheduling, callback URL, etc.
   */
  async sendViaLAfricaMobileXml(
    phone: string,
    message: string,
    options?: {
      sender?: string;
      retId?: string;
      retUrl?: string;
      startDate?: string;
      startTime?: string;
    },
  ): Promise<SmsResponse> {
    const settings = await this.loadSettings();
    const config = settings.providers.lafricamobile;

    const { accountId, password, apiUrl } = config.config;

    if (!accountId || !password) {
      return {
        success: false,
        provider: 'lafricamobile',
        error: 'L\'Afrique Mobile credentials not configured',
      };
    }

    const sender = options?.sender || this.getSenderForPhone(phone, config);
    const formattedPhone = this.formatPhoneForLam(phone);

    // Construire le XML
    let xml = `<?xml version="1.0" encoding="utf-8"?>
<push accountid="${accountId}" password="${password}"`;

    if (sender) xml += ` sender="${sender}"`;
    if (options?.retId) xml += ` ret_id="${options.retId}"`;
    if (options?.retUrl) xml += ` ret_url="${options.retUrl}"`;
    if (options?.startDate) xml += ` start_date="${options.startDate}"`;
    if (options?.startTime) xml += ` start_time="${options.startTime}"`;

    xml += `>
  <message>
    <text>${this.escapeXml(message)}</text>
    <to>${formattedPhone}</to>
  </message>
</push>`;

    try {
      const response = await axios.get(`${apiUrl}?xml=${encodeURIComponent(xml)}`, {
        timeout: 30000,
      });

      const responseData = response.data?.toString() || '';
      const pushId = parseInt(responseData);

      if (!isNaN(pushId) && pushId > 0) {
        await this.saveLog({
          phone,
          message,
          status: 'success',
          provider: 'lafricamobile',
          resourceId: pushId.toString(),
          senderId: sender,
          response: responseData,
        });

        return {
          success: true,
          provider: 'lafricamobile',
          messageId: pushId.toString(),
        };
      }

      return {
        success: false,
        provider: 'lafricamobile',
        error: this.parseLamError(responseData),
      };
    } catch (error) {
      return {
        success: false,
        provider: 'lafricamobile',
        error: (error as Error).message,
      };
    }
  }

  /**
   * Vérifie le crédit L'Afrique Mobile
   */
  async checkLamCredits(): Promise<{ success: boolean; credits?: any; error?: string }> {
    const settings = await this.loadSettings();
    const { accountId, password } = settings.providers.lafricamobile.config;

    if (!accountId || !password) {
      return { success: false, error: 'Credentials not configured' };
    }

    try {
      const url = `https://lamsms.lafricamobile.com/credits?accountid=${accountId}&password=${password}`;
      const response = await axios.get(url, { timeout: 10000 });

      // Parse XML response
      const xmlResponse = response.data;
      this.logger.log(`[LAM] Credits response: ${xmlResponse}`);

      return {
        success: true,
        credits: xmlResponse,
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  // ==========================================================================
  // AFRIKSMS PROVIDER
  // ==========================================================================

  /**
   * Envoie SMS via AfrikSMS
   */
  private async sendViaAfrikSms(
    config: SmsProviderConfig,
    phone: string,
    message: string,
  ): Promise<SmsResponse> {
    try {
      const { clientId, apiKey, baseUrl } = config.config;

      if (!clientId || !apiKey) {
        return {
          success: false,
          provider: 'afriksms',
          error: 'AfrikSMS credentials not configured',
        };
      }

      const sender = this.getSenderForPhone(phone, config);

      const url = `${baseUrl}?ClientId=${clientId}&ApiKey=${apiKey}&SenderId=${encodeURIComponent(sender)}&Message=${encodeURIComponent(message)}&MobileNumbers=${phone}`;

      this.logger.log(`[AfrikSMS] Sending SMS to ${phone} with sender: ${sender}`);

      const response = await axios.get(url, {
        timeout: 30000,
        headers: {
          'User-Agent': 'AfrikSurvey-V2/1.0',
        },
      });

      if (
        response.data &&
        response.data.code === 100 &&
        response.data.message === 'Success operation'
      ) {
        this.logger.log(`[AfrikSMS] SMS sent successfully: ${response.data.resourceId}`);

        await this.saveLog({
          phone,
          message,
          status: 'success',
          provider: 'afriksms',
          resourceId: response.data.resourceId || '-',
          senderId: sender,
          response: JSON.stringify(response.data),
        });

        return {
          success: true,
          provider: 'afriksms',
          code: response.data.code,
          message: response.data.message,
          messageId: response.data.resourceId,
        };
      } else {
        this.logger.error('[AfrikSMS] SMS failed:', response.data);

        await this.saveLog({
          phone,
          message,
          status: 'failed',
          provider: 'afriksms',
          senderId: sender,
          response: JSON.stringify(response.data),
        });

        return {
          success: false,
          provider: 'afriksms',
          error: response.data?.message || 'Unknown error',
        };
      }
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(`[AfrikSMS] Error: ${axiosError.message}`);

      await this.saveLog({
        phone,
        message,
        status: 'error',
        provider: 'afriksms',
        response: JSON.stringify({ error: axiosError.message }),
      });

      return {
        success: false,
        provider: 'afriksms',
        error: axiosError.message,
      };
    }
  }

  // ==========================================================================
  // OTP METHODS
  // ==========================================================================

  /**
   * Envoie un code OTP
   */
  async sendOtp(
    phone: string,
    code: string,
    type: 'verification' | 'reset_password' | 'login',
  ): Promise<SmsResponse> {
    let message: string;

    switch (type) {
      case 'verification':
        message = `Votre code de vérification AfrikSurvey est: ${code}. Valide pendant 10 minutes.`;
        break;
      case 'reset_password':
        message = `Code de réinitialisation AfrikSurvey: ${code}. Ne partagez ce code avec personne. Valide 15 min.`;
        break;
      case 'login':
        message = `Votre code de connexion AfrikSurvey: ${code}. Valide 5 minutes.`;
        break;
      default:
        message = `Votre code AfrikSurvey: ${code}`;
    }

    return this.sendSms(phone, message);
  }

  /**
   * Génère un code OTP à 6 chiffres
   */
  generateOtpCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  // ==========================================================================
  // UTILITY METHODS
  // ==========================================================================

  /**
   * Normalise un numéro de téléphone
   */
  private normalizePhone(phone: string): string {
    // Supprimer les espaces et caractères spéciaux
    let normalized = phone.replace(/[\s\-\.\(\)]/g, '');

    // S'assurer que le numéro commence par + ou un indicatif pays
    if (!normalized.startsWith('+') && !normalized.startsWith('00')) {
      // Essayer de deviner le pays (défaut: Sénégal)
      if (normalized.length === 9 && normalized.startsWith('7')) {
        normalized = '+221' + normalized;
      }
    }

    return normalized;
  }

  /**
   * Formate le numéro pour L'Afrique Mobile (00221XXXXXXXXX)
   */
  private formatPhoneForLam(phone: string): string {
    let formatted = phone.replace(/[\s\-\.\(\)]/g, '');

    // Enlever le + au début et ajouter 00
    if (formatted.startsWith('+')) {
      formatted = '00' + formatted.substring(1);
    }
    // Si ça ne commence pas par 00, l'ajouter
    else if (!formatted.startsWith('00')) {
      formatted = '00' + formatted;
    }

    return formatted;
  }

  /**
   * Obtient le sender approprié pour un numéro de téléphone
   */
  private getSenderForPhone(phone: string, config: SmsProviderConfig): string {
    const normalized = phone.replace(/[^0-9]/g, '');

    // Extraire l'indicatif pays
    let countryCode = '';
    if (normalized.startsWith('00')) {
      countryCode = normalized.substring(2, 5);
    } else if (normalized.length >= 11) {
      countryCode = normalized.substring(0, 3);
    }

    // Chercher dans le mapping
    const sender = config.senderMapping[countryCode];
    if (sender) {
      return sender;
    }

    // Fallback sur le sender par défaut
    return config.defaultSender;
  }

  /**
   * Escape XML special characters
   */
  private escapeXml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  // ==========================================================================
  // LOGGING & STATS
  // ==========================================================================

  /**
   * Sauvegarde un log SMS
   */
  private async saveLog(data: {
    phone: string;
    message: string;
    status: string;
    provider: string;
    resourceId?: string;
    senderId?: string;
    response?: string;
  }): Promise<void> {
    try {
      await this.prisma.smsLog.create({
        data: {
          phone: data.phone,
          message: data.message,
          status: data.status,
          provider: data.provider,
          resource_id: data.resourceId || '-',
          sender_id: data.senderId || '-',
          provider_response: data.response || '',
          sent_at: new Date(),
        },
      });
    } catch (error) {
      this.logger.error('Error saving SMS log:', error);
    }
  }

  /**
   * Vérifie les limites d'envoi
   */
  async canSendSms(
    phone: string,
    type: string = 'general',
  ): Promise<{ allowed: boolean; reason?: string }> {
    try {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const recentSmsCount = await this.prisma.smsLog.count({
        where: {
          phone,
          sent_at: { gte: oneHourAgo },
        },
      });

      if (recentSmsCount >= 5) {
        return {
          allowed: false,
          reason: "Limite d'envoi SMS dépassée. Réessayez dans 1 heure.",
        };
      }

      if (type === 'otp') {
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
        const recentOtpCount = await this.prisma.smsLog.count({
          where: {
            phone,
            message: { contains: 'code' },
            sent_at: { gte: fiveMinutesAgo },
          },
        });

        if (recentOtpCount >= 2) {
          return {
            allowed: false,
            reason: 'Trop de codes envoyés. Réessayez dans 5 minutes.',
          };
        }
      }

      return { allowed: true };
    } catch (error) {
      this.logger.error('Error checking rate limit:', error);
      return { allowed: true };
    }
  }

  /**
   * Obtient les statistiques SMS
   */
  async getSmsStats(days: number = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const [total, byStatus, byProvider] = await Promise.all([
      this.prisma.smsLog.count({
        where: { sent_at: { gte: startDate } },
      }),
      this.prisma.smsLog.groupBy({
        by: ['status'],
        where: { sent_at: { gte: startDate } },
        _count: { id: true },
      }),
      this.prisma.smsLog.groupBy({
        by: ['provider'],
        where: { sent_at: { gte: startDate } },
        _count: { id: true },
      }),
    ]);

    const statusMap = new Map(byStatus.map((s) => [s.status, s._count.id]));
    const providerMap = new Map(byProvider.map((p) => [p.provider, p._count.id]));

    const success = statusMap.get('success') || 0;
    const failed = (statusMap.get('failed') || 0) + (statusMap.get('error') || 0);

    return {
      period: { days, startDate, endDate: new Date() },
      total,
      success,
      failed,
      successRate: total > 0 ? ((success / total) * 100).toFixed(2) + '%' : '0%',
      byProvider: Object.fromEntries(providerMap),
      byStatus: Object.fromEntries(statusMap),
    };
  }

  /**
   * Obtient les paramètres actuels (pour l'admin)
   */
  async getCurrentSettings(): Promise<SmsSettings> {
    return this.loadSettings();
  }
}
