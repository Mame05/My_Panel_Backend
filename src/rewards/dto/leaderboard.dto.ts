// ===== src/rewards/dto/leaderboard.dto.ts =====
export class LeaderboardEntryDto {
  @ApiProperty({ description: 'Position dans le classement', example: 1 })
  @IsNumber()
  rank: number;

  @ApiProperty({ description: 'ID utilisateur', example: 123 })
  @IsNumber()
  userId: number;

  @ApiProperty({ description: 'Nom utilisateur', example: 'John Doe' })
  @IsString()
  userName: string;

  @ApiProperty({ description: 'Niveau utilisateur', example: 5 })
  @IsNumber()
  level: number;

  @ApiProperty({ description: 'XP total (pour leaderboard XP)', example: 4500, required: false })
  @IsOptional()
  @IsNumber()
  xp?: number;

  @ApiProperty({ description: 'Points totaux (pour leaderboard Points)', example: 12500, required: false })
  @IsOptional()
  @IsNumber()
  totalPoints?: number;

  @ApiProperty({ description: 'Valeur en FCFA', example: 8500, required: false })
  @IsOptional()
  @IsNumber()
  valueInFCFA?: number;

  @ApiProperty({ description: 'Nombre de badges', example: 12, required: false })
  @IsOptional()
  @IsNumber()
  totalBadges?: number;

  @ApiProperty({ description: 'Score de rareté badges', example: 245, required: false })
  @IsOptional()
  @IsNumber()
  rarityScore?: number;
}
