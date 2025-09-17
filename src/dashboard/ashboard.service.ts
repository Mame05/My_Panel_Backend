// ================================================================
// DASHBOARD SERVICE - BACKEND
// ================================================================
// Fichier: src/dashboard/dashboard.service.ts

import { Injectable } from '@nestjs/common';

import { startOfDay, endOfDay, startOfWeek, startOfMonth, subDays } from 'date-fns';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async getMainDashboardStats(filters: any = {}) {
    const now = new Date();
    const todayStart = startOfDay(now);
    const weekStart = startOfWeek(now);
    const monthStart = startOfMonth(now);

    // Exécution parallèle de toutes les requêtes
    const [
      userStats,
      surveyStats,
      financialStats,
      securityStats,
      performanceStats,
      realtimeData
    ] = await Promise.all([
      this.getUserStats(todayStart, weekStart, monthStart),
      this.getSurveyStats(todayStart, weekStart, monthStart),
      this.getFinancialStats(todayStart, weekStart, monthStart),
      this.getSecurityStats(todayStart),
      this.getPerformanceStats(),
      this.getRealtimeData()
    ]);

    return {
      stats: {
        users: userStats,
        surveys: surveyStats,
        financial: financialStats,
        security: securityStats,
        performance: performanceStats
      },
      realtime: realtimeData,
      generated_at: new Date()
    };
  }

  private async getUserStats(todayStart: Date, weekStart: Date, monthStart: Date) {
    const [
      totalUsers,
      activeUsers,
      newToday,
      newWeek,
      onlineNow,
      byRole,
      previousMonthUsers
    ] = await Promise.all([
      // Total users
      this.prisma.user.count(),

      // Active users (connectés dans les 30 derniers jours)
      this.prisma.user.count({
        where: {
          last_login_at: {
            gte: subDays(new Date(), 30)
          }
        }
      }),

      // Nouveaux aujourd'hui
      this.prisma.user.count({
        where: {
          created_at: { gte: todayStart }
        }
      }),

      // Nouveaux cette semaine
      this.prisma.user.count({
        where: {
          created_at: { gte: weekStart }
        }
      }),

      // En ligne maintenant (sessions actives)
      this.prisma.userSession.count({
        where: {
          is_active: true,
          last_activity: {
            gte: subDays(new Date(), 0.01) // Actif dans les 15 dernières minutes
          }
        }
      }),

      // Par rôle
      this.prisma.user.groupBy({
        by: ['role_id'],
        _count: true
      }),

      // Pour calculer la croissance
      this.prisma.user.count({
        where: {
          created_at: {
            gte: subDays(monthStart, 30),
            lt: monthStart
          }
        }
      })
    ]);

    // Enrichir les données par rôle
    const rolesWithNames = await Promise.all(
      byRole.map(async (item) => {
        if (!item.role_id) return null;
        const role = await this.prisma.role.findUnique({
          where: { id: item.role_id }
        });
        return {
          role: role?.name || 'Sans rôle',
          count: item._count
        };
      })
    );

    const growthPercentage = previousMonthUsers > 0
      ? ((totalUsers - previousMonthUsers) / previousMonthUsers * 100)
      : 100;

    return {
      total: totalUsers,
      active: activeUsers,
      new_today: newToday,
      new_week: newWeek,
      online_now: onlineNow,
      by_role: rolesWithNames.filter(Boolean),
      growth_percentage: Math.round(growthPercentage * 10) / 10
    };
  }

  // Remplacez cette partie dans la méthode getSurveyStats :

  private async getSurveyStats(todayStart: Date, weekStart: Date, monthStart: Date) {
    const [
      totalSurveys,
      activeSurveys,
      completedToday,
      totalResponses,
      pendingValidation,
      avgCompletionTime
    ] = await Promise.all([
      this.prisma.survey.count(),

      this.prisma.survey.count({
        where: { status: 'active' }
      }),

      this.prisma.userSurvey.count({
        where: {
          status: 'completed',
          completed_at: { gte: todayStart }
        }
      }),

      this.prisma.userSurvey.count({
        where: { status: 'completed' }
      }),

      // CORRECTION ICI - Utilisez la syntaxe Prisma correcte pour NULL
      this.prisma.userSurvey.count({
        where: {
          status: 'completed',
          is_valid: { equals: true }  // Ou utilisez simplement: is_valid: false si vous voulez les non validés
        }
      }),

      this.prisma.userSurvey.aggregate({
        where: { status: 'completed' },
        _avg: { duration_seconds: true }
      })
    ]);

    const responseRate = totalSurveys > 0
      ? (totalResponses / (totalSurveys * 100)) * 100
      : 0;

    return {
      total: totalSurveys,
      active: activeSurveys,
      completed_today: completedToday,
      response_rate: Math.round(responseRate * 10) / 10,
      avg_completion_time: Math.round((avgCompletionTime._avg.duration_seconds || 0) / 60),
      total_responses: totalResponses,
      pending_validation: pendingValidation
    };
  }

  private async getFinancialStats(todayStart: Date, weekStart: Date, monthStart: Date) {
    const [
      totalRevenue,
      revenueToday,
      revenueMonth,
      pendingPayments,
      avgPayment,
      totalPaid
    ] = await Promise.all([
      this.prisma.paymentRequest.aggregate({
        where: { status: 'completed' },
        _sum: { amount_final: true }
      }),

      this.prisma.paymentRequest.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: todayStart }
        },
        _sum: { amount_final: true }
      }),

      this.prisma.paymentRequest.aggregate({
        where: {
          status: 'completed',
          completed_at: { gte: monthStart }
        },
        _sum: { amount_final: true }
      }),

      this.prisma.paymentRequest.aggregate({
        where: { status: 'pending' },
        _sum: { amount_requested: true }
      }),

      this.prisma.paymentRequest.aggregate({
        where: { status: 'completed' },
        _avg: { amount_final: true }
      }),

      this.prisma.paymentRequest.count({
        where: { status: 'completed' }
      })
    ]);

    return {
      total_revenue: (totalRevenue._sum.amount_final || 0) / 100, // Convertir en FCFA
      revenue_today: (revenueToday._sum.amount_final || 0) / 100,
      revenue_month: (revenueMonth._sum.amount_final || 0) / 100,
      pending_payments: (pendingPayments._sum.amount_requested || 0) / 100,
      avg_payment: (avgPayment._avg.amount_final || 0) / 100,
      total_paid: totalPaid
    };
  }

  private async getSecurityStats(todayStart: Date) {
    const [
      activeSessions,
      failedAttempts,
      blockedIPs,
      fraudAlerts,
      criticalEvents
    ] = await Promise.all([
      this.prisma.userSession.count({
        where: { is_active: true }
      }),

      this.prisma.registrationAttempt.count({
        where: {
          status: 'failed',
          created_at: { gte: todayStart }
        }
      }),

      this.prisma.registrationAttempt.groupBy({
        by: ['ip_address'],
        where: {
          status: 'blocked',
          created_at: { gte: subDays(new Date(), 7) }
        },
        _count: true
      }),

      this.prisma.securityEvent.count({
        where: {
          severity: { in: ['high', 'critical'] },
          is_resolved: false
        }
      }),

      this.prisma.securityEvent.count({
        where: {
          severity: 'critical',
          is_resolved: false
        }
      })
    ]);

    return {
      active_sessions: activeSessions,
      failed_attempts: failedAttempts,
      blocked_ips: blockedIPs.length,
      fraud_alerts: fraudAlerts,
      critical_events: criticalEvents
    };
  }

  private async getPerformanceStats() {
    // Ces métriques peuvent venir d'un système de monitoring externe
    // Pour l'instant, on simule avec des données
    return {
      avg_response_time: 250, // ms
      uptime_percentage: 99.9,
      error_rate: 0.1,
      api_calls_today: await this.prisma.actionLog.count({
        where: {
          created_at: { gte: startOfDay(new Date()) }
        }
      })
    };
  }

  async getRealtimeData() {
    try {
      const [onlineUsers, recentActivities, activeSurveys, systemAlerts] = await Promise.all([
        // Utilisateurs en ligne (sessions actives dans les 15 dernières minutes)
        this.prisma.user.findMany({
          where: {
            sessions: {
              some: {
                is_active: true,
                last_activity: {
                  gte: subDays(new Date(), 0.01) // 15 minutes
                }
              }
            }
          },
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
            role: {
              select: { name: true }
            },
            sessions: {
              where: { is_active: true },
              select: { login_at: true },
              take: 1,
              orderBy: { login_at: 'desc' }
            }
          },
          take: 20
        }),

        // Activités récentes
        this.prisma.actionLog.findMany({
          include: {
            user: {
              select: {
                firstname: true,
                lastname: true
              }
            }
          },
          orderBy: { created_at: 'desc' },
          take: 20
        }),

        // Sondages actifs
        this.prisma.survey.findMany({
          where: { status: 'active' },
          select: {
            id: true,
            title: true,
            current_participants: true,
            max_participants: true,
            completion_rate: true
          },
          take: 10
        }),

        // Alertes système (événements de sécurité non résolus)
        this.prisma.securityEvent.findMany({
          where: {
            is_resolved: false,
            severity: { in: ['high', 'critical'] }
          },
          orderBy: { created_at: 'desc' },
          take: 10
        })
      ]);

      return {
        online_users: onlineUsers.map(u => ({
          id: u.id,
          firstname: u.firstname,
          lastname: u.lastname,
          email: u.email,
          role: u.role?.name || 'Utilisateur',
          online_since: u.sessions[0]?.login_at || new Date()
        })),
        recent_activities: this.formatActivities(recentActivities),
        active_surveys: activeSurveys,
        system_alerts: this.formatAlerts(systemAlerts)
      };
    } catch (error) {
      console.error('Error in getRealtimeData:', error);
      return {
        online_users: [],
        recent_activities: [],
        active_surveys: [],
        system_alerts: []
      };
    }
  }

  private formatActivities(activities: any[]) {
    const actionIcons: Record<string, string> = {
      login: 'login',
      logout: 'logout',
      create: 'add_circle',
      update: 'edit',
      delete: 'delete',
      complete_survey: 'check_circle',
      payment_request: 'payment'
    };

    return activities.map(activity => ({
      id: activity.id,
      type: activity.resource,
      icon: actionIcons[activity.action] || 'event',
      title: `${activity.user.firstname} ${activity.user.lastname}`,
      description: `${activity.action} sur ${activity.resource}`,
      created_at: activity.created_at
    }));
  }

  private formatAlerts(alerts: any[]) {
    const severityIcons: Record<string, string> = {
      critical: 'error',
      high: 'warning',
      medium: 'info',
      low: 'help'
    };

    return alerts.map(alert => ({
      id: alert.id,
      severity: alert.severity,
      icon: severityIcons[alert.severity],
      title: alert.event_type,
      message: alert.description,
      created_at: alert.created_at
    }));
  }

  // Données pour les graphiques
  async getChartData(filters: any = {}) {
    const period = filters.period || 'month';
    const days = period === 'week' ? 7 : 30;
    const startDate = subDays(new Date(), days);

    try {
      const [userGrowth, surveyCompletion, revenue] = await Promise.all([
        this.getUserGrowthData(startDate, days),
        this.getSurveyCompletionData(startDate, days),
        this.getRevenueData()
      ]);

      return {
        userGrowth,
        surveyCompletion,
        revenue
      };
    } catch (error) {
      console.error('Error fetching chart data:', error);
      // Retourner des données par défaut en cas d'erreur
      return {
        userGrowth: { new: [], active: [] },
        surveyCompletion: { completed: [], abandoned: [] },
        revenue: { data: [] }
      };
    }
  }

  private async getUserGrowthData(startDate: Date, days: number) {
    try {
      // Nouveaux utilisateurs par jour
      const newUsers: any = await this.prisma.$queryRaw`
        SELECT
          DATE(created_at) as date,
          COUNT(*) as count
        FROM users
        WHERE created_at >= ${startDate}
        GROUP BY DATE(created_at)
        ORDER BY date ASC
      `;

      // Utilisateurs actifs par jour
      const activeUsers: any = await this.prisma.$queryRaw`
        SELECT
          DATE(last_login_at) as date,
          COUNT(DISTINCT id) as count
        FROM users
        WHERE last_login_at >= ${startDate}
        GROUP BY DATE(last_login_at)
        ORDER BY date ASC
      `;

      // Créer des tableaux avec les types explicites
      const dates: string[] = [];
      const newData: number[] = [];
      const activeData: number[] = [];

      for (let i = 0; i < days; i++) {
        const currentDate = new Date(startDate);
        currentDate.setDate(currentDate.getDate() + i);
        const dateStr = currentDate.toISOString().split('T')[0];

        dates.push(dateStr);

        const newCount = newUsers.find((d: any) =>
          d.date.toISOString().split('T')[0] === dateStr
        );
        newData.push(newCount ? Number(newCount.count) : 0);

        const activeCount = activeUsers.find((d: any) =>
          d.date && d.date.toISOString().split('T')[0] === dateStr
        );
        activeData.push(activeCount ? Number(activeCount.count) : 0);
      }

      return {
        labels: dates,
        new: newData,
        active: activeData
      };
    } catch (error) {
      console.error('Error in getUserGrowthData:', error);
      return {
        labels: [] as string[],
        new: [] as number[],
        active: [] as number[]
      };
    }
  }

  private async getSurveyCompletionData(startDate: Date, days: number) {
    try {
      const completedData: any = await this.prisma.$queryRaw`
        SELECT
          DATE(completed_at) as date,
          COUNT(*) as count
        FROM user_surveys
        WHERE completed_at >= ${startDate}
          AND status = 'completed'
        GROUP BY DATE(completed_at)
        ORDER BY date ASC
      `;

      const abandonedData: any = await this.prisma.$queryRaw`
        SELECT
          DATE(updated_at) as date,
          COUNT(*) as count
        FROM user_surveys
        WHERE updated_at >= ${startDate}
          AND status = 'abandoned'
        GROUP BY DATE(updated_at)
        ORDER BY date ASC
      `;

      // Créer des tableaux avec les types explicites
      const dates: string[] = [];
      const completed: number[] = [];
      const abandoned: number[] = [];

      for (let i = 0; i < days; i++) {
        const currentDate = new Date(startDate);
        currentDate.setDate(currentDate.getDate() + i);
        const dateStr = currentDate.toISOString().split('T')[0];

        dates.push(dateStr);

        const completedCount = completedData.find((d: any) =>
          d.date && d.date.toISOString().split('T')[0] === dateStr
        );
        completed.push(completedCount ? Number(completedCount.count) : 0);

        const abandonedCount = abandonedData.find((d: any) =>
          d.date && d.date.toISOString().split('T')[0] === dateStr
        );
        abandoned.push(abandonedCount ? Number(abandonedCount.count) : 0);
      }

      return {
        labels: dates,
        completed,
        abandoned
      };
    } catch (error) {
      console.error('Error in getSurveyCompletionData:', error);
      return {
        labels: [] as string[],
        completed: [] as number[],
        abandoned: [] as number[]
      };
    }
  }


  private async getRevenueData() {
    try {
      const sixMonthsAgo = subDays(new Date(), 180);

      const revenueData: any = await this.prisma.$queryRaw`
        SELECT
          TO_CHAR(DATE_TRUNC('month', completed_at), 'Mon') as month,
        SUM(amount_final) / 100 as revenue
        FROM payment_requests
        WHERE status = 'completed'
          AND completed_at >= ${sixMonthsAgo}
        GROUP BY DATE_TRUNC('month', completed_at)
        ORDER BY DATE_TRUNC('month', completed_at) ASC
      `;

      const labels: string[] = revenueData.map((d: any) => d.month);
      const data: number[] = revenueData.map((d: any) => Number(d.revenue));

      return {
        labels,
        data
      };
    } catch (error) {
      console.error('Error in getRevenueData:', error);
      // Retourner des données mockées si erreur
      return {
        labels: ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun'],
        data: [1200000, 1900000, 3000000, 2500000, 2800000, 3500000]
      };
    }
  }



  // Ajouter ces méthodes dans dashboard.service.ts

  async getRecentActivities(limit: number = 20, resource?: string) {
    const where: any = {};
    if (resource) where.resource = resource;

    const activities = await this.prisma.actionLog.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
          }
        }
      },
      orderBy: { created_at: 'desc' },
      take: limit
    });

    return activities;
  }

  async getUserDetailedStats(groupBy?: string) {
    const now = new Date();

    if (groupBy === 'country') {
      const byCountry = await this.prisma.user.groupBy({
        by: ['country_id'],
        _count: true,
        orderBy: { _count: { country_id: 'desc' } }
      });

      // Enrichir avec les noms de pays
      const countriesData = await Promise.all(
        byCountry.map(async (item) => {
          const country = item.country_id
            ? await this.prisma.country.findUnique({ where: { id: item.country_id } })
            : null;
          return {
            country: country?.name || 'Non spécifié',
            count: item._count
          };
        })
      );

      return { by_country: countriesData };
    }

    if (groupBy === 'age') {
      const users = await this.prisma.user.findMany({
        select: { birth_date: true }
      });

      const ageGroups = {
        '18-24': 0,
        '25-34': 0,
        '35-44': 0,
        '45-54': 0,
        '55+': 0
      };

      users.forEach(user => {
        if (!user.birth_date) return;
        const age = Math.floor((now.getTime() - new Date(user.birth_date).getTime()) / (365.25 * 24 * 60 * 60 * 1000));

        if (age >= 18 && age <= 24) ageGroups['18-24']++;
        else if (age >= 25 && age <= 34) ageGroups['25-34']++;
        else if (age >= 35 && age <= 44) ageGroups['35-44']++;
        else if (age >= 45 && age <= 54) ageGroups['45-54']++;
        else if (age >= 55) ageGroups['55+']++;
      });

      return { by_age: ageGroups };
    }

    // Par défaut, retourner les stats générales
    return this.getUserStats(
      startOfDay(now),
      startOfWeek(now),
      startOfMonth(now)
    );
  }

  async getSurveyDetailedStats(period: string) {
    const now = new Date();
    let startDate: Date;

    switch(period) {
      case 'today':
        startDate = startOfDay(now);
        break;
      case 'week':
        startDate = subDays(now, 7);
        break;
      case 'month':
        startDate = subDays(now, 30);
        break;
      default:
        startDate = subDays(now, 30);
    }

    const [
      totalSurveys,
      byStatus,
      byCategory,
      topSurveys,
      responsesByDay
    ] = await Promise.all([
      this.prisma.survey.count(),

      this.prisma.survey.groupBy({
        by: ['status'],
        _count: true
      }),

      this.prisma.survey.groupBy({
        by: ['category'],
        _count: true,
        where: { category: { not: null } }
      }),

      this.prisma.survey.findMany({
        select: {
          id: true,
          title: true,
          completion_rate: true,
          current_participants: true,
          max_participants: true
        },
        orderBy: { completion_rate: 'desc' },
        take: 10
      }),

      this.prisma.$queryRaw`
      SELECT 
        DATE(completed_at) as date,
        COUNT(*) as responses
      FROM user_surveys
      WHERE completed_at >= ${startDate}
      AND status = 'completed'
      GROUP BY DATE(completed_at)
      ORDER BY date ASC
    `
    ]);

    return {
      total: totalSurveys,
      by_status: byStatus,
      by_category: byCategory,
      top_surveys: topSurveys,
      responses_timeline: responsesByDay
    };
  }

  async getFinancialDetailedStats(period: string, groupBy: string) {
    const now = new Date();
    let startDate: Date;

    switch(period) {
      case 'today':
        startDate = startOfDay(now);
        break;
      case 'week':
        startDate = subDays(now, 7);
        break;
      case 'month':
        startDate = subDays(now, 30);
        break;
      case 'year':
        startDate = subDays(now, 365);
        break;
      default:
        startDate = subDays(now, 30);
    }

    let groupByClause: string;
    switch(groupBy) {
      case 'hour':
        groupByClause = "DATE_TRUNC('hour', completed_at)";
        break;
      case 'day':
        groupByClause = "DATE(completed_at)";
        break;
      case 'week':
        groupByClause = "DATE_TRUNC('week', completed_at)";
        break;
      case 'month':
        groupByClause = "DATE_TRUNC('month', completed_at)";
        break;
      default:
        groupByClause = "DATE(completed_at)";
    }

    const revenueTimeline = await this.prisma.$queryRawUnsafe(`
    SELECT 
      ${groupByClause} as period,
      COUNT(*) as transactions,
      SUM(amount_final) / 100 as revenue,
      AVG(amount_final) / 100 as avg_amount
    FROM payment_requests
    WHERE status = 'completed'
    AND completed_at >= $1
    GROUP BY period
    ORDER BY period ASC
  `, startDate);

    const byMethod = await this.prisma.paymentRequest.groupBy({
      by: ['payment_method_id'],
      where: {
        status: 'completed',
        completed_at: { gte: startDate }
      },
      _sum: { amount_final: true },
      _count: true
    });

    // Enrichir avec les noms des méthodes
    const methodsData = await Promise.all(
      byMethod.map(async (item) => {
        const method = await this.prisma.paymentMethod.findUnique({
          where: { id: item.payment_method_id }
        });
        return {
          method: method?.name || 'Inconnu',
          provider: method?.provider,
          revenue: (item._sum.amount_final || 0) / 100,
          count: item._count
        };
      })
    );

    return {
      timeline: revenueTimeline,
      by_method: methodsData,
      summary: {
        total_revenue: await this.getTotalRevenue(startDate),
        total_transactions: await this.getTotalTransactions(startDate),
        avg_transaction: await this.getAvgTransaction(startDate)
      }
    };
  }

  async getPerformanceMetrics() {
    const now = new Date();
    const hourAgo = subDays(now, 1/24);

    // Métriques basiques depuis la DB
    const [
      totalApiCalls,
      errorLogs,
      activeSessions
    ] = await Promise.all([
      this.prisma.actionLog.count({
        where: { created_at: { gte: hourAgo } }
      }),

      this.prisma.securityEvent.count({
        where: {
          created_at: { gte: hourAgo },
          event_type: 'error'
        }
      }),

      this.prisma.userSession.count({
        where: { is_active: true }
      })
    ]);

    return {
      api_calls_per_hour: totalApiCalls,
      error_rate: (errorLogs / Math.max(totalApiCalls, 1)) * 100,
      active_sessions: activeSessions,
      uptime: 99.9, // Normalement viendrait d'un service de monitoring
      avg_response_time: 250, // ms - viendrait d'APM
      memory_usage: process.memoryUsage().heapUsed / 1024 / 1024, // MB
      cpu_usage: 45 // % - viendrait du système
    };
  }

// Méthodes helper privées
  private async getTotalRevenue(since: Date) {
    const result = await this.prisma.paymentRequest.aggregate({
      where: {
        status: 'completed',
        completed_at: { gte: since }
      },
      _sum: { amount_final: true }
    });
    return (result._sum.amount_final || 0) / 100;
  }

  private async getTotalTransactions(since: Date) {
    return this.prisma.paymentRequest.count({
      where: {
        status: 'completed',
        completed_at: { gte: since }
      }
    });
  }

  private async getAvgTransaction(since: Date) {
    const result = await this.prisma.paymentRequest.aggregate({
      where: {
        status: 'completed',
        completed_at: { gte: since }
      },
      _avg: { amount_final: true }
    });
    return (result._avg.amount_final || 0) / 100;
  }


}