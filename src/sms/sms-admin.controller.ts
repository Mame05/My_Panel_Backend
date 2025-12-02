// ===== src/sms/sms-admin.controller.ts =====
import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Query,
  UseGuards,
  HttpException,
  HttpStatus,
  Param,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { PrismaService } from '../../prisma/prisma.service';
import { SmsService } from './sms.service';
import { UpdateSmsSettingsDto, TestSmsDto, UpdateSendersDto } from './dto/sms.dto';

// ============================================================================
// CONTROLLER
// ============================================================================

@ApiTags('Admin - SMS')
@ApiBearerAuth()
@Controller('admin/sms')
@UseGuards(JwtAuthGuard)
export class SmsAdminController {
  constructor(
    private prisma: PrismaService,
    private smsService: SmsService,
  ) {}

  // ==========================================================================
  // SETTINGS
  // ==========================================================================

  @Get('settings')
  @ApiOperation({ summary: 'Obtenir les paramètres SMS actuels' })
  async getSettings() {
    try {
      const settings = await this.smsService.getCurrentSettings();

      // Masquer les mots de passe et clés API
      const sanitized = {
        ...settings,
        providers: {
          lafricamobile: {
            ...settings.providers.lafricamobile,
            config: {
              ...settings.providers.lafricamobile.config,
              password: settings.providers.lafricamobile.config.password ? '********' : '',
            },
          },
          afriksms: {
            ...settings.providers.afriksms,
            config: {
              ...settings.providers.afriksms.config,
              apiKey: settings.providers.afriksms.config.apiKey ? '********' : '',
            },
          },
        },
      };

      return {
        success: true,
        data: sanitized,
      };
    } catch (error) {
      console.error('Error getting SMS settings:', error);
      return {
        success: false,
        error: 'Erreur lors de la récupération des paramètres',
      };
    }
  }

  @Put('settings')
  @ApiOperation({ summary: 'Mettre à jour les paramètres SMS' })
  async updateSettings(@Body() dto: UpdateSmsSettingsDto) {
    try {
      console.log('Received DTO:', dto); // Debug log

      const settingsToUpdate: { key: string; value: string; description: string }[] = [];

      // Provider actif
      if (dto.activeProvider !== undefined) {
        settingsToUpdate.push({
          key: 'sms_active_provider',
          value: dto.activeProvider,
          description: 'Provider SMS actif (lafricamobile ou afriksms)',
        });
      }

      // Fallback
      if (dto.fallbackEnabled !== undefined) {
        settingsToUpdate.push({
          key: 'sms_fallback_enabled',
          value: dto.fallbackEnabled.toString(),
          description: "Active le fallback vers un autre provider en cas d'échec",
        });
      }

      if (dto.fallbackProvider !== undefined) {
        settingsToUpdate.push({
          key: 'sms_fallback_provider',
          value: dto.fallbackProvider,
          description: 'Provider de fallback',
        });
      }

      // L'Afrique Mobile settings
      if (dto.lamActive !== undefined) {
        settingsToUpdate.push({
          key: 'sms_lam_active',
          value: dto.lamActive.toString(),
          description: "L'Afrique Mobile actif",
        });
      }

      if (dto.lamAccountId !== undefined) {
        settingsToUpdate.push({
          key: 'sms_lam_account_id',
          value: dto.lamAccountId,
          description: "L'Afrique Mobile Account ID",
        });
      }

      if (dto.lamPassword !== undefined) {
        settingsToUpdate.push({
          key: 'sms_lam_password',
          value: dto.lamPassword,
          description: "L'Afrique Mobile Password",
        });
      }

      if (dto.lamApiUrl !== undefined) {
        settingsToUpdate.push({
          key: 'sms_lam_api_url',
          value: dto.lamApiUrl,
          description: "L'Afrique Mobile API URL",
        });
      }

      if (dto.lamDefaultSender !== undefined) {
        settingsToUpdate.push({
          key: 'sms_lam_default_sender',
          value: dto.lamDefaultSender,
          description: "L'Afrique Mobile Sender par défaut",
        });
      }

      if (dto.lamSenderMapping !== undefined) {
        settingsToUpdate.push({
          key: 'sms_lam_sender_mapping',
          value: JSON.stringify(dto.lamSenderMapping),
          description: "L'Afrique Mobile mapping des senders par pays",
        });
      }

      // AfrikSMS settings
      if (dto.afriksmsActive !== undefined) {
        settingsToUpdate.push({
          key: 'sms_afriksms_active',
          value: dto.afriksmsActive.toString(),
          description: 'AfrikSMS actif',
        });
      }

      if (dto.afriksmsClientId !== undefined) {
        settingsToUpdate.push({
          key: 'sms_afriksms_client_id',
          value: dto.afriksmsClientId,
          description: 'AfrikSMS Client ID',
        });
      }

      if (dto.afriksmsApiKey !== undefined) {
        settingsToUpdate.push({
          key: 'sms_afriksms_api_key',
          value: dto.afriksmsApiKey,
          description: 'AfrikSMS API Key',
        });
      }

      if (dto.afriksmsBaseUrl !== undefined) {
        settingsToUpdate.push({
          key: 'sms_afriksms_base_url',
          value: dto.afriksmsBaseUrl,
          description: 'AfrikSMS Base URL',
        });
      }

      if (dto.afriksmsDefaultSender !== undefined) {
        settingsToUpdate.push({
          key: 'sms_afriksms_default_sender',
          value: dto.afriksmsDefaultSender,
          description: 'AfrikSMS Sender par défaut',
        });
      }

      if (dto.afriksmsSenderMapping !== undefined) {
        settingsToUpdate.push({
          key: 'sms_afriksms_sender_mapping',
          value: JSON.stringify(dto.afriksmsSenderMapping),
          description: 'AfrikSMS mapping des senders par pays',
        });
      }

      console.log('Settings to update:', settingsToUpdate); // Debug log

      // Upsert all settings
      for (const setting of settingsToUpdate) {
        await this.prisma.appSetting.upsert({
          where: { key: setting.key },
          update: {
            value: setting.value,
            updated_at: new Date(),
          },
          create: {
            key: setting.key,
            value: setting.value,
            type: 'string',
            description: setting.description,
            is_public: false,
          },
        });
      }

      // Invalider le cache
      this.smsService.invalidateCache();

      return {
        success: true,
        message: 'Paramètres SMS mis à jour avec succès',
        updatedKeys: settingsToUpdate.map((s) => s.key),
      };
    } catch (error) {
      console.error('Error updating SMS settings:', error);
      throw new HttpException(
        {
          success: false,
          error: 'Erreur lors de la mise à jour des paramètres',
          details: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ==========================================================================
  // TEST & DIAGNOSTICS
  // ==========================================================================

  @Post('test')
  @ApiOperation({ summary: 'Envoyer un SMS de test' })
  async sendTestSms(@Body() dto: TestSmsDto) {
    try {
      const message = dto.message || 'Ceci est un SMS de test depuis AfrikSurvey Admin.';

      let result;

      if (dto.provider === 'lafricamobile') {
        const settings = await this.smsService.getCurrentSettings();
        result = await (this.smsService as any).sendViaLAfricaMobile(
          settings.providers.lafricamobile,
          dto.phone,
          message,
        );
      } else if (dto.provider === 'afriksms') {
        const settings = await this.smsService.getCurrentSettings();
        result = await (this.smsService as any).sendViaAfrikSms(
          settings.providers.afriksms,
          dto.phone,
          message,
        );
      } else {
        // Utiliser le provider actif avec fallback
        result = await this.smsService.sendSms(dto.phone, message);
      }

      return {
        success: result.success,
        data: result,
      };
    } catch (error) {
      console.error('Error sending test SMS:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  @Get('check-credits')
  @ApiOperation({ summary: "Vérifier les crédits L'Afrique Mobile" })
  async checkCredits() {
    try {
      const result = await this.smsService.checkLamCredits();
      return {
        success: result.success,
        data: result,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  @Get('stats')
  @ApiOperation({ summary: 'Obtenir les statistiques SMS' })
  @ApiQuery({ name: 'days', required: false, type: Number })
  async getStats(@Query('days') days?: string) {
    try {
      const numDays = days ? parseInt(days) : 30;
      const stats = await this.smsService.getSmsStats(numDays);

      return {
        success: true,
        data: stats,
      };
    } catch (error) {
      console.error('Error getting SMS stats:', error);
      return {
        success: true,
        data: {
          period: { days: 30, startDate: new Date(), endDate: new Date() },
          total: 0,
          success: 0,
          failed: 0,
          successRate: '0%',
          byProvider: {},
          byStatus: {},
        },
      };
    }
  }

  @Get('logs')
  @ApiOperation({ summary: 'Obtenir les logs SMS' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'provider', required: false, type: String })
  @ApiQuery({ name: 'phone', required: false, type: String })
  async getLogs(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('provider') provider?: string,
    @Query('phone') phone?: string,
  ) {
    try {
      const pageNum = page ? parseInt(page) : 1;
      const limitNum = limit ? Math.min(parseInt(limit), 100) : 20;
      const skip = (pageNum - 1) * limitNum;

      const where: any = {};

      if (status) {
        where.status = status;
      }

      if (provider) {
        where.provider = provider;
      }

      if (phone) {
        where.phone = { contains: phone };
      }

      const [logs, total] = await Promise.all([
        this.prisma.smsLog.findMany({
          where,
          orderBy: { sent_at: 'desc' },
          skip,
          take: limitNum,
        }),
        this.prisma.smsLog.count({ where }),
      ]);

      return {
        success: true,
        data: logs,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      };
    } catch (error) {
      console.error('Error getting SMS logs:', error);
      return {
        success: true,
        data: [],
        pagination: {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        },
      };
    }
  }

  // ==========================================================================
  // SENDER MANAGEMENT
  // ==========================================================================

  @Get('senders')
  @ApiOperation({ summary: 'Obtenir la liste des senders configurés' })
  async getSenders() {
    try {
      const settings = await this.smsService.getCurrentSettings();

      return {
        success: true,
        data: {
          lafricamobile: {
            default: settings.providers.lafricamobile.defaultSender,
            mapping: settings.providers.lafricamobile.senderMapping,
          },
          afriksms: {
            default: settings.providers.afriksms.defaultSender,
            mapping: settings.providers.afriksms.senderMapping,
          },
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  @Put('senders/:provider')
  @ApiOperation({ summary: 'Mettre à jour les senders pour un provider' })
  async updateSenders(
    @Param('provider') provider: string,
    @Body() body: UpdateSendersDto,
  ) {
    try {
      if (provider !== 'lafricamobile' && provider !== 'afriksms') {
        throw new HttpException('Provider invalide', HttpStatus.BAD_REQUEST);
      }

      const prefix = provider === 'lafricamobile' ? 'sms_lam' : 'sms_afriksms';

      if (body.defaultSender) {
        await this.prisma.appSetting.upsert({
          where: { key: `${prefix}_default_sender` },
          update: { value: body.defaultSender },
          create: {
            key: `${prefix}_default_sender`,
            value: body.defaultSender,
            type: 'string',
            description: `${provider} default sender`,
          },
        });
      }

      if (body.mapping) {
        await this.prisma.appSetting.upsert({
          where: { key: `${prefix}_sender_mapping` },
          update: { value: JSON.stringify(body.mapping) },
          create: {
            key: `${prefix}_sender_mapping`,
            value: JSON.stringify(body.mapping),
            type: 'json',
            description: `${provider} sender mapping by country`,
          },
        });
      }

      this.smsService.invalidateCache();

      return {
        success: true,
        message: 'Senders mis à jour',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
