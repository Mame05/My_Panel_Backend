// ========================================================================================
// src/rewards/interfaces/payment-integration.interface.ts
// INTERFACE CRITIQUE POUR LE MODULE PAYMENTS
// ========================================================================================

/**
 * Interface contractuelle entre le module Rewards et le module Payments
 *
 * Cette interface définit comment le module Payments peut interagir
 * avec le système de points sans connaître les détails internes.
 *
 * Principe: 1 POINT = 1 FRANC CFA
 */
export interface PaymentIntegrationInterface {
  /**
   * Vérifier le solde disponible d'un utilisateur
   * @param userId - ID de l'utilisateur
   * @returns Nombre de points disponibles (= FCFA disponibles)
   */
  getUserAvailableBalance(userId: number): Promise<number>;

  /**
   * Réserver des points pour un retrait
   * Les points sont "gelés" mais pas encore débités
   *
   * @param userId - ID de l'utilisateur
   * @param fcfaAmount - Montant en FCFA (= points car 1:1)
   * @param metadata - Données supplémentaires (méthode paiement, etc.)
   * @returns ID de réservation unique
   */
  reservePointsForWithdrawal(
    userId: number,
    fcfaAmount: number,
    metadata?: WithdrawalMetadata
  ): Promise<string>;

  /**
   * Confirmer un retrait et débiter définitivement les points
   * Appelé quand le paiement est effectivement traité
   *
   * @param userId - ID de l'utilisateur
   * @param reservationId - ID de réservation
   * @param paymentReference - Référence du paiement traité
   */
  confirmWithdrawal(
    userId: number,
    reservationId: string,
    paymentReference?: string
  ): Promise<void>;

  /**
   * Annuler un retrait et libérer les points réservés
   * Appelé si le paiement échoue ou est annulé
   *
   * @param userId - ID de l'utilisateur
   * @param reservationId - ID de réservation
   * @param reason - Raison de l'annulation
   */
  cancelWithdrawal(
    userId: number,
    reservationId: string,
    reason?: string
  ): Promise<void>;

  /**
   * Obtenir les détails d'une réservation
   * @param reservationId - ID de réservation
   * @returns Détails de la réservation ou null si inexistante
   */
  getReservationDetails(reservationId: string): Promise<ReservationDetails | null>;

  /**
   * Obtenir l'historique des retraits d'un utilisateur
   * @param userId - ID de l'utilisateur
   * @param options - Options de filtrage et pagination
   */
  getUserWithdrawalHistory(
    userId: number,
    options?: WithdrawalHistoryOptions
  ): Promise<WithdrawalHistoryResult>;

  /**
   * Calculer les frais de retrait (si applicable)
   * @param fcfaAmount - Montant en FCFA
   * @returns Montant des frais
   */
  calculateWithdrawalFees(fcfaAmount: number): Promise<number>;

  /**
   * Vérifier si un utilisateur peut effectuer un retrait
   * @param userId - ID de l'utilisateur
   * @param fcfaAmount - Montant demandé en FCFA
   * @returns Résultat de la vérification
   */
  canUserWithdraw(
    userId: number,
    fcfaAmount: number
  ): Promise<WithdrawalEligibilityResult>;
}

// ========================================================================================
// TYPES POUR L'INTERFACE
// ========================================================================================

export interface WithdrawalMetadata {
  paymentMethodId?: number;
  paymentProvider?: string;
  recipientInfo?: {
    name: string;
    phone: string;
    [key: string]: any;
  };
  requestedAt?: Date;
  clientIp?: string;
  userAgent?: string;
  [key: string]: any;
}

export interface ReservationDetails {
  id: string;
  userId: number;
  amount: number;               // En points (= FCFA)
  status: 'reserved' | 'confirmed' | 'cancelled' | 'expired';
  createdAt: Date;
  expiresAt: Date;
  confirmedAt?: Date;
  cancelledAt?: Date;
  metadata?: WithdrawalMetadata;
  paymentReference?: string;
}

export interface WithdrawalHistoryOptions {
  startDate?: Date;
  endDate?: Date;
  status?: 'reserved' | 'confirmed' | 'cancelled' | 'expired';
  limit?: number;
  offset?: number;
}

export interface WithdrawalHistoryResult {
  withdrawals: ReservationDetails[];
  total: number;
  totalAmount: number;         // Montant total retiré (confirmé)
  totalFees: number;           // Frais totaux
  pagination: {
    limit: number;
    offset: number;
    totalPages: number;
  };
}

export interface WithdrawalEligibilityResult {
  eligible: boolean;
  reason?: string;
  maxAmount?: number;          // Montant maximum autorisé
  minAmount?: number;          // Montant minimum requis
  availableBalance: number;    // Solde disponible
  pendingReservations: number; // Montant en cours de retrait
  suggestions?: string[];      // Suggestions pour l'utilisateur
}

// ========================================================================================
// CONSTANTES POUR LE MODULE PAYMENTS
// ========================================================================================

export const WITHDRAWAL_LIMITS = {
  MIN_AMOUNT: 100,              // 100 FCFA minimum
  MAX_AMOUNT: 100000,           // 100,000 FCFA maximum par retrait
  DAILY_LIMIT: 50000,           // 50,000 FCFA par jour
  MONTHLY_LIMIT: 500000,        // 500,000 FCFA par mois
  RESERVATION_EXPIRY: 24 * 60 * 60 * 1000  // 24h en millisecondes
} as const;

export const WITHDRAWAL_FEES = {
  PERCENTAGE: 0,                // Pas de frais en pourcentage
  FIXED: 0,                     // Pas de frais fixes
  MIN_FEE: 0,                   // Frais minimum
  MAX_FEE: 0                    // Frais maximum
} as const;

// ========================================================================================
// ERREURS SPÉCIFIQUES POUR LE MODULE PAYMENTS
// ========================================================================================

export class InsufficientPointsError extends Error {
  constructor(
    public readonly userId: number,
    public readonly requested: number,
    public readonly available: number
  ) {
    super(`Points insuffisants. Demandé: ${requested} FCFA, Disponible: ${available} FCFA`);
    this.name = 'InsufficientPointsError';
  }
}

export class ReservationNotFoundError extends Error {
  constructor(public readonly reservationId: string) {
    super(`Réservation ${reservationId} non trouvée`);
    this.name = 'ReservationNotFoundError';
  }
}

export class ReservationExpiredError extends Error {
  constructor(
    public readonly reservationId: string,
    public readonly expiredAt: Date
  ) {
    super(`Réservation ${reservationId} expirée le ${expiredAt.toISOString()}`);
    this.name = 'ReservationExpiredError';
  }
}

export class WithdrawalLimitExceededError extends Error {
  constructor(
    public readonly requested: number,
    public readonly limit: number,
    public readonly limitType: 'daily' | 'monthly' | 'per_transaction'
  ) {
    super(`Limite de retrait ${limitType} dépassée. Demandé: ${requested} FCFA, Limite: ${limit} FCFA`);
    this.name = 'WithdrawalLimitExceededError';
  }
}

// ========================================================================================
// ÉVÉNEMENTS POUR LA COMMUNICATION INTER-MODULES
// ========================================================================================

export interface WithdrawalEvent {
  type: 'withdrawal.reserved' | 'withdrawal.confirmed' | 'withdrawal.cancelled';
  userId: number;
  reservationId: string;
  amount: number;
  timestamp: Date;
  metadata?: any;
}

export interface PointsBalanceEvent {
  type: 'points.balance_changed';
  userId: number;
  oldBalance: number;
  newBalance: number;
  change: number;
  reason: string;
  timestamp: Date;
}

// ========================================================================================
// VALIDATION HELPERS POUR LE MODULE PAYMENTS
// ========================================================================================

export const validateWithdrawalAmount = (amount: number): { valid: boolean; error?: string } => {
  if (amount < WITHDRAWAL_LIMITS.MIN_AMOUNT) {
    return {
      valid: false,
      error: `Montant minimum: ${WITHDRAWAL_LIMITS.MIN_AMOUNT} FCFA`
    };
  }

  if (amount > WITHDRAWAL_LIMITS.MAX_AMOUNT) {
    return {
      valid: false,
      error: `Montant maximum: ${WITHDRAWAL_LIMITS.MAX_AMOUNT} FCFA`
    };
  }

  if (!Number.isInteger(amount)) {
    return {
      valid: false,
      error: 'Le montant doit être un nombre entier'
    };
  }

  return { valid: true };
};

export const generateReservationId = (userId: number, amount: number): string => {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return `WDR_${timestamp}_${userId}_${amount}_${random}`;
};

export const isReservationExpired = (createdAt: Date): boolean => {
  const now = new Date();
  const expiry = new Date(createdAt.getTime() + WITHDRAWAL_LIMITS.RESERVATION_EXPIRY);
  return now > expiry;
};

// ========================================================================================
// DOCUMENTATION POUR LE DÉVELOPPEUR DU MODULE PAYMENTS
// ========================================================================================

/**
 * GUIDE D'UTILISATION POUR LE MODULE PAYMENTS
 * ============================================
 *
 * 1. FLUX NORMAL DE RETRAIT :
 *
 *    a) Vérifier éligibilité :
 *       const eligibility = await rewardsService.canUserWithdraw(userId, 1000);
 *
 *    b) Réserver les points :
 *       const reservationId = await rewardsService.reservePointsForWithdrawal(
 *         userId, 1000, { paymentMethodId: 1 }
 *       );
 *
 *    c) Traiter le paiement (votre logique)
 *
 *    d) Confirmer ou annuler :
 *       // Si succès
 *       await rewardsService.confirmWithdrawal(userId, reservationId, 'PAY_123');
 *
 *       // Si échec
 *       await rewardsService.cancelWithdrawal(userId, reservationId, 'Payment failed');
 *
 * 2. GESTION DES ERREURS :
 *
 *    try {
 *      await rewardsService.reservePointsForWithdrawal(userId, amount);
 *    } catch (error) {
 *      if (error instanceof InsufficientPointsError) {
 *        // Gérer solde insuffisant
 *      } else if (error instanceof WithdrawalLimitExceededError) {
 *        // Gérer limite dépassée
 *      }
 *    }
 *
 * 3. PRINCIPE CLÉ :
 *    - 1 point = 1 FCFA (conversion directe)
 *    - Réservation = points gelés mais pas débités
 *    - Confirmation = débit définitif
 *    - Annulation = points libérés
 */
