// ===== src/rewards/dto/validation.dto.ts =====
export class ValidateRewardAmountDto {
  @ApiProperty({ description: 'Montant à valider', example: 250 })
  @IsNumber()
  @IsPositive()
  amount: number;

  @ApiProperty({ description: 'Type de récompense', enum: ['xp', 'points'] })
  @IsEnum(['xp', 'points'])
  type: 'xp' | 'points';

  @ApiProperty({ description: 'Source de la récompense', example: 'SURVEY_COMPLETION' })
  @IsString()
  @IsNotEmpty()
  source: string;
}
