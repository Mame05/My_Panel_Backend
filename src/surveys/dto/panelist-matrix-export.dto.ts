// src/surveys/dto/panelist-matrix-export.dto.ts

import { IsOptional, IsArray, IsNumber, IsEnum, IsBoolean, Min, Max } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export enum ExportFormat {
  XLSX = 'xlsx',
  CSV = 'csv',
  JSON = 'json'
}

export class PanelistMatrixExportDto {
  @ApiPropertyOptional({
    description: 'IDs des sondages à inclure (tous si non spécifié)',
    example: [1, 2, 3]
  })
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  @Type(() => Number)
  survey_ids?: number[];

  @ApiPropertyOptional({
    description: 'Format d\'export',
    enum: ExportFormat,
    default: ExportFormat.XLSX
  })
  @IsOptional()
  @IsEnum(ExportFormat)
  format?: ExportFormat = ExportFormat.XLSX;

  @ApiPropertyOptional({
    description: 'Inclure uniquement les réponses complètes',
    default: true
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  completed_only?: boolean = true;

  @ApiPropertyOptional({
    description: 'Inclure les informations démographiques détaillées',
    default: true
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  include_demographics?: boolean = true;

  @ApiPropertyOptional({
    description: 'Inclure les métadonnées (durée, score qualité, etc.)',
    default: false
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  include_metadata?: boolean = false;

  @ApiPropertyOptional({
    description: 'Nombre de colonnes à figer dans Excel (0 = aucune, 5 = ID/Prénom/Nom/Email/Tel, 15 = toutes les infos)',
    default: 5,
    minimum: 0,
    maximum: 15
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(15)
  @Type(() => Number)
  freeze_columns?: number = 5;
}
