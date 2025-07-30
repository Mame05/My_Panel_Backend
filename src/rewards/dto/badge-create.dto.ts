// ===== src/rewards/dto/badge-create.dto.ts =====
export class CreateBadgeDto {
  @ApiProperty({ description: 'Nom du badge', example: 'Super Contributeur' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  name: string;

  @ApiProperty({ description: 'Description du badge', example: 'Badge pour les contributeurs exceptionnels' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(500)
  description: string;

  @ApiProperty({ description: 'URL de l\'icône', required: false })
  @IsOptional()
  @IsString()
  icon?: string;

  @ApiProperty({ description: 'Couleur du badge (hex)', example: '#FFD700', required: false })
  @IsOptional()
  @IsString()
  color?: string;

  @ApiProperty({ description: 'XP requis pour débloquer', example: 1000, minimum: 0 })
  @IsNumber()
  @IsPositive()
  xpRequired: number;

  @ApiProperty({
    description: 'Conditions de déblocage',
    example: { surveys_completed: 10, level_required: 5 }
  })
  @IsObject()
  conditions: any;

  @ApiProperty({ description: 'Rareté du badge', enum: ['common', 'rare', 'epic', 'legendary'] })
  @IsEnum(['common', 'rare', 'epic', 'legendary'])
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
}

export class UpdateBadgeDto {
  @ApiProperty({ description: 'Nom du badge', required: false })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name?: string;

  @ApiProperty({ description: 'Description du badge', required: false })
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  description?: string;

  @ApiProperty({ description: 'URL de l\'icône', required: false })
  @IsOptional()
  @IsString()
  icon?: string;

  @ApiProperty({ description: 'Couleur du badge', required: false })
  @IsOptional()
  @IsString()
  color?: string;

  @ApiProperty({ description: 'XP requis', required: false })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  xpRequired?: number;

  @ApiProperty({ description: 'Conditions de déblocage', required: false })
  @IsOptional()
  @IsObject()
  conditions?: any;

  @ApiProperty({ description: 'Rareté du badge', required: false })
  @IsOptional()
  @IsEnum(['common', 'rare', 'epic', 'legendary'])
  rarity?: 'common' | 'rare' | 'epic' | 'legendary';

  @ApiProperty({ description: 'Badge actif', required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
