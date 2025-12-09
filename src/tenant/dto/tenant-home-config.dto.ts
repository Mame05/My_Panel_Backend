// src/tenant/dto/tenant-home-config.dto.ts
// ================================================================
// DTO pour la configuration de la page d'accueil
// ================================================================

import {
  IsString,
  IsBoolean,
  IsOptional,
  IsNumber,
  IsArray,
  IsIn,
  Min,
  Max,
} from 'class-validator';

export class TenantHomeConfigInputDto {
  @IsOptional()
  @IsIn(['sections', 'feed', 'grid', 'custom'])
  layout_type?: string;

  @IsOptional()
  @IsArray()
  sections_config?: any[];

  @IsOptional()
  @IsBoolean()
  welcome_section_enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  welcome_show_avatar?: boolean;

  @IsOptional()
  @IsBoolean()
  welcome_show_level?: boolean;

  @IsOptional()
  @IsBoolean()
  welcome_show_points?: boolean;

  @IsOptional()
  @IsBoolean()
  quick_actions_enabled?: boolean;

  @IsOptional()
  @IsIn(['cards', 'icons', 'list', 'grid'])
  quick_actions_style?: string;

  @IsOptional()
  @IsArray()
  quick_actions_config?: any[];

  @IsOptional()
  @IsBoolean()
  carousel_enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  carousel_autoplay?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1000)
  @Max(30000)
  carousel_interval?: number;

  @IsOptional()
  @IsIn(['compact', 'normal', 'relaxed'])
  section_spacing?: string;

  @IsOptional()
  @IsIn(['flat', 'elevated', 'outlined', 'filled'])
  card_style?: string;

  @IsOptional()
  @IsIn(['none', 'sm', 'md', 'lg', 'xl'])
  card_border_radius?: string;
}
