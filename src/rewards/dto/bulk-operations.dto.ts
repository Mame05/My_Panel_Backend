// ===== src/rewards/dto/bulk-operations.dto.ts =====
export class BulkAwardDto {
  @ApiProperty({ description: 'Liste des IDs utilisateurs', example: [123, 456, 789] })
  @IsArray()
  @IsNumber({}, { each: true })
  userIds: number[];

  @ApiProperty({ description: 'Montant XP à attribuer', example: 100, required: false })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  xpAmount?: number;

  @ApiProperty({ description: 'Montant points à attribuer', example: 250, required: false })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  pointsAmount?: number;

  @ApiProperty({ description: 'Raison de l\'attribution en masse', example: 'Événement spécial' })
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(255)
  reason: string;
}
