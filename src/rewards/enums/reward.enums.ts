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

  // ✅ NOUVEAUX - Activités
  QUIZ_COMPLETION = 'quiz_completion',
  VOTE_COMPLETION = 'vote_completion',
  DEBATE_COMPLETION = 'debate_completion',
  ACTIVITY_BONUS = 'activity_bonus',      // Bonus score parfait

}

export enum XpSourceType {
  SURVEY = 'survey',
  USER = 'user',
  SYSTEM = 'system',
  ADMIN = 'admin',

  // ✅ NOUVEAUX
  ACTIVITY = 'activity',
  QUIZ = 'quiz',
  VOTE = 'vote',
  DEBATE = 'debate',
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

  // ✅ NOUVEAUX - Activités
  QUIZ_BASE: 'xp_quiz_base',
  VOTE_BASE: 'xp_vote_base',
  DEBATE_BASE: 'xp_debate_base',
  QUIZ_PERFECT_BONUS: 'xp_quiz_perfect_bonus',

} as const;

export const LEVEL_CONFIG = {
  XP_PER_LEVEL: 100,
  MAX_LEVEL: 999,
} as const;


// ✅ NOUVEAU - Configuration activités
export const ACTIVITY_REWARD_CONFIG = {
  // Multiplicateurs de score pour Quiz
  SCORE_MULTIPLIERS: {
    PERFECT: 1.5,      // 100% = +50%
    EXCELLENT: 1.25,   // 80-99% = +25%
    GOOD: 1.1,         // 60-79% = +10%
    AVERAGE: 1.0,      // 40-59% = normal
    POOR: 0.5,         // <40% = -50%
  },

  // Seuils de score
  SCORE_THRESHOLDS: {
    PERFECT: 100,
    EXCELLENT: 80,
    GOOD: 60,
    AVERAGE: 40,
  },

  // XP par défaut si pas configuré
  DEFAULT_XP: {
    QUIZ: 10,
    VOTE: 2,
    DEBATE: 5,
  },
};
