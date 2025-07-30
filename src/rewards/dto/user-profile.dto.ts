// ===== src/rewards/dto/user-profile.dto.ts =====
export class UserProfileDto {
  @ApiProperty({
    description: 'Informations utilisateur',
    properties: {
      id: { type: 'number', example: 123 },
      name: { type: 'string', example: 'John Doe' },
      level: { type: 'number', example: 5 },
      xp: { type: 'number', example: 450 },
      nextLevelXp: { type: 'number', example: 500 },
      progressPercent: { type: 'number', example: 90 }
    }
  })
  user: {
    id: number;
    name: string;
    level: number;
    xp: number;
    nextLevelXp: number;
    progressPercent: number;
  };

  @ApiProperty({
    description: 'Informations points/FCFA',
    properties: {
      total: { type: 'number', example: 5000 },
      available: { type: 'number', example: 3500 },
      spent: { type: 'number', example: 1500 },
      valueInFCFA: { type: 'number', example: 3500 }
    }
  })
  points: {
    total: number;
    available: number;
    spent: number;
    valueInFCFA: number;
  };

  @ApiProperty({
    description: 'Informations badges',
    properties: {
      total: { type: 'number', example: 12 },
      byRarity: { type: 'object', example: { common: 8, rare: 3, epic: 1 } },
      recent: { type: 'array', example: [] },
      progress: { type: 'array', example: [] }
    }
  })
  badges: {
    total: number;
    byRarity: any;
    recent: any[];
    progress: any[];
  };

  @ApiProperty({
    description: 'Statistiques utilisateur',
    properties: {
      surveysCompleted: { type: 'number', example: 25 },
      totalEarnings: { type: 'number', example: 5000 },
      joinDate: { type: 'string', format: 'date-time' },
      lastActivity: { type: 'string', format: 'date-time' }
    }
  })
  stats: {
    surveysCompleted: number;
    totalEarnings: number;
    joinDate: Date;
    lastActivity: Date;
  };
}
