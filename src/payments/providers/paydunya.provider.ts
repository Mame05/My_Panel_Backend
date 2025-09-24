// src/payments/providers/paydunya.provider.ts
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';

export interface PayDunyaConfig {
  masterKey: string;
  privateKey: string;
  token: string;
  baseUrl: string;
  callbackUrl: string;
}

@Injectable()
export class PayDunyaProvider {
  private readonly logger = new Logger(PayDunyaProvider.name);
  private readonly client: AxiosInstance;
  private readonly config: PayDunyaConfig;

  // Mapping des providers
  private readonly providerMapping = {
    'Orange Money Sénégal': 'orange-money-senegal',
    'Free Money': 'free-money-senegal',
    'E-Money': 'expresso-senegal',
    'Wave Sénégal': 'wave-senegal',
    'MTN Bénin': 'mtn-benin',
    'Moov Bénin': 'moov-benin',
    'MTN Côte d\'Ivoire': 'mtn-ci',
    'Orange Money Côte d\'Ivoire': 'orange-money-ci',
    'Moov Côte d\'Ivoire': 'moov-ci',
    'Wave Côte d\'Ivoire': 'wave-ci',
    'TMONEY': 't-money-togo',
    'Moov Togo': 'moov-togo',
    'Orange Money Mali': 'orange-money-mali',
    'Orange Money Burkina': 'orange-money-burkina',
    'Moov Money Burkina': 'moov-burkina-faso',
  };

  constructor(private configService: ConfigService) {
    this.config = {
      masterKey: this.configService.get<string>('PAYDUNYA_MASTER_KEY') || '',
      privateKey: this.configService.get<string>('PAYDUNYA_PRIVATE_KEY') || '',
      token: this.configService.get<string>('PAYDUNYA_TOKEN') || '',
      baseUrl: this.configService.get<string>('PAYDUNYA_BASE_URL', 'https://app.paydunya.com/api/v2'),
      callbackUrl: this.configService.get<string>('PAYDUNYA_CALLBACK_URL') || '',
    };

    this.client = axios.create({
      baseURL: this.config.baseUrl,
      headers: {
        'Content-Type': 'application/json',
        'PAYDUNYA-MASTER-KEY': this.config.masterKey,
        'PAYDUNYA-PRIVATE-KEY': this.config.privateKey,
        'PAYDUNYA-TOKEN': this.config.token,
      },
      timeout: 30000,
    });

    // Log interceptor
    this.client.interceptors.response.use(
      response => {
        this.logger.debug(`PayDunya response: ${JSON.stringify(response.data)}`);
        return response;
      },
      error => {
        this.logger.error(`PayDunya error: ${error.message}`, error.response?.data);
        throw error;
      }
    );
  }

  async createDisbursement(data: {
    accountAlias: string;
    amount: number;
    withdrawMode: string;
    reference?: string;
  }) {
    try {
      const response = await this.client.post('/disburse/get-invoice', {
        account_alias: data.accountAlias,
        amount: data.amount,
        withdraw_mode: data.withdrawMode,
        callback_url: `${this.config.callbackUrl}?ref=${data.reference}`,
      });

      if (response.data.response_code !== '00') {
        throw new Error(response.data.response_text);
      }

      return response.data;
    } catch (error) {
      this.logger.error('Create disbursement failed:', error);
      throw error;
    }
  }

  async submitDisbursement(disburseInvoice: string) {
    try {
      const response = await this.client.post('/disburse/submit-invoice', {
        disburse_invoice: disburseInvoice,
      });

      return response.data;
    } catch (error) {
      this.logger.error('Submit disbursement failed:', error);
      throw error;
    }
  }

  async checkStatus(disburseInvoice: string) {
    try {
      const response = await this.client.post('/disburse/check-status', {
        disburse_invoice: disburseInvoice,
      });

      return response.data;
    } catch (error) {
      this.logger.error('Check status failed:', error);
      throw error;
    }
  }

  mapWithdrawMode(providerName: string): string | null {
    return this.providerMapping[providerName] || null;
  }

  extractPhoneNumber(phone: string, countryCode?: string): string {
    if (!phone) return '';

    // Si countryCode est fourni et que le phone commence par ce code
    if (countryCode && phone.startsWith(countryCode)) {
      return phone.substring(countryCode.length);
    }

    // Retirer le + si présent
    if (phone.startsWith('+')) {
      phone = phone.substring(1);
    }

    // Pour le Sénégal (221)
    if (phone.startsWith('221')) {
      return phone.substring(3);
    }

    return phone;
  }



}