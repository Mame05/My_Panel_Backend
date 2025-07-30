// ========================================================================================
// src/surveys/dto/survey-filter.dto.ts - CORRIGÉ
// ========================================================================================

import { IsOptional, IsNumber, IsString, IsEnum, IsInt, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { SurveyStatus } from '../enums/survey.enums';  // ✅ Import centralisé

export class SurveyFilterDto {
  @ApiPropertyOptional({
    description: 'Numéro de page',
    example: 1,
    default: 1
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Nombre d\'éléments par page',
    example: 10,
    default: 10
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Filtrer par statut',
    enum: SurveyStatus,
    example: SurveyStatus.ACTIVE
  })
  @IsOptional()
  @IsEnum(SurveyStatus)
  status?: SurveyStatus;

  @ApiPropertyOptional({
    description: 'Filtrer par catégorie',
    example: 'Marketing'
  })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par créateur (ID utilisateur)',
    example: 123
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  created_by?: number;

  @ApiPropertyOptional({
    description: 'Recherche dans titre et description',
    example: 'satisfaction'
  })
  @IsOptional()
  @IsString()
  search?: string;
}
