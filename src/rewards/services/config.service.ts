// ===== 4. src/rewards/services/config.service.ts =====
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { XP_CONFIG_KEYS } from '../enums/reward.enums';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class ConfigService {
  private readonly logger = new Logger(ConfigService.name);
  private configCache = new Map<string, number>();
  private cacheExpiry = new Map<string, number>();
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 📋 Récupération valeur XP avec cache
   */
  async getXpValue(key: string): Promise<number> {
    const cached = this.getCachedValue(key);
    if (cached !== null) {
      this.logger.debug(`Cache hit for ${key}: ${cached}`);
      return cached;
    }

    try {
      const setting = await this.prisma.appSetting.findUnique({
        where: { key }
      });

      const value = setting ? parseInt(setting.value, 10) || 0 : this.getDefaultXpValue(key);
      this.setCachedValue(key, value);

      this.logger.debug(`Retrieved ${key}: ${value}`);
      return value;
    } catch (error) {
      this.logger.error(`Error getting XP value for ${key}:`, error);
      return this.getDefaultXpValue(key);
    }
  }

  /**
   * 📋 Récupération de toute la configuration XP
   */
  async getAllXpConfig(): Promise<Record<string, number>> {
    try {
      const settings = await this.prisma.appSetting.findMany({
        where: {
          key: { startsWith: 'XP_' }
        }
      });

      const config: Record<string, number> = {};

      // Traiter les settings trouvés
      settings.forEach(setting => {
        const value = parseInt(setting.value, 10) || 0;
        config[setting.key] = value;
        this.setCachedValue(setting.key, value);
      });

      // Ajouter les valeurs par défaut pour les clés manquantes
      Object.values(XP_CONFIG_KEYS).forEach(key => {
        if (!(key in config)) {
          const defaultValue = this.getDefaultXpValue(key);
          config[key] = defaultValue;
          this.setCachedValue(key, defaultValue);
        }
      });

      this.logger.debug(`Loaded XP config:`, config);
      return config;
    } catch (error) {
      this.logger.error('Error getting all XP config:', error);
      return this.getDefaultXpConfig();
    }
  }

  /**
   * 🔄 Invalider le cache (utile pour les updates admin)
   */
  invalidateCache(key?: string): void {
    if (key) {
      this.configCache.delete(key);
      this.cacheExpiry.delete(key);
      this.logger.debug(`Cache invalidated for ${key}`);
    } else {
      this.configCache.clear();
      this.cacheExpiry.clear();
      this.logger.debug('All cache invalidated');
    }
  }

  /**
   * 🔧 Valeurs par défaut XP
   */
  private getDefaultXpValue(key: string): number {
    const defaults: Record<string, number> = {
      [XP_CONFIG_KEYS.SURVEY_PARTICIPATION]: 10,
      [XP_CONFIG_KEYS.DAILY_LOGIN]: 2,
      [XP_CONFIG_KEYS.COMMENT]: 2,
      [XP_CONFIG_KEYS.LIKE]: 1,
      [XP_CONFIG_KEYS.REFERRAL]: 30,
    };

    return defaults[key] || 0;
  }

  private getDefaultXpConfig(): Record<string, number> {
    return {
      [XP_CONFIG_KEYS.SURVEY_PARTICIPATION]: 10,
      [XP_CONFIG_KEYS.DAILY_LOGIN]: 2,
      [XP_CONFIG_KEYS.COMMENT]: 2,
      [XP_CONFIG_KEYS.LIKE]: 1,
      [XP_CONFIG_KEYS.REFERRAL]: 30,
    };
  }

  private getCachedValue(key: string): number | null {
    const expiry = this.cacheExpiry.get(key);
    if (expiry && Date.now() < expiry) {
      return this.configCache.get(key) ?? null;
    }
    return null;
  }

  private setCachedValue(key: string, value: number): void {
    this.configCache.set(key, value);
    this.cacheExpiry.set(key, Date.now() + this.CACHE_TTL);
  }



  /**
   * 🔄 NOUVEAU - Mise à jour de la configuration XP
   */
  async updateXpConfig(config: Record<string, number>): Promise<{
    updated: number;
    errors: string[];
  }> {
    const updated: string[] = [];
    const errors: string[] = [];

    try {
      // Valider que toutes les clés commencent par XP_
      for (const [key, value] of Object.entries(config)) {
        if (!key.startsWith('XP_')) {
          errors.push(`Clé invalide: ${key} (doit commencer par XP_)`);
          continue;
        }

        // Valider que la valeur est positive
        if (typeof value !== 'number' || value < 0) {
          errors.push(`Valeur invalide pour ${key}: ${value} (doit être >= 0)`);
          continue;
        }

        try {
          // Upsert dans la base de données
          await this.prisma.appSetting.upsert({
            where: { key },
            update: {
              value: String(value),
              updated_at: new Date()
            },
            create: {
              key,
              value: String(value),
              type: 'number',
              description: `XP pour ${key.replace('XP_', '').toLowerCase()}`,
              is_public: false
            }
          });

          // Invalider le cache pour cette clé
          this.invalidateCache(key);
          updated.push(key);

          this.logger.log(`Updated ${key}: ${value}`);
        } catch (error) {
          this.logger.error(`Error updating ${key}:`, error);
          errors.push(`Erreur lors de la mise à jour de ${key}: ${error.message}`);
        }
      }

      return {
        updated: updated.length,
        errors
      };
    } catch (error) {
      this.logger.error('Error updating XP config:', error);
      throw new BadRequestException('Erreur lors de la mise à jour de la configuration');
    }
  }

  /**
   * 🔄 NOUVEAU - Réinitialisation aux valeurs par défaut
   */
  /**
   * 🔄 NOUVEAU - Réinitialisation aux valeurs par défaut
   */
  async resetXpConfig(): Promise<{
    reset: number;
    errors: string[];
  }> {
    const defaultConfig = this.getDefaultXpConfig();
    const result = await this.updateXpConfig(defaultConfig);

    // Transformer 'updated' en 'reset' pour correspondre au type de retour
    return {
      reset: result.updated,
      errors: result.errors
    };
  }



}
