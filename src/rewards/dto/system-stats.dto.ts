// ===== src/rewards/dto/system-stats.dto.ts =====
export class SystemStatsDto {
  @ApiProperty({
    description: 'Statistiques utilisateurs',
    properties: {
      total: { type: 'number', example: 6102 },
      avgLevel: { type: 'number', example: 3 },
      avgXp: { type: 'number', example: 250 }
    }
  })
  users: {
    total: number;
    avgLevel: number;
    avgXp: number;
  };

  @ApiProperty({
    description: 'Statistiques XP',
    properties: {
      totalXpAwarded: { type: 'number', example: 1500000 },
      avgXpPerUser: { type: 'number', example: 246 },
      distributionBySource: { type: 'array', example: [] }
    }
  })
  xp: {
    totalXpAwarded: number;
    avgXpPerUser: number;
    distributionBySource: any[];
  };

  @ApiProperty({
    description: 'Statistiques points/FCFA',
    properties: {
      totalPointsAwarded: { type: 'number', example: 15000000 },
      avgPointsPerUser: { type: 'number', example: 2460 },
      pendingWithdrawalFCFA: { type: 'number', example: 125000 }
    }
  })
  points: {
    totalPointsAwarded: number;
    avgPointsPerUser: number;
    pendingWithdrawalFCFA: number;
  };

  @ApiProperty({
    description: 'Statistiques badges',
    properties: {
      totalBadges: { type: 'number', example: 6 },
      totalUnlocks: { type: 'number', example: 2450 },
      avgBadgesPerUser: { type: 'number', example: 2.1 }
    }
  })
  badges: {
    totalBadges: number;
    totalUnlocks: number;
    avgBadgesPerUser: number;
  };

  @ApiProperty({
    description: 'Métriques économiques',
    properties: {
      totalFCFAInCirculation: { type: 'number', example: 15000000 },
      avgFCFAPerUser: { type: 'number', example: 2460 },
      conversionRate: { type: 'string', example: '1 Point = 1 FCFA' }
    }
  })
  economy: {
    totalFCFAInCirculation: number;
    avgFCFAPerUser: number;
    conversionRate: string;
  };
}
