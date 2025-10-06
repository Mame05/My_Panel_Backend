// ========================================================================================
// src/surveys/dto/targeting-criteria.dto.ts - CORRIGÉ
// ========================================================================================

import { IsOptional, IsObject, IsArray, IsString, IsNumber, IsInt, Min, Max } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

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
    example: ['M', 'F', 'other']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  genders?: string[];  // ✅ Renommer de 'gender' en 'genders' pour cohérence

  @ApiPropertyOptional({
    description: 'Âge minimum',
    example: 18
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(13)
  @Max(100)
  age_min?: number;

  @ApiPropertyOptional({
    description: 'Âge maximum',
    example: 65
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(13)
  @Max(100)
  age_max?: number;

  @ApiPropertyOptional({
    description: 'Clés des professions autorisées',
    example: ['student', 'teacher', 'engineer', 'developer']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  professions?: string[];

  @ApiPropertyOptional({
    description: 'Clés des niveaux d\'éducation autorisés',
    example: ['bachelor', 'master', 'phd']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  education_levels?: string[];

  // ✅ NOUVEAU: Régions (par ID)
  @ApiPropertyOptional({
    description: 'IDs des régions autorisées',
    example: [1, 2, 5]
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  regions?: number[];

  // ✅ NOUVEAU: Villes (par ID)
  @ApiPropertyOptional({
    description: 'IDs des villes autorisées',
    example: [1, 15, 23]
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  city_ids?: number[];

  // ✅ UN SEUL champ cities (texte libre pour compatibilité)
  @ApiPropertyOptional({
    description: 'Villes autorisées (texte libre - pour compatibilité)',
    example: ['Dakar', 'Abidjan', 'Bamako']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cities?: string[];  // ← Gardez SEULEMENT celui-ci
}

class PreviousResponseCondition {
  @ApiPropertyOptional({
    description: 'ID du sondage précédent',
    example: 42
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  survey_id?: number;

  @ApiPropertyOptional({
    description: 'Clé de la question',
    example: 'satisfaction_level'
  })
  @IsOptional()
  @IsString()
  question_key?: string;

  @ApiPropertyOptional({
    description: 'Opérateur de comparaison',
    example: 'equals',
    enum: ['equals', 'not_equals', 'contains', 'greater_than', 'less_than', 'in']
  })
  @IsOptional()
  @IsString()
  operator?: string;

  @ApiPropertyOptional({
    description: 'Valeur à comparer',
    example: 'satisfied'
  })
  @IsOptional()
  value?: any;
}

export class TargetingCriteriaDto {
  @ApiPropertyOptional({
    description: 'Filtres démographiques',
    type: DemographicFiltersDto
  })
  @IsOptional()
  @IsObject()
  @Type(() => DemographicFiltersDto)
  demographic_filters?: DemographicFiltersDto;

  @ApiPropertyOptional({
    description: 'Conditions basées sur les réponses précédentes',
    type: [PreviousResponseCondition]
  })
  @IsOptional()
  @IsArray()
  @Type(() => PreviousResponseCondition)
  previous_responses?: PreviousResponseCondition[];

  @ApiPropertyOptional({
    description: 'Critères personnalisés',
    example: {
      min_surveys_completed: 5,
      min_quality_score: 0.7,
      must_have_badges: ['survey_expert', 'active_participant']
    }
  })
  @IsOptional()
  @IsObject()
  custom_criteria?: any;
}