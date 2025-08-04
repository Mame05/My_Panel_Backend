// ===== 7. src/rewards/services/reward-calculator.service.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from './config.service';
import { XP_CONFIG_KEYS } from '../enums/reward.enums';

@Injectable()
export class RewardCalculatorService {
  private readonly logger = new Logger(RewardCalculatorService.name);

  constructor(private readonly configService: ConfigService) {}

  /**
   * 🧮 Calcul des récompenses pour completion sondage
   */
  async calculateSurveyRewards(
    userId: number,
    surveyId: number,
    completionQuality = 1.0, // 0.5 à 1.0
    userLevel = 1
  ): Promise<{
    xpAwarded: number;
    bonusMultiplier: number;
    finalXp: number;
  }> {
    try {
      // 1. XP de base depuis configuration
      const baseXp = await this.configService.getXpValue(XP_CONFIG_KEYS.SURVEY_PARTICIPATION);

      // 2. Multiplicateur selon qualité
      const qualityMultiplier = Math.max(0.5, completionQuality);

      // 3. Bonus niveau (1% par niveau au-dessus de 1)
      const levelBonus = 1 + ((userLevel - 1) * 0.01);

      // 4. Calcul final
      const bonusMultiplier = qualityMultiplier * levelBonus;
      const finalXp = Math.round(baseXp * bonusMultiplier);

      this.logger.debug(`Survey reward calculation: base=${baseXp}, quality=${qualityMultiplier}, level=${levelBonus}, final=${finalXp}`);

      return {
        xpAwarded: baseXp,
        bonusMultiplier,
        finalXp
      };
    } catch (error) {
      this.logger.error('Error calculating survey rewards:', error);
      return {
        xpAwarded: 10, // Fallback
        bonusMultiplier: 1,
        finalXp: 10
      };
    }
  }

  /**
   * 🎯 Calcul bonus streak connexion
   */
  async calculateLoginStreakBonus(currentStreak: number): Promise<{
    baseXp: number;
    streakBonus: number;
    totalXp: number;
  }> {
    try {
      const baseXp = await this.configService.getXpValue(XP_CONFIG_KEYS.DAILY_LOGIN);

      // Bonus streak : +1 XP tous les 7 jours de suite (max +10)
      const streakBonus = Math.min(Math.floor(currentStreak / 7), 10);
      const totalXp = baseXp + streakBonus;

      return { baseXp, streakBonus, totalXp };
    } catch (error) {
      this.logger.error('Error calculating login streak bonus:', error);
      return { baseXp: 2, streakBonus: 0, totalXp: 2 };
    }
  }

  /**
   * 🏆 Calcul récompenses parrainage
   */
  async calculateReferralRewards(referrerLevel: number): Promise<{
    referrerXp: number;
    referredXp: number;
  }> {
    try {
      const baseReferralXp = await this.configService.getXpValue(XP_CONFIG_KEYS.REFERRAL);

      // Bonus parrain selon niveau (max 50% bonus)
      const referrerBonus = 1 + Math.min(referrerLevel * 0.02, 0.5);
      const referrerXp = Math.round(baseReferralXp * referrerBonus);

      // Nouveau utilisateur reçoit 50% de l'XP de base
      const referredXp = Math.round(baseReferralXp * 0.5);

      return { referrerXp, referredXp };
    } catch (error) {
      this.logger.error('Error calculating referral rewards:', error);
      return { referrerXp: 30, referredXp: 15 };
    }
  }
}
