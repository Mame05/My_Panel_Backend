// ===== src/auth/dto/auth.dto.ts =====
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsString,
  IsNotEmpty,
  MinLength,
  MaxLength,
  IsOptional,
  IsBoolean,
  IsDateString,
  IsInt,
  IsPhoneNumber,
  Matches,
  IsIn
} from 'class-validator';
import { Transform } from 'class-transformer';

// ===== DTOs DE BASE =====

export class LoginDto {
  @ApiProperty({
    description: 'Email ou numéro de téléphone',
    example: 'user@afriksurvey.com'
  })
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => value?.toLowerCase()?.trim())
  login: string;

  @ApiProperty({
    description: 'Mot de passe',
    example: 'Password123!'
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  password: string;
}

export class RegisterDto {
  @ApiProperty({
    description: 'Prénom',
    example: 'Jean'
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }) => value?.trim())
  firstname: string;

  @ApiProperty({
    description: 'Nom',
    example: 'Dupont'
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }) => value?.trim())
  lastname: string;

  @ApiProperty({
    description: 'Adresse email',
    example: 'jean.dupont@email.com'
  })
  @IsEmail({}, { message: 'Format d\'email invalide' })
  @Transform(({ value }) => value?.toLowerCase()?.trim())
  email: string;

  // ✅ MODIFIÉ : De ApiPropertyOptional → ApiProperty
  // ✅ MODIFIÉ : Plus de @IsOptional
  // ✅ MODIFIÉ : Plus de "?" après phone
  @ApiProperty({  // ✅ Était ApiPropertyOptional
    description: 'Numéro de téléphone avec indicatif international (OBLIGATOIRE)',
    example: '+221776543210',
    required: true  // ✅ AJOUTÉ
  })
  @IsNotEmpty({ message: 'Le numéro de téléphone est requis' })  // ✅ AJOUTÉ
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, { message: 'Format de téléphone invalide (utilisez +221...)' })
  phone: string;  // ✅ Plus de "?"

  @ApiProperty({
    description: 'Mot de passe',
    example: 'Password123!'
  })
  @IsString()
  @MinLength(8, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Le mot de passe doit contenir au moins une minuscule, une majuscule et un chiffre'
  })
  password: string;

  @ApiProperty({
    description: 'Confirmation du mot de passe',
    example: 'Password123!'
  })
  @IsString()
  @IsNotEmpty()
  confirmPassword: string;

  @ApiPropertyOptional({
    description: 'Genre',
    enum: ['male', 'female', 'other'],
    example: 'male'
  })
  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: string;

  @ApiPropertyOptional({
    description: 'Date de naissance',
    example: '1990-01-01'
  })
  @IsOptional()
  @IsDateString()
  birthDate?: string;

// Dans RegisterDto
  @ApiProperty({  // ← Changer de ApiPropertyOptional
    description: 'ID du pays (OBLIGATOIRE)',
    example: 1,
    required: true  // ← Ajouter
  })
  @IsNotEmpty({ message: 'Le pays est requis' })  // ← Ajouter
  @IsInt({ message: 'Le pays doit être un nombre' })
  countryId: number;  // ← Enlever le "?"

  @ApiPropertyOptional({
    description: 'Ville',
    example: 'Dakar'
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({
    description: 'Code de parrainage',
    example: 'REF123456'
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  referralCode?: string;

  @ApiProperty({
    description: 'Acceptation des conditions d\'utilisation',
    example: true
  })
  @IsBoolean()
  acceptTerms: boolean;
}

export class ResetPasswordDto {
  @ApiProperty({
    description: 'Code de réinitialisation reçu',
    example: '123456'
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/, { message: 'Le code doit contenir 6 chiffres' })
  resetCode: string;

  @ApiProperty({
    description: 'Nouveau mot de passe',
    example: 'NewPassword123!'
  })
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Le mot de passe doit contenir au moins une minuscule, une majuscule et un chiffre'
  })
  newPassword: string;

  @ApiProperty({
    description: 'Confirmation du nouveau mot de passe',
    example: 'NewPassword123!'
  })
  @IsString()
  @IsNotEmpty()
  confirmPassword: string;
}

export class ChangePasswordDto {
  @ApiProperty({
    description: 'Mot de passe actuel',
    example: 'OldPassword123!'
  })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({
    description: 'Nouveau mot de passe',
    example: 'NewPassword123!'
  })
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Le mot de passe doit contenir au moins une minuscule, une majuscule et un chiffre'
  })
  newPassword: string;

  @ApiProperty({
    description: 'Confirmation du nouveau mot de passe',
    example: 'NewPassword123!'
  })
  @IsString()
  @IsNotEmpty()
  confirmPassword: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({
    description: 'Prénom',
    example: 'Jean'
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => value?.trim())
  firstname?: string;

  @ApiPropertyOptional({
    description: 'Nom',
    example: 'Dupont'
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => value?.trim())
  lastname?: string;

  @ApiPropertyOptional({
    description: 'Email',
    example: 'newemail@example.com'
  })
  @IsOptional()
  @IsEmail()
  @Transform(({ value }) => value?.toLowerCase()?.trim())
  email?: string;

  @ApiPropertyOptional({
    description: 'Téléphone',
    example: '+221776543210'
  })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, { message: 'Format de téléphone invalide' })
  phone?: string;

  @ApiPropertyOptional({
    description: 'Genre',
    enum: ['male', 'female', 'other']
  })
  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: string;

  @ApiPropertyOptional({
    description: 'Date de naissance',
    example: '1990-01-01'
  })
  @IsOptional()
  @IsDateString()
  birthDate?: string;

  // ✅ ANCIEN CHAMP (texte libre) - OPTIONNEL pour compatibilité
  @ApiPropertyOptional({
    description: 'Profession (texte libre)',
    example: 'Développeur'
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  profession?: string;

  // ✅ NOUVEAU CHAMP (ID de la profession)
  @ApiPropertyOptional({
    description: 'ID de la profession',
    example: 2
  })
  @IsOptional()
  @IsInt()
  professionId?: number;

  // ✅ ANCIEN CHAMP (texte libre) - OPTIONNEL pour compatibilité
  @ApiPropertyOptional({
    description: 'Niveau d\'éducation (texte libre)',
    example: 'Universitaire'
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  educationLevel?: string;

  // ✅ NOUVEAU CHAMP (ID du niveau d'éducation)
  @ApiPropertyOptional({
    description: 'ID du niveau d\'éducation',
    example: 3
  })
  @IsOptional()
  @IsInt()
  educationLevelId?: number;

  // ✅ ANCIEN CHAMP (texte libre ville)
  @ApiPropertyOptional({
    description: 'Ville (texte libre)',
    example: 'Dakar'
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  // ✅ NOUVEAU CHAMP (ID de la ville)
  @ApiPropertyOptional({
    description: 'ID de la ville',
    example: 5
  })
  @IsOptional()
  @IsInt()
  cityId?: number;

  @ApiPropertyOptional({
    description: 'ID du pays',
    example: 1
  })
  @IsOptional()
  @IsInt()
  countryId?: number;

  // ✅ NOUVEAU CHAMP (ID de la région)
  @ApiPropertyOptional({
    description: 'ID de la région',
    example: 1
  })
  @IsOptional()
  @IsInt()
  regionId?: number;

  @ApiPropertyOptional({
    description: 'Langue préférée',
    example: 'fr'
  })
  @IsOptional()
  @IsString()
  @IsIn(['fr', 'en'])
  language?: string;

  @ApiPropertyOptional({
    description: 'Adresse complète',
    example: 'Rue 10, Plateau'
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;
}

// ===== DTOs AVANCÉS =====

export class ForgotPasswordDto {
  @ApiProperty({
    description: 'Email ou numéro de téléphone',
    example: 'user@afriksurvey.com'
  })
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => value?.toLowerCase()?.trim())
  login: string;
}

export class RefreshTokenDto {
  @ApiProperty({
    description: 'Token de rafraîchissement',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
  })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}

// ===== DTOs DE RÉPONSE =====

export class UserResponseDto {
  @ApiProperty({ description: 'ID utilisateur' })
  id: number;

  @ApiProperty({ description: 'Prénom' })
  firstname: string;

  @ApiProperty({ description: 'Nom' })
  lastname: string;

  @ApiProperty({ description: 'Email' })
  email: string;

  @ApiProperty({ description: 'Téléphone', required: false })
  phone?: string;

  @ApiProperty({ description: 'Genre', required: false })
  gender?: string;

  @ApiProperty({ description: 'Date de naissance', required: false })
  birthDate?: string;

  @ApiProperty({ description: 'Statut du compte' })
  status: string;

  @ApiProperty({ description: 'Email vérifié' })
  emailVerified: boolean;

  @ApiProperty({ description: 'Téléphone vérifié' })
  phoneVerified: boolean;

  @ApiProperty({ description: 'Points XP' })
  xp: number;

  @ApiProperty({ description: 'Niveau' })
  level: number;

  @ApiProperty({ description: 'Points disponibles' })
  availablePoints: number;

  @ApiProperty({ description: 'Rôle', required: false })
  role?: {
    id: number;
    name: string;
    key: string;
  };

  @ApiProperty({ description: 'Date de création' })
  createdAt: Date;

  @ApiProperty({ description: 'Dernière connexion', required: false })
  lastLoginAt?: Date;
}

export class TokensDto {
  @ApiProperty({ description: 'Token d\'accès JWT' })
  accessToken: string;

  @ApiProperty({ description: 'Token de rafraîchissement' })
  refreshToken: string;

  @ApiProperty({ description: 'Durée de validité en secondes' })
  expiresIn: number;
}

export class AuthResponseDto {
  @ApiProperty({ description: 'Message de succès' })
  message: string;

  @ApiProperty({ description: 'Utilisateur connecté', type: UserResponseDto })
  user: UserResponseDto;

  @ApiProperty({ description: 'Tokens d\'authentification', type: TokensDto })
  tokens: TokensDto;

  @ApiProperty({ description: 'Score de fraude', required: false })
  fraudScore?: number;

  @ApiProperty({ description: 'Première connexion', required: false })
  isFirstLogin?: boolean;
}

export class UserStatsDto {
  @ApiProperty({ description: 'Points XP totaux' })
  xp: number;

  @ApiProperty({ description: 'Niveau actuel' })
  level: number;

  @ApiProperty({ description: 'XP nécessaire pour le niveau suivant' })
  nextLevelXp: number;

  @ApiProperty({ description: 'Points disponibles' })
  availablePoints: number;

  @ApiProperty({ description: 'Points totaux gagnés' })
  totalPoints: number;

  @ApiProperty({ description: 'Nombre de sondages complétés' })
  surveysCompleted: number;

  @ApiProperty({ description: 'Nombre de badges obtenus' })
  badgesCount: number;

  @ApiProperty({ description: 'Nombre de parrainages' })
  referralsCount: number;

  @ApiProperty({ description: 'Rang global', required: false })
  globalRank?: number;

  @ApiProperty({ description: 'Date d\'inscription' })
  joinedDate: Date;

  @ApiProperty({ description: 'Dernière connexion', required: false })
  lastLoginDate?: Date;
}

export class SessionDto {
  @ApiProperty({ description: 'ID de la session' })
  id: number;

  @ApiProperty({ description: 'Adresse IP' })
  ipAddress: string;

  @ApiProperty({ description: 'Type d\'appareil' })
  deviceType: string;

  @ApiProperty({ description: 'Navigateur' })
  browser: string;

  @ApiProperty({ description: 'Système d\'exploitation' })
  os: string;

  @ApiProperty({ description: 'Pays', required: false })
  country?: string;

  @ApiProperty({ description: 'Ville', required: false })
  city?: string;

  @ApiProperty({ description: 'Session active' })
  isActive: boolean;

  @ApiProperty({ description: 'Date de connexion' })
  loginAt: Date;

  @ApiProperty({ description: 'Dernière activité' })
  lastActivity: Date;

  @ApiProperty({ description: 'Session suspecte' })
  isSuspicious: boolean;
}

export class SecurityEventDto {
  @ApiProperty({ description: 'ID de l\'événement' })
  id: number;

  @ApiProperty({ description: 'Type d\'événement' })
  eventType: string;

  @ApiProperty({ description: 'Sévérité' })
  severity: string;

  @ApiProperty({ description: 'Description' })
  description: string;

  @ApiProperty({ description: 'Adresse IP' })
  ipAddress: string;

  @ApiProperty({ description: 'Date de l\'événement' })
  createdAt: Date;

  @ApiProperty({ description: 'Métadonnées', required: false })
  metadata?: Record<string, any>;
}

export class ReferralStatsDto {
  @ApiProperty({ description: 'Code de parrainage' })
  referralCode: string;

  @ApiProperty({ description: 'Nombre de parrainages' })
  referralsCount: number;

  @ApiProperty({ description: 'Bonus total gagné' })
  totalBonusEarned: number;

  @ApiProperty({ description: 'Utilisateurs parrainés' })
  referredUsers: Array<{
    id: number;
    firstname: string;
    lastname: string;
    createdAt: Date;
    xp: number;
  }>;

  @ApiProperty({ description: 'Peut encore parrainer' })
  canEarnMore: boolean;

  @ApiProperty({ description: 'Prochain bonus' })
  nextBonus: number;
}

// ===== DTOs DE VALIDATION =====

export class ValidatePhoneDto {
  @ApiProperty({
    description: 'Numéro de téléphone à valider',
    example: '+221776543210'
  })
  @IsString()
  @IsNotEmpty()
  phone: string;
}

export class ClaimReferralDto {
  @ApiProperty({
    description: 'Code de parrainage à utiliser',
    example: 'REF123456'
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  referralCode: string;
}
