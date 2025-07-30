// ========================================================================================
// src/surveys/dto/update-survey.dto.ts - CORRIGÉ
// ========================================================================================

import { PartialType } from '@nestjs/swagger';
import { CreateSurveyDto } from './create-survey.dto';
import { IsOptional, IsEnum } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { SurveyStatus } from '../enums/survey.enums';  // ✅ Import centralisé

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
  published_at?: Date;
}
