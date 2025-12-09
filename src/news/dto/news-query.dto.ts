// ================================================================
// NEWS QUERY DTO
// src/news/dto/news-query.dto.ts
// ================================================================

import {
  IsOptional,
  IsString,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsBoolean,
  IsDateString,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { NewsStatus } from './create-news.dto';

export class NewsQueryDto {
  @ApiPropertyOptional({
    description: 'Numéro de page',
    default: 1,
    minimum: 1
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Nombre d\'éléments par page',
    default: 10,
    minimum: 1,
    maximum: 50
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Filtrer par catégorie',
    example: 'annonce'
  })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par statut (admin only)',
    enum: NewsStatus
  })
  @IsOptional()
  @IsEnum(NewsStatus)
  status?: NewsStatus;

  @ApiPropertyOptional({
    description: 'Filtrer les articles mis en avant'
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({
    description: 'Recherche par mot-clé (titre, contenu, excerpt)',
    example: 'sondage'
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Trier par champ',
    default: 'published_at',
    enum: ['published_at', 'created_at', 'updated_at', 'title', 'view_count', 'like_count', 'comment_count']
  })
  @IsOptional()
  @IsString()
  sortBy?: string = 'published_at';

  @ApiPropertyOptional({
    description: 'Ordre de tri',
    enum: ['asc', 'desc'],
    default: 'desc'
  })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';

  // ═══════════════════════════════════════════════════════════
  // FILTRES ADMIN
  // ═══════════════════════════════════════════════════════════

  @ApiPropertyOptional({
    description: '[Admin] Filtrer par auteur (ID utilisateur)',
    example: 1
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  authorId?: number;

  @ApiPropertyOptional({
    description: '[Admin] Articles créés après cette date (ISO)',
    example: '2024-01-01'
  })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({
    description: '[Admin] Articles créés avant cette date (ISO)',
    example: '2024-12-31'
  })
  @IsOptional()
  @IsDateString()
  dateTo?: string;
}
