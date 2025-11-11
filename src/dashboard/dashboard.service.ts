// ================================================================
// DASHBOARD SERVICE COMPLET - CORRIGÉ ET OPTIMISÉ
// ================================================================
// Fichier: src/dashboard/dashboard.service.ts
// Version: 2.0 - Basé sur le VRAI schéma Prisma

import { Injectable, Logger } from '@nestjs/common';
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  startOfMonth,
  subDays,
  subMonths,
  addDays,
  addMonths,
  differenceInDays,
  format
} from 'date-fns';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(private prisma: PrismaService) {}

  // ================================================================
  // 1. OVERVIEW (VUE D'ENSEMBLE)
  // ================================================================

  async getOverviewMetrics(period: string = 'today') {
    const dateRange = this.getDateRange(period);

    const [
      traffic,
      production,
      economy,
      security,
      health
    ] = await Promise.all([
      this.getTrafficUsage(dateRange),
      this.getProductionQuality(dateRange),
      this.getEconomyPayments(dateRange),
      this.getSecurityFraud(dateRange),
      this.getSystemHealth()
    ]);

    return {
      period,
      generated_at: new Date(),
      metrics: {
        traffic,
        production,
        economy,
        security,
        health
      }
    };
  }

  // ----------------------------------------------------------------
  // 1.1 TRAFFIC & USAGE
  // ----------------------------------------------------------------

  async getTrafficUsage(dateRange: { from: Date; to: Date }) {
    const { from, to } = dateRange;
    const now = new Date();

    // DAU/WAU/MAU
    const [dau, wau, mau] = await Promise.all([
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: startOfDay(now),
            lte: endOfDay(now)
          }
        }
      }),
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: subDays(now, 7),
            lte: now
          }
        }
      }),
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: subDays(now, 30),
            lte: now
          }
        }
      })
    ]);

    // Taux d'activation (users qui ont complété ≥1 survey)
    const totalUsers = await this.prisma.user.count();
    const activatedUsers = await this.prisma.user.count({
      where: {
        user_surveys: {
          some: {
            status: 'completed'
          }
        }
      }
    });

    const activationRate = totalUsers > 0 ? (activatedUsers / totalUsers) * 100 : 0;

    // Rétention J+1/J+7 (CORRIGÉE)
    const retentionData = await this.calculateRetention();

    // Nouveaux utilisateurs
    const newUsersToday = await this.prisma.user.count({
      where: {
        created_at: {
          gte: startOfDay(now)
        }
      }
    });

    return {
      dau,
      wau,
      mau,
      dau_wau_ratio: wau > 0 ? Math.round((dau / wau) * 1000) / 10 : 0,
      wau_mau_ratio: mau > 0 ? Math.round((wau / mau) * 1000) / 10 : 0,
      activation_rate: Math.round(activationRate * 10) / 10,
      retention: retentionData,
      new_users_today: newUsersToday
    };
  }

  // ✅ RÉTENTION CORRIGÉE
  private async calculateRetention() {
    const now = new Date();

    // J+1 : Cohorte créée il y a exactement 1 jour
    const cohortDay1Start = startOfDay(subDays(now, 1));
    const cohortDay1End = endOfDay(subDays(now, 1));

    const day1CohortSize = await this.prisma.user.count({
      where: {
        created_at: { gte: cohortDay1Start, lte: cohortDay1End }
      }
    });

    const day1Retained = await this.prisma.user.count({
      where: {
        created_at: { gte: cohortDay1Start, lte: cohortDay1End },
        last_login_at: { gte: cohortDay1End }  // Connecté APRÈS le jour de création
      }
    });

    // J+7 : Cohorte créée il y a exactement 7 jours
    const cohortDay7Start = startOfDay(subDays(now, 7));
    const cohortDay7End = endOfDay(subDays(now, 7));

    const day7CohortSize = await this.prisma.user.count({
      where: {
        created_at: { gte: cohortDay7Start, lte: cohortDay7End }
      }
    });

    const day7Retained = await this.prisma.user.count({
      where: {
        created_at: { gte: cohortDay7Start, lte: cohortDay7End },
        last_login_at: { gte: cohortDay7End }
      }
    });

    return {
      day_1: day1CohortSize > 0 ? Math.round((day1Retained / day1CohortSize) * 1000) / 10 : 0,
      day_7: day7CohortSize > 0 ? Math.round((day7Retained / day7CohortSize) * 1000) / 10 : 0,
      day_1_cohort_size: day1CohortSize,
      day_7_cohort_size: day7CohortSize
    };
  }

  // ----------------------------------------------------------------
  // 1.2 PRODUCTION & QUALITY (CORRIGÉ)
  // ----------------------------------------------------------------

  async getProductionQuality(dateRange: { from: Date; to: Date }) {
    const { from, to } = dateRange;

    // ✅ Statistiques des SONDAGES (avec status)
    const surveysByStatus = await this.prisma.survey.groupBy({
      by: ['status'],
      _count: true
    });

    const statusMap = surveysByStatus.reduce((acc, item) => {
      acc[item.status] = item._count;
      return acc;
    }, {} as Record<string, number>);

    const totalSurveys = await this.prisma.survey.count();

    // ✅ Métriques de COMPLÉTION (basé sur UserSurvey)
    const totalStarted = await this.prisma.userSurvey.count({
      where: {
        started_at: { gte: from, lte: to }
      }
    });

    const totalCompleted = await this.prisma.userSurvey.count({
      where: {
        status: 'completed',
        completed_at: { gte: from, lte: to }
      }
    });

    const totalAbandoned = await this.prisma.userSurvey.count({
      where: {
        status: 'abandoned',
        started_at: { gte: from, lte: to }
      }
    });

    // Calculer les taux
    const completionRate = totalStarted > 0
      ? Math.round((totalCompleted / totalStarted) * 1000) / 10
      : 0;

    const abandonRate = totalStarted > 0
      ? Math.round((totalAbandoned / totalStarted) * 1000) / 10
      : 0;

    // Durée moyenne et score qualité (seulement pour les complétés)
    const avgMetrics = await this.prisma.userSurvey.aggregate({
      where: {
        status: 'completed',
        completed_at: { gte: from, lte: to }
      },
      _avg: {
        duration_seconds: true,
        quality_score: true
      }
    });

    // Top 5 sondages (par nombre de participations)
    const topSurveys = await this.prisma.survey.findMany({
      where: {
        status: 'active'  // ✅ Seulement les actifs
      },
      select: {
        id: true,
        title: true,
        status: true,
        current_participants: true,
        max_participants: true,
        points_reward: true
      },
      orderBy: {
        current_participants: 'desc'
      },
      take: 5
    });

    return {
      surveys: {
        total: totalSurveys,
        draft: statusMap['draft'] || 0,
        active: statusMap['active'] || 0,
        paused: statusMap['paused'] || 0,
        completed: statusMap['completed'] || 0,
        archived: statusMap['archived'] || 0
      },
      responses: {
        started: totalStarted,
        completed: totalCompleted,
        abandoned: totalAbandoned,
        in_progress: totalStarted - totalCompleted - totalAbandoned
      },
      // ✅ Métriques pour les RÉPONSES (pas les sondages)
      response_metrics: {
        completion_rate: completionRate,
        abandon_rate: abandonRate,
        avg_duration_seconds: Math.round(avgMetrics._avg?.duration_seconds || 0),
        avg_quality_score: Math.round((avgMetrics._avg?.quality_score || 0) * 100) / 100
      },
      top_surveys: topSurveys.map(s => ({
        id: s.id,
        title: s.title,
        status: s.status,
        response_count: s.current_participants,  // ✅ Juste le nombre de réponses
        max_participants: s.max_participants,
        points_reward: s.points_reward
      }))
    };
  }

  // ----------------------------------------------------------------
  // 1.3 ECONOMY & PAYMENTS
  // ----------------------------------------------------------------

  async getEconomyPayments(dateRange: { from: Date; to: Date }) {
    const { from, to } = dateRange;

    // ✅ Points détaillés (totaux, disponibles, retirés)
    const pointsStats = await this.prisma.user.aggregate({
      _sum: {
        total_points: true,
        available_points: true
      }
    });

    const totalPointsEarned = pointsStats._sum.total_points || 0;
    const availablePoints = pointsStats._sum.available_points || 0;
    const pointsWithdrawn = totalPointsEarned - availablePoints;

    // Points en circulation (liability) = disponibles
    const pointsLiability = availablePoints;

    // Demandes de paiement par statut (TOUTES, pas filtrées par période pour le backlog)
    const backlogByStatus = await this.prisma.paymentRequest.groupBy({
      by: ['status'],
      where: {
        status: { in: ['pending', 'processing'] }
      },
      _count: true,
      _sum: {
        amount_requested: true
      }
    });

    // Paiements complétés dans la période
    const completedInPeriod = await this.prisma.paymentRequest.aggregate({
      where: {
        status: 'completed',
        completed_at: { gte: from, lte: to }
      },
      _count: true,
      _sum: {
        amount_final: true,
        fees: true
      }
    });

    return {
      // ✅ Détails des points
      points: {
        total_earned: totalPointsEarned,           // Total gagné historique
        available: availablePoints,                 // Disponible actuellement
        withdrawn: pointsWithdrawn,                 // Retiré via paiements
        liability: availablePoints                  // = available (dette envers utilisateurs)
      },
      // Paiements
      payments: {
        pending: backlogByStatus.find(p => p.status === 'pending') || { _count: 0, _sum: { amount_requested: 0 } },
        processing: backlogByStatus.find(p => p.status === 'processing') || { _count: 0, _sum: { amount_requested: 0 } },
        completed_in_period: {
          count: completedInPeriod._count,
          amount: (completedInPeriod._sum?.amount_final || 0) / 100,  // FCFA
          fees: (completedInPeriod._sum?.fees || 0) / 100              // FCFA
        }
      },
      total_backlog_amount: backlogByStatus.reduce((sum, item) =>
        sum + (item._sum?.amount_requested || 0), 0
      ) / 100  // FCFA
    };
  }

  // ----------------------------------------------------------------
  // 1.4 SECURITY & FRAUD
  // ----------------------------------------------------------------

  async getSecurityFraud(dateRange: { from: Date; to: Date }) {
    const { from, to } = dateRange;

    // Tentatives d'inscription
    const registrationAttempts = await this.prisma.registrationAttempt.groupBy({
      by: ['status'],
      where: {
        created_at: { gte: from, lte: to }
      },
      _count: true
    });

    // Fraud score moyen (Prisma ignore automatiquement les nulls dans _avg)
    const fraudScoreAvg = await this.prisma.user.aggregate({
      _avg: {
        fraud_score: true
      }
    });

    // Events critiques non résolus
    const criticalEvents = await this.prisma.securityEvent.count({
      where: {
        severity: { in: ['high', 'critical'] },
        is_resolved: false,
        created_at: { gte: from, lte: to }
      }
    });

    // Comptes suspects (fraud_score >= 0.7)
    const suspiciousAccounts = await this.prisma.user.count({
      where: {
        fraud_score: { gte: 0.7 }
      }
    });

    return {
      registration_attempts: {
        success: registrationAttempts.find(r => r.status === 'success')?._count || 0,
        failed: registrationAttempts.find(r => r.status === 'failed')?._count || 0,
        blocked: registrationAttempts.find(r => r.status === 'blocked')?._count || 0
      },
      fraud_score_avg: Math.round((fraudScoreAvg._avg?.fraud_score || 0) * 100) / 100,
      critical_events: criticalEvents,
      suspicious_accounts: suspiciousAccounts
    };
  }

  // ----------------------------------------------------------------
  // 1.5 SYSTEM HEALTH
  // ----------------------------------------------------------------

  async getSystemHealth() {
    const now = new Date();
    const hourAgo = subDays(now, 1/24);

    // API calls (via ActionLog)
    const apiCalls = await this.prisma.actionLog.count({
      where: {
        created_at: { gte: hourAgo }
      }
    });

    // Error rate (via SecurityEvent)
    const errors = await this.prisma.securityEvent.count({
      where: {
        event_type: 'error',
        created_at: { gte: hourAgo }
      }
    });

    const errorRate = apiCalls > 0 ? Math.round((errors / apiCalls) * 10000) / 100 : 0;

    // Paiements en retard (> 48h)
    const delayedPayments = await this.prisma.paymentRequest.count({
      where: {
        status: 'pending',
        requested_at: { lte: subDays(now, 2) }
      }
    });

    return {
      api_calls_last_hour: apiCalls,
      error_rate: errorRate,
      latency_ms: 250,  // Simulé - à connecter à APM
      uptime_percentage: 99.9,
      delayed_queues: {
        payments: delayedPayments
      }
    };
  }

  // ================================================================
  // 2. USER ANALYTICS
  // ================================================================

  async getUserOnboardingFunnel() {
    const thirtyDaysAgo = subDays(new Date(), 30);

    const [
      totalRegistrations,
      emailVerified,
      phoneVerified,
      completedFirstSurvey
    ] = await Promise.all([
      this.prisma.user.count({
        where: { created_at: { gte: thirtyDaysAgo } }
      }),
      this.prisma.user.count({
        where: {
          created_at: { gte: thirtyDaysAgo },
          email_verified: true
        }
      }),
      this.prisma.user.count({
        where: {
          created_at: { gte: thirtyDaysAgo },
          phone_verified: true
        }
      }),
      this.prisma.user.count({
        where: {
          created_at: { gte: thirtyDaysAgo },
          user_surveys: {
            some: { status: 'completed' }
          }
        }
      })
    ]);

    return {
      period: '30_days',
      funnel: {
        registrations: totalRegistrations,
        email_verified: emailVerified,
        phone_verified: phoneVerified,
        first_survey_completed: completedFirstSurvey
      },
      conversion_rates: {
        registration_to_email: totalRegistrations > 0
          ? Math.round((emailVerified / totalRegistrations) * 1000) / 10
          : 0,
        email_to_phone: emailVerified > 0
          ? Math.round((phoneVerified / emailVerified) * 1000) / 10
          : 0,
        phone_to_survey: phoneVerified > 0
          ? Math.round((completedFirstSurvey / phoneVerified) * 1000) / 10
          : 0,
        overall: totalRegistrations > 0
          ? Math.round((completedFirstSurvey / totalRegistrations) * 1000) / 10
          : 0
      }
    };
  }

  async getUserSegmentation() {
    // Par activité (optimisé avec SQL)
    const byActivity = await this.prisma.$queryRaw<any[]>`
      SELECT
        CASE
          WHEN last_login_at > NOW() - INTERVAL '7 days' THEN 'active'
        WHEN last_login_at > NOW() - INTERVAL '30 days' THEN 'inactive'
        ELSE 'dormant'
      END as segment,
        COUNT(*)::int as count,
        AVG(total_points)::float as avg_points,
        AVG(level)::float as avg_level
      FROM users
      GROUP BY segment
    `;

    // Par niveau
    const byLevel = await this.prisma.$queryRaw<any[]>`
      SELECT
        level,
        COUNT(*)::int as count,
        AVG(total_points)::float as avg_points
      FROM users
      GROUP BY level
      ORDER BY level
    `;

    // Par pays (top 10)
    const byCountry = await this.prisma.$queryRaw<any[]>`
      SELECT
        c.name as country,
        COUNT(u.id)::int as count,
        AVG(u.total_points)::float as avg_points
      FROM users u
        LEFT JOIN countries c ON u.country_id = c.id
      WHERE u.country_id IS NOT NULL
      GROUP BY c.name
      ORDER BY count DESC
        LIMIT 10
    `;

    // Formatter les résultats
    const formattedByActivity = {
      active: 0,
      inactive: 0,
      dormant: 0
    };

    byActivity.forEach(item => {
      formattedByActivity[item.segment as keyof typeof formattedByActivity] = Number(item.count);
    });

    return {
      by_activity: formattedByActivity,
      by_level: byLevel.map(item => ({
        level: item.level,
        count: Number(item.count),
        avg_points: Math.round(Number(item.avg_points || 0))
      })),
      by_country: byCountry.map(item => ({
        country: item.country || 'Non spécifié',
        count: Number(item.count),
        avg_points: Math.round(Number(item.avg_points || 0))
      })),
      total_users: await this.prisma.user.count()
    };
  }

  async getUserRetentionCohorts() {
    const cohorts: Array<{
      cohort: string;
      size: number;
      retention: Array<{ week: number; active: number; percentage: number }>;
    }> = [];

    // Cohortes des 8 dernières semaines
    for (let week = 0; week < 8; week++) {
      const cohortStart = startOfWeek(subDays(new Date(), week * 7));
      const cohortEnd = endOfDay(addDays(cohortStart, 6));

      const cohortUsers = await this.prisma.user.findMany({
        where: {
          created_at: {
            gte: cohortStart,
            lte: cohortEnd
          }
        },
        select: { id: true }
      });

      const userIds = cohortUsers.map(u => u.id);

      // Rétention pour chaque semaine
      const retentionWeeks: Array<{ week: number; active: number; percentage: number }> = [];

      for (let retWeek = 0; retWeek <= week; retWeek++) {
        const checkStart = addDays(cohortStart, retWeek * 7);
        const checkEnd = addDays(checkStart, 6);

        const activeCount = await this.prisma.user.count({
          where: {
            id: { in: userIds },
            last_login_at: {
              gte: checkStart,
              lte: checkEnd
            }
          }
        });

        retentionWeeks.push({
          week: retWeek,
          active: activeCount,
          percentage: userIds.length > 0
            ? Math.round((activeCount / userIds.length) * 1000) / 10
            : 0
        });
      }

      cohorts.push({
        cohort: format(cohortStart, 'yyyy-MM-dd'),
        size: userIds.length,
        retention: retentionWeeks
      });
    }

    return { cohorts };
  }

  async getUserValue() {
    // ✅ Distribution optimisée avec SQL
    const distribution = await this.prisma.$queryRaw<any[]>`
      WITH ranges AS (
        SELECT
          CASE
            WHEN total_points = 0 THEN '0'
            WHEN total_points < 100 THEN '1-99'
            WHEN total_points < 500 THEN '100-499'
            WHEN total_points < 1000 THEN '500-999'
            WHEN total_points < 5000 THEN '1000-4999'
            ELSE '5000+'
            END as range,
          total_points
        FROM users
      )
      SELECT
        range as points_range,
        COUNT(*)::int as count,
        AVG(total_points)::float as avg_points
      FROM ranges
      GROUP BY range
      ORDER BY
        CASE range
        WHEN '0' THEN 1
        WHEN '1-99' THEN 2
        WHEN '100-499' THEN 3
        WHEN '500-999' THEN 4
        WHEN '1000-4999' THEN 5
        ELSE 6
      END
    `;

    // Stats globales
    const globalStats = await this.prisma.user.aggregate({
      _sum: {
        total_points: true,
        available_points: true
      },
      _avg: {
        total_points: true
      }
    });

    // LTV (users créés il y a plus de 30 jours)
    const ltv = await this.prisma.user.aggregate({
      where: {
        created_at: { lt: subDays(new Date(), 30) }
      },
      _avg: {
        total_points: true
      }
    });

    return {
      total_points_earned: globalStats._sum?.total_points || 0,
      total_points_available: globalStats._sum?.available_points || 0,
      avg_points_per_user: Math.round(globalStats._avg?.total_points || 0),
      ltv_points: Math.round(ltv._avg?.total_points || 0),
      distribution: distribution.map(item => ({
        range: item.points_range,
        count: Number(item.count),
        avg_points: Math.round(Number(item.avg_points || 0))
      }))
    };
  }

  // ================================================================
  // 3. PAYMENTS
  // ================================================================

  async getPaymentBacklog() {
    try {
      // ✅ Backlog actuel (sans filtre de période)
      const backlogByStatus = await this.prisma.paymentRequest.groupBy({
        by: ['status'],
        where: {
          status: { in: ['pending', 'processing'] }
        },
        _count: true,
        _sum: {
          amount_requested: true
        }
      });

      // Âge des demandes en attente
      const now = new Date();
      const pendingRequests = await this.prisma.paymentRequest.findMany({
        where: {
          status: 'pending'
        },
        select: {
          id: true,
          requested_at: true,
          amount_requested: true,
          user: {
            select: {
              email: true,
              fraud_score: true
            }
          }
        }
      });

      const ageDistribution = {
        'less_24h': { count: 0, total_amount: 0 },
        '24_48h': { count: 0, total_amount: 0 },
        '2_7_days': { count: 0, total_amount: 0 },
        'more_7_days': { count: 0, total_amount: 0 }
      };

      pendingRequests.forEach(req => {
        const ageMs = now.getTime() - req.requested_at.getTime();
        const ageDays = ageMs / (1000 * 60 * 60 * 24);
        const amount = req.amount_requested || 0;

        if (ageDays < 1) {
          ageDistribution['less_24h'].count++;
          ageDistribution['less_24h'].total_amount += amount;
        } else if (ageDays < 2) {
          ageDistribution['24_48h'].count++;
          ageDistribution['24_48h'].total_amount += amount;
        } else if (ageDays < 7) {
          ageDistribution['2_7_days'].count++;
          ageDistribution['2_7_days'].total_amount += amount;
        } else {
          ageDistribution['more_7_days'].count++;
          ageDistribution['more_7_days'].total_amount += amount;
        }
      });

      const formattedAgeDistribution = Object.entries(ageDistribution).map(([age_range, data]) => ({
        age_range,
        count: data.count,
        total_amount: data.total_amount / 100
      }));

      const totalBacklog = backlogByStatus
        .reduce((sum, b) => sum + (b._sum?.amount_requested || 0), 0) / 100;

      return {
        by_status: backlogByStatus.map(item => ({
          status: item.status,
          count: item._count,
          total_amount: (item._sum?.amount_requested || 0) / 100
        })),
        pending_age_distribution: formattedAgeDistribution,
        total_backlog: totalBacklog,
        total_pending: pendingRequests.length
      };
    } catch (error) {
      this.logger.error('❌ Error in getPaymentBacklog:', error);
      return {
        by_status: [],
        pending_age_distribution: [],
        total_backlog: 0,
        total_pending: 0
      };
    }
  }

  async getPaymentSLA() {
    try {
      const targetHours = 48;

      // Récupérer les paiements complétés
      const completedPayments = await this.prisma.paymentRequest.findMany({
        where: {
          status: 'completed'
        },
        select: {
          id: true,
          requested_at: true,
          completed_at: true
        },
        orderBy: {
          completed_at: 'desc'
        },
        take: 1000
      });

      // Filtrer ceux avec dates valides
      const validPayments = completedPayments.filter(
        p => p.completed_at !== null && p.requested_at !== null
      );

      let withinSLA = 0;
      let breachedSLA = 0;

      validPayments.forEach(payment => {
        if (!payment.completed_at || !payment.requested_at) return;

        const processingMs = payment.completed_at.getTime() - payment.requested_at.getTime();
        const processingHours = processingMs / (1000 * 60 * 60);

        if (processingHours <= targetHours) {
          withinSLA++;
        } else {
          breachedSLA++;
        }
      });

      const totalProcessed = withinSLA + breachedSLA;
      const slaComplianceRate = totalProcessed > 0
        ? Math.round((withinSLA / totalProcessed) * 1000) / 10
        : 100;

      // Paiements à risque (processing depuis > 36h)
      const riskThreshold = new Date(Date.now() - (36 * 60 * 60 * 1000));

      const atRisk = await this.prisma.paymentRequest.count({
        where: {
          status: 'processing',
          requested_at: { lte: riskThreshold }
        }
      });

      return {
        sla_target_hours: targetHours,
        sla_compliance_rate: slaComplianceRate,
        within_sla_count: withinSLA,
        breached_count: breachedSLA,
        at_risk_count: atRisk,
        total_evaluated: totalProcessed
      };
    } catch (error) {
      this.logger.error('❌ Error in getPaymentSLA:', error);
      return {
        sla_target_hours: 48,
        sla_compliance_rate: 100,
        within_sla_count: 0,
        breached_count: 0,
        at_risk_count: 0,
        total_evaluated: 0
      };
    }
  }

  async getPaymentRisk() {
    try {
      const thirtyDaysAgo = subDays(new Date(), 30);

      // Utilisateurs avec beaucoup de demandes
      const highRiskUsers = await this.prisma.user.findMany({
        where: {
          payment_requests: {
            some: {
              requested_at: { gte: thirtyDaysAgo }
            }
          }
        },
        select: {
          id: true,
          firstname: true,
          lastname: true,
          email: true,
          fraud_score: true,
          payment_requests: {
            where: {
              requested_at: { gte: thirtyDaysAgo }
            },
            select: {
              amount_requested: true
            }
          }
        },
        take: 100
      });

      const riskAnalysis = highRiskUsers
        .map(user => {
          const requests = user.payment_requests;
          const totalRequested = requests.reduce((sum, r) => sum + r.amount_requested, 0);

          return {
            id: user.id,
            name: `${user.firstname} ${user.lastname}`,
            email: user.email,
            fraud_score: user.fraud_score,
            request_count: requests.length,
            total_requested: totalRequested / 100
          };
        })
        .filter(user => user.request_count > 3 || user.total_requested > 500)
        .sort((a, b) => b.total_requested - a.total_requested)
        .slice(0, 20);

      // Détecter les numéros de téléphone dupliqués
      const duplicatePhones = await this.prisma.$queryRaw<any[]>`
        SELECT
          phone,
          COUNT(*) as user_count,
          STRING_AGG(email, ', ') as emails
        FROM users
        WHERE phone IS NOT NULL
          AND phone <> ''
        GROUP BY phone
        HAVING COUNT(*) > 1
        ORDER BY user_count DESC
          LIMIT 20
      `;

      return {
        high_risk_users: riskAnalysis,
        total_high_risk: riskAnalysis.length,
        duplicate_phone_numbers: duplicatePhones.map(item => ({
          phone: item.phone,
          user_count: Number(item.user_count),
          emails: item.emails
        }))
      };
    } catch (error) {
      this.logger.error('❌ Error in getPaymentRisk:', error);
      return {
        high_risk_users: [],
        total_high_risk: 0,
        duplicate_phone_numbers: []
      };
    }
  }

  async getPaymentCosts() {
    try {
      const now = new Date();
      const monthStart = startOfMonth(now);

      const completedPayments = await this.prisma.paymentRequest.findMany({
        where: {
          status: 'completed',
          completed_at: { gte: monthStart }
        },
        include: {
          payment_method: {
            select: {
              id: true,
              name: true,
              provider: true
            }
          }
        }
      });

      // Calculer les coûts par provider
      const costsByProvider = new Map<number, {
        provider: string;
        method: string;
        transactions: number;
        gross_amount: number;
        fees: number;
        net_amount: number;
      }>();

      completedPayments.forEach(payment => {
        const methodId = payment.payment_method_id;
        const existing = costsByProvider.get(methodId);

        const grossAmount = (payment.amount_final || 0) / 100;
        const feesAmount = (payment.fees || 0) / 100;
        const netAmount = grossAmount - feesAmount;

        if (existing) {
          existing.transactions++;
          existing.gross_amount += grossAmount;
          existing.fees += feesAmount;
          existing.net_amount += netAmount;
        } else {
          costsByProvider.set(methodId, {
            provider: payment.payment_method?.provider || 'Unknown',
            method: payment.payment_method?.name || 'Unknown',
            transactions: 1,
            gross_amount: grossAmount,
            fees: feesAmount,
            net_amount: netAmount
          });
        }
      });

      const costsWithFeeRate = Array.from(costsByProvider.values()).map(item => ({
        ...item,
        avg_fee_rate: item.gross_amount > 0
          ? Math.round((item.fees / item.gross_amount) * 10000) / 100
          : 0
      }));

      // Trend (simplifié par jour)
      const thirtyDaysAgo = subDays(now, 30);
      const trendPayments = await this.prisma.paymentRequest.findMany({
        where: {
          status: 'completed',
          completed_at: { gte: thirtyDaysAgo, lte: now }
        },
        select: {
          completed_at: true,
          amount_final: true,
          fees: true
        },
        orderBy: {
          completed_at: 'asc'
        }
      });

      const trendByDay = new Map<string, { amount: number; fees: number }>();

      trendPayments.forEach(payment => {
        if (!payment.completed_at) return;

        const dateKey = format(payment.completed_at, 'yyyy-MM-dd');
        const existing = trendByDay.get(dateKey);

        const amount = (payment.amount_final || 0) / 100;
        const fees = (payment.fees || 0) / 100;

        if (existing) {
          existing.amount += amount;
          existing.fees += fees;
        } else {
          trendByDay.set(dateKey, { amount, fees });
        }
      });

      const costTrend = Array.from(trendByDay.entries())
        .map(([date, data]) => ({
          date,
          amount: Math.round(data.amount * 100) / 100,
          fees: Math.round(data.fees * 100) / 100
        }))
        .sort((a, b) => a.date.localeCompare(b.date));

      return {
        current_month: {
          total_paid: Math.round(costsWithFeeRate.reduce((sum, c) => sum + c.gross_amount, 0) * 100) / 100,
          total_fees: Math.round(costsWithFeeRate.reduce((sum, c) => sum + c.fees, 0) * 100) / 100,
          net_paid: Math.round(costsWithFeeRate.reduce((sum, c) => sum + c.net_amount, 0) * 100) / 100
        },
        by_provider: costsWithFeeRate,
        trend: costTrend
      };
    } catch (error) {
      this.logger.error('❌ Error in getPaymentCosts:', error);
      return {
        current_month: {
          total_paid: 0,
          total_fees: 0,
          net_paid: 0
        },
        by_provider: [],
        trend: []
      };
    }
  }

  // ================================================================
  // 4. FRAUD & SECURITY
  // ================================================================

  async getFraudAnomalies() {
    const now = new Date();
    const dayAgo = subDays(now, 1);

    // Multi-comptes par device fingerprint
    const multiAccounts = await this.prisma.$queryRaw<any[]>`
      SELECT
        df.fingerprint_hash,
        COUNT(DISTINCT u.id)::int as account_count,
        STRING_AGG(u.email, ', ') as emails
      FROM device_fingerprints df
             INNER JOIN users u ON u.device_fingerprint_id = df.id
      GROUP BY df.fingerprint_hash
      HAVING COUNT(DISTINCT u.id) > 1
      ORDER BY account_count DESC
        LIMIT 20
    `;

    // Burst registrations par IP
    const burstRegistrations = await this.prisma.$queryRaw<any[]>`
      SELECT
        ip_address,
        COUNT(*)::int as attempt_count,
        COUNT(DISTINCT email)::int as unique_emails
      FROM registration_attempts
      WHERE created_at >= ${dayAgo}
      GROUP BY ip_address
      HAVING COUNT(*) > 5
      ORDER BY attempt_count DESC
        LIMIT 20
    `;

    // Sessions à risque
    const riskySessions = await this.prisma.userSession.count({
      where: {
        is_suspicious: true,
        is_active: true
      }
    });

    return {
      multi_accounts: multiAccounts.map(item => ({
        fingerprint_hash: item.fingerprint_hash,
        account_count: Number(item.account_count),
        emails: item.emails
      })),
      burst_registrations: burstRegistrations.map(item => ({
        ip_address: item.ip_address,
        attempt_count: Number(item.attempt_count),
        unique_emails: Number(item.unique_emails)
      })),
      risky_sessions_count: riskySessions,
      summary: {
        total_multi_accounts: multiAccounts.length,
        total_burst_ips: burstRegistrations.length,
        active_risky_sessions: riskySessions
      }
    };
  }

  async getFraudHeatmap() {
    // Heatmap des tentatives bloquées (7 derniers jours)
    const blockedAttempts = await this.prisma.$queryRaw<any[]>`
      SELECT
        EXTRACT(DOW FROM created_at)::int as day_of_week,
        EXTRACT(HOUR FROM created_at)::int as hour,
        COUNT(*)::int as blocked_count
      FROM registration_attempts
      WHERE status = 'blocked'
        AND created_at >= ${subDays(new Date(), 7)}
      GROUP BY day_of_week, hour
      ORDER BY day_of_week, hour
    `;

    // Formatter pour la heatmap
    const heatmap = Array(7).fill(null).map(() => Array(24).fill(0));

    blockedAttempts.forEach(item => {
      if (item.day_of_week !== null && item.hour !== null) {
        heatmap[Number(item.day_of_week)][Number(item.hour)] = Number(item.blocked_count);
      }
    });

    // Peak times
    let maxCount = 0;
    let peakHour: number | null = null;
    let peakDay: number | null = null;

    blockedAttempts.forEach(item => {
      if (Number(item.blocked_count) > maxCount) {
        maxCount = Number(item.blocked_count);
        peakHour = Number(item.hour);
        peakDay = Number(item.day_of_week);
      }
    });

    const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

    return {
      blocked_attempts_heatmap: heatmap,
      peak_fraud_times: {
        hour: peakHour,
        day: peakDay !== null ? days[peakDay] : null,
        count: maxCount
      }
    };
  }

  async getUserFraudScores() {
    // ✅ Distribution optimisée avec SQL
    const scoreDistribution = await this.prisma.$queryRaw<any[]>`
      SELECT
        CASE
          WHEN fraud_score IS NULL THEN 'unknown'
          WHEN fraud_score < 0.2 THEN 'low'
          WHEN fraud_score < 0.5 THEN 'medium'
          WHEN fraud_score < 0.8 THEN 'high'
          ELSE 'critical'
          END as risk_level,
        COUNT(*)::int as count,
        AVG(fraud_score)::float as avg_score
      FROM users
      GROUP BY
        CASE
        WHEN fraud_score IS NULL THEN 'unknown'
        WHEN fraud_score < 0.2 THEN 'low'
        WHEN fraud_score < 0.5 THEN 'medium'
        WHEN fraud_score < 0.8 THEN 'high'
        ELSE 'critical'
      END
    `;

    // Top utilisateurs suspects
    const suspiciousUsers = await this.prisma.user.findMany({
      where: {
        fraud_score: { gte: 0.7 }
      },
      select: {
        id: true,
        email: true,
        firstname: true,
        lastname: true,
        fraud_score: true,
        created_at: true
      },
      orderBy: {
        fraud_score: 'desc'
      },
      take: 20
    });

    return {
      distribution: scoreDistribution.map(item => ({
        risk_level: item.risk_level,
        count: Number(item.count),
        avg_score: Math.round((Number(item.avg_score || 0)) * 100) / 100
      })),
      suspicious_users: suspiciousUsers
    };
  }

  // ================================================================
  // 5. REALTIME METRICS
  // ================================================================

  async getRealtimeMetrics() {
    const now = new Date();
    const fiveMinutesAgo = subDays(now, 5/1440);

    const [onlineUsers, activeResponses, newRegistrations] = await Promise.all([
      this.prisma.userSession.count({
        where: {
          is_active: true,
          last_activity: { gte: fiveMinutesAgo }
        }
      }),
      this.prisma.userSurvey.count({
        where: {
          status: 'in_progress',
          started_at: { gte: fiveMinutesAgo }
        }
      }),
      this.prisma.user.count({
        where: {
          created_at: { gte: fiveMinutesAgo }
        }
      })
    ]);

    return {
      timestamp: now,
      metrics: {
        online_users: onlineUsers,
        active_responses: activeResponses,
        new_registrations: newRegistrations
      }
    };
  }

  async getRealtimeAlerts() {
    const alerts: Array<{
      id: string;
      type: string;
      severity: string;
      title: string;
      message: string;
      created_at: Date;
    }> = [];

    // Alertes de sécurité
    const securityEvents = await this.prisma.securityEvent.findMany({
      where: {
        severity: { in: ['high', 'critical'] },
        is_resolved: false
      },
      orderBy: { created_at: 'desc' },
      take: 5
    });

    securityEvents.forEach(event => {
      alerts.push({
        id: `security_${event.id}`,
        type: 'security',
        severity: event.severity,
        title: event.event_type,
        message: event.description,
        created_at: event.created_at
      });
    });

    // Alerte SLA paiements
    const delayedPayments = await this.prisma.paymentRequest.count({
      where: {
        status: 'pending',
        requested_at: { lte: subDays(new Date(), 2) }
      }
    });

    if (delayedPayments > 0) {
      alerts.push({
        id: 'payment_sla',
        type: 'payment',
        severity: delayedPayments > 10 ? 'high' : 'medium',
        title: 'SLA Breach',
        message: `${delayedPayments} payment requests exceed 48h SLA`,
        created_at: new Date()
      });
    }

    // Alerte fraud
    const highFraudScore = await this.prisma.user.count({
      where: {
        fraud_score: { gte: 0.8 },
        created_at: { gte: subDays(new Date(), 1) }
      }
    });

    if (highFraudScore > 0) {
      alerts.push({
        id: 'fraud_high',
        type: 'fraud',
        severity: 'high',
        title: 'High Fraud Risk',
        message: `${highFraudScore} new users with high fraud scores detected`,
        created_at: new Date()
      });
    }

    return alerts;
  }

  // ================================================================
  // 6. PREDICTIONS & PROJECTIONS
  // ================================================================

  async getPaymentForecast(months: number = 6) {
    try {
      const threeMonthsAgo = subMonths(new Date(), 3);

      const historicalPayments = await this.prisma.paymentRequest.findMany({
        where: {
          status: 'completed',
          requested_at: { gte: threeMonthsAgo }
        },
        select: {
          requested_at: true,
          amount_requested: true
        },
        orderBy: {
          requested_at: 'asc'
        }
      });

      // Grouper par mois
      const byMonth = new Map<string, { count: number; total: number }>();

      historicalPayments.forEach(payment => {
        if (!payment.requested_at) return;

        const monthKey = format(payment.requested_at, 'yyyy-MM');
        const amount = (payment.amount_requested || 0) / 100;

        const existing = byMonth.get(monthKey);
        if (existing) {
          existing.count++;
          existing.total += amount;
        } else {
          byMonth.set(monthKey, { count: 1, total: amount });
        }
      });

      const historicalData = Array.from(byMonth.entries())
        .map(([month, data]) => ({
          month: new Date(month + '-01'),
          total_amount: Math.round(data.total),
          request_count: data.count
        }))
        .sort((a, b) => a.month.getTime() - b.month.getTime());

      // ✅ Régression linéaire
      const monthlyAmounts = historicalData.map(d => d.total_amount);
      const trend = this.calculateLinearTrend(monthlyAmounts);

      // Projections
      const projections: any[] = [];
      for (let i = 1; i <= months; i++) {
        const projectedAmount = trend.intercept + trend.slope * (historicalData.length + i);

        projections.push({
          month: addMonths(new Date(), i),
          estimated_amount: Math.max(0, Math.round(projectedAmount)),
          confidence: Math.max(0.3, 0.9 - (i * 0.1))
        });
      }

      return {
        historical: historicalData,
        projections,
        trend: {
          direction: trend.slope > 0 ? 'increasing' : trend.slope < 0 ? 'decreasing' : 'stable',
          monthly_change: Math.round(trend.slope)
        }
      };
    } catch (error) {
      this.logger.error('❌ Error in getPaymentForecast:', error);
      return {
        historical: [],
        projections: [],
        trend: { direction: 'stable', monthly_change: 0 }
      };
    }
  }

  async getPointsProjection() {
    try {
      const thirtyDaysAgo = subDays(new Date(), 30);

      const dailyPoints = await this.prisma.userSurvey.findMany({
        where: {
          status: 'completed',
          completed_at: { gte: thirtyDaysAgo }
        },
        select: {
          completed_at: true,
          points_awarded: true
        }
      });

      // Grouper par jour
      const pointsByDay = new Map<string, number>();

      dailyPoints.forEach(item => {
        if (!item.completed_at) return;

        const dateKey = format(item.completed_at, 'yyyy-MM-dd');
        const points = item.points_awarded || 0;

        pointsByDay.set(dateKey, (pointsByDay.get(dateKey) || 0) + points);
      });

      const totalPoints = Array.from(pointsByDay.values()).reduce((sum, val) => sum + val, 0);
      const avgDailyPoints = pointsByDay.size > 0 ? totalPoints / pointsByDay.size : 0;

      // Facteur de croissance
      const [currentMAU, previousMAU] = await Promise.all([
        this.prisma.user.count({
          where: { last_login_at: { gte: subDays(new Date(), 30) } }
        }),
        this.prisma.user.count({
          where: {
            last_login_at: {
              gte: subDays(new Date(), 60),
              lt: subDays(new Date(), 30)
            }
          }
        })
      ]);

      const growthFactor = previousMAU > 0 ? (currentMAU - previousMAU) / previousMAU : 0;

      return {
        current_daily_avg: Math.round(avgDailyPoints),
        growth_factor: Math.round(growthFactor * 100) / 100,
        projections: {
          next_30_days: Math.round(avgDailyPoints * 30 * (1 + growthFactor)),
          next_90_days: Math.round(avgDailyPoints * 90 * (1 + growthFactor * 2)),
          next_180_days: Math.round(avgDailyPoints * 180 * (1 + growthFactor * 3))
        }
      };
    } catch (error) {
      this.logger.error('❌ Error in getPointsProjection:', error);
      return {
        current_daily_avg: 0,
        growth_factor: 0,
        projections: {
          next_30_days: 0,
          next_90_days: 0,
          next_180_days: 0
        }
      };
    }
  }

  async simulateBudgetImpact(additionalUsers: number) {
    const userMetrics = await this.prisma.user.aggregate({
      _avg: { total_points: true }
    });

    const avgPointsPerUser = userMetrics._avg?.total_points || 0;

    // Taux de participation
    const [totalUsers, activeUsers] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({
        where: {
          user_surveys: {
            some: { status: 'completed' }
          }
        }
      })
    ]);

    const participationRate = totalUsers > 0 ? activeUsers / totalUsers : 0.5;

    return {
      additional_users: additionalUsers,
      estimated_active_users: Math.round(additionalUsers * participationRate),
      estimated_points_cost: Math.round(additionalUsers * avgPointsPerUser * participationRate),
      estimated_payout_cost: Math.round(additionalUsers * avgPointsPerUser * participationRate * 0.7),
      assumptions: {
        avg_points_per_user: Math.round(avgPointsPerUser),
        participation_rate: Math.round(participationRate * 100) / 100,
        payout_conversion_rate: 0.7
      }
    };
  }

  // ================================================================
  // 7. ANOMALY DETECTION
  // ================================================================

  async detectAnomalies() {
    const [surveys, payments, fraud] = await Promise.all([
      this.detectSurveyAnomalies(),
      this.detectPaymentAnomalies(),
      this.detectFraudPatterns()
    ]);

    return {
      timestamp: new Date(),
      anomalies: {
        surveys,
        payments,
        fraud
      },
      total_anomalies: surveys.length + payments.length + fraud.length
    };
  }

  private async detectSurveyAnomalies() {
    const anomalies: any[] = [];

    // 1. Sondages actifs avec très peu de participation
    const lowParticipationSurveys = await this.prisma.survey.findMany({
      where: {
        status: 'active',
        created_at: { lt: subDays(new Date(), 7) },  // Actifs depuis plus de 7 jours
        current_participants: { lt: 10 }  // Moins de 10 participants
      },
      select: {
        id: true,
        title: true,
        current_participants: true,
        max_participants: true,
        created_at: true
      },
      take: 10
    });

    lowParticipationSurveys.forEach(survey => {
      anomalies.push({
        type: 'low_participation',
        severity: 'medium',
        entity: 'survey',
        entity_id: survey.id,
        message: `Survey "${survey.title}" active for 7+ days but only ${survey.current_participants} participants`,
        value: survey.current_participants
      });
    });

    // 2. Sondages avec taux de complétion bas (< 20%)
    const surveyStats = await this.prisma.$queryRaw<any[]>`
      SELECT
        s.id,
        s.title,
        COUNT(us.id) as total_attempts,
        COUNT(CASE WHEN us.status = 'completed' THEN 1 END) as completed,
        ROUND((COUNT(CASE WHEN us.status = 'completed' THEN 1 END)::float / NULLIF(COUNT(us.id), 0)) * 100, 2) as completion_rate
      FROM surveys s
             INNER JOIN user_surveys us ON us.survey_id = s.id
      WHERE s.status = 'active'
        AND us.started_at >= ${subDays(new Date(), 30)}
      GROUP BY s.id, s.title
      HAVING COUNT(us.id) > 10
         AND (COUNT(CASE WHEN us.status = 'completed' THEN 1 END)::float / NULLIF(COUNT(us.id), 0)) < 0.2
        LIMIT 10
    `;

    surveyStats.forEach(item => {
      anomalies.push({
        type: 'low_completion',
        severity: 'medium',
        entity: 'survey',
        entity_id: item.id,
        message: `Survey "${item.title}" has low completion rate: ${item.completion_rate}%`,
        value: Number(item.completion_rate)
      });
    });

    // 3. Réponses trop rapides (< 30 secondes)
    const suspiciousCompletions = await this.prisma.$queryRaw<any[]>`
      SELECT
        survey_id,
        COUNT(*) as count
      FROM user_surveys
      WHERE status = 'completed'
        AND duration_seconds < 30
        AND completed_at >= ${subDays(new Date(), 7)}
      GROUP BY survey_id
      HAVING COUNT(*) > 5
    `;

    for (const item of suspiciousCompletions) {
      const survey = await this.prisma.survey.findUnique({
        where: { id: item.survey_id },
        select: { title: true }
      });

      anomalies.push({
        type: 'suspicious_completion_time',
        severity: 'high',
        entity: 'survey',
        entity_id: item.survey_id,
        message: `Survey "${survey?.title}" has ${item.count} completions under 30 seconds`,
        value: Number(item.count)
      });
    }

    return anomalies;
  }

  private async detectPaymentAnomalies() {
    const anomalies: any[] = [];
    const now = new Date();

    // Montants anormalement élevés (> moyenne + 2σ)
    const stats = await this.prisma.paymentRequest.aggregate({
      where: {
        status: 'completed',
        completed_at: { gte: subDays(now, 30) }
      },
      _avg: { amount_final: true }
    });

    const avg = stats._avg?.amount_final || 0;

    const amounts = await this.prisma.paymentRequest.findMany({
      where: {
        status: 'completed',
        completed_at: { gte: subDays(now, 30) }
      },
      select: { amount_final: true }
    });

    const stdDev = this.calculateStandardDeviation(amounts.map(a => a.amount_final || 0));
    const threshold = avg + (2 * stdDev);

    const highAmounts = await this.prisma.paymentRequest.findMany({
      where: {
        status: 'pending',
        amount_requested: { gt: threshold }
      },
      include: {
        user: {
          select: {
            email: true,
            fraud_score: true
          }
        }
      },
      take: 10
    });

    highAmounts.forEach(payment => {
      anomalies.push({
        type: 'high_payment_amount',
        severity: 'medium',
        entity: 'payment',
        entity_id: payment.id,
        message: `Payment request of ${payment.amount_requested / 100} FCFA exceeds threshold`,
        value: payment.amount_requested / 100
      });
    });

    return anomalies;
  }

  private async detectFraudPatterns() {
    const anomalies: any[] = [];
    const now = new Date();
    const hourAgo = subDays(now, 1/24);

    // Pics d'inscriptions depuis une IP
    const ipSpikes = await this.prisma.registrationAttempt.groupBy({
      by: ['ip_address'],
      where: {
        created_at: { gte: hourAgo }
      },
      _count: true,
      having: {
        ip_address: { _count: { gt: 10 } }
      }
    });

    ipSpikes.forEach(spike => {
      anomalies.push({
        type: 'registration_spike',
        severity: 'critical',
        entity: 'ip_address',
        entity_id: spike.ip_address,
        message: `IP ${spike.ip_address} has ${spike._count} registration attempts in the last hour`,
        value: spike._count
      });
    });

    return anomalies;
  }

  // ================================================================
  // 8. SURVEY-SPECIFIC ANALYTICS (pour le controller)
  // ================================================================

  async getSurveyFunnel(surveyId: number) {
    try {
      const survey = await this.prisma.survey.findUnique({
        where: { id: surveyId },
        select: {
          id: true,
          title: true,
          max_participants: true,
          current_participants: true
        }
      });

      if (!survey) {
        return { error: 'Survey not found' };
      }

      // Compter par statut
      const byStatus = await this.prisma.userSurvey.groupBy({
        by: ['status'],
        where: { survey_id: surveyId },
        _count: true
      });

      const statusMap = byStatus.reduce((acc, item) => {
        acc[item.status] = item._count;
        return acc;
      }, {} as Record<string, number>);

      const totalStarted = Object.values(statusMap).reduce((sum, count) => sum + count, 0);

      return {
        survey: {
          id: survey.id,
          title: survey.title,
          max_participants: survey.max_participants,
          current_participants: survey.current_participants
        },
        funnel: {
          started: totalStarted,
          completed: statusMap['completed'] || 0,
          abandoned: statusMap['abandoned'] || 0,
          in_progress: statusMap['in_progress'] || 0,
          completion_rate: totalStarted > 0
            ? Math.round(((statusMap['completed'] || 0) / totalStarted) * 1000) / 10
            : 0
        }
      };
    } catch (error) {
      this.logger.error('❌ Error in getSurveyFunnel:', error);
      return { error: 'Internal server error' };
    }
  }

  async getSurveyCompletionHeatmap(surveyId: number | undefined) {
    try {
      if (!surveyId) {
        return { error: 'Survey ID is required' };
      }

      // Heatmap des complétions par jour/heure
      const completions = await this.prisma.$queryRaw<any[]>`
        SELECT
          EXTRACT(DOW FROM completed_at)::int as day_of_week,
          EXTRACT(HOUR FROM completed_at)::int as hour,
          COUNT(*)::int as completion_count
        FROM user_surveys
        WHERE survey_id = ${surveyId}
          AND status = 'completed'
          AND completed_at IS NOT NULL
        GROUP BY day_of_week, hour
        ORDER BY day_of_week, hour
      `;

      // Initialiser heatmap 7x24
      const heatmap = Array(7).fill(null).map(() => Array(24).fill(0));

      completions.forEach(item => {
        if (item.day_of_week !== null && item.hour !== null) {
          heatmap[Number(item.day_of_week)][Number(item.hour)] = Number(item.completion_count);
        }
      });

      return {
        survey_id: surveyId,
        heatmap,
        total_completions: completions.reduce((sum, item) => sum + Number(item.completion_count), 0)
      };
    } catch (error) {
      this.logger.error('❌ Error in getSurveyCompletionHeatmap:', error);
      return { error: 'Internal server error' };
    }
  }

  async getSurveyAudience(surveyId: number) {
    try {
      // Récupérer tous les participants du sondage
      const participants = await this.prisma.userSurvey.findMany({
        where: { survey_id: surveyId },
        select: {
          user: {
            select: {
              id: true,
              country_id: true,
              level: true,
              profession_id: true,
              education_level_id: true
            }
          }
        }
      });

      // Par pays
      const byCountry = new Map<number, number>();
      // Par niveau
      const byLevel = new Map<number, number>();
      // Par profession
      const byProfession = new Map<number, number>();
      // Par éducation
      const byEducation = new Map<number, number>();

      participants.forEach(p => {
        if (p.user) {
          if (p.user.country_id) {
            byCountry.set(p.user.country_id, (byCountry.get(p.user.country_id) || 0) + 1);
          }
          if (p.user.level) {
            byLevel.set(p.user.level, (byLevel.get(p.user.level) || 0) + 1);
          }
          if (p.user.profession_id) {
            byProfession.set(p.user.profession_id, (byProfession.get(p.user.profession_id) || 0) + 1);
          }
          if (p.user.education_level_id) {
            byEducation.set(p.user.education_level_id, (byEducation.get(p.user.education_level_id) || 0) + 1);
          }
        }
      });

      return {
        survey_id: surveyId,
        total_participants: participants.length,
        by_country: Array.from(byCountry.entries()).map(([id, count]) => ({ country_id: id, count })),
        by_level: Array.from(byLevel.entries()).map(([level, count]) => ({ level, count })),
        by_profession: Array.from(byProfession.entries()).map(([id, count]) => ({ profession_id: id, count })),
        by_education: Array.from(byEducation.entries()).map(([id, count]) => ({ education_level_id: id, count }))
      };
    } catch (error) {
      this.logger.error('❌ Error in getSurveyAudience:', error);
      return { error: 'Internal server error' };
    }
  }

  async getSurveyQuality(surveyId: number) {
    try {
      // Métriques de qualité
      const metrics = await this.prisma.userSurvey.aggregate({
        where: {
          survey_id: surveyId,
          status: 'completed'
        },
        _count: true,
        _avg: {
          duration_seconds: true,
          quality_score: true,
          completion_percent: true
        }
      });

      // Distribution des scores de qualité
      const qualityDistribution = await this.prisma.$queryRaw<any[]>`
        SELECT
          CASE
            WHEN quality_score IS NULL THEN 'unknown'
            WHEN quality_score < 0.3 THEN 'low'
            WHEN quality_score < 0.7 THEN 'medium'
            ELSE 'high'
            END as quality_level,
          COUNT(*)::int as count
        FROM user_surveys
        WHERE survey_id = ${surveyId}
          AND status = 'completed'
        GROUP BY quality_level
      `;

      // Réponses trop rapides (< 30 secondes)
      const tooFast = await this.prisma.userSurvey.count({
        where: {
          survey_id: surveyId,
          status: 'completed',
          duration_seconds: { lt: 30 }
        }
      });

      return {
        survey_id: surveyId,
        total_completed: metrics._count,
        avg_duration_seconds: Math.round(metrics._avg?.duration_seconds || 0),
        avg_quality_score: Math.round((metrics._avg?.quality_score || 0) * 100) / 100,
        avg_completion_percent: Math.round(metrics._avg?.completion_percent || 0),
        quality_distribution: qualityDistribution.map(item => ({
          level: item.quality_level,
          count: Number(item.count)
        })),
        suspicious_fast_completions: tooFast
      };
    } catch (error) {
      this.logger.error('❌ Error in getSurveyQuality:', error);
      return { error: 'Internal server error' };
    }
  }

  async streamAlerts() {
    // Cette méthode devrait retourner un Observable pour le SSE
    // Pour l'instant, on retourne les alertes actuelles
    return this.getRealtimeAlerts();
  }

  // ================================================================
  // UTILITY METHODS
  // ================================================================

  private getDateRange(period: string): { from: Date; to: Date } {
    const now = new Date();
    let from: Date;

    switch (period) {
      case 'today':
        from = startOfDay(now);
        break;
      case 'week':
        from = subDays(now, 7);
        break;
      case 'month':
        from = subDays(now, 30);
        break;
      case 'quarter':
        from = subDays(now, 90);
        break;
      case 'year':
        from = subDays(now, 365);
        break;
      default:
        from = startOfDay(now);
    }

    return { from, to: now };
  }

  private calculateLinearTrend(values: number[]): { slope: number; intercept: number } {
    const n = values.length;
    if (n < 2) return { slope: 0, intercept: values[0] || 0 };

    const sumX = values.reduce((sum, _, i) => sum + i, 0);
    const sumY = values.reduce((sum, val) => sum + val, 0);
    const sumXY = values.reduce((sum, val, i) => sum + (i * val), 0);
    const sumX2 = values.reduce((sum, _, i) => sum + (i * i), 0);

    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;

    return { slope, intercept };
  }

  private calculateStandardDeviation(values: number[]): number {
    if (values.length === 0) return 0;

    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const squaredDiffs = values.map(val => Math.pow(val - mean, 2));
    const avgSquaredDiff = squaredDiffs.reduce((sum, val) => sum + val, 0) / values.length;

    return Math.sqrt(avgSquaredDiff);
  }
}
