// ===== src/rewards/dto/xp-transaction.dto.ts =====
export class XpTransactionDto {
  @ApiProperty({ description: 'ID de la transaction XP', example: 'xp_123456' })
  @IsString()
  id: string;

  @ApiProperty({ description: 'ID utilisateur', example: 123 })
  @IsNumber()
  userId: number;

  @ApiProperty({ description: 'Montant XP', example: 100 })
  @IsNumber()
  amount: number;

  @ApiProperty({ description: 'XP actuel après transaction', example: 450 })
  @IsNumber()
  currentXp: number;

  @ApiProperty({ description: 'Niveau actuel', example: 5 })
  @IsNumber()
  currentLevel: number;

  @ApiProperty({ description: 'Utilisateur a gagné un niveau', example: false })
  @IsBoolean()
  leveledUp: boolean;

  @ApiProperty({ description: 'Source XP', example: 'SURVEY_COMPLETION' })
  @IsString()
  source: string;

  @ApiProperty({ description: 'Description du gain XP', example: 'Sondage terminé - 100 XP' })
  @IsString()
  description: string;

  @ApiProperty({ description: 'Métadonnées additionnelles', required: false })
  @IsOptional()
  @IsObject()
  metadata?: any;

  @ApiProperty({ description: 'Date de création', type: Date })
  @IsDate()
  @Type(() => Date)
  createdAt: Date;
}
