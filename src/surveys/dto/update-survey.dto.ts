// ========================================================================================
// src/surveys/dto/update-survey.dto.ts - CORRIGÉ
// ========================================================================================

import { PartialType } from '@nestjs/swagger';
import { CreateSurveyDto } from './create-survey.dto';
import { IsOptional, IsEnum, IsInt } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

// Enum pour les statuts de sondage
export enum SurveyStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  PAUSED = 'paused',
  COMPLETED = 'completed',
  ARCHIVED = 'archived'
}

export class UpdateSurveyDto extends PartialType(CreateSurveyDto) {
  @ApiPropertyOptional({
    description: 'Statut du sondage',
    enum: SurveyStatus,
    example: SurveyStatus.ACTIVE
  })
  @IsOptional()
  @IsEnum(SurveyStatus)
  status?: SurveyStatus;

  @ApiPropertyOptional({
    description: 'Date de publication',
    example: '2024-01-15T10:00:00Z'
  })
  @IsOptional()
  @Type(() => Date)
  published_at?: Date;

  @ApiPropertyOptional({
    description: 'ID de la catégorie du sondage',
    example: 1
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  category_id?: number; // ✅ Redéfinir explicitement pour clarté
}
