// ===== src/rewards/dto/badge-progress.dto.ts =====
export class BadgeProgressDto {
  @ApiProperty({ description: 'ID du badge', example: 1 })
  @IsNumber()
  badgeId: number;

  @ApiProperty({ description: 'Nom du badge', example: 'Explorateur' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Description du badge', example: 'Tu explores, tu découvres, tu fais partie du mouvement' })
  @IsString()
  description: string;

  @ApiProperty({ description: 'Rareté du badge', enum: ['common', 'rare', 'epic', 'legendary'] })
  @IsEnum(['common', 'rare', 'epic', 'legendary'])
  rarity: string;

  @ApiProperty({ description: 'XP requis pour débloquer', example: 500 })
  @IsNumber()
  xpRequired: number;

  @ApiProperty({ description: 'Badge débloqué', example: false })
  @IsBoolean()
  isUnlocked: boolean;

  @ApiProperty({ description: 'Progression en pourcentage (0-100)', example: 75 })
  @IsNumber()
  progress: number;

  @ApiProperty({ description: 'Valeur actuelle pour débloquer', example: 375 })
  @IsNumber()
  currentValue: number;

  @ApiProperty({ description: 'Valeur cible pour débloquer', example: 500 })
  @IsNumber()
  targetValue: number;

  @ApiProperty({ description: 'Date de déblocage si débloqué', type: Date, required: false })
  @IsOptional()
  @IsDate()
  @Type(() => Date)
  earnedAt?: Date;
}
