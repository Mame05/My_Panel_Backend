// ========================================================================================
// src/surveys/dto/targeting-criteria.dto.ts - CORRIGÉ COMPLET
// ========================================================================================

import { IsOptional, IsObject, IsArray, IsString, IsNumber, IsInt, Min, Max } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

class DemographicFiltersDto {
  @ApiPropertyOptional({
    description: 'IDs des pays autorisés',
    example: [1, 2, 3]
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  countries?: number[];  // ✅ CORRIGÉ: number[] au lieu de string[]

  @ApiPropertyOptional({
    description: 'Genres autorisés',
    example: ['male', 'female']  // ✅ CORRIGÉ: male/female au lieu de M/F
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  genders?: string[];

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

  @ApiPropertyOptional({
    description: 'IDs des régions autorisées',
    example: [1, 2, 5]
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  regions?: number[];

  @ApiPropertyOptional({
    description: 'IDs des villes autorisées',
    example: [1, 15, 23]
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  city_ids?: number[];

  @ApiPropertyOptional({
    description: 'Villes autorisées (texte libre - pour compatibilité)',
    example: ['Dakar', 'Abidjan', 'Bamako']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cities?: string[];
}

// ✅ NOUVEAU : Filtres comportementaux
class BehavioralFiltersDto {
  @ApiPropertyOptional({
    description: 'Niveau minimum de l\'utilisateur',
    example: 5
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  min_level?: number;

  @ApiPropertyOptional({
    description: 'Niveau maximum de l\'utilisateur',
    example: 10
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  max_level?: number;
}

// ✅ NOUVEAU : Filtres d'exclusion
class ExclusionFiltersDto {
  @ApiPropertyOptional({
    description: 'IDs des utilisateurs à exclure',
    example: [42, 123, 456]
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  exclude_user_ids?: number[];

  @ApiPropertyOptional({
    description: 'Exclure les participants précédents',
    example: true
  })
  @IsOptional()
  exclude_previous_participants?: boolean;

  @ApiPropertyOptional({
    description: 'Seuil de qualité minimum',
    example: 0.7
  })
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  @Max(1)
  exclude_quality_threshold?: number;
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

  // ✅ AJOUT : Filtres comportementaux (NIVEAU)
  @ApiPropertyOptional({
    description: 'Filtres comportementaux (niveau utilisateur)',
    type: BehavioralFiltersDto,
    example: {
      min_level: 5,
      max_level: 10
    }
  })
  @IsOptional()
  @IsObject()
  @Type(() => BehavioralFiltersDto)
  behavioral_filters?: BehavioralFiltersDto;

  // ✅ AJOUT : Filtres d'exclusion
  @ApiPropertyOptional({
    description: 'Filtres d\'exclusion',
    type: ExclusionFiltersDto
  })
  @IsOptional()
  @IsObject()
  @Type(() => ExclusionFiltersDto)
  exclusion_filters?: ExclusionFiltersDto;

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
