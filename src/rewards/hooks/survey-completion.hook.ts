// ===== 3. src/rewards/hooks/survey-completion.hook.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { RewardsService } from '../services/rewards.service';


@Injectable()
export class SurveyCompletionHook {
  private readonly logger = new Logger(SurveyCompletionHook.name);

  constructor(private readonly rewardsService: RewardsService) {}

  /**
   * 🎯 Hook appelé après completion d'un sondage
   * À intégrer dans votre SurveysService
   */
  async onSurveyCompleted(
    userId: number,
    surveyId: number,
    completionData?: {
      quality?: number; // 0.5 à 1.0 basé sur la qualité des réponses
      duration?: number; // Durée en secondes
      metadata?: any;
    }
  ): Promise<{
    xpAwarded: number;
    leveledUp: boolean;
    badgesUnlocked: any[];
  }> {
    try {
      // Calculer la qualité de completion (par défaut 1.0)
      const completionQuality = this.calculateCompletionQuality(completionData);

      // Attribution XP + vérification badges
      const result = await this.rewardsService.awardSurveyCompletion(
        userId,
        surveyId,
        completionQuality
      );

      this.logger.log(
        `Survey completion hook: User ${userId} completed survey ${surveyId}, ` +
        `earned ${result.finalXp} XP${result.leveledUp ? ' and LEVELED UP!' : ''}`
      );

      return {
        xpAwarded: result.finalXp,
        leveledUp: result.leveledUp,
        badgesUnlocked: result.badgesUnlocked
      };
    } catch (error) {
      this.logger.error(`Error in survey completion hook:`, error);
      return {
        xpAwarded: 0,
        leveledUp: false,
        badgesUnlocked: []
      };
    }
  }

  /**
   * 📊 Calcul qualité de completion
   */
  private calculateCompletionQuality(data?: {
    quality?: number;
    duration?: number;
    metadata?: any;
  }): number {
    if (!data) return 1.0;

    let quality = data.quality || 1.0;

    // Ajustements basés sur la durée (optionnel)
    if (data.duration) {
      // Si trop rapide (< 30 secondes), réduire la qualité
      if (data.duration < 30) {
        quality *= 0.7;
      }
      // Si très rapide (< 10 secondes), réduire davantage
      if (data.duration < 10) {
        quality *= 0.5;
      }
    }

    // Autres ajustements possibles basés sur metadata
    // ...

    return Math.max(0.5, Math.min(1.0, quality));
  }
}
