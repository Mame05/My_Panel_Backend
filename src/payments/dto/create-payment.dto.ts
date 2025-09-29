// src/payments/dto/create-payment.dto.ts
import { IsNumber, IsOptional, Min, Max } from 'class-validator';
import { Transform } from 'class-transformer';

export class CreatePaymentDto {
  @IsNumber()
  @Min(500)
  @Max(500000)
  @Transform(({ value }) => Math.round(value * 100)) // Convertir en centimes
  amount: number;

  @IsNumber()
  payment_method_id: number;

  @IsOptional()
  notes?: string;
}





