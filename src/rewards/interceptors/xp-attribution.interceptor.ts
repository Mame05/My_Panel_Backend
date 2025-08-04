// ===== 1. src/rewards/interceptors/xp-attribution.interceptor.ts =====
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { RewardsService } from '../services/rewards.service';


@Injectable()
export class XpAttributionInterceptor implements NestInterceptor {
  private readonly logger = new Logger(XpAttributionInterceptor.name);

  constructor(private readonly rewardsService: RewardsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    return next.handle().pipe(
      tap(async (response) => {
        // Attribution XP après réponse réussie
        try {
          const route = request.route?.path;
          const method = request.method;

          // 💬 XP pour commentaires
          if (route?.includes('/comments') && method === 'POST' && response?.id) {
            await this.rewardsService.awardSocialAction(
              user.id || user.sub,
              'comment',
              response.id,
              'comment'
            );
            this.logger.debug(`XP awarded for comment by user ${user.id || user.sub}`);
          }

          // 👍 XP pour likes
          if (route?.includes('/likes') && method === 'POST' && response?.id) {
            await this.rewardsService.awardSocialAction(
              user.id || user.sub,
              'like',
              response.target_id || response.id,
              response.target_type || 'unknown'
            );
            this.logger.debug(`XP awarded for like by user ${user.id || user.sub}`);
          }

        } catch (error) {
          // Ne pas faire échouer la requête principale pour un problème d'XP
          this.logger.error('Error awarding XP:', error);
        }
      })
    );
  }
}
