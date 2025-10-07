// ===== src/auth/types/otp.types.ts =====
export type OtpType =
  | 'phone_verification'
  | 'email_verification'
  | 'password_reset'
  | 'login_2fa'
  | 'account_activation';

export interface OtpResult {
  success: boolean;
  message: string;
  expiresAt?: Date;
  attemptsRemaining?: number;
}

export interface SmsResponse {
  success: boolean;
  code?: number;
  message?: string;
  resourceId?: string;
  error?: string;
}