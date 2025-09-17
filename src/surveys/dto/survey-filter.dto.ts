// ========================================================================================
// src/surveys/dto/survey-filter.dto.ts - VERSION COMPLÈTE
// ========================================================================================

import { IsOptional, IsNumber, IsString, IsEnum, IsInt, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { SurveyStatus } from '../enums/survey.enums';  // ✅ Import centralisé

// ✅ AJOUT DES ENUMS POUR LE TRI
export enum SurveySort {
  CREATED_AT = 'created_at',
  UPDATED_AT = 'updated_at',
  TITLE = 'title',
  COMPLETION_RATE = 'completion_rate',
  CURRENT_PARTICIPANTS = 'current_participants'
}

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc'
}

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

  // ✅ AJOUT DES PROPRIÉTÉS DE TRI
  @ApiPropertyOptional({
    description: 'Champ de tri',
    enum: SurveySort,
    example: SurveySort.CREATED_AT,
    default: SurveySort.CREATED_AT
  })
  @IsOptional()
  @IsEnum(SurveySort)
  sort?: SurveySort = SurveySort.CREATED_AT;

  @ApiPropertyOptional({
    description: 'Ordre de tri',
    enum: SortOrder,
    example: SortOrder.DESC,
    default: SortOrder.DESC
  })
  @IsOptional()
  @IsEnum(SortOrder)
  order?: SortOrder = SortOrder.DESC;

  // ✅ AJOUT DES PROPRIÉTÉS DE DATE (optionnel)
  @ApiPropertyOptional({
    description: 'Date de début (YYYY-MM-DD)',
    example: '2024-01-01'
  })
  @IsOptional()
  @IsString()
  date_from?: string;

  @ApiPropertyOptional({
    description: 'Date de fin (YYYY-MM-DD)',
    example: '2024-12-31'
  })
  @IsOptional()
  @IsString()
  date_to?: string;
}