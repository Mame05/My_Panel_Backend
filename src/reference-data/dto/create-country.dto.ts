// src/reference-data/dto/create-country.dto.ts
import { IsString, IsOptional, IsBoolean, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCountryDto {
  @ApiProperty({ example: 'SN', maxLength: 20 })
  @IsString()
  @MaxLength(20)
  code: string;

  @ApiProperty({ example: 'Sénégal', maxLength: 50 })
  @IsString()
  @MaxLength(50)
  name: string;

  @ApiPropertyOptional({ example: 'SN', maxLength: 15 })
  @IsOptional()
  @IsString()
  @MaxLength(15)
  short_name?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
