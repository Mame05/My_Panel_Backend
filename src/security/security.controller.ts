// ================================================================
// SECURITY CONTROLLER - BACKEND NESTJS
// ================================================================
// Fichier: src/security/security.controller.ts

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RBACGuard } from '../guards/rbac.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';


@ApiTags('🔒 Security Management')
@Controller('security')
@UseGuards(JwtAuthGuard, RBACGuard)
@ApiBearerAuth()
export class SecurityController {
  constructor(private readonly prisma: PrismaService) {}

  // ================================================================
  // DASHBOARD & STATISTIQUES
  // ================================================================

  @Get('dashboard')
  @RequirePermissions('security', ['read'])
  @ApiOperation({ summary: 'Dashboard de sécurité' })
  async getSecurityDashboard() {
    const [
      totalEvents,
      criticalEvents,
      suspiciousAccounts,
      activeSessions,
      fraudAttempts,
      blockedIPs
    ] = await Promise.all([
      this.prisma.securityEvent.count(),
      this.prisma.securityEvent.count({ where: { severity: 'critical', is_resolved: false } }),
      this.prisma.user.count({ where: { fraud_score: { gte: 0.7 } } }),
      this.prisma.userSession.count({ where: { is_active: true } }),
      this.prisma.registrationAttempt.count({ where: { is_suspicious: true } }),
      this.prisma.registrationAttempt.groupBy({
        by: ['ip_address'],
        where: { status: 'blocked' },
        _count: true
      })
    ]);

    // Événements récents
    const recentEvents = await this.prisma.securityEvent.findMany({
      take: 10,
      orderBy: { created_at: 'desc' },
      include: { user: { select: { id: true, email: true, firstname: true, lastname: true } } }
    });

    // Statistiques par jour (7 derniers jours)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const dailyStats = await this.prisma.securityEvent.groupBy({
      by: ['created_at'],
      where: { created_at: { gte: sevenDaysAgo } },
      _count: true
    });

    return {
      overview: {
        total_events: totalEvents,
        critical_events: criticalEvents,
        suspicious_accounts: suspiciousAccounts,
        active_sessions: activeSessions,
        fraud_attempts: fraudAttempts,
        blocked_ips: blockedIPs.length
      },
      recent_events: recentEvents,
      daily_stats: dailyStats,
      alerts: {
        high_priority: criticalEvents,
        medium_priority: await this.prisma.securityEvent.count({
          where: { severity: 'high', is_resolved: false }
        }),
        low_priority: await this.prisma.securityEvent.count({
          where: { severity: 'medium', is_resolved: false }
        })
      }
    };
  }

  // ================================================================
  // DÉTECTION DE FRAUDE
  // ================================================================

  @Get('fraud-detection')
  @RequirePermissions('security', ['read'])
  @ApiOperation({ summary: 'Détection de fraude en temps réel' })
  async getFraudDetection(
    @Query('page', ParseIntPipe) page: number = 1,
    @Query('limit', ParseIntPipe) limit: number = 20
  ) {
    const skip = (page - 1) * limit;

    // Détection multi-comptes
    const multiAccounts = await this.prisma.$queryRaw`
      SELECT 
        device_fingerprint_id,
        COUNT(DISTINCT user_id) as account_count,
        array_agg(DISTINCT user_id) as user_ids
      FROM registration_attempts
      WHERE status = 'success' 
        AND device_fingerprint_id IS NOT NULL
      GROUP BY device_fingerprint_id
      HAVING COUNT(DISTINCT user_id) > 1
    `;

    // IP suspectes
    const suspiciousIPs = await this.prisma.registrationAttempt.groupBy({
      by: ['ip_address'],
      where: {
        created_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      },
      _count: { id: true },
      having: { id: { _count: { gt: 5 } } }
    });

    // Tentatives de fraude récentes
    const fraudAttempts = await this.prisma.registrationAttempt.findMany({
      where: { is_suspicious: true },
      take: limit,
      skip,
      orderBy: { created_at: 'desc' },
      include: {
        device_fingerprint: true,
        created_user: { select: { id: true, email: true } }
      }
    });

    return {
      multi_accounts: multiAccounts,
      suspicious_ips: suspiciousIPs,
      fraud_attempts: fraudAttempts,
      pagination: {
        page,
        limit,
        total: await this.prisma.registrationAttempt.count({ where: { is_suspicious: true } })
      }
    };
  }

  @Post('fraud-detection/block-ip')
  @RequirePermissions('security', ['update'])
  @ApiOperation({ summary: 'Bloquer une adresse IP' })
  async blockIP(@Body() data: { ip: string, reason: string }) {
    // Créer un événement de sécurité
    const event = await this.prisma.securityEvent.create({
      data: {
        event_type: 'ip_blocked',
        severity: 'high',
        ip_address: data.ip,
        description: `IP bloquée: ${data.reason}`,
        metadata: { reason: data.reason, blocked_at: new Date() }
      }
    });

    // Marquer toutes les sessions de cette IP comme suspectes
    await this.prisma.userSession.updateMany({
      where: { ip_address: data.ip, is_active: true },
      data: { is_suspicious: true, is_active: false }
    });

    return { message: 'IP bloquée avec succès', event };
  }

  // ================================================================
  // SESSIONS ACTIVES
  // ================================================================

  @Get('sessions')
  @RequirePermissions('security', ['read'])
  @ApiOperation({ summary: 'Toutes les sessions actives' })
  async getActiveSessions(
    @Query('page', ParseIntPipe) page: number = 1,
    @Query('limit', ParseIntPipe) limit: number = 50,
    @Query('suspicious') suspicious?: boolean
  ) {
    const where: any = { is_active: true };
    if (suspicious !== undefined) {
      where.is_suspicious = suspicious;
    }

    const sessions = await this.prisma.userSession.findMany({
      where,
      take: limit,
      skip: (page - 1) * limit,
      orderBy: { last_activity: 'desc' },
      include: {
        user: { select: { id: true, email: true, firstname: true, lastname: true } }
      }
    });

    return {
      sessions,
      stats: {
        total_active: await this.prisma.userSession.count({ where: { is_active: true } }),
        suspicious: await this.prisma.userSession.count({
          where: { is_active: true, is_suspicious: true }
        })
      },
      pagination: {
        page,
        limit,
        total: await this.prisma.userSession.count({ where })
      }
    };
  }

  @Post('sessions/:id/terminate')
  @RequirePermissions('security', ['update'])
  @ApiOperation({ summary: 'Terminer une session' })
  async terminateSession(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any) {
    const session = await this.prisma.userSession.update({
      where: { id },
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });

    // Log l'action
    await this.prisma.actionLog.create({
      data: {
        user_id: user.userId,
        action: 'terminate_session',
        resource: 'session',
        resource_id: id,
        details: { session_user_id: session.user_id }
      }
    });

    return { message: 'Session terminée' };
  }

  // ================================================================
  // ÉVÉNEMENTS DE SÉCURITÉ
  // ================================================================

  @Get('events')
  @RequirePermissions('security', ['read'])
  @ApiOperation({ summary: 'Liste des événements de sécurité' })
  async getSecurityEvents(
    @Query('page', ParseIntPipe) page: number = 1,
    @Query('limit', ParseIntPipe) limit: number = 50,
    @Query('severity') severity?: string,
    @Query('resolved') resolved?: boolean
  ) {
    const where: any = {};
    if (severity) where.severity = severity;
    if (resolved !== undefined) where.is_resolved = resolved;

    const events = await this.prisma.securityEvent.findMany({
      where,
      take: limit,
      skip: (page - 1) * limit,
      orderBy: { created_at: 'desc' },
      include: {
        user: { select: { id: true, email: true, firstname: true, lastname: true } },
        resolver: { select: { id: true, email: true, firstname: true, lastname: true } }
      }
    });

    return {
      events,
      pagination: {
        page,
        limit,
        total: await this.prisma.securityEvent.count({ where })
      }
    };
  }

  @Put('events/:id/resolve')
  @RequirePermissions('security', ['update'])
  @ApiOperation({ summary: 'Résoudre un événement' })
  async resolveEvent(
    @Param('id', ParseIntPipe) id: number,
    @Body() data: { notes?: string },
    @CurrentUser() user: any
  ) {
    const event = await this.prisma.securityEvent.update({
      where: { id },
      data: {
        is_resolved: true,
        resolved_by: user.userId,
        resolved_at: new Date(),
        metadata: { ...data }
      }
    });

    return event;
  }

  // ================================================================
  // RÈGLES ANTI-FRAUDE
  // ================================================================

  @Get('rules')
  @RequirePermissions('security', ['read'])
  @ApiOperation({ summary: 'Liste des règles anti-fraude' })
  async getFraudRules() {
    return this.prisma.fraudRule.findMany({
      orderBy: { priority: 'desc' }
    });
  }

  @Post('rules')
  @RequirePermissions('security', ['create'])
  @ApiOperation({ summary: 'Créer une règle anti-fraude' })
  async createFraudRule(@Body() data: any) {
    return this.prisma.fraudRule.create({ data });
  }

  @Put('rules/:id')
  @RequirePermissions('security', ['update'])
  @ApiOperation({ summary: 'Modifier une règle' })
  async updateFraudRule(@Param('id', ParseIntPipe) id: number, @Body() data: any) {
    return this.prisma.fraudRule.update({ where: { id }, data });
  }

  // ================================================================
  // COMPTES SUSPECTS
  // ================================================================

  @Get('suspicious-accounts')
  @RequirePermissions('security', ['read'])
  @ApiOperation({ summary: 'Liste des comptes suspects' })
  async getSuspiciousAccounts(
    @Query('page', ParseIntPipe) page: number = 1,
    @Query('limit', ParseIntPipe) limit: number = 20
  ) {
    const accounts = await this.prisma.user.findMany({
      where: {
        OR: [
          { fraud_score: { gte: 0.5 } },
          { failed_login_attempts: { gte: 5 } },
          { account_locked_until: { not: null } }
        ]
      },
      take: limit,
      skip: (page - 1) * limit,
      select: {
        id: true,
        email: true,
        firstname: true,
        lastname: true,
        fraud_score: true,
        failed_login_attempts: true,
        account_locked_until: true,
        created_at: true,
        last_login_at: true,
        status: true
      }
    });

    return {
      accounts,
      pagination: {
        page,
        limit,
        total: await this.prisma.user.count({
          where: { fraud_score: { gte: 0.5 } }
        })
      }
    };
  }

  // ================================================================
  // LOGS D'AUDIT
  // ================================================================

  @Get('audit-logs')
  @RequirePermissions('security', ['read'])
  @ApiOperation({ summary: 'Logs d\'audit' })
  async getAuditLogs(
    @Query('page', new ParseIntPipe({ optional: true })) page?: number,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('action') action?: string,
    @Query('userId', new ParseIntPipe({ optional: true })) userId?: number
  ) {
    const pageNum = page || 1;
    const limitNum = limit || 50;

    const where: any = {};
    if (action) where.action = action;
    if (userId) where.user_id = userId;

    const skip = (pageNum - 1) * limitNum;

    const logs = await this.prisma.actionLog.findMany({
      where,
      take: limitNum,
      skip,
      orderBy: { created_at: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstname: true,
            lastname: true
          }
        }
      }
    });

    const total = await this.prisma.actionLog.count({ where });

    return {
      logs,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    };
  }
}