// ===== src/rewards/dto/admin-award.dto.ts =====
import { IsPositive, IsNotEmpty, MinLength, MaxLength } from 'class-validator';

export class AdminAwardXpDto {
  @ApiProperty({ description: 'Montant XP à attribuer', example: 100, minimum: 1, maximum: 10000 })
  @IsNumber()
  @IsPositive()
  amount: number;

  @ApiProperty({ description: 'Raison de l\'attribution', example: 'Participation exceptionnelle' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(255)
  reason: string;
}

export class AdminAwardPointsDto {
  @ApiProperty({ description: 'Montant FCFA à attribuer', example: 250, minimum: 1, maximum: 100000 })
  @IsNumber()
  @IsPositive()
  amount: number;

  @ApiProperty({ description: 'Raison de l\'attribution', example: 'Compensation technique' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(255)
  reason: string;
}

export class AdminAdjustXpDto {
  @ApiProperty({
    description: 'Ajustement XP (peut être négatif)',
    example: -50,
    minimum: -50000,
    maximum: 50000
  })
  @IsNumber()
  adjustment: number;

  @ApiProperty({ description: 'Raison de l\'ajustement', example: 'Correction erreur système' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(255)
  reason: string;
}
