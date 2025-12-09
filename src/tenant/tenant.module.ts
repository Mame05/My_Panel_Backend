// src/tenant/tenant.module.ts
import { Module, MiddlewareConsumer, NestModule, Global } from '@nestjs/common';
import { TenantService } from './tenant.service';
import { TenantController } from './tenant.controller';
import { TenantMiddleware } from './middleware/tenant.middleware';
import { PrismaModule } from '../../prisma/prisma.module';
import { TenantAdminService } from './tenant-admin.service';
import { TenantAdminController } from './tenant-admin.controller';

@Global() // Rend le module accessible partout sans import explicite
@Module({
  imports: [PrismaModule],
  controllers: [TenantController, TenantAdminController],
  providers: [TenantService, TenantAdminService],
  exports: [TenantService], // Permet d'utiliser TenantService dans d'autres modules
})
export class TenantModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Appliquer le middleware sur toutes les routes
    consumer.apply(TenantMiddleware).forRoutes('*');
  }
}
