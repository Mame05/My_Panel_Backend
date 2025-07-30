// ===== src/users/users.module.ts =====
import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule // Pour SecurityService et les guards
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService] // Exporter pour utilisation dans d'autres modules
})
export class UsersModule {}
