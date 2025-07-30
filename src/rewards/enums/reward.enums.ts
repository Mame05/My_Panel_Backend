// ========================================================================================
// src/rewards/enums/reward.enums.ts - TOUS LES ENUMS
// ========================================================================================

/**
 * Types de transactions de points
 */
export enum TransactionType {
  EARNED = 'earned',           // Points gagnés
  SPENT = 'spent',             // Points dépensés
  BONUS = 'bonus',             // Bonus spécial
  PENALTY = 'penalty',         // Pénalité
  REFUND = 'refund',          // Remboursement
  CONVERSION = 'conversion',   // Conversion (vers retrait)
  RESERVED = 'reserved',       // Réservé pour retrait
  CANCELLED = 'cancelled'      // Annulé
}

/**
 * Sources de récompenses (d'où viennent les points/XP)
 */
export enum RewardSource {
  // Sondages
  SURVEY_COMPLETION = 'survey_completion',     // Sondage terminé
  SURVEY_QUALITY = 'survey_quality',           // Bonus qualité
  SURVEY_SPEED = 'survey_speed',               // Bonus rapidité

  // Engagement quotidien
  DAILY_LOGIN = 'daily_login',                 // Connexion quotidienne
  FIRST_SURVEY_DAY = 'first_survey_day',       // Premier sondage du jour
  STREAK = 'streak',                           // Série de participation

  // Social et parrainage
  REFERRAL = 'referral',                       // Parrainage réussi
  SOCIAL_SHARE = 'social_share',               // Partage social
  COMMENT = 'comment',                         // Commentaire
  LIKE = 'like',                               // Like donné

  // Accomplissements
  BADGE_UNLOCK = 'badge_unlock',               // Badge débloqué
  LEVEL_UP = 'level_up',                       // Montée de niveau
  MILESTONE = 'milestone',                     // Jalon atteint

  // Admin et système
  ADMIN_BONUS = 'admin_bonus',                 // Bonus admin
  SYSTEM_CORRECTION = 'system_correction',     // Correction système
  PROMOTION = 'promotion',                     // Promotion spéciale
  EVENT_BONUS = 'event_bonus'                 // Bonus événement
}

/**
 * Raretés des badges
 */
export enum BadgeRarity {
  COMMON = 'common',           // Commun (bronze)
  RARE = 'rare',               // Rare (argent)
  EPIC = 'epic',               // Épique (or)
  LEGENDARY = 'legendary'      // Légendaire (platine)
}

/**
 * Catégories de badges
 */
export enum BadgeCategory {
  PARTICIPATION = 'participation',     // Participation aux sondages
  QUALITY = 'quality',                 // Qualité des réponses
  LOYALTY = 'loyalty',                 // Fidélité et ancienneté
  SOCIAL = 'social',                   // Interactions sociales
  ACHIEVEMENT = 'achievement',         // Accomplissements spéciaux
  SPECIAL = 'special',                 // Événements et exclusifs
  REFERRAL = 'referral',               // Parrainage
  STREAK = 'streak'                    // Séries et régularité
}

/**
 * Tiers de niveaux (selon votre logique 100 XP = 1 niveau)
 */
export enum LevelTier {
  BRONZE = 'bronze',       // Niveaux 1-9
  SILVER = 'silver',       // Niveaux 10-24
  GOLD = 'gold',           // Niveaux 25-49
  PLATINUM = 'platinum',   // Niveaux 50-99
  DIAMOND = 'diamond'      // Niveaux 100+
}

/**
 * Statuts de progression pour badges
 */
export enum ProgressStatus {
  NOT_STARTED = 'not_started',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  LOCKED = 'locked'
}

/**
 * Types d'événements de récompenses
 */
export enum RewardEventType {
  XP_EARNED = 'xp_earned',
  POINTS_EARNED = 'points_earned',
  BADGE_UNLOCKED = 'badge_unlocked',
  LEVEL_UP = 'level_up',
  STREAK_ACHIEVED = 'streak_achieved',
  MILESTONE_REACHED = 'milestone_reached'
}

/**
 * Statuts de retrait (pour interface Payments)
 */
export enum WithdrawalStatus {
  RESERVED = 'reserved',       // Points réservés
  CONFIRMED = 'confirmed',     // Retrait confirmé
  CANCELLED = 'cancelled',     // Retrait annulé
  EXPIRED = 'expired'          // Réservation expirée
}

/**
 * Périodes pour les statistiques
 */
export enum StatsPeriod {
  DAILY = 'daily',
  WEEKLY = 'weekly',
  MONTHLY = 'monthly',
  YEARLY = 'yearly',
  ALL_TIME = 'all_time'
}

/**
 * Types de classements
 */
export enum LeaderboardType {
  XP = 'xp',                   // Classement par XP
  POINTS = 'points',           // Classement par points
  LEVEL = 'level',             // Classement par niveau
  BADGES = 'badges',           // Classement par nombre de badges
  STREAK = 'streak',           // Classement par série actuelle
  QUALITY = 'quality'          // Classement par qualité moyenne
}

// ========================================================================================
// CONSTANTES LIÉES À VOTRE SYSTÈME MIGRÉ
// ========================================================================================

/**
 * Configuration des niveaux selon votre logique migrée
 */
export const LEVEL_CONFIG = {
  XP_PER_LEVEL: 100,                    // 100 XP = 1 niveau
  BRONZE_MAX: 9,                        // Niveaux 1-9
  SILVER_MAX: 24,                       // Niveaux 10-24
  GOLD_MAX: 49,                         // Niveaux 25-49
  PLATINUM_MAX: 99,                     // Niveaux 50-99
  DIAMOND_MIN: 100                      // Niveaux 100+
} as const;

/**
 * Configuration des points selon votre système 1 point = 1 FCFA
 */
export const POINTS_CONFIG = {
  FCFA_PER_POINT: 1,                    // 1 point = 1 FCFA
  MIN_WITHDRAWAL: 100,                  // 100 FCFA minimum
  MAX_WITHDRAWAL: 100000,               // 100,000 FCFA maximum
  RESERVATION_EXPIRY_HOURS: 24          // Réservation expire en 24h
} as const;

/**
 * Récompenses par défaut selon vos données migrées
 */
export const DEFAULT_REWARDS = {
  [RewardSource.SURVEY_COMPLETION]: { xp: 100, points: 250 },   // 250 FCFA par sondage
  [RewardSource.SURVEY_QUALITY]: { xp: 50, points: 125 },       // 125 FCFA bonus qualité
  [RewardSource.DAILY_LOGIN]: { xp: 10, points: 25 },           // 25 FCFA connexion
  [RewardSource.REFERRAL]: { xp: 200, points: 500 },            // 500 FCFA parrainage
  [RewardSource.BADGE_UNLOCK]: { xp: 100, points: 250 },        // 250 FCFA badge
  [RewardSource.LEVEL_UP]: { xp: 50, points: 100 },             // 100 FCFA niveau
  [RewardSource.STREAK]: { xp: 25, points: 50 },                // 50 FCFA série
  [RewardSource.FIRST_SURVEY_DAY]: { xp: 20, points: 50 }       // 50 FCFA premier du jour
} as const;

/**
 * Configuration des badges par rareté
 */
export const BADGE_REWARDS_BY_RARITY = {
  [BadgeRarity.COMMON]: { xp: 50, points: 100 },        // 100 FCFA
  [BadgeRarity.RARE]: { xp: 100, points: 250 },         // 250 FCFA
  [BadgeRarity.EPIC]: { xp: 200, points: 500 },         // 500 FCFA
  [BadgeRarity.LEGENDARY]: { xp: 500, points: 1000 }    // 1000 FCFA
} as const;

// ========================================================================================
// TYPES HELPER POUR TYPESCRIPT
// ========================================================================================

export type RewardAmount = {
  xp: number;
  points: number;
  fcfa?: number;  // Calculé automatiquement (points * 1)
};

export type UserProgress = {
  current: number;
  target: number;
  percentage: number;
};

export type BadgeCondition = {
  type: string;
  value: number;
  comparison: 'gte' | 'lte' | 'eq';
};

export type TransactionMetadata = {
  source?: RewardSource;
  referenceId?: number;
  referenceType?: string;
  calculatedBy?: string;
  bonusReason?: string;
  qualityScore?: number;
  [key: string]: any;
};

// ========================================================================================
// VALIDATION HELPERS
// ========================================================================================

export const isValidTransactionType = (type: string): type is TransactionType => {
  return Object.values(TransactionType).includes(type as TransactionType);
};

export const isValidRewardSource = (source: string): source is RewardSource => {
  return Object.values(RewardSource).includes(source as RewardSource);
};

export const isValidBadgeRarity = (rarity: string): rarity is BadgeRarity => {
  return Object.values(BadgeRarity).includes(rarity as BadgeRarity);
};

export const calculateLevelTier = (level: number): LevelTier => {
  if (level >= LEVEL_CONFIG.DIAMOND_MIN) return LevelTier.DIAMOND;
  if (level >= LEVEL_CONFIG.PLATINUM_MAX - 49) return LevelTier.PLATINUM;
  if (level >= LEVEL_CONFIG.GOLD_MAX - 24) return LevelTier.GOLD;
  if (level >= LEVEL_CONFIG.SILVER_MAX - 14) return LevelTier.SILVER;
  return LevelTier.BRONZE;
};
