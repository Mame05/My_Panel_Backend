// src/surveys/dto/targeting-criteria.dto.ts
// DTO pour critères de ciblage

import { IsOptional, IsObject, IsArray, IsString, IsNumber, IsInt, Min, Max } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

class DemographicFiltersDto {
  @ApiPropertyOptional({
    description: 'Codes pays autorisés',
    example: ['SN', 'CI', 'ML']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countries?: string[];

  @ApiPropertyOptional({
    description: 'Genres autorisés',
    example: ['M', 'F']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  gender?: string[];

  @ApiPropertyOptional({
    description: 'Âge minimum',
    example: 18
  })
  @IsOptional()
  @IsInt()
  @Min(13)
  @Max(100)
  age_min?: number;

  @ApiPropertyOptional({
    description: 'Âge maximum',
    example: 65
  })
  @IsOptional()
  @IsInt()
  @Min(13)
  @Max(100)
  age_max?: number;

  @ApiPropertyOptional({
    description: 'Professions autorisées',
    example: ['Etudiant', 'Salarié', 'Entrepreneur']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  professions?: string[];
}

export class TargetingCriteriaDto {
  @ApiPropertyOptional({
    description: 'Filtres démographiques',
    type: DemographicFiltersDto
  })
  @IsOptional()
  @IsObject()
  demographic_filters?: DemographicFiltersDto;

  @ApiPropertyOptional({
    description: 'Critères personnalisés',
    example: {
      min_surveys_completed: 5,
      min_quality_score: 0.7
    }
  })
  @IsOptional()
  @IsObject()
  custom_criteria?: any;
}
