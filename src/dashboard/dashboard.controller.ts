// ================================================================
// DASHBOARD CONTROLLER COMPLET - BACKEND
// ================================================================
// Fichier: src/dashboard/dashboard.controller.ts

import {
  Controller,
  Get,
  Query,
  Param,
  UseGuards,
  BadRequestException,
  ParseIntPipe,
  ValidationPipe,
  HttpStatus,
  HttpCode
  // Removed CacheInterceptor and CacheTTL - deprecated in newer versions
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';
import { User } from '@prisma/client';
import { CacheTTL } from '@nestjs/common/cache';
import { Public } from '../auth/decorators/public.decorator';

// DTOs pour la documentation Swagger
class PeriodQueryDto {
  period?: string;
}

class PaginationQueryDto {
  limit?: string;
  offset?: string;
}

@ApiTags('📊 Dashboard')
@Controller('dashboard')
@UseGuards(JwtAuthGuard, RBACGuard)
@ApiBearerAuth()
// Note: Pour le cache, utilisez @nestjs/cache-manager dans un interceptor séparé
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  // ================================================================
  // 1. OVERVIEW (EXÉCUTIF)
  // ================================================================

  @Get('overview')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({
    summary: 'Dashboard principal - Vue exécutive',
    description: 'Métriques globales pour la direction: trafic, production, économie, sécurité'
  })
  @ApiResponse({ status: 200, description: 'Métriques récupérées avec succès' })
  // Cache: 5 minutes - à implémenter avec @nestjs/cache-manager
  async getOverview(
    @Query('period') period: string = 'today'
  ) {
    const validPeriods = ['today', 'week', 'month', 'quarter', 'year'];
    if (!validPeriods.includes(period)) {
      throw new BadRequestException(`Invalid period. Must be one of: ${validPeriods.join(', ')}`);
    }

    return this.dashboardService.getOverviewMetrics(period);
  }

  @Get('overview/traffic')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Métriques de trafic et usage' })
  @ApiQuery({ name: 'period', required: false })
  async getTrafficUsage(
    @Query('period') period: string = 'today'
  ) {
    const dateRange = this.getDateRangeFromPeriod(period);
    return this.dashboardService.getTrafficUsage(dateRange);
  }

  @Get('overview/production')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Métriques de production et qualité' })
  async getProductionQuality(
    @Query('period') period: string = 'today'
  ) {
    const dateRange = this.getDateRangeFromPeriod(period);
    return this.dashboardService.getProductionQuality(dateRange);
  }

  @Get('overview/economy')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Métriques économiques et paiements' })
  async getEconomyPayments(
    @Query('period') period: string = 'today'
  ) {
    const dateRange = this.getDateRangeFromPeriod(period);
    return this.dashboardService.getEconomyPayments(dateRange);
  }

  @Get('overview/security')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({ summary: 'Métriques de sécurité et fraude' })
  async getSecurityFraud(
    @Query('period') period: string = 'today'
  ) {
    const dateRange = this.getDateRangeFromPeriod(period);
    return this.dashboardService.getSecurityFraud(dateRange);
  }

  @Public() // ⬅️ AJOUT
  @Get('overview/health')
  @RequirePermissions('dashboard', ['read']) // (peut rester, il sera ignoré si @Public)
  @ApiOperation({ summary: 'Santé système' })
  @CacheTTL(60)
  async getSystemHealth() {
    return this.dashboardService.getSystemHealth();
  }

  // ================================================================
  // 2. SURVEYS ANALYTICS
  // ================================================================

  @Get('surveys/funnel/:surveyId')
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Funnel de conversion d\'un sondage',
    description: 'Analyse du parcours: vues → démarrés → complétés'
  })
  @ApiParam({ name: 'surveyId', type: 'number' })
  async getSurveyFunnel(
    @Param('surveyId', ParseIntPipe) surveyId: number
  ) {
    return this.dashboardService.getSurveyFunnel(surveyId);
  }

  @Get('surveys/completion-heatmap')
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Heatmap de complétion',
    description: 'Distribution des complétions par heure et jour de la semaine'
  })
  @ApiQuery({ name: 'surveyId', required: false, type: 'number' })
  async getSurveyCompletionHeatmap(
    @Query('surveyId') surveyId?: string
  ) {
    const id = surveyId ? parseInt(surveyId, 10) : undefined;
    if (surveyId && (isNaN(id!) || id! <= 0)) {
      throw new BadRequestException('surveyId must be a positive number');
    }
    return this.dashboardService.getSurveyCompletionHeatmap(id);
  }

  @Get('surveys/:surveyId/audience')
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Analyse de l\'audience d\'un sondage',
    description: 'Démographie, géographie et devices'
  })
  @ApiParam({ name: 'surveyId', type: 'number' })
  async getSurveyAudience(
    @Param('surveyId', ParseIntPipe) surveyId: number
  ) {
    return this.dashboardService.getSurveyAudience(surveyId);
  }

  @Get('surveys/:surveyId/quality')
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Métriques de qualité d\'un sondage',
    description: 'Scores de qualité, durées, réponses invalides'
  })
  @ApiParam({ name: 'surveyId', type: 'number' })
  async getSurveyQuality(
    @Param('surveyId', ParseIntPipe) surveyId: number
  ) {
    return this.dashboardService.getSurveyQuality(surveyId);
  }

  // ================================================================
  // 3. PANÉLISTES (UTILISATEURS)
  // ================================================================

  @Get('users/onboarding-funnel')
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Entonnoir d\'onboarding',
    description: 'Inscription → Email vérifié → Phone vérifié → 1er sondage'
  })
  @CacheTTL(3600) // Cache 1 heure
  async getUserOnboardingFunnel() {
    return this.dashboardService.getUserOnboardingFunnel();
  }

  @Get('users/segmentation')
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Segmentation des utilisateurs',
    description: 'Par niveau, activité, pays, valeur'
  })
  @CacheTTL(1800) // Cache 30 minutes
  async getUserSegmentation() {
    return this.dashboardService.getUserSegmentation();
  }

  @Get('users/retention-cohorts')
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Cohortes de rétention',
    description: 'Analyse de rétention par cohorte hebdomadaire'
  })
  @CacheTTL(3600)
  async getUserRetentionCohorts() {
    return this.dashboardService.getUserRetentionCohorts();
  }

  @Get('users/value')
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: 'Valeur des utilisateurs',
    description: 'Points totaux, distribution, LTV'
  })
  async getUserValue() {
    return this.dashboardService.getUserValue();
  }

  // ================================================================
  // 4. PAIEMENTS
  // ================================================================

  @Get('payments/backlog')
  @RequirePermissions('payments', ['read'])
  @ApiOperation({
    summary: 'File d\'attente des paiements',
    description: 'Demandes en attente et en traitement'
  })
  async getPaymentBacklog() {
    return this.dashboardService.getPaymentBacklog();
  }

  @Get('payments/sla')
  @RequirePermissions('payments', ['read'])
  @ApiOperation({
    summary: 'Métriques SLA paiements',
    description: 'Délais de traitement et respect des SLA'
  })
  @CacheTTL(600)
  async getPaymentSLA() {
    return this.dashboardService.getPaymentSLA();
  }

  @Get('payments/risk')
  @RequirePermissions('payments', ['read'])
  @ApiOperation({
    summary: 'Analyse des risques de paiement',
    description: 'Utilisateurs à risque, doublons, patterns suspects'
  })
  async getPaymentRisk() {
    return this.dashboardService.getPaymentRisk();
  }

  @Get('payments/costs')
  @RequirePermissions('payments', ['read'])
  @ApiOperation({
    summary: 'Coûts des paiements',
    description: 'Frais par provider, évolution des coûts'
  })
  async getPaymentCosts() {
    return this.dashboardService.getPaymentCosts();
  }

  // ================================================================
  // 5. FRAUDE & SÉCURITÉ
  // ================================================================

  @Get('fraud/anomalies')
  @RequirePermissions('security', ['read'])
  @ApiOperation({
    summary: 'Détection d\'anomalies',
    description: 'Multi-comptes, burst inscriptions, sessions suspectes'
  })
  @HttpCode(HttpStatus.OK)
  async getFraudAnomalies() {
    return this.dashboardService.getFraudAnomalies();
  }

  @Get('fraud/heatmap')
  @RequirePermissions('security', ['read'])
  @ApiOperation({
    summary: 'Heatmap de fraude',
    description: 'Distribution temporelle des tentatives bloquées'
  })
  @CacheTTL(300)
  async getFraudHeatmap() {
    return this.dashboardService.getFraudHeatmap();
  }

  @Get('fraud/user-scores')
  @RequirePermissions('security', ['read'])
  @ApiOperation({
    summary: 'Scores de fraude utilisateurs',
    description: 'Distribution des scores et utilisateurs suspects'
  })
  async getUserFraudScores() {
    return this.dashboardService.getUserFraudScores();
  }

  // ================================================================
  // 6. TEMPS RÉEL
  // ================================================================

  @Get('realtime')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({
    summary: 'Métriques temps réel',
    description: 'Utilisateurs en ligne, réponses en cours, alertes actives'
  })
  @CacheTTL(0) // Pas de cache
  async getRealtimeMetrics() {
    return this.dashboardService.getRealtimeMetrics();
  }

  @Get('realtime/alerts')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({
    summary: 'Alertes actives',
    description: 'Toutes les alertes système non résolues'
  })
  async getAlerts() {
    return this.dashboardService.streamAlerts();
  }

  // Note: Pour un vrai streaming, utiliser Server-Sent Events ou WebSocket
  // @Sse('realtime/stream')
  // streamEvents(): Observable<MessageEvent> {
  //   return interval(5000).pipe(
  //     switchMap(() => this.dashboardService.getRealtimeMetrics()),
  //     map(data => ({ data }))
  //   );
  // }

  // ================================================================
  // 7. PRÉDICTIONS & PROJECTIONS
  // ================================================================

  @Get('predictions/payment-forecast')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({
    summary: 'Prévision des paiements',
    description: 'Projection des demandes de paiement sur N mois'
  })
  @ApiQuery({
    name: 'months',
    required: false,
    type: 'number',
    description: 'Nombre de mois à projeter (défaut: 6)'
  })
  @CacheTTL(3600)
  async getPaymentForecast(
    @Query('months') months?: string
  ) {
    const monthCount = months ? parseInt(months, 10) : 6;
    if (isNaN(monthCount) || monthCount < 1 || monthCount > 12) {
      throw new BadRequestException('months must be between 1 and 12');
    }
    return this.dashboardService.getPaymentForecast(monthCount);
  }

  @Get('predictions/points-projection')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({
    summary: 'Projection des points',
    description: 'Estimation des points qui seront distribués'
  })
  @CacheTTL(3600)
  async getPointsProjection() {
    return this.dashboardService.getPointsProjection();
  }

  @Get('predictions/budget-simulation')
  @RequirePermissions('dashboard', ['read'])
  @ApiOperation({
    summary: 'Simulation budget',
    description: 'Impact budgétaire de l\'ajout de nouveaux utilisateurs'
  })
  @ApiQuery({
    name: 'users',
    required: true,
    type: 'number',
    description: 'Nombre d\'utilisateurs additionnels'
  })
  async simulateBudgetImpact(
    @Query('users') users: string
  ) {
    const additionalUsers = parseInt(users, 10);
    if (isNaN(additionalUsers) || additionalUsers < 1) {
      throw new BadRequestException('users must be a positive number');
    }
    return this.dashboardService.simulateBudgetImpact(additionalUsers);
  }

  // ================================================================
  // 8. DÉTECTION D'ANOMALIES
  // ================================================================

  @Get('anomalies/detect')
  @RequirePermissions('security', ['read'])
  @ApiOperation({
    summary: 'Détection globale d\'anomalies',
    description: 'Analyse complète: surveys, paiements, fraude'
  })
  @CacheTTL(300)
  async detectAnomalies() {
    return this.dashboardService.detectAnomalies();
  }

  @Get('anomalies/surveys')
  @RequirePermissions('surveys', ['read'])
  @ApiOperation({
    summary: 'Anomalies dans les sondages',
    description: 'Sondages avec métriques suspectes'
  })
  async detectSurveyAnomalies() {
    const result = await this.dashboardService.detectAnomalies();
    return {
      timestamp: result.timestamp,
      anomalies: result.anomalies.surveys,
      count: result.anomalies.surveys.length
    };
  }

  @Get('anomalies/payments')
  @RequirePermissions('payments', ['read'])
  @ApiOperation({
    summary: 'Anomalies dans les paiements',
    description: 'Paiements avec montants ou patterns suspects'
  })
  async detectPaymentAnomalies() {
    const result = await this.dashboardService.detectAnomalies();
    return {
      timestamp: result.timestamp,
      anomalies: result.anomalies.payments,
      count: result.anomalies.payments.length
    };
  }

  @Get('anomalies/fraud')
  @RequirePermissions('security', ['read'])
  @ApiOperation({
    summary: 'Patterns de fraude détectés',
    description: 'Activités frauduleuses identifiées'
  })
  async detectFraudPatterns() {
    const result = await this.dashboardService.detectAnomalies();
    return {
      timestamp: result.timestamp,
      anomalies: result.anomalies.fraud,
      count: result.anomalies.fraud.length
    };
  }

  // ================================================================
  // ENDPOINTS SPÉCIALISÉS PAR RÔLE
  // ================================================================

  @Get('admin/summary')
  @RequirePermissions('dashboard', ['admin'])
  @ApiOperation({
    summary: '[Admin] Dashboard complet 360°',
    description: 'Vue complète pour les administrateurs'
  })
  async getAdminDashboard(
    @CurrentUser() user: User,
    @Query('period') period: string = 'today'
  ) {
    // Dashboard complet pour admin avec toutes les métriques
    const [
      overview,
      anomalies,
      predictions,
      realtime
    ] = await Promise.all([
      this.dashboardService.getOverviewMetrics(period),
      this.dashboardService.detectAnomalies(),
      this.dashboardService.getPaymentForecast(3),
      this.dashboardService.getRealtimeMetrics()
    ]);

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role_id
      },
      dashboard: {
        overview,
        anomalies: {
          total: anomalies.total_anomalies,
          critical: anomalies.anomalies.fraud.length
        },
        predictions: predictions.projections[0],
        realtime
      },
      generated_at: new Date()
    };
  }

  @Get('ops/payment-dashboard')
  @RequirePermissions('payments', ['read'])
  @ApiOperation({
    summary: '[Ops] Dashboard paiements',
    description: 'Vue spécialisée pour l\'équipe opérations'
  })
  async getOpsDashboard() {
    const [backlog, sla, risk, costs] = await Promise.all([
      this.dashboardService.getPaymentBacklog(),
      this.dashboardService.getPaymentSLA(),
      this.dashboardService.getPaymentRisk(),
      this.dashboardService.getPaymentCosts()
    ]);

    return {
      backlog,
      sla,
      risk: {
        high_risk_users: risk.high_risk_users.length,
        duplicate_phones: risk.duplicate_phone_numbers.length
      },
      costs: costs.current_month,
      generated_at: new Date()
    };
  }

  @Get('growth/acquisition-dashboard')
  @RequirePermissions('users', ['read'])
  @ApiOperation({
    summary: '[Growth] Dashboard acquisition & rétention',
    description: 'Vue spécialisée pour l\'équipe growth'
  })
  @CacheTTL(1800)
  async getGrowthDashboard() {
    const [
      funnel,
      segmentation,
      cohorts,
      traffic
    ] = await Promise.all([
      this.dashboardService.getUserOnboardingFunnel(),
      this.dashboardService.getUserSegmentation(),
      this.dashboardService.getUserRetentionCohorts(),
      this.dashboardService.getTrafficUsage(this.getDateRangeFromPeriod('month'))
    ]);

    return {
      acquisition: {
        funnel,
        new_users: traffic.new_users_today,
        activation_rate: traffic.activation_rate
      },
      retention: {
        day_1: traffic.retention.day_1,
        day_7: traffic.retention.day_7,
        cohorts: cohorts.cohorts[0] // Dernière cohorte
      },
      segmentation,
      generated_at: new Date()
    };
  }

  @Get('security/threat-dashboard')
  @RequirePermissions('security', ['read'])
  @ApiOperation({
    summary: '[Security] Dashboard menaces',
    description: 'Vue spécialisée pour l\'équipe sécurité'
  })
  async getSecurityDashboard() {
    const [
      anomalies,
      heatmap,
      scores,
      security
    ] = await Promise.all([
      this.dashboardService.getFraudAnomalies(),
      this.dashboardService.getFraudHeatmap(),
      this.dashboardService.getUserFraudScores(),
      this.dashboardService.getSecurityFraud(this.getDateRangeFromPeriod('today'))
    ]);

    return {
      threat_level: this.calculateThreatLevel(anomalies, security),
      anomalies: anomalies.summary,
      heatmap: heatmap.peak_fraud_times,
      high_risk_users: scores.suspicious_users.length,
      blocked_today: security.registration_attempts.blocked,
      critical_events: security.critical_events,
      generated_at: new Date()
    };
  }

  // ================================================================
  // MÉTHODES UTILITAIRES PRIVÉES
  // ================================================================

  private getDateRangeFromPeriod(period: string): { from: Date; to: Date } {
    const now = new Date();
    let from: Date;

    switch (period) {
      case 'today':
        from = new Date(now.setHours(0, 0, 0, 0));
        break;
      case 'week':
        from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'month':
        from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case 'quarter':
        from = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'year':
        from = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        break;
      default:
        from = new Date(now.setHours(0, 0, 0, 0));
    }

    return { from, to: new Date() };
  }

  private calculateThreatLevel(anomalies: any, security: any): string {
    const totalAnomalies =
      anomalies.summary.total_multi_accounts +
      anomalies.summary.total_burst_ips +
      anomalies.summary.active_risky_sessions;

    if (security.critical_events > 0 || totalAnomalies > 20) {
      return 'CRITICAL';
    }
    if (security.suspicious_accounts > 10 || totalAnomalies > 10) {
      return 'HIGH';
    }
    if (security.fraud_score_avg > 0.5 || totalAnomalies > 5) {
      return 'MEDIUM';
    }
    return 'LOW';
  }
}