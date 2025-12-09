// src/rewards/enums/points.enums.ts
// Extension des enums pour les transactions de points
// À ajouter à votre fichier reward.enums.ts existant ou à importer séparément

export enum PointsActionType {
  // Gains
  SURVEY_COMPLETION = 'survey_completion',
  ACTIVITY_COMPLETION = 'activity_completion',
  QUIZ_COMPLETION = 'quiz_completion',
  VOTE_COMPLETION = 'vote_completion',
  DEBATE_COMPLETION = 'debate_completion',
  REFERRAL_BONUS = 'referral_bonus',
  BONUS = 'bonus',
  ADMIN_CREDIT = 'admin_credit',

  // Dépenses
  WITHDRAWAL = 'withdrawal',
  PURCHASE = 'purchase',
  ADMIN_DEBIT = 'admin_debit',
}

export type TransactionType = 'credit' | 'debit';
