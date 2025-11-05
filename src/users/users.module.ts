// ===== src/users/users.module.ts =====
import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule, // Pour SecurityService et les guards
    CloudinaryModule,  // ✅ AJOUTER
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService] // Exporter pour utilisation dans d'autres modules
})
export class UsersModule {}
