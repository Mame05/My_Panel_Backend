// ===== src/social/enums/social.enums.ts =====
export enum TargetType {
  // ✅ Basé sur vos données migrées
  SURVEY = 'survey',                    // Sondages
  SURVEY_ANALYSIS = 'survey_analysis',  // Analyses IA (vos données)
  USER_SURVEY = 'user_survey',          // Participations
  COMMENT = 'comment',                  // Likes sur commentaires
}

export enum SortOrder {
  NEWEST = 'newest',
  OLDEST = 'oldest',
  MOST_LIKED = 'most_liked',
  TRENDING = 'trending',
}

export enum CommentStatus {
  APPROVED = 'approved',
  FLAGGED = 'flagged',
  DELETED = 'deleted',
}

// ✅ Compatible avec votre colonne target_type existante
export const TARGET_TYPE_MAPPING = {
  [TargetType.SURVEY]: 'survey',
  [TargetType.SURVEY_ANALYSIS]: 'survey_analysis',
  [TargetType.USER_SURVEY]: 'user_survey',
  [TargetType.COMMENT]: 'comment',
} as const;
