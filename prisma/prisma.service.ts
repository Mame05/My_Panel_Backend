// ===== src/prisma/prisma.service.ts =====
// Version simplifiée qui fonctionne sans erreurs TypeScript

import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  // Méthode simplifiée pour compter avec Prisma
  async getUserCount(): Promise<number> {
    return await this.user.count();
  }

  async getSurveyCount(): Promise<number> {
    return await this.survey.count();
  }

  async getCountryCount(): Promise<number> {
    return await this.country.count();
  }

  // Méthode pour nettoyer les données de test si nécessaire
  async cleanupTestData(): Promise<void> {
    // Supprimer les utilisateurs de test
    await this.user.deleteMany({
      where: {
        email: {
          contains: 'test'
        }
      }
    });

    // Supprimer les sessions expirées
    await this.userSession.deleteMany({
      where: {
        OR: [
          { logout_at: { not: null } },
          { is_active: false }
        ]
      }
    });
  }
}
