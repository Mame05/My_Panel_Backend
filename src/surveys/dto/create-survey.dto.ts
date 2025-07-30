// src/surveys/dto/create-survey.dto.ts
// DTO principal pour création de sondages

import { IsString, IsOptional, IsNumber, IsArray, IsObject, IsInt, Min, Max, IsEnum } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateSurveyDto {
  @ApiProperty({
    description: 'Titre du sondage',
    example: 'Satisfaction Client 2024'
  })
  @IsString()
  title: string;

  @ApiPropertyOptional({
    description: 'Description détaillée du sondage',
    example: 'Évaluez votre satisfaction concernant nos services'
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    description: 'Définition SurveyJS du questionnaire',
    example: {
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
        countries: ["SN", "CI"],
        age_min: 18,
        age_max: 65,
        gender: ["M", "F"]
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
  @IsInt()
  @Min(1)
  max_participants?: number;

  @ApiPropertyOptional({
    description: 'Récompense XP pour completion',
    example: 20,
    default: 10
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  xp_reward?: number;

  @ApiPropertyOptional({
    description: 'Récompense en points pour completion',
    example: 100,
    default: 50
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  points_reward?: number;

  @ApiPropertyOptional({
    description: 'Durée estimée en minutes',
    example: 8
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  estimated_duration?: number;

  @ApiPropertyOptional({
    description: 'Catégorie du sondage',
    example: 'Marketing'
  })
  @IsOptional()
  @IsString()
  category?: string;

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
  expires_at?: Date;
}
