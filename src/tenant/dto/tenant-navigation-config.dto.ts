// src/tenant/dto/tenant-navigation-config.dto.ts
// ================================================================
// DTO pour la configuration de la navigation
// ================================================================

import {
  IsString,
  IsBoolean,
  IsOptional,
  IsIn,
  Matches,
} from 'class-validator';

export class TenantNavigationConfigInputDto {
  @IsOptional()
  @IsIn(['bottom_nav', 'sidebar', 'tabs', 'hamburger', 'hybrid'])
  navigation_type?: string;

  @IsOptional()
  @IsIn(['flat', 'elevated', 'glass', 'outlined', 'filled'])
  nav_style?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  nav_background_color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  nav_active_color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  nav_inactive_color?: string;

  @IsOptional()
  @IsIn(['outlined', 'filled', 'rounded', 'sharp', 'two_tone'])
  icon_style?: string;

  @IsOptional()
  @IsIn(['small', 'medium', 'large'])
  icon_size?: string;

  @IsOptional()
  @IsBoolean()
  show_labels?: boolean;

  @IsOptional()
  @IsBoolean()
  show_labels_active_only?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_animations?: boolean;

  @IsOptional()
  @IsIn(['scale', 'slide', 'fade', 'bounce', 'none'])
  animation_type?: string;

  @IsOptional()
  @IsBoolean()
  show_badges?: boolean;

  @IsOptional()
  @IsIn(['dot', 'number', 'text'])
  badge_style?: string;

  @IsOptional()
  @IsBoolean()
  hide_on_scroll?: boolean;

  @IsOptional()
  @IsBoolean()
  haptic_feedback?: boolean;
}
