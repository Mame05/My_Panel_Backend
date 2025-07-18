import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
  }

  async enableShutdownHooks(app: any) {
    this.$on('beforeExit', async () => {
      await app.close();
    });
  }

  // Méthodes utilitaires pour la migration
  async getTableCount(tableName: string): Promise<number> {
    const result = await this.$queryRaw`
      SELECT COUNT(*) as count FROM ${tableName}
    `;
    return Number(result[0].count);
  }

  async truncateTable(tableName: string): Promise<void> {
    await this.$executeRaw`TRUNCATE TABLE ${tableName} RESTART IDENTITY CASCADE`;
  }
}
