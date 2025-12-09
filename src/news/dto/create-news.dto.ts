// ================================================================
// CREATE NEWS DTO
// src/news/dto/create-news.dto.ts
// ================================================================

import {
  IsString,
  IsOptional,
  IsArray,
  IsBoolean,
  IsEnum,
  MinLength,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum NewsStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  ARCHIVED = 'archived',
}

export class CreateNewsDto {
  @ApiProperty({
    description: 'Titre de l\'article',
    example: 'Nouveau sondage disponible !',
    minLength: 5,
    maxLength: 255
  })
  @IsString()
  @MinLength(5, { message: 'Le titre doit contenir au moins 5 caractères' })
  @MaxLength(255, { message: 'Le titre ne peut pas dépasser 255 caractères' })
  title: string;

  @ApiPropertyOptional({
    description: 'Slug URL (généré automatiquement si non fourni)',
    example: 'nouveau-sondage-disponible'
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  slug?: string;

  @ApiPropertyOptional({
    description: 'Résumé court de l\'article (affiché dans les listes)',
    example: 'Découvrez notre nouveau sondage sur les habitudes de consommation...',
    maxLength: 500
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  excerpt?: string;

  @ApiProperty({
    description: 'Contenu complet de l\'article (HTML ou Markdown)',
    example: '<p>Contenu de l\'article...</p>',
    minLength: 10
  })
  @IsString()
  @MinLength(10, { message: 'Le contenu doit contenir au moins 10 caractères' })
  content: string;

  @ApiPropertyOptional({
    description: 'URL de l\'image de couverture (Cloudinary)',
    example: 'https://res.cloudinary.com/xxx/image/upload/v123/news/cover.jpg'
  })
  @IsOptional()
  @IsString()
  cover_image_url?: string;

  @ApiPropertyOptional({
    description: 'ID public Cloudinary de l\'image',
    example: 'news/tenant-1/cover-abc123'
  })
  @IsOptional()
  @IsString()
  cover_image_public_id?: string;

  @ApiPropertyOptional({
    description: 'Catégorie de l\'article',
    example: 'annonce',
    enum: ['annonce', 'actualite', 'promotion', 'conseils', 'evenement', 'autre']
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string;

  @ApiPropertyOptional({
    description: 'Tags de l\'article',
    example: ['sondage', 'nouveau', 'récompenses'],
    type: [String]
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Statut de l\'article',
    enum: NewsStatus,
    default: 'draft'
  })
  @IsOptional()
  @IsEnum(NewsStatus)
  status?: NewsStatus;

  @ApiPropertyOptional({
    description: 'Article mis en avant sur la page d\'accueil',
    default: false
  })
  @IsOptional()
  @IsBoolean()
  featured?: boolean;
}
