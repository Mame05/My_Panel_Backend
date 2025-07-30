// ===== src/rewards/dto/point-transaction.dto.ts =====
import { IsString, IsEnum, IsObject, IsOptional, IsDate } from 'class-validator';
import { Type } from 'class-transformer';

export class PointTransactionDto {
  @ApiProperty({ description: 'ID de la transaction', example: 'txn_123456' })
  @IsString()
  id: string;

  @ApiProperty({ description: 'ID utilisateur', example: 123 })
  @IsNumber()
  userId: number;

  @ApiProperty({ description: 'Montant en FCFA', example: 250 })
  @IsNumber()
  amount: number;

  @ApiProperty({ description: 'Solde après transaction', example: 3750 })
  @IsNumber()
  balance: number;

  @ApiProperty({ description: 'Type de transaction', enum: ['CREDIT', 'DEBIT'] })
  @IsEnum(['CREDIT', 'DEBIT'])
  type: string;

  @ApiProperty({ description: 'Source de la transaction', example: 'SURVEY_COMPLETION' })
  @IsString()
  source: string;

  @ApiProperty({ description: 'Description de la transaction', example: 'Sondage terminé - 250 FCFA' })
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
