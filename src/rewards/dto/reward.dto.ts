// ===== 3. src/rewards/dto/reward.dto.ts =====
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsString, IsOptional, Min, Max, IsEnum } from 'class-validator';
import { XpActionType, XpSourceType } from '../enums/reward.enums';

export class AwardXpDto {
  @ApiProperty({ description: 'ID de l\'utilisateur' })
  @IsNumber()
  @Min(1)
  userId: number;

  @ApiProperty({ description: 'Montant XP à attribuer' })
  @IsNumber()
  @Min(1)
  @Max(10000)
  amount: number;

  @ApiProperty({ description: 'Type d\'action', enum: XpActionType })
  @IsEnum(XpActionType)
  actionType: XpActionType;

  @ApiProperty({ description: 'Type de source', enum: XpSourceType })
  @IsEnum(XpSourceType)
  sourceType: XpSourceType;

  @ApiProperty({ description: 'ID de la source (optionnel)', required: false })
  @IsOptional()
  @IsNumber()
  sourceId?: number;

  @ApiProperty({ description: 'Description (optionnelle)', required: false })
  @IsOptional()
  @IsString()
  description?: string;
}

export class UserProfileResponseDto {
  @ApiProperty()
  user: {
    id: number;
    name: string;
    level: number;
    xp: number;
  };

  @ApiProperty()
  xp: {
    current: number;
    currentLevelProgress: number;
    nextLevelRequirement: number;
    percentage: number;
  };

  @ApiProperty()
  points: {
    total: number;
    available: number;
    valueInFCFA: number;
  };

  @ApiProperty()
  badges: {
    earned: number;
    total: number;
    list: BadgeDto[];
  };

  @ApiProperty()
  stats: {
    surveysCompleted: number;
    daysSinceJoined: number;
    loginStreak: number;
  };
}

export class BadgeDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  description: string;

  @ApiProperty()
  icon: string;

  @ApiProperty()
  rarity: string;

  @ApiProperty()
  xpRequired: number;

  @ApiProperty()
  earnedAt?: Date;

  @ApiProperty()
  progress?: number;
}

export class LeaderboardDto {
  @ApiProperty()
  rank: number;

  @ApiProperty()
  user: {
    id: number;
    name: string;
    level: number;
  };

  @ApiProperty()
  xp: number;

  @ApiProperty()
  badgeCount: number;
}
