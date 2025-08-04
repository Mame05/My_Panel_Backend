// ===== 4. src/rewards/hooks/referral.hook.ts =====
import { Injectable, Logger } from '@nestjs/common';
import { RewardsService } from '../services/rewards.service';


@Injectable()
export class ReferralHook {
  private readonly logger = new Logger(ReferralHook.name);

  constructor(private readonly rewardsService: RewardsService) {}

  /**
   * 👥 Hook appelé lors d'un parrainage réussi
   * À intégrer dans votre AuthService
   */
  async onReferralSuccess(
    referrerId: number,
    referredId: number,
    metadata?: any
  ): Promise<{
    referrerRewards: { xpAwarded: number; leveledUp: boolean };
    referredRewards: { xpAwarded: number; leveledUp: boolean };
  }> {
    try {
      const result = await this.rewardsService.awardReferral(referrerId, referredId);

      this.logger.log(
        `Referral hook: User ${referrerId} referred user ${referredId}. ` +
        `Referrer earned ${result.referrerRewards.xpAwarded} XP, ` +
        `Referred earned ${result.referredRewards.xpAwarded} XP`
      );

      return result;
    } catch (error) {
      this.logger.error(`Error in referral hook:`, error);
      return {
        referrerRewards: { xpAwarded: 0, leveledUp: false },
        referredRewards: { xpAwarded: 0, leveledUp: false }
      };
    }
  }
}
