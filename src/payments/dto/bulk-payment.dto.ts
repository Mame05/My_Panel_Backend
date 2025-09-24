// src/payments/dto/bulk-payment.dto.ts
import { IsNumber, IsOptional } from 'class-validator';

export class BulkPaymentDto {
  @IsNumber({}, { each: true })
  ids: number[];

  action: 'approve' | 'reject';

  @IsOptional()
  reason?: string;
}