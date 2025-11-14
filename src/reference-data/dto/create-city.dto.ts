// src/reference-data/dto/create-city.dto.ts
import { IsString, IsOptional, IsBoolean, IsInt, IsNumber, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCityDto {
  @ApiProperty({ example: 'DKR', maxLength: 20 })
  @IsString()
  @MaxLength(20)
  code: string;

  @ApiProperty({ example: 'Dakar', maxLength: 100 })
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 1, description: 'Region ID' })
  @IsInt()
  @Min(1)
  region_id: number;

  @ApiPropertyOptional({ example: 1146053 })
  @IsOptional()
  @IsInt()
  @Min(0)
  population?: number;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @IsBoolean()
  is_major?: boolean;

  @ApiPropertyOptional({ example: 14.6937 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ example: -17.4441 })
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional({ example: '10000' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postal_code?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sort_order?: number;
}
