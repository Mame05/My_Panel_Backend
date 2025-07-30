// ========================================================================================
// src/rewards/services/points.service.ts - LOGIQUE 1 POINT = 1 FCFA
// ========================================================================================

import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import {
  TransactionType,
  RewardSource,
  WithdrawalStatus,
  POINTS_CONFIG
} from '../enums/reward.enums';
import { PaymentIntegrationInterface } from '../interfaces/payment-integration.interface';

export interface PointTransaction {
  id: string;
  userId: number;
  amount: number;
  balance: number;
  type: TransactionType;
  source: RewardSource;
  description: string;
  metadata?: any;
  createdAt: Date;
}

export interface WithdrawalReservation {
  id: string;
  userId: number;
  amount: number;
  status: WithdrawalStatus;
  createdAt: Date;
  confirmedAt?: Date;
  cancelledAt?: Date;
  reason?: string;
}

@Injectable()
export class PointsService implements PaymentIntegrationInterface {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {
  }

  // ========================================
  // ATTRIBUTION DE POINTS
  // ========================================

  async awardPoints(
    userId: number,
    amount: number,
    source: RewardSource,
    description: string,
    metadata: any = {}
  ): Promise<PointTransaction> {
    // Validation
    if (amount <= 0) {
      throw new BadRequestException('Le montant doit être positif');
    }

    if (amount > POINTS_CONFIG.MAX_SINGLE_AWARD) {
      throw new BadRequestException(`Montant maximum dépassé: ${POINTS_CONFIG.MAX_SINGLE_AWARD} FCFA`);
    }

    // Transaction atomique
    return await this.prisma.$transaction(async (tx) => {
      // Mettre à jour les points utilisateur
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          total_points: { increment: amount },
          available_points: { increment: amount },
        },
      });

      // Créer la transaction points
      const transaction = await tx.pointTransaction.create({
        data: {
          user_id: userId,
          amount,
          balance: updatedUser.available_points,
          type: TransactionType.CREDIT,
          source,
          description,
          metadata,
        },
      });

      // Log audit
      await this.auditService.log(userId, 'points_awarded', {
        amount,
        source,
        new_balance: updatedUser.available_points,
      });

      return {
        id: transaction.id.toString(),
        userId: transaction.user_id,
        amount: transaction.amount,
        balance: transaction.balance,
        type: transaction.type as TransactionType,
        source: transaction.source as RewardSource,
        description: transaction.description,
        metadata: transaction.metadata,
        createdAt: transaction.created_at,
      };
    });
  }

  /**
   * Attribution automatique selon vos règles métier migrées
   * Points = mark * 100 (selon votre migration)
   */
  async awardSurveyPoints(userId: number, surveyMark: number): Promise<PointTransaction> {
    const pointsAmount = Math.round(surveyMark * 100); // Votre logique migrée

    return await this.awardPoints(
      userId,
      pointsAmount,
      RewardSource.SURVEY_COMPLETION,
      `Sondage terminé - ${pointsAmount} FCFA`,
      { survey_mark: surveyMark }
    );
  }
}
