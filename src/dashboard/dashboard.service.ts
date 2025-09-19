// ================================================================
// DASHBOARD SERVICE COMPLET - BACKEND
// ================================================================
// Fichier: src/dashboard/dashboard.service.ts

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
  // 1. OVERVIEW (EXÉCUTIF)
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

    // Calcul des tendances vs période précédente
    const previousRange = this.getPreviousDateRange(period);
    const trends = await this.calculateTrends(dateRange, previousRange);

    return {
      period,
      generated_at: new Date(),
      metrics: {
        traffic,
        production,
        economy,
        security,
        health
      },
      trends,
      alerts: await this.getActiveAlerts()
    };
  }

  async getTrafficUsage(dateRange: { from: Date; to: Date }) {
    const { from, to } = dateRange;

    // DAU/WAU/MAU
    const [dau, wau, mau] = await Promise.all([
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: startOfDay(new Date()),
            lte: endOfDay(new Date())
          }
        }
      }),
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: subDays(new Date(), 7)
          }
        }
      }),
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: subDays(new Date(), 30)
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

    // Rétention J+1/J+7
    const retentionData = await this.calculateRetention();

    // Sessions actives maintenant
    const activeSessions = await this.prisma.userSession.count({
      where: {
        is_active: true,
        last_activity: {
          gte: subDays(new Date(), 0.01) // 15 minutes
        }
      }
    });

    return {
      dau,
      wau,
      mau,
      dau_wau_ratio: wau > 0 ? (dau / wau) : 0,
      wau_mau_ratio: mau > 0 ? (wau / mau) : 0,
      activation_rate: activationRate,
      retention: retentionData,
      active_sessions: activeSessions,
      new_users_today: await this.prisma.user.count({
        where: {
          created_at: {
            gte: startOfDay(new Date())
          }
        }
      })
    };
  }

  async getProductionQuality(dateRange: { from: Date; to: Date }) {
    const { from, to } = dateRange;

    // Surveys par statut
    const surveysByStatus = await this.prisma.survey.groupBy({
      by: ['status'],
      _count: true
    });

    const statusMap = surveysByStatus.reduce((acc, item) => {
      acc[item.status] = item._count;
      return acc;
    }, {} as Record<string, number>);

    // Métriques de complétion
    const completionMetrics = await this.prisma.userSurvey.aggregate({
      where: {
        started_at: { gte: from, lte: to }
      },
      _count: true,
      _avg: {
        completion_percent: true,
        duration_seconds: true,
        quality_score: true
      }
    });

    // Taux d'abandon
    const abandonRate = await this.prisma.userSurvey.count({
      where: {
        status: 'abandoned',
        started_at: { gte: from, lte: to }
      }
    });

    const totalStarted = await this.prisma.userSurvey.count({
      where: {
        started_at: { gte: from, lte: to }
      }
    });

    // Top surveys
    const topSurveys = await this.prisma.survey.findMany({
      where: {
        status: 'active'
      },
      select: {
        id: true,
        title: true,
        completion_rate: true,
        current_participants: true,
        max_participants: true
      },
      orderBy: {
        completion_rate: 'desc'
      },
      take: 5
    });

    return {
      surveys: {
        active: statusMap['active'] || 0,
        draft: statusMap['draft'] || 0,
        completed: statusMap['completed'] || 0,
        total: Object.values(statusMap).reduce((sum, count) => sum + count, 0)
      },
      completion_rate: completionMetrics._avg?.completion_percent || 0,
      avg_duration_seconds: Math.round(completionMetrics._avg?.duration_seconds || 0),
      abandon_rate: totalStarted > 0 ? (abandonRate / totalStarted) * 100 : 0,
      quality_score_avg: completionMetrics._avg?.quality_score || 0,
      top_surveys: topSurveys
    };
  }

  async getEconomyPayments(dateRange: { from: Date; to: Date }) {
    const { from, to } = dateRange;

    // Points en circulation (liability)
    const pointsLiability = await this.prisma.user.aggregate({
      _sum: {
        available_points: true
      }
    });

    // Demandes de paiement par statut
    const paymentsByStatus = await this.prisma.paymentRequest.groupBy({
      by: ['status'],
      where: {
        requested_at: { gte: from, lte: to }
      },
      _count: true,
      _sum: {
        amount_requested: true
      }
    });

    // Payout par méthode
    const payoutByMethod = await this.prisma.paymentRequest.groupBy({
      by: ['payment_method_id'],
      where: {
        status: 'completed',
        completed_at: { gte: from, lte: to }
      },
      _sum: {
        amount_final: true,
        fees: true
      },
      _count: true
    });

    // Enrichir avec les noms des méthodes
    const payoutWithNames = await Promise.all(
      payoutByMethod.map(async (item) => {
        const method = await this.prisma.paymentMethod.findUnique({
          where: { id: item.payment_method_id }
        });
        return {
          method: method?.name || 'Unknown',
          provider: method?.provider || 'Unknown',
          count: item._count,
          amount: (item._sum.amount_final || 0) / 100,
          fees: (item._sum.fees || 0) / 100
        };
      })
    );

    // Délai médian de traitement
    const processingTimes = await this.prisma.$queryRaw<any[]>`
      SELECT
        PERCENTILE_CONT(0.5) WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM (completed_at - requested_at))/3600
        ) as median_hours
      FROM payment_requests
      WHERE status = 'completed'
        AND completed_at IS NOT NULL
        AND requested_at >= ${from}
        AND requested_at <= ${to}
    `;

    return {
      points_liability: pointsLiability._sum.available_points || 0,
      payments: {
        pending: paymentsByStatus.find(p => p.status === 'pending') || { _count: 0, _sum: { amount_requested: 0 } },
        processing: paymentsByStatus.find(p => p.status === 'processing') || { _count: 0, _sum: { amount_requested: 0 } },
        completed: paymentsByStatus.find(p => p.status === 'completed') || { _count: 0, _sum: { amount_requested: 0 } }
      },
      payout_by_method: payoutWithNames,
      median_processing_hours: processingTimes[0]?.median_hours || 0,
      total_fees: payoutWithNames.reduce((sum, item) => sum + item.fees, 0)
    };
  }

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

    // Fraud score moyen
    const fraudScoreAvg = await this.prisma.user.aggregate({
      _avg: {
        fraud_score: true
      }
    });

    // Events critiques
    const criticalEvents = await this.prisma.securityEvent.count({
      where: {
        severity: { in: ['high', 'critical'] },
        is_resolved: false,
        created_at: { gte: from, lte: to }
      }
    });

    // Comptes suspects
    const suspiciousAccounts = await this.prisma.user.count({
      where: {
        fraud_score: { gte: 0.7 },
        created_at: { gte: from, lte: to }
      }
    });

    return {
      registration_attempts: {
        success: registrationAttempts.find(r => r.status === 'success')?._count || 0,
        failed: registrationAttempts.find(r => r.status === 'failed')?._count || 0,
        blocked: registrationAttempts.find(r => r.status === 'blocked')?._count || 0
      },
      fraud_score_avg: fraudScoreAvg._avg.fraud_score || 0,
      critical_events: criticalEvents,
      suspicious_accounts: suspiciousAccounts,
      blocked_ips: await this.prisma.registrationAttempt.groupBy({
        by: ['ip_address'],
        where: {
          status: 'blocked',
          created_at: { gte: from, lte: to }
        },
        _count: true
      }).then(results => results.length)
    };
  }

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

    const errorRate = apiCalls > 0 ? (errors / apiCalls) * 100 : 0;

    // Files en retard (paiements non traités depuis plus de 48h)
    const delayedPayments = await this.prisma.paymentRequest.count({
      where: {
        status: 'pending',
        requested_at: { lte: subDays(now, 2) }
      }
    });

    return {
      api_calls_last_hour: apiCalls,
      error_rate: errorRate,
      latency_ms: 250, // Simulé - viendrait d'APM en production
      uptime_percentage: 99.9,
      delayed_queues: {
        payments: delayedPayments
      }
    };
  }

  // ================================================================
  // 2. SURVEYS ANALYTICS
  // ================================================================

  async getSurveyFunnel(surveyId: number) {
    const survey = await this.prisma.survey.findUnique({
      where: { id: surveyId }
    });

    if (!survey) {
      throw new Error('Survey not found');
    }

    // Métriques du funnel
    const [views, started, completed, abandoned] = await Promise.all([
      survey.view_count,
      this.prisma.userSurvey.count({
        where: { survey_id: surveyId }
      }),
      this.prisma.userSurvey.count({
        where: {
          survey_id: surveyId,
          status: 'completed'
        }
      }),
      this.prisma.userSurvey.count({
        where: {
          survey_id: surveyId,
          status: 'abandoned'
        }
      })
    ]);

    // Drop-off par étape (si on trace les pages)
    // Pour l'instant, on simule avec les pourcentages de complétion
    const dropOffByStep = await this.prisma.userSurvey.groupBy({
      by: ['completion_percent'],
      where: {
        survey_id: surveyId,
        status: 'abandoned'
      },
      _count: true
    });

    return {
      survey_id: surveyId,
      title: survey.title,
      funnel: {
        views,
        started,
        completed,
        abandoned,
        conversion_rate: views > 0 ? (completed / views) * 100 : 0,
        completion_rate: started > 0 ? (completed / started) * 100 : 0
      },
      drop_off_by_step: dropOffByStep.map(item => ({
        completion_percent: item.completion_percent,
        count: item._count
      }))
    };
  }

  async getSurveyCompletionHeatmap(surveyId?: number) {
    const where = surveyId ? { survey_id: surveyId } : {};

    // Complétion par heure et jour
    const completions = await this.prisma.$queryRaw<any[]>`
      SELECT
        EXTRACT(DOW FROM completed_at) as day_of_week,
        EXTRACT(HOUR FROM completed_at) as hour,
        COUNT(*) as count
      FROM user_surveys
      WHERE status = 'completed'
        ${surveyId ? `AND survey_id = ${surveyId}` : ''}
        AND completed_at IS NOT NULL
        AND completed_at >= ${subDays(new Date(), 30)}
      GROUP BY day_of_week, hour
      ORDER BY day_of_week, hour
    `;

    // Formatter pour la heatmap
    const heatmap = Array(7).fill(null).map(() => Array(24).fill(0));
    completions.forEach(item => {
      if (item.day_of_week !== null && item.hour !== null) {
        heatmap[item.day_of_week][item.hour] = Number(item.count);
      }
    });

    return {
      survey_id: surveyId,
      heatmap,
      peak_hour: this.findPeakHour(completions),
      peak_day: this.findPeakDay(completions)
    };
  }

  async getSurveyAudience(surveyId: number) {
    const audiences = await this.prisma.userSurvey.findMany({
      where: { survey_id: surveyId },
      include: {
        user: {
          select: {
            country_id: true,
            city: true,
            gender: true,
            birth_date: true,
            education_level: true,
            profession: true
          }
        }
      }
    });

    // Agrégation par dimensions
    const byCountry = await this.aggregateByField(audiences, 'user.country_id');
    const byGender = await this.aggregateByField(audiences, 'user.gender');
    const byEducation = await this.aggregateByField(audiences, 'user.education_level');
    const byDevice = await this.aggregateDeviceInfo(surveyId);

    // Calcul des tranches d'âge
    const ageGroups = this.calculateAgeGroups(audiences);

    return {
      survey_id: surveyId,
      total_participants: audiences.length,
      demographics: {
        by_country: byCountry,
        by_gender: byGender,
        by_age: ageGroups,
        by_education: byEducation,
        by_device: byDevice
      }
    };
  }

  async getSurveyQuality(surveyId: number) {
    const qualityMetrics = await this.prisma.userSurvey.aggregate({
      where: {
        survey_id: surveyId,
        status: 'completed'
      },
      _avg: {
        quality_score: true,
        duration_seconds: true
      },
      _min: {
        duration_seconds: true
      },
      _max: {
        duration_seconds: true
      }
    });

    // Réponses invalidées
    const invalidCount = await this.prisma.userSurvey.count({
      where: {
        survey_id: surveyId,
        is_valid: false
      }
    });

    // Réponses suspectes (trop rapides)
    const suspiciousCount = await this.prisma.userSurvey.count({
      where: {
        survey_id: surveyId,
        duration_seconds: { lt: 30 } // Moins de 30 secondes
      }
    });

    // Distribution des scores de qualité
    const scoreDistribution = await this.prisma.userSurvey.groupBy({
      by: ['quality_score'],
      where: {
        survey_id: surveyId,
        quality_score: { not: null }
      },
      _count: true
    });

    return {
      survey_id: surveyId,
      quality_score_avg: qualityMetrics._avg.quality_score || 0,
      duration: {
        avg: qualityMetrics._avg.duration_seconds || 0,
        min: qualityMetrics._min.duration_seconds || 0,
        max: qualityMetrics._max.duration_seconds || 0
      },
      invalid_responses: invalidCount,
      suspicious_responses: suspiciousCount,
      score_distribution: scoreDistribution
    };
  }

  // ================================================================
  // 3. PANÉLISTES (UTILISATEURS)
  // ================================================================

  async getUserOnboardingFunnel() {
    const now = new Date();
    const thirtyDaysAgo = subDays(now, 30);

    // Entonnoir onboarding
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
        registration_to_email: totalRegistrations > 0 ? (emailVerified / totalRegistrations) * 100 : 0,
        email_to_phone: emailVerified > 0 ? (phoneVerified / emailVerified) * 100 : 0,
        phone_to_survey: phoneVerified > 0 ? (completedFirstSurvey / phoneVerified) * 100 : 0,
        overall: totalRegistrations > 0 ? (completedFirstSurvey / totalRegistrations) * 100 : 0
      }
    };
  }

  async getUserSegmentation() {
    // Segmentation par niveau
    const byLevel = await this.prisma.user.groupBy({
      by: ['level'],
      _count: true,
      _avg: {
        total_points: true,
        xp: true
      }
    });

    // Segmentation par activité
    const now = new Date();
    const [active, inactive, dormant] = await Promise.all([
      this.prisma.user.count({
        where: { last_login_at: { gte: subDays(now, 7) } }
      }),
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: subDays(now, 30),
            lt: subDays(now, 7)
          }
        }
      }),
      this.prisma.user.count({
        where: { last_login_at: { lt: subDays(now, 30) } }
      })
    ]);

    // Segmentation par pays
    const byCountry = await this.prisma.user.groupBy({
      by: ['country_id'],
      _count: true,
      orderBy: { _count: { id: 'desc' } },
      take: 10
    });

    // Enrichir avec les noms de pays
    const byCountryWithNames = await Promise.all(
      byCountry.map(async (item) => {
        const country = item.country_id
          ? await this.prisma.country.findUnique({ where: { id: item.country_id } })
          : null;
        return {
          country: country?.name || 'Unknown',
          count: item._count
        };
      })
    );

    // Segmentation par valeur
    const userValues = await this.prisma.$queryRaw<any[]>`
      SELECT
        CASE
          WHEN total_points >= 50000 THEN 'high_value'
          WHEN total_points >= 10000 THEN 'medium_value'
          ELSE 'low_value'
          END as segment,
        COUNT(*) as count,
        AVG(total_points) as avg_points
      FROM users
      GROUP BY segment
    `;

    return {
      by_level: byLevel.map(item => ({
        level: item.level,
        count: item._count,
        avg_points: item._avg.total_points || 0,
        avg_xp: item._avg.xp || 0,
        category: this.getLevelCategory(item.level)
      })),
      by_activity: {
        active,
        inactive,
        dormant,
        total: active + inactive + dormant
      },
      by_country: byCountryWithNames,
      by_value: userValues
    };
  }

  async getUserRetentionCohorts() {
    // Cohortes des 8 dernières semaines
    const cohorts: Array<{
      cohort: string;
      size: number;
      retention: Array<{ week: number; active: number; percentage: number }>;
    }> = [];

    for (let week = 0; week < 8; week++) {
      const cohortStart = startOfWeek(subDays(new Date(), week * 7));
      const cohortEnd = endOfDay(addDays(cohortStart, 6));

      // Utilisateurs de cette cohorte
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

      // Calcul de la rétention pour chaque semaine suivante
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
          percentage: userIds.length > 0 ? (activeCount / userIds.length) * 100 : 0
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
    // Valeur totale et moyenne
    const valueMetrics = await this.prisma.user.aggregate({
      _sum: {
        total_points: true,
        available_points: true
      },
      _avg: {
        total_points: true
      },
      _count: true
    });

    // Distribution de la valeur
    const valueDistribution = await this.prisma.$queryRaw<any[]>`
      SELECT
        CASE
          WHEN total_points = 0 THEN '0'
          WHEN total_points < 1000 THEN '1-999'
          WHEN total_points < 5000 THEN '1000-4999'
          WHEN total_points < 10000 THEN '5000-9999'
          WHEN total_points < 50000 THEN '10000-49999'
          ELSE '50000+'
          END as range,
        COUNT(*) as count
      FROM users
      GROUP BY range
      ORDER BY
        CASE range
        WHEN '0' THEN 1
        WHEN '1-999' THEN 2
        WHEN '1000-4999' THEN 3
        WHEN '5000-9999' THEN 4
        WHEN '10000-49999' THEN 5
        ELSE 6
      END
    `;

    // LTV en points (basé sur l'historique)
    const ltv = await this.calculateLTV();

    return {
      total_points_earned: valueMetrics._sum.total_points || 0,
      total_points_available: valueMetrics._sum.available_points || 0,
      avg_points_per_user: valueMetrics._avg.total_points || 0,
      distribution: valueDistribution,
      ltv_points: ltv
    };
  }

  // ================================================================
  // 4. PAIEMENTS
  // ================================================================

  async getPaymentBacklog() {
    const now = new Date();

    // File d'attente par statut
    const backlog = await this.prisma.paymentRequest.groupBy({
      by: ['status'],
      _count: true,
      _sum: {
        amount_requested: true
      },
      _avg: {
        amount_requested: true
      }
    });

    // Âge des demandes en attente
    const pendingAge = await this.prisma.$queryRaw<any[]>`
      SELECT
        CASE
          WHEN requested_at >= ${subDays(now, 1)} THEN '< 24h'
          WHEN requested_at >= ${subDays(now, 2)} THEN '24-48h'
          WHEN requested_at >= ${subDays(now, 7)} THEN '2-7 days'
          ELSE '> 7 days'
          END as age_range,
        COUNT(*) as count,
        SUM(amount_requested) as total_amount
      FROM payment_requests
      WHERE status = 'pending'
      GROUP BY age_range
    `;

    // Top demandeurs
    const topRequesters = await this.prisma.paymentRequest.groupBy({
      by: ['user_id'],
      where: { status: 'pending' },
      _sum: { amount_requested: true },
      _count: true,
      orderBy: { _sum: { amount_requested: 'desc' } },
      take: 10
    });

    // Enrichir avec les infos utilisateurs
    const topRequestersWithInfo = await Promise.all(
      topRequesters.map(async (item) => {
        const user = await this.prisma.user.findUnique({
          where: { id: item.user_id },
          select: {
            firstname: true,
            lastname: true,
            email: true,
            fraud_score: true
          }
        });
        return {
          user,
          requests_count: item._count,
          total_amount: (item._sum.amount_requested || 0) / 100
        };
      })
    );

    return {
      by_status: backlog,
      pending_age_distribution: pendingAge,
      top_requesters: topRequestersWithInfo,
      total_backlog: backlog
        .filter(b => b.status === 'pending' || b.status === 'processing')
        .reduce((sum, b) => sum + (b._sum.amount_requested || 0), 0) / 100
    };
  }

  async getPaymentSLA() {
    // SLA: Service Level Agreement - délais cibles
    const SLA_TARGET_HOURS = 48;

    // Calcul des métriques SLA
    const slaMetrics = await this.prisma.$queryRaw<any[]>`
      SELECT
        COUNT(*) as total,
        COUNT(CASE
                WHEN EXTRACT(EPOCH FROM (completed_at - requested_at))/3600 <= ${SLA_TARGET_HOURS}
                  THEN 1
          END) as within_sla,
        PERCENTILE_CONT(0.5) WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM (completed_at - requested_at))/3600
        ) as median_hours,
        PERCENTILE_CONT(0.9) WITHIN GROUP (
        ORDER BY EXTRACT(EPOCH FROM (completed_at - requested_at))/3600
        ) as p90_hours
      FROM payment_requests
      WHERE status = 'completed'
        AND completed_at IS NOT NULL
        AND requested_at >= ${subDays(new Date(), 30)}
    `;

    // Requests dépassant le SLA
    const breachedSLA = await this.prisma.paymentRequest.findMany({
      where: {
        status: 'pending',
        requested_at: { lte: subDays(new Date(), 2) }
      },
      select: {
        id: true,
        amount_requested: true,
        requested_at: true,
        user: {
          select: {
            firstname: true,
            lastname: true,
            email: true
          }
        }
      },
      orderBy: { requested_at: 'asc' },
      take: 20
    });

    return {
      sla_target_hours: SLA_TARGET_HOURS,
      metrics: slaMetrics[0] || {},
      sla_compliance_rate: slaMetrics[0]
        ? (slaMetrics[0].within_sla / slaMetrics[0].total) * 100
        : 0,
      breached_requests: breachedSLA
    };
  }

  async getPaymentRisk() {
    // Analyse des risques de paiement
    const riskAnalysis = await this.prisma.$queryRaw<any[]>`
      SELECT
        u.id,
        u.firstname,
        u.lastname,
        u.email,
        u.fraud_score,
        COUNT(pr.id) as request_count,
        SUM(pr.amount_requested) as total_requested,
        MAX(pr.amount_requested) as max_request
      FROM users u
             INNER JOIN payment_requests pr ON u.id = pr.user_id
      WHERE pr.requested_at >= ${subDays(new Date(), 30)}
      GROUP BY u.id, u.firstname, u.lastname, u.email, u.fraud_score
      HAVING COUNT(pr.id) > 3 OR SUM(pr.amount_requested) > 50000
      ORDER BY SUM(pr.amount_requested) DESC
    `;

    // Détection de patterns suspects
    const duplicatePhones = await this.prisma.$queryRaw<any[]>`
      SELECT
        phone,
        COUNT(DISTINCT user_id) as user_count,
        SUM(amount_requested) as total_amount
      FROM payment_requests pr
             INNER JOIN users u ON pr.user_id = u.id
      WHERE pr.status = 'pending'
        AND u.phone IS NOT NULL
      GROUP BY phone
      HAVING COUNT(DISTINCT user_id) > 1
    `;

    // Taux d'échec par provider
    const failureRates = await this.prisma.paymentRequest.groupBy({
      by: ['payment_method_id', 'status'],
      _count: true,
      where: {
        requested_at: { gte: subDays(new Date(), 7) }
      }
    });

    return {
      high_risk_users: riskAnalysis,
      duplicate_phone_numbers: duplicatePhones,
      failure_rates_by_provider: await this.calculateFailureRates(failureRates)
    };
  }

  async getPaymentCosts() {
    const now = new Date();
    const monthStart = startOfMonth(now);

    // Coûts par provider
    const costsByProvider = await this.prisma.paymentRequest.groupBy({
      by: ['payment_method_id'],
      where: {
        status: 'completed',
        completed_at: { gte: monthStart }
      },
      _sum: {
        amount_final: true,
        fees: true
      },
      _count: true
    });

    // Enrichir avec les détails des méthodes
    const costsWithDetails = await Promise.all(
      costsByProvider.map(async (item) => {
        const method = await this.prisma.paymentMethod.findUnique({
          where: { id: item.payment_method_id }
        });
        return {
          provider: method?.provider || 'Unknown',
          method: method?.name || 'Unknown',
          transactions: item._count,
          gross_amount: ((item._sum.amount_final as number) || 0) / 100,
          fees: ((item._sum.fees as number) || 0) / 100,
          net_amount: (((item._sum.amount_final as number) || 0) - ((item._sum.fees as number) || 0)) / 100,
          avg_fee_rate: item._sum.amount_final
            ? (((item._sum.fees as number) || 0) / (item._sum.amount_final as number)) * 100
            : 0
        };
      })
    );

    // Évolution des coûts
    const costTrend = await this.prisma.$queryRaw<any[]>`
      SELECT
        DATE(completed_at) as date,
        SUM(amount_final) / 100 as amount,
        SUM(fees) / 100 as fees
      FROM payment_requests
      WHERE status = 'completed'
        AND completed_at >= ${subDays(now, 30)}
      GROUP BY DATE(completed_at)
      ORDER BY date ASC
    `;

    return {
      current_month: {
        total_paid: costsWithDetails.reduce((sum, c) => sum + c.gross_amount, 0),
        total_fees: costsWithDetails.reduce((sum, c) => sum + c.fees, 0),
        net_paid: costsWithDetails.reduce((sum, c) => sum + c.net_amount, 0)
      },
      by_provider: costsWithDetails,
      trend: costTrend
    };
  }

  // ================================================================
  // 5. FRAUDE & SÉCURITÉ
  // ================================================================

  async getFraudAnomalies() {
    const now = new Date();
    const dayAgo = subDays(now, 1);

    // Multi-comptes par device fingerprint
    const multiAccounts = await this.prisma.$queryRaw<any[]>`
      SELECT
        df.fingerprint_hash,
        COUNT(DISTINCT u.id) as account_count,
        STRING_AGG(u.email, ', ') as emails
      FROM device_fingerprints df
             INNER JOIN users u ON u.device_fingerprint_id = df.id
      GROUP BY df.fingerprint_hash
      HAVING COUNT(DISTINCT u.id) > 1
      ORDER BY account_count DESC
        LIMIT 20
    `;

    // Inscriptions burst par IP
    const burstRegistrations = await this.prisma.$queryRaw<any[]>`
      SELECT
        ip_address,
        COUNT(*) as attempt_count,
        COUNT(DISTINCT email) as unique_emails,
        MIN(created_at) as first_attempt,
        MAX(created_at) as last_attempt
      FROM registration_attempts
      WHERE created_at >= ${dayAgo}
      GROUP BY ip_address
      HAVING COUNT(*) > 5
      ORDER BY attempt_count DESC
    `;

    // Sessions à risque
    const riskySessions = await this.prisma.userSession.findMany({
      where: {
        is_suspicious: true,
        is_active: true
      },
      include: {
        user: {
          select: {
            email: true,
            fraud_score: true
          }
        }
      },
      orderBy: { risk_score: 'desc' },
      take: 20
    });

    return {
      multi_accounts: multiAccounts,
      burst_registrations: burstRegistrations,
      risky_sessions: riskySessions,
      summary: {
        total_multi_accounts: multiAccounts.length,
        total_burst_ips: burstRegistrations.length,
        active_risky_sessions: riskySessions.length
      }
    };
  }

  async getFraudHeatmap() {
    // Heatmap des tentatives bloquées par heure et jour
    const blockedAttempts = await this.prisma.$queryRaw<any[]>`
      SELECT
        EXTRACT(DOW FROM created_at) as day_of_week,
        EXTRACT(HOUR FROM created_at) as hour,
        COUNT(*) as blocked_count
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
        heatmap[item.day_of_week][item.hour] = Number(item.blocked_count);
      }
    });

    // Règles qui frappent le plus
    const topRules = await this.prisma.fraudRule.findMany({
      where: { is_active: true },
      orderBy: { priority: 'desc' },
      take: 10
    });

    return {
      blocked_attempts_heatmap: heatmap,
      top_fraud_rules: topRules,
      peak_fraud_times: this.findPeakFraudTimes(blockedAttempts)
    };
  }

  async getUserFraudScores() {
    // Distribution des scores de fraude
    const scoreDistribution = await this.prisma.$queryRaw<any[]>`
      SELECT
        CASE
          WHEN fraud_score < 0.2 THEN 'low'
          WHEN fraud_score < 0.5 THEN 'medium'
          WHEN fraud_score < 0.8 THEN 'high'
          ELSE 'critical'
          END as risk_level,
        COUNT(*) as count,
        AVG(fraud_score) as avg_score
      FROM users
      GROUP BY risk_level
      ORDER BY
        CASE risk_level
        WHEN 'low' THEN 1
        WHEN 'medium' THEN 2
        WHEN 'high' THEN 3
        ELSE 4
      END
    `;

    // Top utilisateurs suspects
    const suspiciousUsers = await this.prisma.user.findMany({
      where: { fraud_score: { gte: 0.7 } },
      select: {
        id: true,
        email: true,
        firstname: true,
        lastname: true,
        fraud_score: true,
        verification_level: true,
        created_at: true
      },
      orderBy: { fraud_score: 'desc' },
      take: 20
    });

    // Signalements qualité
    const qualityFlags = await this.prisma.userSurvey.groupBy({
      by: ['user_id'],
      where: {
        OR: [
          { quality_score: { lt: 0.3 } },
          { duration_seconds: { lt: 30 } },
          { is_valid: false }
        ]
      },
      _count: true,
      having: { user_id: { _count: { gt: 3 } } }
    });

    return {
      distribution: scoreDistribution,
      suspicious_users: suspiciousUsers,
      quality_flagged_users: qualityFlags.length
    };
  }

  // ================================================================
  // 6. TEMPS RÉEL
  // ================================================================

  async getRealtimeMetrics() {
    const now = new Date();
    const fiveMinutesAgo = subDays(now, 5/1440); // 5 minutes

    // Utilisateurs en ligne
    const onlineUsers = await this.prisma.userSession.count({
      where: {
        is_active: true,
        last_activity: { gte: fiveMinutesAgo }
      }
    });

    // Réponses en cours
    const activeResponses = await this.prisma.userSurvey.count({
      where: {
        status: 'in_progress',
        started_at: { gte: fiveMinutesAgo }
      }
    });

    // Réponses par minute (moyenne sur 5 min)
    const responsesPerMinute = await this.prisma.userSurvey.count({
      where: {
        completed_at: { gte: fiveMinutesAgo }
      }
    }).then(count => count / 5);

    // Nouvelles inscriptions
    const newRegistrations = await this.prisma.user.count({
      where: {
        created_at: { gte: fiveMinutesAgo }
      }
    });

    // Alertes actives
    const activeAlerts = await this.getActiveAlerts();

    return {
      timestamp: now,
      metrics: {
        online_users: onlineUsers,
        active_responses: activeResponses,
        responses_per_minute: Math.round(responsesPerMinute),
        new_registrations: newRegistrations
      },
      alerts: activeAlerts
    };
  }

  // Note: streamAlerts serait implémenté avec WebSocket/SSE
  async streamAlerts() {
    // Cette méthode serait connectée à un système de WebSocket
    // Pour l'instant, retourne les alertes actuelles
    return this.getActiveAlerts();
  }

  // ================================================================
  // 7. PRÉDICTIONS & PROJECTIONS
  // ================================================================

  async getPaymentForecast(months: number = 6) {
    // Historique des 3 derniers mois
    const historicalData = await this.prisma.$queryRaw<any[]>`
      SELECT
        DATE_TRUNC('month', requested_at) as month,
        COUNT(*) as request_count,
        SUM(amount_requested) / 100 as total_amount,
        AVG(amount_requested) / 100 as avg_amount
      FROM payment_requests
      WHERE status = 'completed'
        AND requested_at >= ${subMonths(new Date(), 3)}
      GROUP BY month
      ORDER BY month ASC
    `;

    // Calcul de la tendance (régression linéaire simple)
    const trend = this.calculateLinearTrend(
      historicalData.map(d => d.total_amount)
    );

    // Projection
    const projections: Array<{
      month: Date;
      estimated_amount: number;
      confidence: number;
    }> = [];
    for (let i = 1; i <= months; i++) {
      const projectedAmount = trend.slope * (historicalData.length + i) + trend.intercept;
      projections.push({
        month: addMonths(new Date(), i),
        estimated_amount: Math.max(0, projectedAmount),
        confidence: 0.7 - (i * 0.05) // Confiance décroissante
      });
    }

    // Points en circulation × taux de conversion
    const conversionRate = await this.calculatePointsToPaymentRate();

    return {
      historical: historicalData,
      projections,
      trend: {
        direction: trend.slope > 0 ? 'increasing' : 'decreasing',
        monthly_change: trend.slope
      },
      conversion_rate: conversionRate
    };
  }

  async getPointsProjection() {
    // Points distribués par jour (moyenne sur 30 jours)
    const dailyPoints = await this.prisma.$queryRaw<any[]>`
      SELECT
        DATE(completed_at) as date,
        SUM(points_awarded) as points
      FROM user_surveys
      WHERE status = 'completed'
        AND completed_at >= ${subDays(new Date(), 30)}
      GROUP BY date
      ORDER BY date ASC
    `;

    const avgDailyPoints = dailyPoints.reduce((sum, d) => sum + d.points, 0) / dailyPoints.length;

    // Facteur de croissance basé sur MAU
    const growthFactor = await this.calculateUserGrowthRate();

    // Projections
    const projections = {
      next_30_days: Math.round(avgDailyPoints * 30 * (1 + growthFactor)),
      next_90_days: Math.round(avgDailyPoints * 90 * (1 + growthFactor * 2)),
      next_180_days: Math.round(avgDailyPoints * 180 * (1 + growthFactor * 3))
    };

    return {
      current_daily_avg: Math.round(avgDailyPoints),
      growth_factor: growthFactor,
      projections,
      estimated_liability: projections.next_30_days // Points qui seront en circulation
    };
  }

  async simulateBudgetImpact(additionalUsers: number) {
    // Métriques moyennes par utilisateur
    const userMetrics = await this.prisma.user.aggregate({
      _avg: {
        total_points: true
      }
    });

    const avgPointsPerUser = userMetrics._avg.total_points || 0;

    // Taux de participation moyen
    const participationRate = await this.calculateAverageParticipationRate();

    // Coût moyen par utilisateur actif
    const avgCostPerActiveUser = avgPointsPerUser * participationRate;

    // Impact simulé
    const impact = {
      additional_users: additionalUsers,
      estimated_active_users: Math.round(additionalUsers * participationRate),
      estimated_points_cost: Math.round(additionalUsers * avgCostPerActiveUser),
      estimated_payout_cost: Math.round(additionalUsers * avgCostPerActiveUser * 0.7), // 70% conversion
      monthly_impact: Math.round(additionalUsers * avgCostPerActiveUser * 0.7 / 3), // Sur 3 mois
      assumptions: {
        avg_points_per_user: Math.round(avgPointsPerUser),
        participation_rate: participationRate,
        payout_conversion_rate: 0.7
      }
    };

    return impact;
  }

  // ================================================================
  // 8. DÉTECTION D'ANOMALIES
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
    const anomalies: Array<{
      type: string;
      severity: string;
      entity: string;
      entity_id: number;
      message: string;
      value: number;
    }> = [];

    // Surveys avec completion rate trop bas
    const lowCompletion = await this.prisma.survey.findMany({
      where: {
        status: 'active',
        completion_rate: { lt: 20 }
      },
      select: {
        id: true,
        title: true,
        completion_rate: true
      }
    });

    lowCompletion.forEach(survey => {
      anomalies.push({
        type: 'low_completion',
        severity: 'medium',
        entity: 'survey',
        entity_id: survey.id,
        message: `Survey "${survey.title}" has abnormally low completion rate: ${survey.completion_rate}%`,
        value: survey.completion_rate
      });
    });

    // Temps de complétion anormalement court
    const suspiciousCompletions = await this.prisma.userSurvey.groupBy({
      by: ['survey_id'],
      where: {
        status: 'completed',
        duration_seconds: { lt: 30 }
      },
      _count: true,
      having: {
        survey_id: { _count: { gt: 5 } }
      }
    });

    for (const item of suspiciousCompletions) {
      const survey = await this.prisma.survey.findUnique({
        where: { id: item.survey_id }
      });

      anomalies.push({
        type: 'suspicious_completion_time',
        severity: 'high',
        entity: 'survey',
        entity_id: item.survey_id,
        message: `Survey "${survey?.title}" has ${item._count} completions under 30 seconds`,
        value: item._count
      });
    }

    return anomalies;
  }

  private async detectPaymentAnomalies() {
    const anomalies: Array<{
      type: string;
      severity: string;
      entity: string;
      entity_id: number;
      message: string;
      value: number;
      user_fraud_score?: number;
    }> = [];
    const now = new Date();

    // Calcul de la moyenne et écart-type
    const stats = await this.prisma.paymentRequest.aggregate({
      where: {
        status: 'completed',
        completed_at: { gte: subDays(now, 30) }
      },
      _avg: { amount_final: true },
      _count: true
    });

    const avg = stats._avg.amount_final || 0;

    // Récupérer les valeurs pour calculer l'écart-type
    const amounts = await this.prisma.paymentRequest.findMany({
      where: {
        status: 'completed',
        completed_at: { gte: subDays(now, 30) }
      },
      select: { amount_final: true }
    });

    const stdDev = this.calculateStandardDeviation(
      amounts.map(a => a.amount_final || 0)
    );

    // Montants supérieurs à moyenne + 2σ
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
        message: `Payment request of ${payment.amount_requested / 100} FCFA exceeds threshold (avg + 2σ = ${threshold / 100} FCFA)`,
        value: payment.amount_requested / 100,
        user_fraud_score: payment.user.fraud_score
      });
    });

    // Utilisateurs avec demandes répétitives
    const repetitiveUsers = await this.prisma.paymentRequest.groupBy({
      by: ['user_id'],
      where: {
        requested_at: { gte: subDays(now, 30) }
      },
      _count: true,
      having: {
        user_id: { _count: { gt: 5 } }
      }
    });

    for (const item of repetitiveUsers) {
      const user = await this.prisma.user.findUnique({
        where: { id: item.user_id },
        select: { email: true }
      });

      anomalies.push({
        type: 'repetitive_payment_requests',
        severity: 'low',
        entity: 'user',
        entity_id: item.user_id,
        message: `User ${user?.email} has made ${item._count} payment requests in 30 days`,
        value: item._count
      });
    }

    return anomalies;
  }

  private async detectFraudPatterns() {
    const anomalies: Array<{
      type: string;
      severity: string;
      entity: string;
      entity_id: string | number;
      message: string;
      value: number;
    }> = [];
    const now = new Date();
    const hourAgo = subDays(now, 1/24);

    // Pics d'inscriptions depuis une même IP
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

    // Device fingerprints dupliqués
    const duplicateFingerprints = await this.prisma.$queryRaw<any[]>`
      SELECT
        df.fingerprint_hash,
        COUNT(DISTINCT u.id) as user_count
      FROM device_fingerprints df
             INNER JOIN users u ON u.device_fingerprint_id = df.id
      WHERE u.created_at >= ${subDays(now, 7)}
      GROUP BY df.fingerprint_hash
      HAVING COUNT(DISTINCT u.id) > 3
    `;

    duplicateFingerprints.forEach(dup => {
      anomalies.push({
        type: 'duplicate_device',
        severity: 'high',
        entity: 'device_fingerprint',
        entity_id: dup.fingerprint_hash,
        message: `Device fingerprint used by ${dup.user_count} different users in 7 days`,
        value: dup.user_count
      });
    });

    return anomalies;
  }

  // ================================================================
  // MÉTHODES UTILITAIRES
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

  private getPreviousDateRange(period: string): { from: Date; to: Date } {
    const current = this.getDateRange(period);
    const duration = differenceInDays(current.to, current.from);

    return {
      from: subDays(current.from, duration),
      to: current.from
    };
  }

  private async calculateTrends(
    current: { from: Date; to: Date },
    previous: { from: Date; to: Date }
  ) {
    // Comparer les métriques entre deux périodes
    const [currentMetrics, previousMetrics] = await Promise.all([
      this.getQuickMetrics(current),
      this.getQuickMetrics(previous)
    ]);

    return {
      users: this.calculateTrend(currentMetrics.users, previousMetrics.users),
      surveys: this.calculateTrend(currentMetrics.surveys, previousMetrics.surveys),
      payments: this.calculateTrend(currentMetrics.payments, previousMetrics.payments)
    };
  }

  private async getQuickMetrics(dateRange: { from: Date; to: Date }) {
    const [users, surveys, payments] = await Promise.all([
      this.prisma.user.count({
        where: { created_at: { gte: dateRange.from, lte: dateRange.to } }
      }),
      this.prisma.userSurvey.count({
        where: {
          status: 'completed',
          completed_at: { gte: dateRange.from, lte: dateRange.to }
        }
      }),
      this.prisma.paymentRequest.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: dateRange.from, lte: dateRange.to }
        },
        _sum: { amount_final: true }
      })
    ]);

    return {
      users,
      surveys,
      payments: (payments._sum.amount_final || 0) / 100
    };
  }

  private calculateTrend(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
  }

  private async calculateRetention() {
    const now = new Date();
    const oneDayAgo = subDays(now, 1);
    const sevenDaysAgo = subDays(now, 7);

    // J+1 retention
    const dayOneUsers = await this.prisma.user.count({
      where: { created_at: { lte: oneDayAgo } }
    });
    const dayOneActive = await this.prisma.user.count({
      where: {
        created_at: { lte: oneDayAgo },
        last_login_at: { gte: oneDayAgo }
      }
    });

    // J+7 retention
    const daySevenUsers = await this.prisma.user.count({
      where: { created_at: { lte: sevenDaysAgo } }
    });
    const daySevenActive = await this.prisma.user.count({
      where: {
        created_at: { lte: sevenDaysAgo },
        last_login_at: { gte: sevenDaysAgo }
      }
    });

    return {
      day_1: dayOneUsers > 0 ? (dayOneActive / dayOneUsers) * 100 : 0,
      day_7: daySevenUsers > 0 ? (daySevenActive / daySevenUsers) * 100 : 0
    };
  }

  private getLevelCategory(level: number): string {
    if (level <= 3) return 'beginner';
    if (level <= 7) return 'intermediate';
    return 'expert';
  }

  private async calculateLTV() {
    // Lifetime Value basé sur les points historiques
    const ltv = await this.prisma.$queryRaw<any[]>`
      SELECT
        AVG(total_points) as avg_lifetime_points
      FROM (
             SELECT
               user_id,
               SUM(points_awarded) as total_points
             FROM user_surveys
             WHERE status = 'completed'
             GROUP BY user_id
           ) as user_totals
    `;

    return Math.round(ltv[0]?.avg_lifetime_points || 0);
  }

  private calculateStandardDeviation(values: number[]): number {
    if (values.length === 0) return 0;

    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const squaredDiffs = values.map(val => Math.pow(val - mean, 2));
    const avgSquaredDiff = squaredDiffs.reduce((sum, val) => sum + val, 0) / values.length;

    return Math.sqrt(avgSquaredDiff);
  }

  private calculateLinearTrend(values: number[]): { slope: number; intercept: number } {
    if (values.length < 2) return { slope: 0, intercept: values[0] || 0 };

    const n = values.length;
    const sumX = values.reduce((sum, _, i) => sum + i, 0);
    const sumY = values.reduce((sum, val) => sum + val, 0);
    const sumXY = values.reduce((sum, val, i) => sum + (i * val), 0);
    const sumX2 = values.reduce((sum, _, i) => sum + (i * i), 0);

    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;

    return { slope, intercept };
  }

  private async calculatePointsToPaymentRate() {
    // Taux de conversion points → paiements
    const thirtyDaysAgo = subDays(new Date(), 30);

    const [pointsAwarded, pointsPaid] = await Promise.all([
      this.prisma.userSurvey.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: thirtyDaysAgo }
        },
        _sum: { points_awarded: true }
      }),
      this.prisma.paymentRequest.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: thirtyDaysAgo }
        },
        _sum: { amount_final: true }
      })
    ]);

    const totalPoints = pointsAwarded._sum.points_awarded || 0;
    const totalPaid = (pointsPaid._sum.amount_final || 0) / 100;

    return totalPoints > 0 ? totalPaid / totalPoints : 0;
  }

  private async calculateUserGrowthRate() {
    // Taux de croissance des utilisateurs
    const now = new Date();
    const thirtyDaysAgo = subDays(now, 30);
    const sixtyDaysAgo = subDays(now, 60);

    const [currentMonth, previousMonth] = await Promise.all([
      this.prisma.user.count({
        where: {
          created_at: {
            gte: thirtyDaysAgo,
            lte: now
          }
        }
      }),
      this.prisma.user.count({
        where: {
          created_at: {
            gte: sixtyDaysAgo,
            lt: thirtyDaysAgo
          }
        }
      })
    ]);

    return previousMonth > 0 ? (currentMonth - previousMonth) / previousMonth : 0;
  }

  private async calculateAverageParticipationRate() {
    // Taux de participation moyen
    const totalUsers = await this.prisma.user.count();
    const activeUsers = await this.prisma.user.count({
      where: {
        user_surveys: {
          some: {
            status: 'completed',
            completed_at: { gte: subDays(new Date(), 30) }
          }
        }
      }
    });

    return totalUsers > 0 ? activeUsers / totalUsers : 0;
  }

  private async calculateFailureRates(failureData: any[]) {
    const ratesByProvider: Record<string, any> = {};

    // Grouper par payment_method_id
    const grouped = failureData.reduce((acc, item) => {
      if (!acc[item.payment_method_id]) {
        acc[item.payment_method_id] = { total: 0, failed: 0 };
      }
      acc[item.payment_method_id].total += item._count;
      if (item.status === 'failed') {
        acc[item.payment_method_id].failed += item._count;
      }
      return acc;
    }, {} as Record<string, { total: number; failed: number }>);

    // Calculer les taux et enrichir avec les noms
    for (const [methodId, counts] of Object.entries(grouped)) {
      const method = await this.prisma.paymentMethod.findUnique({
        where: { id: parseInt(methodId) }
      });

      const typedCounts = counts as { total: number; failed: number };
      ratesByProvider[method?.provider || 'Unknown'] = {
        total: typedCounts.total,
        failed: typedCounts.failed,
        rate: typedCounts.total > 0 ? (typedCounts.failed / typedCounts.total) * 100 : 0
      };
    }

    return ratesByProvider;
  }

  private findPeakHour(completions: any[]) {
    if (completions.length === 0) return null;

    const hourTotals = completions.reduce((acc, item) => {
      const hour = item.hour;
      if (hour !== null) {
        acc[hour] = (acc[hour] || 0) + Number(item.count);
      }
      return acc;
    }, {});

    const peakHour = Object.entries(hourTotals).reduce((max, [hour, count]) => {
      return (count as number) > (max.count as number) ? { hour: parseInt(hour), count } : max;
    }, { hour: 0, count: 0 });

    return peakHour.hour;
  }

  private findPeakDay(completions: any[]) {
    if (completions.length === 0) return null;

    const dayTotals = completions.reduce((acc, item) => {
      const day = item.day_of_week;
      if (day !== null) {
        acc[day] = (acc[day] || 0) + Number(item.count);
      }
      return acc;
    }, {});

    const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    const peakDay = Object.entries(dayTotals).reduce((max, [day, count]) => {
      return (count as number) > (max.count as number)
        ? { day: parseInt(day), count, name: days[parseInt(day)] }
        : max;
    }, { day: 0, count: 0, name: '' });

    return peakDay.name;
  }

  private async aggregateByField(data: any[], field: string) {
    const aggregated = {};

    data.forEach(item => {
      const value = field.split('.').reduce((obj, key) => obj?.[key], item) || 'Unknown';
      aggregated[value] = (aggregated[value] || 0) + 1;
    });

    return Object.entries(aggregated).map(([key, count]) => ({
      value: key,
      count,
      percentage: (count as number / data.length) * 100
    }));
  }

  private async aggregateDeviceInfo(surveyId: number) {
    const devices = await this.prisma.userSurvey.findMany({
      where: { survey_id: surveyId },
      select: { device_info: true }
    });

    const deviceTypes = devices.reduce((acc, item) => {
      const type = (item.device_info as any)?.type || 'Unknown';
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    }, {});

    return Object.entries(deviceTypes).map(([type, count]) => ({
      type,
      count,
      percentage: (count as number / devices.length) * 100
    }));
  }

  private calculateAgeGroups(users: any[]) {
    const now = new Date();
    const groups = {
      '18-24': 0,
      '25-34': 0,
      '35-44': 0,
      '45-54': 0,
      '55+': 0,
      'Unknown': 0
    };

    users.forEach(userSurvey => {
      if (!userSurvey.user?.birth_date) {
        groups['Unknown']++;
        return;
      }

      const age = Math.floor(
        (now.getTime() - new Date(userSurvey.user.birth_date).getTime()) /
        (365.25 * 24 * 60 * 60 * 1000)
      );

      if (age >= 18 && age <= 24) groups['18-24']++;
      else if (age >= 25 && age <= 34) groups['25-34']++;
      else if (age >= 35 && age <= 44) groups['35-44']++;
      else if (age >= 45 && age <= 54) groups['45-54']++;
      else if (age >= 55) groups['55+']++;
      else groups['Unknown']++;
    });

    return Object.entries(groups).map(([range, count]) => ({
      range,
      count,
      percentage: (count / users.length) * 100
    }));
  }

  private findPeakFraudTimes(attempts: any[]) {
    if (attempts.length === 0) return { hour: null, day: null };

    let maxCount = 0;
    let peakHour = null;
    let peakDay = null;

    attempts.forEach(item => {
      if (Number(item.blocked_count) > maxCount) {
        maxCount = Number(item.blocked_count);
        peakHour = item.hour;
        peakDay = item.day_of_week;
      }
    });

    const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

    return {
      hour: peakHour,
      day: peakDay !== null ? days[peakDay] : null,
      count: maxCount
    };
  }

  private async getActiveAlerts() {
    // Récupérer toutes les alertes actives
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

    // Alertes de paiement (SLA breach)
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
        severity: 'medium',
        title: 'SLA Breach',
        message: `${delayedPayments} payment requests exceed 48h SLA`,
        created_at: new Date()
      });
    }

    // Alertes de fraude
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

    // Points liability alert
    const liability = await this.prisma.user.aggregate({
      _sum: { available_points: true }
    });

    const liabilityAmount = liability._sum.available_points || 0;
    if (liabilityAmount > 10000000) { // 10M FCFA
      alerts.push({
        id: 'liability_high',
        type: 'financial',
        severity: 'medium',
        title: 'High Points Liability',
        message: `Points liability exceeds 10M FCFA: ${liabilityAmount.toLocaleString()} FCFA`,
        created_at: new Date()
      });
    }

    return alerts.sort((a, b) => {
      const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      return severityOrder[a.severity] - severityOrder[b.severity];
    });
  }
}