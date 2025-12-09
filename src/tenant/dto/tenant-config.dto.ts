// src/tenant/dto/tenant-config.dto.ts
import { IsString, IsBoolean, IsOptional, IsNumber, IsArray } from 'class-validator';

// ============================================================
// Response DTOs (ce que renvoie l'API)
// ============================================================

export class TenantThemeColorsDto {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
  error: string;
  success: string;
  warning: string;
}

export class TenantThemeDto {
  colors: TenantThemeColorsDto;
  logo: {
    url: string | null;
    publicId: string | null;
  };
  favicon: string | null;
  loginBg: string | null;
  iconPack: string;
  borderRadius: string;
  fontFamily: string;
  darkMode: {
    enabled: boolean;
    primary: string | null;
    background: string | null;
  };
}

export class TenantSettingsDto {
  language: {
    default: string;
    supported: string[];
  };
  countries: number[];
  rewards: {
    system: string;
    pointsToXpRatio: number;
    allowTransfer: boolean;
    defaultSurveyReward: number;
  };
  surveys: {
    allowShared: boolean;
    canCreate: boolean;
    requireProfileComplete: boolean;
  };
  registration: {
    mode: string;
    requirePhoneVerify: boolean;
    requireEmailVerify: boolean;
    minAge: number;
  };
  social: {
    enableComments: boolean;
    enableLikes: boolean;
    enableShares: boolean;
    enableLeaderboard: boolean;
  };
  notifications: {
    push: boolean;
    email: boolean;
    sms: boolean;
  };
}

export class TenantModuleDto {
  type: string;
  enabled: boolean;
  rewards: {
    points: number;
    xp: number;
  };
  config: any;
}

export class TenantMenuItemDto {
  key: string;
  label: string;
  icon: {
    name: string;
    active: string | null;
    library: string;
    custom: string | null;
  };
  route: string;
  position: string;
  sortOrder: number;
  requireAuth: boolean;
  dependsOnModule: string | null;
  minLevel: number;
  badge: {
    show: boolean;
    source: string | null;
  };
  style: {
    color: string | null;
    highlight: boolean;
  };
}

export class TenantNavigationDto {
  type: string;
  style: string;
  colors: {
    background: string;
    active: string;
    inactive: string;
  };
  icons: {
    style: string;
    size: string;
  };
  labels: {
    show: boolean;
    activeOnly: boolean;
  };
  animations: {
    enabled: boolean;
    type: string;
  };
  badges: {
    show: boolean;
    style: string;
  };
  behavior: {
    hideOnScroll: boolean;
    hapticFeedback: boolean;
  };
  items: TenantMenuItemDto[];
}

export class TenantHomeConfigDto {
  layout: string;
  sections: any[];
  welcome: {
    enabled: boolean;
    showAvatar: boolean;
    showLevel: boolean;
    showPoints: boolean;
  };
  quickActions: {
    enabled: boolean;
    style: string;
    items: any[];
  };
  carousel: {
    enabled: boolean;
    autoplay: boolean;
    interval: number;
  };
  style: {
    sectionSpacing: string;
    cardStyle: string;
    cardBorderRadius: string;
  };
}

export class TenantContentDto {
  type: string;
  key: string;
  title: string | null;
  content: string | null;
  image: string | null;
  video: string | null;
  cta: {
    text: string | null;
    link: string | null;
  };
  sortOrder: number;
}

/**
 * Configuration complète du tenant (réponse de /api/tenant/current)
 */
export class TenantConfigResponseDto {
  id: number;
  code: string;
  name: string;
  is_master: boolean;
  status: string;
  theme: TenantThemeDto | null;
  settings: TenantSettingsDto | null;
  modules: TenantModuleDto[];
  navigation: TenantNavigationDto | null;
  home: TenantHomeConfigDto | null;
  contents: TenantContentDto[];
}

// ============================================================
// Balance DTO
// ============================================================

export class TenantBalanceDto {
  total_points: number;
  available_points: number;
  xp: number;
  level: number;
  surveys_completed: number;
  activities_completed: number;
}
