// ===== src/users/dto/users-statistics.dto.ts =====
import { ApiProperty } from '@nestjs/swagger';

export class UsersStatisticsDto {
  @ApiProperty({
    description: 'Vue d\'ensemble des statistiques',
    example: {
      total_users: 6125,
      active_users: 5890,
      banned_users: 15,
      inactive_users: 220,
      new_users_last_30_days: 342,
      activity_rate: 96
    }
  })
  overview: {
    total_users: number;
    active_users: number;
    banned_users: number;
    inactive_users: number;
    new_users_last_30_days: number;
    activity_rate: number;
  };

  @ApiProperty({
    description: 'Distribution par pays',
    example: [
      { country_id: 1, count: 4500 },
      { country_id: 2, count: 1200 }
    ]
  })
  countries: Array<{
    country_id: number;
    count: number;
  }>;

  @ApiProperty({
    description: 'Distribution par statut',
    example: [
      { status: 'active', count: 5890, percentage: 96 },
      { status: 'inactive', count: 220, percentage: 4 }
    ]
  })
  status_distribution: Array<{
    status: string;
    count: number;
    percentage: number;
  }>;

  @ApiProperty({
    description: 'Distribution par rôle',
    example: [
      { role_id: 4, count: 6000 },
      { role_id: 2, count: 100 }
    ]
  })
  role_distribution: Array<{
    role_id: number;
    count: number;
  }>;
}
