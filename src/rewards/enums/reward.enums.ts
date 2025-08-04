// ===== 2. src/rewards/enums/reward.enums.ts =====

export enum XpActionType {
  SURVEY_COMPLETION = 'survey_completion',
  DAILY_LOGIN = 'daily_login',
  COMMENT = 'comment',
  LIKE = 'like',
  REFERRAL = 'referral',
  PROFILE_COMPLETE = 'profile_complete',
  STREAK_BONUS = 'streak_bonus',
  ADMIN_ADJUSTMENT = 'admin_adjustment',
}

export enum XpSourceType {
  SURVEY = 'survey',
  USER = 'user',
  SYSTEM = 'system',
  ADMIN = 'admin',
}

export enum BadgeRarity {
  COMMON = 'common',
  RARE = 'rare',
  EPIC = 'epic',
  LEGENDARY = 'legendary',
}

export enum BadgeCategory {
  PARTICIPATION = 'participation',
  ACHIEVEMENT = 'achievement',
  MILESTONE = 'milestone',
  SPECIAL = 'special',
}

// Configuration par défaut
export const XP_CONFIG_KEYS = {
  SURVEY_PARTICIPATION: 'XP_SURVEY_PARTICIPATION',
  DAILY_LOGIN: 'XP_DAILY_LOGIN',
  COMMENT: 'XP_COMMENT',
  LIKE: 'XP_LIKE',
  REFERRAL: 'XP_REFERRAL',
} as const;

export const LEVEL_CONFIG = {
  XP_PER_LEVEL: 100,
  MAX_LEVEL: 999,
} as const;
