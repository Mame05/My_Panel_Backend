// ===== src/auth/dto/otp.dto.ts =====
import { ApiProperty } from '@nestjs/swagger';
import {
  IsString, IsNotEmpty, Matches, Length,
  IsEnum
} from 'class-validator';
import { OtpType } from '../types/otp.types';

export class SendOtpDto {
  @ApiProperty({
    example: '+221771234567',
    description: 'Numéro de téléphone au format international'
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Format de téléphone invalide. Utilisez le format international.'
  })
  phone: string;

  @ApiProperty({
    enum: ['phone_verification', 'password_reset', 'login_2fa', 'account_activation'],
    example: 'phone_verification',
    description: 'Type de code OTP à envoyer'
  })
  @IsEnum(['phone_verification', 'password_reset', 'login_2fa', 'account_activation'])
  type: OtpType;
}

export class VerifyOtpDto {
  @ApiProperty({
    example: '+221771234567',
    description: 'Numéro de téléphone'
  })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty({
    example: '123456',
    description: 'Code OTP à 6 chiffres reçu par SMS'
  })
  @IsString()
  @IsNotEmpty()
  @Length(6, 6, { message: 'Le code doit contenir exactement 6 chiffres' })
  @Matches(/^[0-9]{6}$/, { message: 'Le code doit être composé uniquement de chiffres' })
  code: string;

  @ApiProperty({
    enum: ['phone_verification', 'password_reset', 'login_2fa', 'account_activation'],
    example: 'phone_verification'
  })
  @IsEnum(['phone_verification', 'password_reset', 'login_2fa', 'account_activation'])
  type: OtpType;
}

export class ResetPasswordWithOtpDto {
  @ApiProperty({
    example: '+221771234567',
    description: 'Numéro de téléphone associé au compte'
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Format de téléphone invalide'
  })
  phone: string;

  @ApiProperty({
    example: '123456',
    description: 'Code OTP reçu par SMS'
  })
  @IsString()
  @IsNotEmpty()
  @Length(6, 6, { message: 'Le code doit contenir exactement 6 chiffres' })
  @Matches(/^[0-9]{6}$/, { message: 'Le code doit être composé de 6 chiffres' })
  code: string;

  @ApiProperty({
    example: 'NewSecurePassword123!',
    description: 'Nouveau mot de passe (min 8 caractères, 1 majuscule, 1 minuscule, 1 chiffre)'
  })
  @IsString()
  @IsNotEmpty()
  @Length(8, 50, { message: 'Le mot de passe doit contenir entre 8 et 50 caractères' })
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d@$!%*?&]{8,}$/,
    {
      message: 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre'
    }
  )
  newPassword: string;

  @ApiProperty({
    example: 'NewSecurePassword123!',
    description: 'Confirmation du nouveau mot de passe'
  })
  @IsString()
  @IsNotEmpty()
  confirmPassword: string;
}

export class VerifyPhoneDto {
  @ApiProperty({
    example: '123456',
    description: 'Code OTP à 6 chiffres reçu par SMS'
  })
  @IsString()
  @IsNotEmpty()
  @Length(6, 6, { message: 'Le code doit contenir exactement 6 chiffres' })
  @Matches(/^[0-9]{6}$/, { message: 'Le code doit être composé de 6 chiffres' })
  code: string;
}

export class ResendOtpDto {
  @ApiProperty({
    example: '+221771234567',
    description: 'Numéro de téléphone'
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Format de téléphone invalide'
  })
  phone: string;

  @ApiProperty({
    enum: ['phone_verification', 'password_reset'],
    example: 'phone_verification',
    description: 'Type de code à renvoyer'
  })
  @IsEnum(['phone_verification', 'password_reset'])
  type: 'phone_verification' | 'password_reset';
}