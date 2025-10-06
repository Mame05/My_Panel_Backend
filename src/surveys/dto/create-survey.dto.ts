// src/surveys/dto/create-survey.dto.ts - VERSION FINALE

import { IsString, IsOptional, IsNumber, IsArray, IsObject, IsInt, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateSurveyDto {
  // ✅ RENDRE OPTIONNEL car peut être extrait de definition
  @ApiPropertyOptional({
    description: 'Titre du sondage (optionnel si présent dans definition)',
    example: 'Satisfaction Client 2024'
  })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({
    description: 'Description détaillée du sondage (optionnel si présent dans definition)',
    example: 'Évaluez votre satisfaction concernant nos services'
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    description: 'Définition SurveyJS du questionnaire (contient title et description)',
    example: {
      title: "Mon Sondage",
      description: "Description du sondage",
      pages: [
        {
          name: "page1",
          elements: [
            {
              type: "rating",
              name: "satisfaction",
              title: "Quel est votre niveau de satisfaction ?",
              rateMin: 1,
              rateMax: 5
            }
          ]
        }
      ]
    }
  })
  @IsObject()
  definition: any;

  @ApiPropertyOptional({
    description: 'Critères de ciblage pour les participants',
    example: {
      demographic_filters: {
        countries: [1, 2],  // IDs des pays
        regions: [5, 8],    // IDs des régions
        city_ids: [10, 15], // IDs des villes
        age_min: 18,
        age_max: 65,
        genders: ["M", "F"],
        professions: ["student", "teacher"], // clés
        education_levels: ["bachelor", "master"] // clés
      },
      behavioral_filters: {
        min_level: 1,
        max_level: 50
      }
    }
  })
  @IsOptional()
  @IsObject()
  target_criteria?: any;

  @ApiPropertyOptional({
    description: 'Nombre maximum de participants',
    example: 1000,
    default: 1000
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  max_participants?: number;

  @ApiPropertyOptional({
    description: 'Récompense XP pour completion',
    example: 20,
    default: 10
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  xp_reward?: number;

  @ApiPropertyOptional({
    description: 'Récompense en points pour completion',
    example: 100,
    default: 50
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  points_reward?: number;

  @ApiPropertyOptional({
    description: 'Durée estimée en minutes',
    example: 8
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  estimated_duration?: number;

  @ApiPropertyOptional({
    description: 'ID de la catégorie du sondage',
    example: 1
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  category_id?: number;

  @ApiPropertyOptional({
    description: 'Tags pour classification',
    example: ['satisfaction', 'produit', '2024']
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Date d\'expiration du sondage',
    example: '2024-12-31T23:59:59Z'
  })
  @IsOptional()
  @Type(() => Date)
  expires_at?: Date;
}