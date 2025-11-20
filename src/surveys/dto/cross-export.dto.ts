// ================================================================
// CROSS EXPORT DTO - VERSION CORRIGÉE SANS ERREURS
// ================================================================
// Fichier: src/surveys/dto/cross-export.dto.ts

import {
  IsNumber,
  IsArray,
  IsOptional,
  IsString,
  IsBoolean,
  IsEnum,
  ValidateNested,
  Min,
  Max,
  ArrayMinSize
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ════════════════════════════════════════════════════════════
// ENUMS (toujours en premier)
// ════════════════════════════════════════════════════════════

export enum AggregationType {
  COUNT = 'count',
  PERCENT = 'percent',
  AVERAGE = 'average',
  SUM = 'sum',
  MEDIAN = 'median'
}

export enum ExportFormat {
  EXCEL = 'excel',
  CSV = 'csv',
  JSON = 'json',
  POWERBI = 'powerbi'
}

export enum TemporalGrouping {
  DAY = 'day',
  WEEK = 'week',
  MONTH = 'month',
  QUARTER = 'quarter',
  YEAR = 'year'
}

export enum LocationLevel {
  COUNTRY = 'country',
  REGION = 'region',
  CITY = 'city'
}

// ════════════════════════════════════════════════════════════
// DTOs SIMPLES (sans dépendances)
// ════════════════════════════════════════════════════════════

export class AgeGroupDto {
  @ApiPropertyOptional({
    type: [String],
    example: ['18-25', '26-35', '36-45', '46-55', '55+']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  groups?: string[];
}

export class LocationDto {
  @ApiProperty({
    enum: LocationLevel,
    example: 'country'
  })
  @IsEnum(LocationLevel)
  level: LocationLevel;

  @ApiPropertyOptional({
    type: [Number],
    example: [1, 2, 3]
  })
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  ids?: number[];
}

export class LevelRangeDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  min?: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @IsNumber()
  @Max(100)
  max?: number;
}

// ════════════════════════════════════════════════════════════
// DTOs DE SEGMENTATION
// ════════════════════════════════════════════════════════════

export class DemographicSegmentDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  by_gender?: boolean;

  @ApiPropertyOptional({ type: AgeGroupDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AgeGroupDto)
  by_age?: AgeGroupDto;

  @ApiPropertyOptional({ type: LocationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LocationDto)
  by_location?: LocationDto;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  by_profession?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  by_education?: boolean;
}

export class BehavioralSegmentDto {
  @ApiPropertyOptional({ type: LevelRangeDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LevelRangeDto)
  by_level?: LevelRangeDto;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  by_quality?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  by_completion_time?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  by_participation_count?: boolean;
}

export class TemporalSegmentDto {
  @ApiProperty({
    enum: TemporalGrouping,
    example: 'month'
  })
  @IsEnum(TemporalGrouping)
  group_by: TemporalGrouping;

  @ApiPropertyOptional({ example: '2024-01-01' })
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiPropertyOptional({ example: '2024-12-31' })
  @IsOptional()
  @IsString()
  end_date?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  compare_periods?: boolean;
}

export class SegmentsDto {
  @ApiPropertyOptional({ type: DemographicSegmentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DemographicSegmentDto)
  demographic?: DemographicSegmentDto;

  @ApiPropertyOptional({ type: BehavioralSegmentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => BehavioralSegmentDto)
  behavioral?: BehavioralSegmentDto;

  @ApiPropertyOptional({ type: TemporalSegmentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TemporalSegmentDto)
  temporal?: TemporalSegmentDto;
}

// ════════════════════════════════════════════════════════════
// DTOs DE CONFIGURATION
// ════════════════════════════════════════════════════════════

export class QuestionSelectionDto {
  @ApiProperty({ example: 'q1_satisfaction' })
  @IsString()
  key: string;

  @ApiPropertyOptional({ example: 'Satisfaction globale' })
  @IsOptional()
  @IsString()
  label?: string;

  @ApiProperty({
    enum: AggregationType,
    example: 'percent'
  })
  @IsEnum(AggregationType)
  aggregate: AggregationType;
}

export class AnalysisOptionsDto {
  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  include_correlations?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  include_trends?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  include_pivot_tables?: boolean;

  @ApiPropertyOptional({ example: 0.95, minimum: 0.90, maximum: 0.99 })
  @IsOptional()
  @IsNumber()
  @Min(0.90)
  @Max(0.99)
  confidence_level?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  include_statistical_tests?: boolean;
}

export class OutputOptionsDto {
  @ApiProperty({
    enum: ExportFormat,
    example: 'excel'
  })
  @IsEnum(ExportFormat)
  format: ExportFormat;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  include_raw_data?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  include_visualizations?: boolean;

  @ApiPropertyOptional({ example: 'fr', enum: ['fr', 'en'] })
  @IsOptional()
  @IsString()
  language?: 'fr' | 'en';

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  split_by_survey?: boolean;
}

// ════════════════════════════════════════════════════════════
// DTO PRINCIPAL
// ════════════════════════════════════════════════════════════

export class CrossExportDto {
  @ApiProperty({
    type: [Number],
    example: [1, 2, 3],
    minItems: 2
  })
  @IsArray()
  @ArrayMinSize(2)
  @IsNumber({}, { each: true })
  survey_ids: number[];

  @ApiPropertyOptional({ type: [QuestionSelectionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionSelectionDto)
  questions?: QuestionSelectionDto[];

  @ApiPropertyOptional({ type: SegmentsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SegmentsDto)
  segments?: SegmentsDto;

  @ApiPropertyOptional({ type: AnalysisOptionsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AnalysisOptionsDto)
  analysis?: AnalysisOptionsDto;

  @ApiProperty({ type: OutputOptionsDto })
  @ValidateNested()
  @Type(() => OutputOptionsDto)
  output: OutputOptionsDto;
}

// ════════════════════════════════════════════════════════════
// DTOs DE RÉPONSE
// ════════════════════════════════════════════════════════════

export class CommonQuestionDto {
  @ApiProperty({ example: 'q1_satisfaction' })
  key: string;

  @ApiProperty({ example: 'Satisfaction globale' })
  title: string;

  @ApiProperty({ example: 'rating' })
  type: string;

  @ApiProperty({ type: [Number], example: [1, 2, 3] })
  surveys_present: number[];

  @ApiProperty({ example: 150 })
  response_count: number;

  @ApiPropertyOptional()
  common_values?: any[];
}

export class CrossExportAnalysisDto {
  @ApiProperty({ type: [Number] })
  survey_ids: number[];

  @ApiProperty()
  surveys: {
    id: number;
    title: string;
    response_count: number;
    date_range: {
      start: string;
      end: string;
    };
  }[];

  @ApiProperty({ type: [CommonQuestionDto] })
  common_questions: CommonQuestionDto[];

  @ApiProperty({ example: 450 })
  total_responses: number;

  @ApiProperty()
  available_segments: {
    countries: { id: number; name: string; count: number }[];
    regions: { id: number; name: string; count: number }[];
    genders: { value: string; count: number }[];
    age_ranges: { range: string; count: number }[];
    professions: { id: number; name: string; count: number }[];
  };

  @ApiProperty({ type: [String] })
  recommended_analyses: string[];
}

export class CrossExportPreviewDto {
  @ApiProperty({ example: 50 })
  sample_size: number;

  @ApiProperty()
  data_preview: any[];

  @ApiPropertyOptional()
  pivot_preview?: any;

  @ApiPropertyOptional()
  correlation_preview?: any;

  @ApiPropertyOptional()
  charts_preview?: any[];
}

export class CrossExportResultDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiPropertyOptional({ example: 'Export généré avec succès' })
  message?: string;

  @ApiPropertyOptional({ example: '/uploads/cross_export_20241119.xlsx' })
  download_url?: string;

  @ApiPropertyOptional({ example: '/uploads/cross_export_20241119.xlsx' })
  file_url?: string;

  @ApiPropertyOptional({ example: 'cross_export_20241119.xlsx' })
  file_name?: string;

  @ApiPropertyOptional({ example: 2048576 })
  file_size?: number;

  @ApiPropertyOptional()
  data?: any;

  @ApiProperty()
  metadata: {
    generated_at: string;
    surveys_count: number;
    responses_count: number;
    questions_analyzed: number;
    segments_applied: string[];
  };
}
