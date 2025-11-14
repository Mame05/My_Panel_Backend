// src/reference-data/dto/create-education-level.dto.ts
import { IsString, IsOptional, IsBoolean, IsInt, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateEducationLevelDto {
  @ApiProperty({ example: 'bachelor_degree', maxLength: 100 })
  @IsString()
  @MaxLength(100)
  key: string;

  @ApiProperty({ example: 'Licence / Bachelor', maxLength: 100 })
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 5, description: 'Order level (higher = more education)' })
  @IsInt()
  @Min(0)
  level: number;

  @ApiPropertyOptional({ example: 'school' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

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
