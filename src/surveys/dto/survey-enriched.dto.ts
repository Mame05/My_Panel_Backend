// ================================================================
// SURVEYS - DTOs pour Sondages Enrichis
// apps/backend/src/surveys/dto/survey-enriched.dto.ts
// ================================================================

import { Survey } from '@prisma/client';

/**
 * 📊 Interface pour un sondage enrichi avec métriques calculées
 */
export interface SurveyEnriched extends Survey {
  // ════════════════════════════════════════════════════════════
  // 👥 PARTICIPANTS
  // ════════════════════════════════════════════════════════════

  /**
   * Nombre estimé d'utilisateurs éligibles (via estimateTargetAudience)
   * Tient compte des critères de ciblage réels
   */
  estimated_eligible_count: number;

  /**
   * Taux de participation réel (%)
   * = current_participants / estimated_eligible_count * 100
   */
  participation_rate: number;

  /**
   * Progression normale ? (>= 50% ou status !== 'active')
   */
  is_on_track: boolean;

  /**
   * Besoin d'un boost ? (< 20% et status === 'active')
   */
  needs_boost: boolean;


  // ════════════════════════════════════════════════════════════
  // 💰 BUDGET
  // ════════════════════════════════════════════════════════════

  /**
   * Budget dépensé actuellement (FCFA)
   * = current_participants * points_reward
   */
  budget_spent: number;

  /**
   * Budget max réaliste (FCFA)
   * = estimated_eligible_count * points_reward
   */
  budget_realistic_max: number;

  /**
   * Budget max technique (FCFA)
   * = max_participants * points_reward
   * (pour info seulement, rarement atteint)
   */
  budget_technical_max: number;

  /**
   * Taux d'utilisation du budget réaliste (%)
   * = budget_spent / budget_realistic_max * 100
   */
  budget_usage_rate: number;

  /**
   * Efficacité budgétaire (participants / FCFA)
   * = current_participants / budget_spent
   */
  budget_efficiency: number;


  // ════════════════════════════════════════════════════════════
  // 📈 PERFORMANCE
  // ════════════════════════════════════════════════════════════

  /**
   * Efficacité du ciblage (%)
   * = current_participants / estimated_eligible_count * 100
   */
  targeting_effectiveness: number;

  /**
   * Estimation jours pour atteindre l'objectif
   * Basé sur le taux de participation quotidien
   * null si impossible à calculer ou sondage inactif
   */
  days_to_target: number | null;

  /**
   * Participants par jour (moyenne)
   */
  participants_per_day: number;

  /**
   * Score de qualité moyenne (existant, à conserver)
   */
  avg_quality_score?: number;


  // ════════════════════════════════════════════════════════════
  // 🎯 MÉTRIQUES ADDITIONNELLES
  // ════════════════════════════════════════════════════════════

  /**
   * Taux d'abandon (%)
   * Utile pour identifier les sondages problématiques
   */
  abandonment_rate?: number;

  /**
   * Score de santé global (0-100)
   * Combine participation, complétion, qualité
   */
  health_score?: number;

  /**
   * Statut de performance
   */
  performance_status: 'excellent' | 'good' | 'needs-attention' | 'critical';
}


/**
 * 📊 Réponse pour la liste enrichie
 */
export interface EnrichedSurveysResponse {
  data: SurveyEnriched[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: {
    total_surveys: number;
    total_participants: number;
    total_eligible: number;
    total_budget_spent: number;
    total_budget_realistic: number;
    avg_participation_rate: number;
    surveys_needing_boost: number;
  };
}


/**
 * 🎯 Statut de performance helper
 */
export type PerformanceStatus = 'excellent' | 'good' | 'needs-attention' | 'critical';

/**
 * 💡 Helper pour déterminer le statut de performance
 */
export function getPerformanceStatus(
  participationRate: number,
  completionRate: number,
  qualityScore?: number
): PerformanceStatus {
  // Score composite
  const avgQuality = qualityScore || 0.7; // Default 70%
  const compositeScore = (
    participationRate * 0.4 +
    completionRate * 100 * 0.4 +
    avgQuality * 100 * 0.2
  );

  if (compositeScore >= 70) return 'excellent';
  if (compositeScore >= 50) return 'good';
  if (compositeScore >= 30) return 'needs-attention';
  return 'critical';
}
