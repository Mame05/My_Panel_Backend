// src/payments/dto/filter-payment.dto.ts
import { IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';

export class FilterPaymentDto {
  @IsOptional()
  status?: string[];

  @IsOptional()
  dateFrom?: Date;

  @IsOptional()
  dateTo?: Date;

  @IsOptional()
  search?: string;

  @IsOptional()
  userId?: number;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  limit?: number = 20;
}