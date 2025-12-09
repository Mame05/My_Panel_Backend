// src/tenant/dto/create-tenant.dto.ts
import {
  IsString,
  IsBoolean,
  IsOptional,
  IsNumber,
  IsArray,
  MinLength,
  MaxLength,
  Matches,
  IsIn,
  Min,
  Max,
} from 'class-validator';

/**
 * DTO pour créer un nouveau tenant (admin)
 */
export class CreateTenantDto {
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[a-z0-9_-]+$/, {
    message: 'Le code doit contenir uniquement des lettres minuscules, chiffres, tirets et underscores',
  })
  code: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  custom_domain?: string;

  @IsOptional()
  @IsNumber()
  @Min(100)
  @Max(1000000)
  max_panelists?: number;

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(100000)
  max_surveys?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  max_admins?: number;

  @IsOptional()
  @IsNumber()
  parent_id?: number;
}

/**
 * DTO pour mettre à jour un tenant (admin)
 */
export class UpdateTenantDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  custom_domain?: string;

  @IsOptional()
  @IsNumber()
  @Min(100)
  @Max(1000000)
  max_panelists?: number;

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(100000)
  max_surveys?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  max_admins?: number;

  @IsOptional()
  @IsIn(['active', 'suspended', 'trial'])
  status?: string;
}

/**
 * DTO pour créer/mettre à jour le thème d'un tenant
 */
export class TenantThemeInputDto {
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  primary_color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  secondary_color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  accent_color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  background_color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  text_color?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logo_url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  favicon_url?: string;

  @IsOptional()
  @IsIn(['material', 'modern', 'classic', 'custom'])
  icon_pack?: string;

  @IsOptional()
  @IsIn(['none', 'sm', 'md', 'lg', 'xl', '2xl'])
  border_radius?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  font_family?: string;

  @IsOptional()
  @IsBoolean()
  dark_mode_enabled?: boolean;
}

/**
 * DTO pour créer/mettre à jour les settings d'un tenant
 */
export class TenantSettingsInputDto {
  @IsOptional()
  @IsIn(['fr', 'en'])
  default_language?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  supported_languages?: string[];

  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  supported_countries?: number[];

  @IsOptional()
  @IsIn(['points', 'xp', 'both'])
  reward_system?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  points_to_xp_ratio?: number;

  @IsOptional()
  @IsBoolean()
  allow_point_transfer?: boolean;

  @IsOptional()
  @IsBoolean()
  allow_shared_surveys?: boolean;

  @IsOptional()
  @IsBoolean()
  can_create_surveys?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  default_survey_reward?: number;

  @IsOptional()
  @IsIn(['open', 'invite', 'approval'])
  registration_mode?: string;

  @IsOptional()
  @IsBoolean()
  require_phone_verify?: boolean;

  @IsOptional()
  @IsBoolean()
  require_email_verify?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(13)
  @Max(99)
  min_age?: number;

  @IsOptional()
  @IsBoolean()
  enable_comments?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_likes?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_shares?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_leaderboard?: boolean;
}

/**
 * DTO pour activer/désactiver un module
 */
export class TenantModuleInputDto {
  @IsString()
  module_type: string;

  @IsBoolean()
  is_enabled: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  default_points_reward?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  default_xp_reward?: number;
}

/**
 * DTO pour créer un item de menu
 */
export class TenantMenuItemInputDto {
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  key: string;

  @IsString()
  @MaxLength(50)
  label_fr: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  label_en?: string;

  @IsString()
  @MaxLength(100)
  icon_name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  icon_active?: string;

  @IsOptional()
  @IsIn(['material', 'fontawesome', 'ionicons', 'feather', 'custom'])
  icon_library?: string;

  @IsString()
  @MaxLength(100)
  route: string;

  @IsOptional()
  @IsIn(['main', 'more', 'header', 'drawer', 'hidden'])
  position?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  sort_order?: number;

  @IsOptional()
  @IsBoolean()
  is_visible?: boolean;

  @IsOptional()
  @IsBoolean()
  require_auth?: boolean;

  @IsOptional()
  @IsString()
  depends_on_module?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  min_level?: number;

  @IsOptional()
  @IsBoolean()
  show_badge?: boolean;

  @IsOptional()
  @IsString()
  badge_source?: string;
}
