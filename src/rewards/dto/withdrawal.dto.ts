// ===== src/rewards/dto/withdrawal.dto.ts =====
export class ReserveWithdrawalDto {
  @ApiProperty({ description: 'Montant en FCFA à retirer', example: 1500, minimum: 100, maximum: 100000 })
  @IsNumber()
  @IsPositive()
  amount: number;

  @ApiProperty({ description: 'ID de la méthode de paiement', example: 1 })
  @IsNumber()
  @IsPositive()
  paymentMethodId: number;
}

export class WithdrawalReservationDto {
  @ApiProperty({ description: 'ID de réservation', example: 'res_123456789' })
  @IsString()
  id: string;

  @ApiProperty({ description: 'ID utilisateur', example: 123 })
  @IsNumber()
  userId: number;

  @ApiProperty({ description: 'Montant réservé en FCFA', example: 1500 })
  @IsNumber()
  amount: number;

  @ApiProperty({ description: 'Statut de la réservation', enum: ['pending', 'confirmed', 'cancelled'] })
  @IsEnum(['pending', 'confirmed', 'cancelled'])
  status: string;

  @ApiProperty({ description: 'Date de création', type: Date })
  @IsDate()
  @Type(() => Date)
  createdAt: Date;

  @ApiProperty({ description: 'Date de confirmation', type: Date, required: false })
  @IsOptional()
  @IsDate()
  @Type(() => Date)
  confirmedAt?: Date;

  @ApiProperty({ description: 'Date d\'annulation', type: Date, required: false })
  @IsOptional()
  @IsDate()
  @Type(() => Date)
  cancelledAt?: Date;

  @ApiProperty({ description: 'Raison annulation', required: false })
  @IsOptional()
  @IsString()
  reason?: string;
}
