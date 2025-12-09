// src/tenant/dto/tenant-content.dto.ts
// ================================================================
// DTO pour les contenus tenant (bannières, messages, etc.)
// ================================================================

import {
  IsString,
  IsBoolean,
  IsOptional,
  IsNumber,
  IsDateString,
  MinLength,
  MaxLength,
  Min,
} from 'class-validator';

export class TenantContentInputDto {
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  content_type: string; // "welcome_message", "banner", "announcement", "promo", etc.

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  content_key: string; // "main", "home_banner", "survey_promo", etc.

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title_fr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title_en?: string;

  @IsOptional()
  @IsString()
  content_fr?: string;

  @IsOptional()
  @IsString()
  content_en?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  image_url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  video_url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  cta_text_fr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  cta_text_en?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  cta_link?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @IsOptional()
  @IsDateString()
  start_date?: string;

  @IsOptional()
  @IsDateString()
  end_date?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sort_order?: number;
}

/**
 * Types de contenus disponibles
 */
export const CONTENT_TYPES = {
  WELCOME_MESSAGE: 'welcome_message',
  BANNER: 'banner',
  ANNOUNCEMENT: 'announcement',
  PROMO: 'promo',
  SURVEY_CTA: 'survey_cta',
  FOOTER: 'footer',
  HELP: 'help',
  FAQ: 'faq',
  TERMS: 'terms',
  PRIVACY: 'privacy',
} as const;
