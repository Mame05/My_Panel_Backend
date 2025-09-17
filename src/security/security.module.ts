// ================================================================
// SECURITY MODULE - BACKEND
// ================================================================
// Fichier: src/security/security.module.ts

import { Module } from '@nestjs/common';
import { SecurityController } from './security.controller';
import { PrismaService } from '../../prisma/prisma.service';


@Module({
  controllers: [SecurityController],
  providers: [PrismaService],
  exports: []
})
export class SecurityModule {}