// ===== src/rewards/dto/reward-result.dto.ts =====
import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsBoolean, IsArray, IsOptional } from 'class-validator';

export class RewardResultDto {
  @ApiProperty({ description: 'XP attribué', example: 100 })
  @IsNumber()
  xpAwarded: number;

  @ApiProperty({ description: 'Points attribués', example: 250 })
  @IsNumber()
  pointsAwarded: number;

  @ApiProperty({ description: 'Valeur en FCFA (1:1 avec points)', example: 250 })
  @IsNumber()
  fcfaAwarded: number;

  @ApiProperty({ description: 'Utilisateur a gagné un niveau', example: true })
  @IsBoolean()
  leveledUp: boolean;

  @ApiProperty({ description: 'Nouveau niveau si leveledUp', example: 5, required: false })
  @IsOptional()
  @IsNumber()
  newLevel?: number;

  @ApiProperty({ description: 'Badges débloqués', isArray: true })
  @IsArray()
  badgesUnlocked: any[];

  @ApiProperty({ description: 'Bonus appliqué (multiplicateur ou streak)', example: true })
  @IsBoolean()
  bonusApplied: boolean;

  @ApiProperty({ description: 'Multiplicateur XP appliqué', example: 1.5 })
  @IsNumber()
  multiplier: number;
}
