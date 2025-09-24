// src/payments/dto/approve-payment.dto.ts
import { IsOptional } from 'class-validator';

export class ApprovePaymentDto {
  @IsOptional()
  notes?: string;
}