// ===== src/social/social.module.ts =====
import { Module } from '@nestjs/common';
import { RewardsModule } from '../rewards/rewards.module'; // ✅ Intégration XP

// Controllers
import { SocialController } from './controllers/social.controller';
import { CommentsController } from './controllers/comments.controller';
import { LikesController } from './controllers/likes.controller';

// Services
import { CommentsService } from './services/comments.service';
import { LikesService } from './services/likes.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { SocialAnalyticsService } from './services/social-analytics.service';
import { SocialFeedService } from './services/social-feed.service';


@Module({
  imports: [
    PrismaModule,
    RewardsModule, // ✅ Attribution XP automatique
  ],
  controllers: [
    SocialController,
    CommentsController,
    LikesController,
  ],
  providers: [
    CommentsService,
    LikesService,
    SocialAnalyticsService,
    SocialFeedService,
  ],
  exports: [
    CommentsService,
    LikesService,
    SocialAnalyticsService,
    SocialFeedService,
  ],
})
export class SocialModule {}
