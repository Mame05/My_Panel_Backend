// ========================================================================================
// src/surveys/dto/create-survey-response.dto.ts - INCHANGÉ
// ========================================================================================

import { IsObject, IsOptional, IsNumber, IsEnum, IsInt, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export enum ResponseStatus {
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  ABANDONED = 'abandoned'
}

export class CreateSurveyResponseDto {
  @ApiProperty({
    description: 'Données de réponse au format SurveyJS',
    example: {
      satisfaction: 4,
      comments: "Très satisfait du service",
      recommendation: "Oui"
    }
  })
  @IsObject()
  response_data: any;

  @ApiPropertyOptional({
    description: 'Pourcentage de completion (0-1)',
    example: 0.85,
    minimum: 0,
    maximum: 1
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  completion_rate?: number;

  @ApiPropertyOptional({
    description: 'Statut de la réponse',
    enum: ResponseStatus,
    example: ResponseStatus.IN_PROGRESS
  })
  @IsOptional()
  @IsEnum(ResponseStatus)
  status?: ResponseStatus = ResponseStatus.IN_PROGRESS;

  @ApiPropertyOptional({
    description: 'Temps passé en secondes',
    example: 420
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  time_spent?: number;

  @ApiPropertyOptional({
    description: 'Données de session additionnelles',
    example: {
      browser_info: {},
      device_type: "desktop"
    }
  })
  @IsOptional()
  @IsObject()
  session_data?: any;
}