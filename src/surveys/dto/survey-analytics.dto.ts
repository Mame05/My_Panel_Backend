// ========================================================================================
// src/surveys/dto/survey-analytics.dto.ts - NOUVEAU
// ========================================================================================

import { IsOptional, IsEnum, IsInt, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export enum AnalyticsPeriod {
  TODAY = 'today',
  WEEK = 'week',
  MONTH = 'month',
  QUARTER = 'quarter',
  YEAR = 'year',
  ALL_TIME = 'all_time'
}

export class SurveyAnalyticsDto {
  @ApiPropertyOptional({
    description: 'Période d\'analyse',
    enum: AnalyticsPeriod,
    example: AnalyticsPeriod.MONTH
  })
  @IsOptional()
  @IsEnum(AnalyticsPeriod)
  period?: AnalyticsPeriod = AnalyticsPeriod.MONTH;

  @ApiPropertyOptional({
    description: 'Inclure les données démographiques',
    example: true
  })
  @IsOptional()
  include_demographics?: boolean = true;

  @ApiPropertyOptional({
    description: 'Inclure les métriques de qualité',
    example: true
  })
  @IsOptional()
  include_quality?: boolean = true;

  @ApiPropertyOptional({
    description: 'Inclure les données temporelles',
    example: true
  })
  @IsOptional()
  include_temporal?: boolean = true;
}