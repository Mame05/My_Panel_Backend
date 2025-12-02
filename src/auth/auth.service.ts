// ===== src/auth/auth.service.ts =====
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { SecurityService } from './services/security.service';
import { FraudDetectionService } from './services/fraud-detection.service';
import { RBACService } from './services/rbac.service';
import { PrismaService } from '../../prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { Request } from 'express';
import {
  LoginDto,
  RegisterDto,
  AuthResponseDto,
  ResetPasswordDto,
  ChangePasswordDto,
  UpdateProfileDto,
  ForgotPasswordDto,
  UserResponseDto,
  TokensDto
} from './dto/auth.dto';
import { PasswordAdapterService } from './services/password-adapter.service';
import { OtpService } from './services/otp.service';
import { SmsService } from '../sms/sms.service';
import { XpUtilsService } from 'src/rewards/services/xp-utils.service';


@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private rbacService: RBACService,
    private securityService: SecurityService,
    private fraudDetectionService: FraudDetectionService,
    private passwordAdapter: PasswordAdapterService,
    private otpService: OtpService, // ✅ NOUVEAU
    private smsService: SmsService, // ✅ NOUVEAU
    private xpUtilsService: XpUtilsService, // ✅ NOUVEAU
  ) {}

  /**
   * Connexion utilisateur avec vérifications de sécurité avancées
   * ✅ Recherche insensible à la casse pour les emails
   * ✅ Support téléphone normalisé
   * ✅ Logs détaillés pour le debug
   */
  async login(loginDto: LoginDto, request: Request): Promise<AuthResponseDto> {
    const { login, password } = loginDto;

    // ================================================================
    // LOGS DE DEBUG
    // ================================================================
    console.log('==========================================');
    console.log('🔍 LOGIN ATTEMPT');
    console.log('Login:', login);
    console.log('Password length:', password.length);
    console.log('==========================================');

    // Infos client (IP, UA…)
    const clientInfo = this.extractClientInfo(request);

    // Email ou Phone
    const isEmail = this.isValidEmail(login);
    console.log('🔍 IS EMAIL:', isEmail);

    // ================================================================
    // ✅ CORRECTION : Recherche insensible à la casse
    // ================================================================
    let whereClause: any;

    if (isEmail) {
      whereClause = {
        email: {
          equals: login,
          mode: 'insensitive' as const,
        },
        status: { not: 'deleted' as const },
      };
    } else {
      // ✅ Recherche téléphone ULTRA-FLEXIBLE pour tous les pays
      const normalizedPhone = this.normalizePhone(login);
      const phoneWithoutPlus = normalizedPhone.replace(/^\+/, '');
      const rawCleaned = login.replace(/[^\d]/g, '');

      const phoneVariants: string[] = [
        normalizedPhone,
        phoneWithoutPlus,
        '+' + phoneWithoutPlus,
        rawCleaned,
        '+' + rawCleaned,
      ];

      // Si commence par 0, ajouter TOUS les indicatifs possibles
      if (rawCleaned.startsWith('0')) {
        const withoutZero = rawCleaned.substring(1);
        const countryCodes = ['221', '225', '226', '228', '229', '223'];

        for (const code of countryCodes) {
          phoneVariants.push(code + rawCleaned);
          phoneVariants.push('+' + code + rawCleaned);
          phoneVariants.push(code + withoutZero);
          phoneVariants.push('+' + code + withoutZero);
        }
      }

      const uniqueVariants = [...new Set(phoneVariants.filter(v => v.length >= 8))];

      console.log('🔍 PHONE SEARCH - Input:', login);
      console.log('🔍 PHONE SEARCH - Variants:', uniqueVariants);

      whereClause = {
        phone: { in: uniqueVariants },
        status: { not: 'deleted' as const },
      };
    }

    console.log('🔍 WHERE CLAUSE:', JSON.stringify(whereClause, null, 2));

    // Récup user + role/permissions
    const user = await this.prisma.user.findFirst({
      where: whereClause,
      include: {
        country: { select: { id: true, name: true, code: true } },
        role: {
          include: {
            permissions: {
              where: { is_active: true },
              include: {
                permission: {
                  select: { id: true, key: true, resource: true, name: true },
                },
              },
            },
          },
        },
      },
    });

    // ================================================================
    // LOGS USER FOUND
    // ================================================================
    if (user) {
      console.log('✅ USER FOUND:', {
        id: user.id,
        email: user.email,
        firstname: user.firstname,
        lastname: user.lastname,
        status: user.status,
        account_locked_until: user.account_locked_until,
        failed_login_attempts: user.failed_login_attempts,
        hash_preview: user.password_hash?.substring(0, 20) + '...'
      });
    } else {
      console.log('❌ USER NOT FOUND');
    }

    if (!user) {
      await this.securityService.logEvent({
        user_id: undefined,
        event_type: 'login_attempt_unknown_user',
        severity: 'medium',
        description: `Tentative de connexion avec identifiant inexistant: ${login}`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
      });
      throw new UnauthorizedException('Identifiants incorrects');
    }

    // ================================================================
    // VÉRIFICATIONS DE SÉCURITÉ
    // ================================================================

    // Compte verrouillé ?
    if (user.account_locked_until && new Date() < user.account_locked_until) {
      const lockTimeRemaining = Math.ceil(
        (user.account_locked_until.getTime() - Date.now()) / (1000 * 60),
      );
      await this.securityService.logEvent({
        user_id: user.id,
        event_type: 'login_attempt_locked_account',
        severity: 'high',
        description: `Tentative de connexion sur compte verrouillé (${lockTimeRemaining} min restantes)`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
      });
      throw new UnauthorizedException(
        `Compte temporairement verrouillé. Réessayez dans ${lockTimeRemaining} minutes.`,
      );
    }

    // Compte suspendu/banni ?
    if (['suspended', 'banned'].includes(user.status)) {
      throw new UnauthorizedException(
        `Compte ${user.status}. Contactez l'administration.`,
      );
    }

    // Compte inactif ?
    if (user.status === 'inactive') {
      throw new UnauthorizedException(
        "Compte inactif. Vérifiez votre email pour l'activer.",
      );
    }

    // ================================================================
    // VÉRIFICATION DU MOT DE PASSE
    // ================================================================
    console.log('🔍 CHECKING PASSWORD...');
    console.log('Password provided length:', password.length);
    console.log('Hash in DB:', user.password_hash?.substring(0, 30) + '...');

    const isPasswordValid = await this.passwordAdapter.compare(
      password,
      user.password_hash,
    );

    console.log('🔍 PASSWORD VALID:', isPasswordValid);

    if (!isPasswordValid) {
      console.log('❌ PASSWORD INVALID - Incrementing failed attempts');

      // échec: incrémente le compteur
      const updatedUser = await this.prisma.user.update({
        where: { id: user.id },
        data: { failed_login_attempts: { increment: 1 } },
        select: { failed_login_attempts: true },
      });

      // lock après 5 tentatives
      if (updatedUser.failed_login_attempts >= 5) {
        const lockUntil = new Date(Date.now() + 30 * 60 * 1000); // 30 min
        await this.prisma.user.update({
          where: { id: user.id },
          data: { account_locked_until: lockUntil },
        });

        await this.securityService.logEvent({
          user_id: user.id,
          event_type: 'account_locked_bruteforce',
          severity: 'critical',
          description: `Compte verrouillé 30 min après ${updatedUser.failed_login_attempts} tentatives`,
          ip_address: clientInfo.ip_address,
          user_agent: clientInfo.user_agent,
        });

        throw new UnauthorizedException(
          'Trop de tentatives échouées. Compte verrouillé pour 30 minutes.',
        );
      }

      await this.securityService.logEvent({
        user_id: user.id,
        event_type: 'login_failed_password',
        severity: 'medium',
        description: `Mot de passe incorrect (tentative ${updatedUser.failed_login_attempts}/5)`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
      });

      throw new UnauthorizedException('Identifiants incorrects');
    }

    console.log('✅ PASSWORD VALID - Login successful');

    // ================================================================
    // UPGRADE AUTO DU HASH SI LEGACY
    // ================================================================
    await this.passwordAdapter.upgradeIfNeeded(
      user.id,
      user.password_hash,
      password,
    );

    // ================================================================
    // RESET TENTATIVES + DÉVERROUILLAGE
    // ================================================================
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failed_login_attempts: 0,
        account_locked_until: null,
        last_login_at: new Date(),
      },
    });

    // ================================================================
    // CRÉER SESSION
    // ================================================================
    const tokenId = uuidv4();
    await this.prisma.userSession.create({
      data: {
        user_id: user.id,
        token_id: tokenId,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
        device_type: clientInfo.device_type || 'unknown',
        browser: clientInfo.browser || 'unknown',
        os: clientInfo.os || 'unknown',
        country: clientInfo.country,
        city: clientInfo.city,
        is_active: true,
        login_at: new Date(),
        last_activity: new Date(),
      },
    });

    // ================================================================
    // GÉNÉRER TOKENS
    // ================================================================
    const tokens = await this.generateTokens(user, tokenId);

    // ================================================================
    // LOG SUCCESS
    // ================================================================
    await this.securityService.logEvent({
      user_id: user.id,
      event_type: 'login_success',
      severity: 'low',
      description: 'Connexion réussie',
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata: {
        login_method: isEmail ? 'email' : 'phone',
        device_type: clientInfo.device_type,
      },
    });

    console.log('✅ LOGIN COMPLETED SUCCESSFULLY');
    console.log('==========================================');

    // ================================================================
    // RETOURNER LA RÉPONSE
    // ================================================================
    return {
      message: 'Connexion réussie',
      user: {
        id: user.id,
        email: user.email,
        firstname: user.firstname,
        lastname: user.lastname,
        phone: user.phone || undefined,
        gender: user.gender || undefined,
        birthDate: user.birth_date?.toISOString(),
        xp: user.xp,
        level: user.level,
        availablePoints: user.available_points,
        status: user.status,
        emailVerified: user.email_verified,
        phoneVerified: user.phone_verified,
        role: user.role
          ? { id: user.role.id, name: user.role.name, key: user.role.key }
          : undefined,
        createdAt: user.created_at,
        lastLoginAt: user.last_login_at || undefined,
      },
      tokens,
      fraudScore: user.fraud_score,
      isFirstLogin: !user.last_login_at,
    };
  }

  /**
   * Inscription utilisateur avec détection de fraude
   */
  async register(
    registerDto: RegisterDto,
    request: Request,
  ): Promise<AuthResponseDto> {
    const {
      email,
      phone,
      password,
      firstname,
      lastname,
      countryId,
      referralCode,
      gender,
      birthDate,
    } = registerDto;

    const clientInfo = this.extractClientInfo(request);

    const fraudCheck =
      await this.fraudDetectionService.analyzeRegistrationFraud(
        registerDto,
        clientInfo,
      );
    if (fraudCheck.recommendedAction === 'block') {
      await this.securityService.logEvent({
        user_id: undefined,
        event_type: 'registration_blocked_fraud',
        severity: 'high',
        description: `Inscription bloquée pour suspicion de fraude`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
        metadata: {
          fraudScore: fraudCheck.fraudScore,
          reasons: fraudCheck.reasons,
          email,
        },
      });
      throw new ConflictException(
        'Inscription non autorisée pour des raisons de sécurité',
      );
    }

    const normalizedPhone = phone ? this.normalizePhone(phone) : undefined;

    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
        ],
      },
    });
    if (existingUser) {
      throw new ConflictException(
        'Un utilisateur avec cet email ou téléphone existe déjà',
      );
    }

    let parentUserId: number | undefined = undefined;
    if (referralCode) {
      const parentUser = await this.prisma.user.findFirst({
        where: { referral_code: referralCode },
      });
      parentUserId = parentUser?.id;
    }

    const panelistRole = await this.prisma.role.findFirst({
      where: { key: 'panelist' },
    });
    if (!panelistRole)
      throw new BadRequestException(
        'Erreur de configuration système. Contactez le support.',
      );

    const newReferralCode = await this.generateUniqueReferralCode();

    // ✅ Hash via PasswordAdapter
    const hashedPassword = await this.passwordAdapter.hash(password);

    const user = await this.prisma.user.create({
      data: {
        firstname,
        lastname,
        email,
        phone: normalizedPhone || null,
        password_hash: hashedPassword,
        country_id: countryId || null,
        parent_user_id: parentUserId || null,
        referral_code: newReferralCode,
        role_id: panelistRole.id,
        status:
          fraudCheck.recommendedAction === 'require_verification'
            ? 'inactive'
            : 'active',
        email_verified: false,
        phone_verified: false,
        xp: 0,
        level: 1,
        next_level_xp: 100,
        total_points: 0,
        available_points: 0,
        gender: gender || null,
        birth_date: birthDate ? new Date(birthDate) : null,
        language: 'fr',
        timezone: 'Africa/Dakar',
        registration_ip: clientInfo.ip_address,
        fraud_score: fraudCheck.fraudScore,
        verification_level:
          fraudCheck.recommendedAction === 'require_verification'
            ? 'phone'
            : 'basic',
      },
      include: { role: true },
    });

    if (parentUserId) {
      await this.giveReferralBonus(parentUserId, user.id);
    }

    await this.securityService.logEvent({
      user_id: user.id,
      event_type: 'register_success',
      severity: 'low',
      description: 'Inscription réussie',
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata: {
        referral_used: !!referralCode,
        country_id: countryId,
        fraud_score: fraudCheck.fraudScore,
      },
    });

    const tokenId = uuidv4();
    const tokens = await this.generateTokens(user, tokenId);

    return {
      message: 'Inscription réussie',
      user: {
        id: user.id,
        email: user.email,
        firstname: user.firstname,
        lastname: user.lastname,
        phone: user.phone || undefined,
        gender: user.gender || undefined,
        birthDate: user.birth_date?.toISOString(),
        xp: user.xp,
        level: user.level,
        availablePoints: user.available_points,
        status: user.status,
        emailVerified: user.email_verified,
        phoneVerified: user.phone_verified,
        role: user.role
          ? { id: user.role.id, name: user.role.name, key: user.role.key }
          : undefined,
        createdAt: user.created_at,
        lastLoginAt: user.last_login_at || undefined,
      },
      tokens,
      fraudScore: fraudCheck.fraudScore,
      isFirstLogin: true,
    };
  }


  /**
   * Récupérer le profil complet de l'utilisateur - VERSION AVEC TOUTES LES RELATIONS
   */
  async getProfile(userId: number) {
    console.log('🔍 AUTH SERVICE - Getting profile for user:', userId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        // ✅ Pays
        country: {
          select: { id: true, name: true, code: true, short_name: true },
        },
        // ✅ AJOUTÉ - Région
        region: {
          select: {
            id: true,
            code: true,
            name: true,
            country_id: true,
            is_capital: true,
            is_urban: true
          },
        },
        // ✅ AJOUTÉ - Ville
        city_ref: {
          select: {
            id: true,
            code: true,
            name: true,
            region_id: true,
            is_major: true,
            population: true
          },
        },
        // ✅ AJOUTÉ - Profession
        profession: {
          select: {
            id: true,
            key: true,
            name: true,
            icon: true,
            category: true
          },
        },
        // ✅ AJOUTÉ - Niveau d'éducation
        education_level: {
          select: {
            id: true,
            key: true,
            name: true,
            level: true,
            icon: true
          },
        },
        // Rôle avec permissions
        role: {
          include: {
            permissions: {
              where: { is_active: true },
              include: {
                permission: {
                  select: {
                    id: true,
                    key: true,
                    resource: true,
                    name: true,
                    description: true,
                    is_active: true,
                  },
                },
              },
            },
          },
        },
        // Badges récents
        user_badges: {
          take: 10,
          include: {
            badge: {
              select: {
                id: true,
                name: true,
                icon: true,
                color: true,
                rarity: true,
              },
            },
          },
          orderBy: { earned_at: 'desc' },
        },
        // Compteurs
        _count: {
          select: {
            user_surveys: { where: { status: 'completed' } },
            payment_requests: { where: { status: 'completed' } },
            referred_users: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    console.log('✅ AUTH SERVICE - User found:', {
      userId: user.id,
      email: user.email,
      role: user.role?.key,
      permissionsCount: user.role?.permissions?.length || 0,
      hasRegion: !!user.region,
      hasCity: !!user.city_ref,
      hasProfession: !!user.profession,
      hasEducationLevel: !!user.education_level,
    });

    // Extraire les permissions
    const permissions = this.extractUserPermissions(user.role);

    console.log('🔑 AUTH SERVICE - Extracted permissions:', {
      permissionsArray: permissions,
      rolePermissionsCount: user.role?.permissions?.length || 0,
    });

    // Exclure le mot de passe et autres données sensibles
    const {
      password_hash,
      device_fingerprint_id,
      registration_ip,
      two_factor_secret,
      ...userProfile
    } = user;

    // Format de la réponse
    const response = {
      ...userProfile,
      phone: user.phone || undefined,

      // Permissions en array
      permissions,

      // Rôle avec permissions formatées
      role: user.role
        ? {
          id: user.role.id,
          name: user.role.name,
          key: user.role.key,
          permissions:
            user.role.permissions?.map((rolePermission) => ({
              id: rolePermission.id,
              role_id: rolePermission.role_id,
              permission_id: rolePermission.permission_id,
              can_create: rolePermission.can_create,
              can_read: rolePermission.can_read,
              can_update: rolePermission.can_update,
              can_delete: rolePermission.can_delete,
              can_export: rolePermission.can_export,
              can_approve: rolePermission.can_approve,
              can_publish: rolePermission.can_publish,
              is_active: rolePermission.is_active,
              permission: {
                id: rolePermission.permission.id,
                name: rolePermission.permission.name,
                key: rolePermission.permission.key,
                resource: rolePermission.permission.resource,
                description: rolePermission.permission.description,
                is_active: rolePermission.permission.is_active,
              },
            })) || [],
        }
        : null,

      // Statistiques
      stats: {
        surveys_completed: user._count.user_surveys,
        payments_completed: user._count.payment_requests,
        referrals_count: user._count.referred_users,
        badges_count: user.user_badges.length,
      },
    };

    console.log('📤 AUTH SERVICE - Response formatted:', {
      userId: response.id,
      email: response.email,
      role: response.role?.key,
      permissionsInArray: response.permissions.length,
      permissionsInRole: response.role?.permissions?.length || 0,
      hasRegion: !!response.region,
      hasCity: !!response.city_ref,
      hasProfession: !!response.profession,
      hasEducationLevel: !!response.education_level,
    });

    return response;
  }

  /**
   * Modifier le profil utilisateur - VERSION CORRIGÉE COMPLÈTE
   * Accepte tous les champs incluant regionId, cityId, professionId, educationLevelId
   */
  async updateProfile(userId: number, updateDto: UpdateProfileDto) {
    console.log('🔄 UPDATE PROFILE - Starting for user:', userId);
    console.log('📦 UPDATE PROFILE - DTO received:', updateDto);

    // 1. Vérifier que l'utilisateur existe
    const user = await this.prisma.user.findUnique({
      where: { id: userId }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // 2. Si changement de téléphone, vérifier unicité
    if (updateDto.phone) {
      const normalizedPhone = this.normalizePhone(updateDto.phone);

      const existingUser = await this.prisma.user.findFirst({
        where: {
          phone: normalizedPhone,
          id: { not: userId },
        },
      });

      if (existingUser) {
        throw new ConflictException('Ce numéro de téléphone est déjà utilisé');
      }

      // Utiliser le téléphone normalisé
      updateDto.phone = normalizedPhone;
    }

    // 3. Préparer les données à mettre à jour
    // IMPORTANT: Mapper les noms camelCase du DTO vers les noms snake_case de Prisma
    const updateData: any = {};

    // Champs basiques (noms identiques)
    if (updateDto.firstname !== undefined) {
      updateData.firstname = updateDto.firstname;
    }
    if (updateDto.lastname !== undefined) {
      updateData.lastname = updateDto.lastname;
    }
    if (updateDto.email !== undefined) {
      updateData.email = updateDto.email;
    }
    if (updateDto.phone !== undefined) {
      updateData.phone = updateDto.phone;
    }
    if (updateDto.gender !== undefined) {
      updateData.gender = updateDto.gender;
    }
    if (updateDto.city !== undefined) {
      updateData.city = updateDto.city;
    }
    if (updateDto.language !== undefined) {
      updateData.language = updateDto.language;
    }

    // ✅ Champs avec mapping camelCase → snake_case
    if (updateDto.birthDate !== undefined) {
      updateData.birth_date = new Date(updateDto.birthDate);
    }
    if (updateDto.countryId !== undefined) {
      updateData.country_id = updateDto.countryId;
    }
    if (updateDto.regionId !== undefined) {
      updateData.region_id = updateDto.regionId;
    }
    if (updateDto.cityId !== undefined) {
      updateData.city_id = updateDto.cityId;
    }
    if (updateDto.professionId !== undefined) {
      updateData.profession_id = updateDto.professionId;
    }
    if (updateDto.educationLevelId !== undefined) {
      updateData.education_level_id = updateDto.educationLevelId;
    }

    // 4. Si changement de téléphone, réinitialiser la vérification
    if (updateDto.phone && updateDto.phone !== user.phone) {
      updateData.phone_verified = false;
      updateData.phone_verified_at = null;
      console.log('📞 UPDATE PROFILE - Phone changed, resetting verification');
    }

    console.log('💾 UPDATE PROFILE - Data to update:', updateData);

    // 5. Mettre à jour l'utilisateur dans la base de données
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
      include: {
        country: {
          select: { id: true, name: true, code: true },
        },
        region: {
          select: { id: true, code: true, name: true, country_id: true },
        },
        city_ref: {
          select: { id: true, code: true, name: true, region_id: true },
        },
        profession: {
          select: { id: true, key: true, name: true, icon: true, category: true },
        },
        education_level: {
          select: { id: true, key: true, name: true, level: true, icon: true },
        },
        role: {
          include: {
            permissions: {
              where: { is_active: true },
              include: {
                permission: {
                  select: {
                    id: true,
                    key: true,
                    resource: true,
                    name: true,
                    description: true,
                    is_active: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    console.log('✅ UPDATE PROFILE - User updated successfully');

    // 6. Log modification profil pour sécurité
    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'update_profile',
      severity: 'low',
      description: 'Profil utilisateur modifié',
      ip_address: '127.0.0.1', // TODO: récupérer IP de la requête
      metadata: {
        updated_fields: Object.keys(updateDto),
        has_phone_change: !!updateDto.phone && updateDto.phone !== user.phone,
      },
    });

    // 7. Retourner l'utilisateur sans données sensibles
    const {
      password_hash,
      device_fingerprint_id,
      registration_ip,
      two_factor_secret,
      ...userWithoutSensitiveData
    } = updatedUser;

    console.log('📤 UPDATE PROFILE - Returning updated user:', {
      id: userWithoutSensitiveData.id,
      email: userWithoutSensitiveData.email,
      region_id: userWithoutSensitiveData.region_id,
      city_id: userWithoutSensitiveData.city_id,
      profession_id: userWithoutSensitiveData.profession_id,
      education_level_id: userWithoutSensitiveData.education_level_id,
    });

    return userWithoutSensitiveData;
  }

  /**
   * Changer le mot de passe
   */
  async changePassword(userId: number, changePasswordDto: ChangePasswordDto) {
    const { currentPassword, newPassword } = changePasswordDto;

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur non trouvé');

    // ✅ Vérifie l'ancien via adapter
    const isCurrentPasswordValid = await this.passwordAdapter.compare(
      currentPassword,
      user.password_hash,
    );
    if (!isCurrentPasswordValid) {
      throw new BadRequestException('Mot de passe actuel incorrect');
    }

    // Évite de remettre le même
    const isSamePassword = await this.passwordAdapter.compare(
      newPassword,
      user.password_hash,
    );
    if (isSamePassword) {
      throw new BadRequestException(
        "Le nouveau mot de passe doit être différent de l'actuel",
      );
    }

    // ✅ Hash du nouveau via adapter
    const hashedNewPassword = await this.passwordAdapter.hash(newPassword);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password_hash: hashedNewPassword,
        last_password_change: new Date(),
      },
    });

    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'change_password',
      severity: 'medium',
      description: 'Mot de passe modifié',
      ip_address: '127.0.0.1', // TODO: IP réelle
    });

    return { message: 'Mot de passe modifié avec succès' };
  }

  /**
   * Demande de réinitialisation de mot de passe
   */
  async forgotPassword(forgotPasswordDto: ForgotPasswordDto, request: Request) {
    const { login } = forgotPasswordDto;
    const clientInfo = this.extractClientInfo(request);

    // Trouver l'utilisateur par email ou téléphone
    const isEmail = this.isValidEmail(login);
    const searchCriteria = isEmail
      ? { email: login }
      : { phone: this.normalizePhone(login) };

    const user = await this.prisma.user.findFirst({
      where: searchCriteria,
    });

    if (!user) {
      // Ne pas révéler si l'utilisateur existe ou non
      return {
        message:
          'Si cet utilisateur existe, un code de réinitialisation a été envoyé.',
        sent: false,
      };
    }

    // Générer un code de réinitialisation
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    // Sauvegarder le code dans les événements de sécurité
    await this.securityService.logEvent({
      user_id: user.id,
      event_type: 'password_reset_requested',
      severity: 'medium',
      description: 'Demande de réinitialisation de mot de passe',
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata: {
        reset_code: resetCode,
        expires_at: expiresAt,
        method: isEmail ? 'email' : 'sms',
      },
    });

    // TODO: Envoyer le code par SMS/Email
    console.log(`Code de réinitialisation pour ${user.email}: ${resetCode}`);

    return {
      message: 'Un code de réinitialisation a été envoyé.',
      sent: true,
      method: isEmail ? 'email' : 'sms',
    };
  }

  /**
   * Réinitialiser le mot de passe avec code
   */
  async resetPassword(resetDto: ResetPasswordDto) {
    const { resetCode, newPassword } = resetDto;

    const resetEvent = await this.prisma.securityEvent.findFirst({
      where: {
        event_type: 'password_reset_requested',
        metadata: { path: ['reset_code'], equals: resetCode },
        created_at: { gte: new Date(Date.now() - 15 * 60 * 1000) },
      },
      include: { user: true },
    });

    if (!resetEvent || !resetEvent.user) {
      throw new BadRequestException(
        'Code de réinitialisation invalide ou expiré',
      );
    }

    // ✅ Hash via adapter
    const hashedNewPassword = await this.passwordAdapter.hash(newPassword);

    await this.prisma.user.update({
      where: { id: resetEvent.user.id },
      data: {
        password_hash: hashedNewPassword,
        last_password_change: new Date(),
      },
    });

    await this.securityService.logEvent({
      user_id: resetEvent.user.id,
      event_type: 'password_reset_completed',
      severity: 'medium',
      description: 'Mot de passe réinitialisé avec succès',
      ip_address: '127.0.0.1',
    });

    return { message: 'Mot de passe réinitialisé avec succès' };
  }

  async refreshToken(refreshToken: string, request?: Request) {
    console.log('🔄 SERVICE - Starting refresh token process');
    console.log(
      '🔄 SERVICE - Refresh token preview:',
      refreshToken?.substring(0, 50) + '...',
    );

    try {
      // 1. Vérifier le refresh token avec le bon secret
      const refreshSecret =
        this.configService.get<string>('JWT_REFRESH_SECRET') ||
        this.configService.get<string>('JWT_SECRET');

      console.log('🔐 SERVICE - Using refresh secret for verification');

      const payload = this.jwtService.verify(refreshToken, {
        secret: refreshSecret,
      });

      console.log('✅ SERVICE - Token payload verified:', {
        sub: payload.sub,
        type: payload.type,
        email: payload.email,
        role: payload.role,
      });

      // 2. Vérifier que c'est bien un refresh token
      if (payload.type !== 'refresh') {
        console.error('❌ SERVICE - Invalid token type:', payload.type);
        throw new UnauthorizedException('Type de token invalide');
      }

      // 3. Récupérer l'utilisateur complet avec TOUTES les relations
      console.log('🔍 SERVICE - Fetching user with ID:', payload.sub);

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        include: {
          // ✅ Pays
          country: {
            select: { id: true, name: true, code: true, short_name: true },
          },
          // ✅ Région
          region: {
            select: {
              id: true,
              code: true,
              name: true,
              country_id: true,
              is_capital: true,
              is_urban: true
            },
          },
          // ✅ Ville
          city_ref: {
            select: {
              id: true,
              code: true,
              name: true,
              region_id: true,
              is_major: true,
              population: true
            },
          },
          // ✅ Profession
          profession: {
            select: {
              id: true,
              key: true,
              name: true,
              icon: true,
              category: true
            },
          },
          // ✅ Niveau d'éducation
          education_level: {
            select: {
              id: true,
              key: true,
              name: true,
              level: true,
              icon: true
            },
          },
          // Rôle avec permissions
          role: {
            include: {
              permissions: {
                where: { is_active: true },
                include: {
                  permission: {
                    select: {
                      id: true,
                      key: true,
                      resource: true,
                      name: true,
                      description: true,
                      is_active: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!user) {
        console.error('❌ SERVICE - User not found:', payload.sub);
        throw new UnauthorizedException('Utilisateur non trouvé');
      }

      if (user.status !== 'active') {
        console.error('❌ SERVICE - User not active:', user.status);
        throw new UnauthorizedException('Utilisateur inactif ou suspendu');
      }

      console.log('✅ SERVICE - User found and active:', {
        id: user.id,
        email: user.email,
        status: user.status,
        role: user.role?.key,
        hasRegion: !!user.region,
        hasCity: !!user.city_ref,
        hasProfession: !!user.profession,
        hasEducationLevel: !!user.education_level,
      });

      // 4. Vérifier si l'ancienne session existe et la mettre à jour
      if (payload.tokenId) {
        console.log(
          '🔄 SERVICE - Updating session activity for token:',
          payload.tokenId,
        );

        await this.prisma.userSession.updateMany({
          where: {
            token_id: payload.tokenId,
            user_id: user.id,
            is_active: true,
          },
          data: {
            last_activity: new Date(),
          },
        });
      }

      // 5. Générer de nouveaux tokens avec nouveau tokenId
      const newTokenId = uuidv4();
      console.log('🔑 SERVICE - Generating new tokens with ID:', newTokenId);

      const tokens = await this.generateTokens(user, newTokenId);

      // 6. Créer une nouvelle session si on a les infos de la requête
      if (request) {
        const clientInfo = this.extractClientInfo(request);

        console.log('📝 SERVICE - Creating new session');

        await this.prisma.userSession.create({
          data: {
            user_id: user.id,
            token_id: newTokenId,
            ip_address: clientInfo.ip_address,
            user_agent: clientInfo.user_agent,
            device_type: clientInfo.device_type || 'unknown',
            browser: clientInfo.browser || 'unknown',
            os: clientInfo.os || 'unknown',
            country: clientInfo.country,
            city: clientInfo.city,
            is_active: true,
            login_at: new Date(),
            last_activity: new Date(),
          },
        });

        // Log événement de refresh
        await this.securityService.logEvent({
          user_id: user.id,
          event_type: 'token_refreshed',
          severity: 'low',
          description: "Token d'accès renouvelé",
          ip_address: clientInfo.ip_address,
          user_agent: clientInfo.user_agent,
          metadata: {
            old_token_id: payload.tokenId,
            new_token_id: newTokenId,
          },
        });
      }

      // 7. Formater la réponse exactement comme le login
      const response = {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresIn: tokens.expiresIn,
        user: {
          id: user.id,
          email: user.email,
          firstname: user.firstname,
          lastname: user.lastname,
          phone: user.phone || undefined,
          gender: user.gender || undefined,
          birthDate: user.birth_date?.toISOString(),
          xp: user.xp,
          level: user.level,
          availablePoints: user.available_points,
          status: user.status,
          emailVerified: user.email_verified,
          phoneVerified: user.phone_verified,

          // ✅ Relations complètes
          country: user.country || undefined,
          region: user.region || undefined,
          city_ref: user.city_ref || undefined,
          profession: user.profession || undefined,
          education_level: user.education_level || undefined,

          // Rôle avec permissions
          role: user.role
            ? {
              id: user.role.id,
              name: user.role.name,
              key: user.role.key,
              permissions:
                user.role.permissions?.map((rolePermission) => ({
                  id: rolePermission.id,
                  role_id: rolePermission.role_id,
                  permission_id: rolePermission.permission_id,
                  can_create: rolePermission.can_create,
                  can_read: rolePermission.can_read,
                  can_update: rolePermission.can_update,
                  can_delete: rolePermission.can_delete,
                  can_export: rolePermission.can_export,
                  can_approve: rolePermission.can_approve,
                  can_publish: rolePermission.can_publish,
                  is_active: rolePermission.is_active,
                  permission: {
                    id: rolePermission.permission.id,
                    name: rolePermission.permission.name,
                    key: rolePermission.permission.key,
                    resource: rolePermission.permission.resource,
                    description: rolePermission.permission.description,
                    is_active: rolePermission.permission.is_active,
                  },
                })) || [],
            }
            : undefined,
          createdAt: user.created_at,
          lastLoginAt: user.last_login_at || undefined,
        },
      };

      console.log('✅ SERVICE - Refresh token completed successfully:', {
        userId: user.id,
        email: user.email,
        hasNewAccessToken: !!response.accessToken,
        hasNewRefreshToken: !!response.refreshToken,
        permissionsCount: user.role?.permissions?.length || 0,
        hasRegion: !!user.region,
        hasCity: !!user.city_ref,
        hasProfession: !!user.profession,
        hasEducationLevel: !!user.education_level,
      });

      return response;
    } catch (error) {
      console.error('❌ SERVICE - Refresh token error:', error);

      // Gestion spécifique des erreurs JWT
      if (error.name === 'JsonWebTokenError') {
        throw new UnauthorizedException(
          'Token invalide - signature incorrecte',
        );
      } else if (error.name === 'TokenExpiredError') {
        throw new UnauthorizedException(
          'Refresh token expiré - reconnexion requise',
        );
      } else if (error.name === 'NotBeforeError') {
        throw new UnauthorizedException('Token pas encore valide');
      }

      // Re-throw les erreurs d'autorisation
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      // Autres erreurs
      console.error('❌ SERVICE - Unexpected refresh token error:', error);
      throw new UnauthorizedException(
        'Erreur interne lors du renouvellement du token',
      );
    }
  }

  /**
   * Déconnexion avec fin de session
   */
  async logout(tokenId: string, request: Request) {
    const clientInfo = this.extractClientInfo(request);

    // Terminer la session
    await this.prisma.userSession.updateMany({
      where: { token_id: tokenId },
      data: {
        is_active: false,
        logout_at: new Date(),
      },
    });

    // Log déconnexion
    await this.securityService.logEvent({
      event_type: 'logout',
      severity: 'low',
      description: 'Déconnexion utilisateur',
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
    });

    return { message: 'Déconnexion réussie' };
  }

  /**
   * Obtenir les sessions actives d'un utilisateur
   */
  async getUserSessions(userId: number) {
    return await this.prisma.userSession.findMany({
      where: {
        user_id: userId,
        is_active: true,
      },
      select: {
        id: true,
        ip_address: true,
        device_type: true,
        browser: true,
        os: true,
        country: true,
        city: true,
        login_at: true,
        last_activity: true,
        is_suspicious: true,
      },
      orderBy: { last_activity: 'desc' },
    });
  }

  /**
   * Terminer une session spécifique
   */
  async terminateSession(userId: number, sessionId: number) {
    const session = await this.prisma.userSession.findFirst({
      where: {
        id: sessionId,
        user_id: userId,
        is_active: true,
      },
    });

    if (!session) {
      throw new NotFoundException('Session non trouvée');
    }

    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: {
        is_active: false,
        logout_at: new Date(),
      },
    });

    return { message: 'Session terminée avec succès' };
  }

  /**
   * Terminer toutes les autres sessions
   */
  async terminateAllSessions(userId: number, currentTokenId?: string) {
    const whereClause: any = {
      user_id: userId,
      is_active: true,
    };

    if (currentTokenId) {
      whereClause.token_id = { not: currentTokenId };
    }

    const result = await this.prisma.userSession.updateMany({
      where: whereClause,
      data: {
        is_active: false,
        logout_at: new Date(),
      },
    });

    return {
      message: `${result.count} session(s) terminée(s) avec succès`,
      terminated_count: result.count,
    };
  }

  /**
   * Générer code de parrainage
   */
  async generateReferralCode(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        referred_users: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            created_at: true,
            xp: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Générer un code de parrainage s'il n'en a pas
    if (!user.referral_code) {
      const referralCode = `REF${userId}${Date.now().toString().slice(-4)}`;
      await this.prisma.user.update({
        where: { id: userId },
        data: { referral_code: referralCode },
      });
      user.referral_code = referralCode;
    }

    const totalBonusEarned = user.referred_users.length * 100; // 100 XP par parrainage

    return {
      referralCode: user.referral_code,
      referralsCount: user.referred_users.length,
      totalBonusEarned,
      referredUsers: user.referred_users,
      canEarnMore: user.referred_users.length < 50, // Limite arbitraire
      nextBonus: user.referred_users.length < 50 ? 100 : 0,
    };
  }

  /**
   * Récupère la liste des pays
   */
  async getCountries() {
    return await this.prisma.country.findMany({
      where: { is_active: true },
      select: {
        id: true,
        name: true,
        code: true,
        short_name: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Statistiques utilisateur
   */
  async getUserStats(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        user_surveys: {
          where: { status: 'completed' },
        },
        user_badges: true,
        referred_users: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    return {
      xp: user.xp,
      level: user.level,
      nextLevelXp: user.next_level_xp,
      totalPoints: user.total_points,
      availablePoints: user.available_points,
      surveysCompleted: user.user_surveys.length,
      badgesCount: user.user_badges.length,
      referralsCount: user.referred_users.length,
      globalRank: await this.getUserRank(userId),
      joinedDate: user.created_at,
      lastLoginDate: user.last_login_at,
    };
  }

  /**
   * Événements de sécurité utilisateur
   */
  async getUserSecurityEvents(
    userId: number,
    page: number = 1,
    limit: number = 20,
  ) {
    const offset = (page - 1) * limit;

    const [events, total] = await Promise.all([
      this.prisma.securityEvent.findMany({
        where: { user_id: userId },
        orderBy: { created_at: 'desc' },
        skip: offset,
        take: limit,
        select: {
          id: true,
          event_type: true,
          severity: true,
          description: true,
          ip_address: true,
          created_at: true,
          metadata: true,
        },
      }),
      this.prisma.securityEvent.count({
        where: { user_id: userId },
      }),
    ]);

    return {
      events,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Utilise un code de parrainage
   */
  async claimReferral(userId: number, referralCode: string, request: Request) {
    const clientInfo = this.extractClientInfo(request);

    // Vérifier si l'utilisateur a déjà utilisé un code
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    if (user.parent_user_id) {
      throw new ConflictException(
        'Vous avez déjà utilisé un code de parrainage',
      );
    }

    // Trouver l'utilisateur propriétaire du code
    const referrer = await this.prisma.user.findFirst({
      where: { referral_code: referralCode },
    });

    if (!referrer) {
      throw new NotFoundException('Code de parrainage invalide');
    }

    if (referrer.id === userId) {
      throw new ConflictException(
        'Vous ne pouvez pas utiliser votre propre code',
      );
    }

    // Appliquer le parrainage
    await this.prisma.$transaction(async (tx) => {
      // Mettre à jour l'utilisateur
      await tx.user.update({
        where: { id: userId },
        data: { parent_user_id: referrer.id },
      });

      // Donner des bonus XP aux deux utilisateurs
      await tx.user.update({
        where: { id: referrer.id },
        data: {
          xp: { increment: 100 },
          total_points: { increment: 500 },
        },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          xp: { increment: 50 },
          total_points: { increment: 250 },
        },
      });

      // Créer les transactions XP
      await tx.xpTransaction.createMany({
        data: [
          {
            user_id: referrer.id,
            amount: 100,
            action_type: 'referral_bonus',
            source_type: 'referral',
            source_id: userId,
            description: 'Bonus parrainage',
          },
          {
            user_id: userId,
            amount: 50,
            action_type: 'referral_used',
            source_type: 'referral',
            source_id: referrer.id,
            description: 'Code parrainage utilisé',
          },
        ],
      });
    });

    // Logger l'événement
    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'referral_used',
      severity: 'low',
      description: `Code de parrainage ${referralCode} utilisé`,
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata: { referral_code: referralCode, referrer_id: referrer.id },
    });

    return {
      message: 'Code de parrainage utilisé avec succès',
      bonusXp: 50,
      bonusPoints: 250,
      referrerBonus: { xp: 100, points: 500 },
    };
  }

  /**
   * Statistiques de parrainage
   */
  async getReferralStats(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        referred_users: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            created_at: true,
            xp: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Générer un code de parrainage s'il n'en a pas
    if (!user.referral_code) {
      const referralCode = `REF${userId}${Date.now().toString().slice(-4)}`;
      await this.prisma.user.update({
        where: { id: userId },
        data: { referral_code: referralCode },
      });
      user.referral_code = referralCode;
    }

    const totalBonusEarned = user.referred_users.length * 100; // 100 XP par parrainage

    return {
      referralCode: user.referral_code,
      referralsCount: user.referred_users.length,
      totalBonusEarned,
      referredUsers: user.referred_users,
      canEarnMore: user.referred_users.length < 50,
      nextBonus: user.referred_users.length < 50 ? 100 : 0,
    };
  }

  /**
   * Utilisateurs suspects (ADMIN)
   */
  async getSuspiciousUsers(
    riskThreshold: number = 0.7,
    page: number = 1,
    limit: number = 50,
  ) {
    const offset = (page - 1) * limit;

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          fraud_score: { gte: riskThreshold },
        },
        select: {
          id: true,
          firstname: true,
          lastname: true,
          email: true,
          phone: true,
          fraud_score: true,
          registration_ip: true,
          created_at: true,
          status: true,
          verification_level: true,
        },
        orderBy: { fraud_score: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.user.count({
        where: {
          fraud_score: { gte: riskThreshold },
        },
      }),
    ]);

    return {
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      riskThreshold,
    };
  }

  /**
   * Événements de sécurité globaux (ADMIN)
   */
  async getSecurityEvents(filters: any, page: number = 1, limit: number = 100) {
    const offset = (page - 1) * limit;
    const where: any = {};

    if (filters.severity) {
      where.severity = filters.severity;
    }

    if (filters.eventType) {
      where.event_type = filters.eventType;
    }

    const [events, total] = await Promise.all([
      this.prisma.securityEvent.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
            },
          },
        },
        orderBy: { created_at: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.securityEvent.count({ where }),
    ]);

    return {
      events,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      filters,
    };
  }

  /**
   * Débloquer un utilisateur (ADMIN)
   */
  async unlockUser(userId: number, adminId: number, request: Request) {
    const clientInfo = this.extractClientInfo(request);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failed_login_attempts: 0,
        account_locked_until: null,
        status: 'active',
      },
    });

    // Logger l'action admin
    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'account_unlocked',
      severity: 'medium',
      description: `Compte débloqué par l'admin ${adminId}`,
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata: { admin_id: adminId, action: 'unlock_user' },
    });

    return {
      message: 'Utilisateur débloqué avec succès',
      userId: userId,
      unlockedBy: adminId,
      timestamp: new Date(),
    };
  }

  /**
   * Statistiques d'authentification (ADMIN)
   */
  async getAuthStats(days: number = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const [
      totalUsers,
      newUsers,
      activeUsers,
      blockedUsers,
      loginAttempts,
      failedLogins,
      securityEvents,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({
        where: {
          created_at: { gte: startDate },
        },
      }),
      this.prisma.user.count({
        where: {
          last_login_at: { gte: startDate },
          status: 'active',
        },
      }),
      this.prisma.user.count({
        where: {
          OR: [
            { status: 'suspended' },
            { status: 'banned' },
            { account_locked_until: { not: null } },
          ],
        },
      }),
      this.prisma.securityEvent.count({
        where: {
          event_type: { in: ['login_success', 'login_failed_password'] },
          created_at: { gte: startDate },
        },
      }),
      this.prisma.securityEvent.count({
        where: {
          event_type: 'login_failed_password',
          created_at: { gte: startDate },
        },
      }),
      this.prisma.securityEvent.count({
        where: {
          severity: { in: ['high', 'critical'] },
          created_at: { gte: startDate },
        },
      }),
    ]);

    const successRate =
      loginAttempts > 0
        ? ((loginAttempts - failedLogins) / loginAttempts) * 100
        : 100;

    return {
      period: {
        days,
        startDate,
        endDate: new Date(),
      },
      users: {
        total: totalUsers,
        new: newUsers,
        active: activeUsers,
        blocked: blockedUsers,
      },
      authentication: {
        totalAttempts: loginAttempts,
        successfulLogins: loginAttempts - failedLogins,
        failedLogins,
        successRate: Math.round(successRate * 100) / 100,
      },
      security: {
        criticalEvents: securityEvents,
        riskLevel:
          securityEvents > 10 ? 'high' : securityEvents > 5 ? 'medium' : 'low',
      },
    };
  }

  /**
   * Vérifier et valider le format d'un numéro de téléphone
   * Supporte les 6 pays : Sénégal, Côte d'Ivoire, Togo, Bénin, Burkina Faso, Mali
   */
  async verifyPhoneFormat(phone: string) {
    // Nettoyage : garder uniquement chiffres et +
    const cleanPhone = phone.replace(/[^\d+]/g, '');

    // Supprimer le + pour analyse
    let digits = cleanPhone.startsWith('+') ? cleanPhone.substring(1) : cleanPhone;

    // Configuration des pays
    const countries = {
      SN: { code: '221', name: 'Sénégal', flag: '🇸🇳' },
      CI: { code: '225', name: "Côte d'Ivoire", flag: '🇨🇮' },
      TG: { code: '228', name: 'Togo', flag: '🇹🇬' },
      BJ: { code: '229', name: 'Bénin', flag: '🇧🇯' },
      BF: { code: '226', name: 'Burkina Faso', flag: '🇧🇫' },
      ML: { code: '223', name: 'Mali', flag: '🇲🇱' },
    };

    let detectedCountry: string | null = null;
    let normalized: string = digits;
    let isValid = false;
    let formatDescription = '';

    // ============================================================
    // DÉTECTION SI COMMENCE PAR UN INDICATIF PAYS
    // ============================================================
    const countryByCode = Object.entries(countries).find(([_, c]) => digits.startsWith(c.code));

    if (countryByCode) {
      const [countryKey, countryInfo] = countryByCode;
      detectedCountry = countryKey;
      normalized = digits;

      // Valider la longueur selon le pays
      const localPart = digits.substring(countryInfo.code.length);

      switch (countryKey) {
        case 'SN': // 221 + 9 chiffres = 12 total
          isValid = localPart.length === 9 && /^7[05678]/.test(localPart);
          formatDescription = '221 7X XXX XX XX';
          break;
        case 'CI': // 225 + 10 chiffres = 13 total (peut avoir 0 devant)
          isValid = (localPart.length === 10 || localPart.length === 9) && /^0?[157]/.test(localPart);
          formatDescription = '225 0X XX XX XX XX';
          break;
        case 'TG': // 228 + 8 chiffres = 11 total
          isValid = localPart.length === 8 && /^9/.test(localPart);
          formatDescription = '228 9X XX XX XX';
          break;
        case 'BJ': // 229 + 8-10 chiffres = 11-13 total
          isValid = (localPart.length >= 8 && localPart.length <= 10);
          formatDescription = '229 XX XX XX XX';
          break;
        case 'BF': // 226 + 8 chiffres = 11 total
          isValid = localPart.length === 8 && /^[567]/.test(localPart);
          formatDescription = '226 XX XX XX XX';
          break;
        case 'ML': // 223 + 8 chiffres = 11 total
          isValid = localPart.length === 8;
          formatDescription = '223 XX XX XX XX';
          break;
      }
    } else {
      // ============================================================
      // DÉTECTION PAR FORMAT LOCAL (sans indicatif)
      // ============================================================

      // Côte d'Ivoire : 0[157]XXXXXXXX (10 chiffres)
      if (/^0[157]\d{8}$/.test(digits)) {
        detectedCountry = 'CI';
        normalized = '225' + digits.substring(1);
        isValid = true;
        formatDescription = '0X XX XX XX XX → 225...';
      }
      // Bénin : 0[19]XXXXXXXX (10 chiffres avec 0)
      else if (/^0[19]\d{8}$/.test(digits)) {
        detectedCountry = 'BJ';
        normalized = '229' + digits; // Garder le 0
        isValid = true;
        formatDescription = '0X XX XX XX XX → 229...';
      }
      // Sénégal : 7[05678]XXXXXXX (9 chiffres)
      else if (/^7[05678]\d{7}$/.test(digits)) {
        detectedCountry = 'SN';
        normalized = '221' + digits;
        isValid = true;
        formatDescription = '7X XXX XX XX → 221...';
      }
      // Togo : 9XXXXXXX (8 chiffres commençant par 9)
      else if (/^9\d{7}$/.test(digits)) {
        detectedCountry = 'TG';
        normalized = '228' + digits;
        isValid = true;
        formatDescription = '9X XX XX XX → 228...';
      }
      // Bénin ancien format : 8 chiffres
      else if (/^(40|41|42|51|52|53|54|55|56|57|58|59|60|61|62|63|64|65|66|67|68|69|90|91|92|93|94|95|96|97)\d{6}$/.test(digits)) {
        detectedCountry = 'BJ';
        normalized = '229' + digits;
        isValid = true;
        formatDescription = 'XX XX XX XX → 229...';
      }
      // Burkina Faso : 8 chiffres
      else if (/^(50|51|52|54|55|56|57|58|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79)\d{6}$/.test(digits)) {
        detectedCountry = 'BF';
        normalized = '226' + digits;
        isValid = true;
        formatDescription = 'XX XX XX XX → 226...';
      }
      // Mali : 8 chiffres
      else if (/^(20|21|44|5\d|6\d|7\d|8\d|9\d)\d{6}$/.test(digits)) {
        detectedCountry = 'ML';
        normalized = '223' + digits;
        isValid = true;
        formatDescription = 'XX XX XX XX → 223...';
      }
      // Format non reconnu
      else {
        isValid = digits.length >= 8 && digits.length <= 15;
        formatDescription = 'Format non reconnu';
      }
    }

    // Construire la réponse
    const countryInfo = detectedCountry ? countries[detectedCountry] : null;

    return {
      // Input original
      phone: phone,
      cleaned: cleanPhone,

      // Résultat normalisation
      normalized: normalized,
      normalizedWithPlus: '+' + normalized,

      // Validation
      isValid: isValid,

      // Pays détecté
      country: detectedCountry,
      countryCode: countryInfo?.code || null,
      countryName: countryInfo?.name || 'Inconnu',
      countryFlag: countryInfo?.flag || '🌍',

      // Format
      format: formatDescription,

      // Variantes pour recherche (utile pour debug)
      searchVariants: isValid ? [
        normalized,
        '+' + normalized,
      ] : [],
    };
  }


  /**
   * Générer les tokens JWT
   */
  private async generateTokens(user: any, tokenId: string): Promise<TokensDto> {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role?.key || 'panelist',
      tokenId,
      type: 'access',
      userId: user.id, // ✅ AJOUTER pour compatibilité
    };

    const refreshPayload = {
      ...payload,
      type: 'refresh',
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.configService.get<string>('JWT_EXPIRES_IN') || '24h',
    });

    const refreshToken = this.jwtService.sign(refreshPayload, {
      expiresIn:
        this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') || '30d',
      secret:
        this.configService.get<string>('JWT_REFRESH_SECRET') ||
        this.configService.get<string>('JWT_SECRET'),
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: 24 * 60 * 60, // 24 heures en secondes
    };
  }

  /**
   * Extraire les informations client de la requête
   */
  private extractClientInfo(request: Request) {
    const userAgent = request.headers['user-agent'] || 'unknown';
    const ip = this.getClientIp(request);

    // Détection basique du type de device
    let deviceType = 'desktop';
    if (/mobile/i.test(userAgent)) deviceType = 'mobile';
    else if (/tablet|ipad/i.test(userAgent)) deviceType = 'tablet';

    // Détection basique du navigateur
    let browser = 'unknown';
    if (/chrome/i.test(userAgent)) browser = 'Chrome';
    else if (/firefox/i.test(userAgent)) browser = 'Firefox';
    else if (/safari/i.test(userAgent)) browser = 'Safari';
    else if (/edge/i.test(userAgent)) browser = 'Edge';

    // Détection basique de l'OS
    let os = 'unknown';
    if (/windows/i.test(userAgent)) os = 'Windows';
    else if (/macintosh|mac os x/i.test(userAgent)) os = 'macOS';
    else if (/linux/i.test(userAgent)) os = 'Linux';
    else if (/android/i.test(userAgent)) os = 'Android';
    else if (/iphone|ipad|ipod/i.test(userAgent)) os = 'iOS';

    return {
      ip_address: ip,
      user_agent: userAgent,
      device_type: deviceType,
      browser,
      os,
      country: (request.headers['cf-ipcountry'] as string) || undefined,
      city: (request.headers['cf-ipcity'] as string) || undefined,
    };
  }

  /**
   * Récupérer l'IP réelle du client
   */
  private getClientIp(request: Request): string {
    return (
      (request.headers['cf-connecting-ip'] as string) ||
      (request.headers['x-forwarded-for'] as string)?.split(',')[0] ||
      (request.headers['x-real-ip'] as string) ||
      request.connection?.remoteAddress ||
      request.socket?.remoteAddress ||
      '127.0.0.1'
    );
  }

  /**
   * Récupérer le rang global d'un utilisateur
   */
  private async getUserRank(userId: number): Promise<number> {
    const userXp = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true },
    });

    if (!userXp) return 0;

    const rank = await this.prisma.user.count({
      where: {
        xp: { gt: userXp.xp },
        status: 'active',
      },
    });

    return rank + 1;
  }

  /**
   * Valider un email
   */
  private isValidEmail(str: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(str);
  }


  /**
   * Normaliser un numéro de téléphone pour les 6 pays supportés
   * Retourne le format SANS + pour correspondre aux données existantes en DB
   */
  private normalizePhone(phone: string): string {
    let normalized = phone.replace(/[^\d+]/g, '');

    if (normalized.startsWith('+')) {
      normalized = normalized.substring(1);
    }

    const countryCodes = ['221', '225', '226', '228', '229', '223'];
    const hasCountryCode = countryCodes.some(code => normalized.startsWith(code));

    if (hasCountryCode) {
      const match = normalized.match(/^(221|225|226|228|229|223)0(\d{8,10})$/);
      if (match) {
        return match[1] + match[2];
      }
      return normalized;
    }

    // ============================================================
    // TRAITEMENT AVEC 0 INITIAL (AVANT suppression)
    // ============================================================

    // CÔTE D'IVOIRE (225) - 10 chiffres : 0[157]XXXXXXXX
    if (/^0[157]\d{8}$/.test(normalized)) {
      return '225' + normalized.substring(1);
    }

    // ✅ BÉNIN (229) - Nouveau format 10 chiffres : 0[19]XXXXXXXX
    if (/^0[19]\d{8}$/.test(normalized)) {
      return '229' + normalized; // Garder le 0 car format DB = 2290XXXXXXXXX
    }

    // ============================================================
    // SUPPRESSION DU 0 INITIAL POUR AUTRES PAYS
    // ============================================================
    if (normalized.startsWith('0')) {
      normalized = normalized.substring(1);
    }

    // SÉNÉGAL (221) - 9 chiffres : 7[05678]XXXXXXX
    if (/^7[05678]\d{7}$/.test(normalized)) {
      return '221' + normalized;
    }

    // TOGO (228) - 8 chiffres : 9XXXXXXX
    if (/^9\d{7}$/.test(normalized)) {
      return '228' + normalized;
    }

    // BÉNIN (229) - Ancien format 8 chiffres
    if (/^(40|41|42|51|52|53|54|55|56|57|58|59|60|61|62|63|64|65|66|67|68|69|90|91|92|93|94|95|96|97)\d{6}$/.test(normalized)) {
      return '229' + normalized;
    }

    // BURKINA FASO (226) - 8 chiffres
    if (/^(50|51|52|54|55|56|57|58|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79)\d{6}$/.test(normalized)) {
      return '226' + normalized;
    }

    // MALI (223) - 8 chiffres
    if (/^(20|21|44|5\d|6\d|7\d|8\d|9\d)\d{6}$/.test(normalized)) {
      return '223' + normalized;
    }

    console.log('⚠️ PHONE FORMAT NOT RECOGNIZED:', normalized);
    return normalized;
  }


  /**
   * Valider un mot de passe
   */
  private async validatePassword(
    plain: string,
    hashed: string,
  ): Promise<boolean> {
    if (!hashed) return false;
    if (hashed === 'MIGRATED_PASSWORD') return false; // forcera reset si jamais il en reste

    // Compat Yii2: $2y$ -> $2a$ pour bcryptjs
    const normalized = hashed.startsWith('$2y$')
      ? hashed.replace(/^\$2y\$/, '$2a$')
      : hashed;

    return bcrypt.compare(plain, normalized);
  }

  /**
   * Hasher un mot de passe
   */
  private async hashPassword(password: string): Promise<string> {
    const saltRounds = this.configService.get<number>('BCRYPT_ROUNDS') || 12;
    return bcrypt.hash(password, saltRounds);
  }

  /**
   * Générer un code de parrainage unique
   */
  private async generateUniqueReferralCode(): Promise<string> {
    let referralCode: string;
    let isUnique = false;

    do {
      referralCode = Math.random().toString(36).substr(2, 8).toUpperCase();
      const existingUser = await this.prisma.user.findFirst({
        where: { referral_code: referralCode },
      });
      isUnique = !existingUser;
    } while (!isUnique);

    return referralCode;
  }

  /**
   * Donner des bonus de parrainage
   */
  private async giveReferralBonus(parentUserId: number, newUserId: number) {
    const referralXpBonus = 50;
    const referralPointsBonus = 500; // 5 FCFA en centimes

    await this.prisma.user.update({
      where: { id: parentUserId },
      data: {
        xp: { increment: referralXpBonus },
        total_points: { increment: referralPointsBonus },
        available_points: { increment: referralPointsBonus },
      },
    });

    // Créer une transaction XP pour traçabilité
    await this.prisma.xpTransaction.create({
      data: {
        user_id: parentUserId,
        amount: referralXpBonus,
        action_type: 'referral',
        source_type: 'user_referral',
        source_id: newUserId,
        description: 'Bonus de parrainage',
        metadata: { referred_user_id: newUserId },
      },
    });
  }

  /**
   * Extraire les permissions d'un rôle
   */
  private extractUserPermissions(role: any): string[] {
    if (!role?.permissions) return [];

    const permissions: string[] = [];
    for (const rp of role.permissions) {
      const resource = rp.permission.resource;
      if (rp.can_create) permissions.push(`${resource}:create`);
      if (rp.can_read) permissions.push(`${resource}:read`);
      if (rp.can_update) permissions.push(`${resource}:update`);
      if (rp.can_delete) permissions.push(`${resource}:delete`);
      if (rp.can_export) permissions.push(`${resource}:export`);
      if (rp.can_approve) permissions.push(`${resource}:approve`);
      if (rp.can_publish) permissions.push(`${resource}:publish`);
    }

    return permissions;
  }

  /**
    * Inscription avec envoi OTP AVANT création du compte
    * Évite les comptes fantômes si l'envoi SMS échoue
   */
  async registerWithOtp(
    registerDto: RegisterDto,
    request: Request,
  ): Promise<AuthResponseDto> {
    const {
      email,
      phone,
      password,
      confirmPassword,
      firstname,
      lastname,
      countryId,
      referralCode,
      gender,
      birthDate,
      acceptTerms,
    } = registerDto;

    // Validation mot de passe
    if (password !== confirmPassword) {
      throw new BadRequestException('Les mots de passe ne correspondent pas');
    }

    if (!acceptTerms) {
      throw new BadRequestException(
        "Vous devez accepter les conditions d'utilisation",
      );
    }

    const clientInfo = this.extractClientInfo(request);

    // Analyse de fraude
    const fraudCheck =
      await this.fraudDetectionService.analyzeRegistrationFraud(
        registerDto,
        clientInfo,
      );

    if (fraudCheck.recommendedAction === 'block') {
      await this.securityService.logEvent({
        user_id: undefined,
        event_type: 'registration_blocked_fraud',
        severity: 'high',
        description: `Inscription bloquée pour suspicion de fraude`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
        metadata: {
          fraudScore: fraudCheck.fraudScore,
          reasons: fraudCheck.reasons,
          email,
        },
      });
      throw new ConflictException(
        'Inscription non autorisée pour des raisons de sécurité',
      );
    }

    const normalizedPhone = phone ? this.normalizePhone(phone) : undefined;

    // Vérifier si l'utilisateur existe déjà
    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
        ],
      },
    });

    if (existingUser) {
      throw new ConflictException(
        'Un utilisateur avec cet email ou téléphone existe déjà',
      );
    }

    // Trouver le parrain si code fourni
    let parentUserId: number | undefined = undefined;
    if (referralCode) {
      const parentUser = await this.prisma.user.findFirst({
        where: { referral_code: referralCode },
      });
      parentUserId = parentUser?.id;
    }

    // Récupérer le rôle panéliste
    const panelistRole = await this.prisma.role.findFirst({
      where: { key: 'panelist' },
    });

    if (!panelistRole) {
      throw new BadRequestException('Erreur de configuration système');
    }

    // Générer code de parrainage unique
    const newReferralCode = await this.generateUniqueReferralCode();

    // Hash du mot de passe
    const hashedPassword = await this.passwordAdapter.hash(password);

    // Déterminer si vérification requise
    const requiresVerification = true;

    // ✅ ÉTAPE CRITIQUE : ENVOYER L'OTP AVANT DE CRÉER LE COMPTE
    if (requiresVerification && normalizedPhone) {
      console.log(`Envoi OTP avant création compte pour ${email}`);

      try {
        // Envoyer l'OTP SANS userId (compte pas encore créé)
        const otpResult = await this.otpService.sendPhoneOtp(
          normalizedPhone,
          'phone_verification',
          undefined, // ⚠️ userId est undefined car compte pas encore créé
        );

        if (!otpResult.success) {
          console.log(
            `Échec envoi OTP pour ${email}: ${otpResult.message}`,
          );

          // Log pour monitoring
          await this.securityService.logEvent({
            user_id: undefined,
            event_type: 'registration_failed_sms',
            severity: 'high',
            description: 'Inscription annulée - échec envoi SMS',
            ip_address: clientInfo.ip_address,
            user_agent: clientInfo.user_agent,
            metadata: {
              email,
              phone: normalizedPhone,
              error: otpResult.message,
            },
          });

          throw new ServiceUnavailableException(
            "Impossible d'envoyer le code de vérification par SMS. " +
              'Veuillez vérifier votre numéro de téléphone et réessayer dans quelques minutes.',
          );
        }

        console.log(`OTP envoyé avec succès pour ${normalizedPhone}`);
      } catch (error) {
        console.error(
          `Erreur lors de l'envoi OTP pour ${email}:`,
          error.message,
        );

        // Log l'erreur
        await this.securityService.logEvent({
          user_id: undefined,
          event_type: 'registration_failed_sms',
          severity: 'high',
          description: 'Inscription annulée - erreur envoi SMS',
          ip_address: clientInfo.ip_address,
          user_agent: clientInfo.user_agent,
          metadata: {
            email,
            phone: normalizedPhone,
            error: error.message,
          },
        });

        // Si c'est déjà une ServiceUnavailableException, la relancer
        if (error instanceof ServiceUnavailableException) {
          throw error;
        }

        // Sinon, lever une nouvelle exception
        throw new ServiceUnavailableException(
          'Service SMS temporairement indisponible. Réessayez dans quelques minutes.',
        );
      }
    }

    // ✅ CRÉATION DU COMPTE (seulement si SMS envoyé avec succès OU pas de vérification requise)
    console.log(`Création du compte pour ${email}`);

    const user = await this.prisma.user.create({
      data: {
        firstname,
        lastname,
        email,
        phone: normalizedPhone || null,
        password_hash: hashedPassword,
        country_id: countryId || null,
        parent_user_id: parentUserId || null,
        referral_code: newReferralCode,
        role_id: panelistRole.id,
        status: requiresVerification ? 'inactive' : 'active',
        email_verified: false,
        phone_verified: false,
        xp: 0,
        level: 1,
        next_level_xp: 100,
        total_points: 0,
        available_points: 0,
        gender: gender || null,
        birth_date: birthDate ? new Date(birthDate) : null,
        language: 'fr',
        timezone: 'Africa/Dakar',
        registration_ip: clientInfo.ip_address,
        fraud_score: fraudCheck.fraudScore,
        verification_level: requiresVerification ? 'phone' : 'basic',
      },
      include: { role: true },
    });

    console.log(`Compte créé avec succès: ${user.id} - ${user.email}`);

    // ✅ LIER L'OTP AU COMPTE (mettre à jour l'OTP avec le userId)
    if (requiresVerification && normalizedPhone) {
      try {
        const updated = await this.prisma.otpCode.updateMany({
          where: {
            phone: normalizedPhone,
            type: 'phone_verification',
            user_id: null, // Trouver les OTP sans userId
            is_used: false,
            expires_at: { gte: new Date() }, // Seulement les non expirés
          },
          data: {
            user_id: user.id,
          },
        });

        console.log(
          `OTP lié au compte ${user.id}: ${updated.count} enregistrement(s) mis à jour`,
        );
      } catch (error) {
        console.error(
          `Erreur lors de la liaison OTP au compte ${user.id}:`,
          error.message,
        );
        // Ne pas échouer l'inscription pour ça, juste logger
      }
    }

    // Bonus parrainage si applicable
    if (parentUserId) {
      try {
        await this.giveReferralBonus(parentUserId, user.id);
        console.log(
          `Bonus parrainage appliqué: parrain ${parentUserId} -> filleul ${user.id}`,
        );
      } catch (error) {
        console.error(`Erreur bonus parrainage:`, error.message);
        // Ne pas échouer l'inscription pour ça
      }
    }

    // Log inscription
    await this.securityService.logEvent({
      user_id: user.id,
      event_type: 'register_success',
      severity: 'low',
      description: 'Inscription réussie',
      ip_address: clientInfo.ip_address,
      user_agent: clientInfo.user_agent,
      metadata: {
        referral_used: !!referralCode,
        country_id: countryId,
        fraud_score: fraudCheck.fraudScore,
        requires_verification: requiresVerification,
        sms_sent: requiresVerification && !!normalizedPhone,
      },
    });

    // Générer les tokens si pas de vérification requise
    let tokens: any;
    if (!requiresVerification) {
      const tokenId = uuidv4();
      tokens = await this.generateTokens(user, tokenId);
    } else {
      // Tokens vides si compte inactif
      tokens = {
        accessToken: '',
        refreshToken: '',
        expiresIn: 0,
      };
    }

    return {
      message: requiresVerification
        ? 'Inscription réussie. Un code de vérification a été envoyé par SMS.'
        : 'Inscription réussie',
      user: {
        id: user.id,
        email: user.email,
        firstname: user.firstname,
        lastname: user.lastname,
        phone: user.phone || undefined,
        gender: user.gender || undefined,
        birthDate: user.birth_date?.toISOString(),
        xp: user.xp,
        level: user.level,
        availablePoints: user.available_points,
        status: user.status,
        emailVerified: user.email_verified,
        phoneVerified: user.phone_verified,
        role: user.role
          ? {
              id: user.role.id,
              name: user.role.name,
              key: user.role.key,
            }
          : undefined,
        createdAt: user.created_at,
        lastLoginAt: user.last_login_at || undefined,
      },
      tokens,
      fraudScore: fraudCheck.fraudScore,
      isFirstLogin: true,
    };
  }

  /**
   * Vérifier le téléphone d'un utilisateur avec OTP
   */
  async verifyUserPhone(userId: number, otpCode: string): Promise<any> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    if (!user.phone) {
      throw new BadRequestException(
        'Aucun numéro de téléphone associé à ce compte',
      );
    }

    if (user.phone_verified) {
      return {
        message: 'Numéro de téléphone déjà vérifié',
        verified: true,
      };
    }

    // Vérifier l'OTP
    const otpResult = await this.otpService.verifyOtp(
      user.phone,
      otpCode,
      'phone_verification',
    );

    if (!otpResult.success) {
      throw new BadRequestException('Code de vérification invalide');
    }

    // Activer le compte si c'était inactif
    const updateData: any = {
      phone_verified: true,
      phone_verified_at: new Date(),
    };

    if (user.status === 'inactive' && user.verification_level === 'phone') {
      updateData.status = 'active';
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
    });

    // Log événement
    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'phone_verified',
      severity: 'low',
      description: 'Numéro de téléphone vérifié',
      ip_address: '127.0.0.1',
      metadata: { phone: user.phone },
    });

    // ✅ NOUVEAU CODE (CORRECT) :
// Utiliser XpUtilsService pour incrémenter avec recalcul du niveau
    const xpResult = await this.xpUtilsService.incrementXpWithLevelUpdate(
      user.id,
      20, // XP bonus
      {
        phone_verified: true, // Si pas déjà fait
      }
    );


    return {
      message: 'Téléphone vérifié avec succès',
      verified: true,
      accountActivated: user.status === 'inactive',
      bonusXp: 20,
      bonusPoints: 0,
      leveledUp: xpResult.leveledUp,
      newLevel: xpResult.newLevel,
    };

  }

  /**
   * Demander un code OTP pour réinitialisation mot de passe
   */
  async forgotPasswordWithOtp(
    forgotPasswordDto: ForgotPasswordDto,
    request?: Request,
  ): Promise<any> {
    const { login } = forgotPasswordDto;
    const clientInfo = request
      ? this.extractClientInfo(request)
      : {
          ip_address: '127.0.0.1',
          user_agent: 'unknown',
          device_type: 'unknown',
          browser: 'unknown',
          os: 'unknown',
        };

    // Trouver l'utilisateur par email ou téléphone
    const isEmail = this.isValidEmail(login);
    const searchCriteria = isEmail
      ? { email: login }
      : { phone: this.normalizePhone(login) };

    const user = await this.prisma.user.findFirst({
      where: searchCriteria,
    });

    // Ne pas révéler si l'utilisateur existe ou non (sécurité)
    if (!user) {
      // Log tentative
      await this.securityService.logEvent({
        user_id: undefined,
        event_type: 'password_reset_unknown_user',
        severity: 'medium',
        description: `Tentative réinitialisation pour identifiant inconnu: ${login}`,
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
      });

      return {
        message:
          'Si cet identifiant existe, un code de vérification a été envoyé.',
        sent: false,
      };
    }

    // Vérifier que l'utilisateur a un téléphone
    if (!user.phone) {
      // Si email fourni mais pas de téléphone, on ne peut pas envoyer de SMS
      if (isEmail) {
        throw new BadRequestException(
          'Aucun numéro de téléphone associé à ce compte. Contactez le support.',
        );
      }
    }

    // Envoyer l'OTP par SMS
    try {
      await this.otpService.sendPhoneOtp(
        user.phone!,
        'password_reset',
        user.id,
      );

      // Log événement
      await this.securityService.logEvent({
        user_id: user.id,
        event_type: 'password_reset_requested',
        severity: 'medium',
        description: 'Demande de réinitialisation de mot de passe',
        ip_address: clientInfo.ip_address,
        user_agent: clientInfo.user_agent,
        metadata: {
          method: 'sms',
          phone: user.phone,
        },
      });

      // Masquer partiellement le numéro pour la réponse
      const maskedPhone = this.maskPhone(user.phone!);

      return {
        message: 'Un code de vérification a été envoyé par SMS',
        sent: true,
        phone: maskedPhone,
        expiresIn: 15, // minutes
      };
    } catch (error) {
      console.log('Erreur envoi OTP reset password:', error.message);
      throw new BadRequestException(
        "Erreur lors de l'envoi du code. Réessayez plus tard.",
      );
    }
  }

  /**
   * Réinitialiser le mot de passe avec code OTP
   */
  async resetPasswordWithOtp(resetDto: {
    phone: string;
    code: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<any> {
    const { phone, code, newPassword, confirmPassword } = resetDto;

    // Validation
    if (newPassword !== confirmPassword) {
      throw new BadRequestException('Les mots de passe ne correspondent pas');
    }

    const normalizedPhone = this.normalizePhone(phone);

    // Vérifier l'OTP
    const otpResult = await this.otpService.verifyOtp(
      normalizedPhone,
      code,
      'password_reset',
    );

    if (!otpResult.success) {
      throw new BadRequestException('Code de vérification invalide ou expiré');
    }

    // Trouver l'utilisateur
    const user = await this.prisma.user.findFirst({
      where: { phone: normalizedPhone },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Vérifier que le nouveau mot de passe est différent
    const isSamePassword = await this.passwordAdapter.compare(
      newPassword,
      user.password_hash,
    );
    if (isSamePassword) {
      throw new BadRequestException(
        "Le nouveau mot de passe doit être différent de l'ancien",
      );
    }

    // Hash du nouveau mot de passe
    const hashedPassword = await this.passwordAdapter.hash(newPassword);

    // Mettre à jour le mot de passe
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        password_hash: hashedPassword,
        last_password_change: new Date(),
        failed_login_attempts: 0, // Réinitialiser les tentatives
        account_locked_until: null, // Débloquer si verrouillé
      },
    });

    // Log événement
    await this.securityService.logEvent({
      user_id: user.id,
      event_type: 'password_reset_completed',
      severity: 'medium',
      description: 'Mot de passe réinitialisé avec succès via OTP',
      ip_address: '127.0.0.1',
      metadata: {
        method: 'otp_sms',
      },
    });

    // Terminer toutes les sessions actives pour sécurité
    await this.prisma.userSession.updateMany({
      where: {
        user_id: user.id,
        is_active: true,
      },
      data: {
        is_active: false,
        logout_at: new Date(),
      },
    });

    return {
      message:
        'Mot de passe réinitialisé avec succès. Veuillez vous reconnecter.',
      success: true,
    };
  }

  /**
   * Renvoyer un code OTP
   */
  async resendOtp(
    phone: string,
    type: 'phone_verification' | 'password_reset',
  ): Promise<any> {
    const normalizedPhone = this.normalizePhone(phone);

    // Trouver l'utilisateur
    const user = await this.prisma.user.findFirst({
      where: { phone: normalizedPhone },
    });

    if (!user) {
      throw new NotFoundException('Aucun compte associé à ce numéro');
    }

    // Envoyer le nouveau code
    const result = await this.otpService.sendPhoneOtp(
      normalizedPhone,
      type,
      user.id,
    );

    return {
      message: 'Un nouveau code a été envoyé',
      success: result.success,
      expiresAt: result.expiresAt,
    };
  }

  // ==================== MÉTHODES UTILITAIRES ====================

  /**
   * Masquer partiellement un numéro de téléphone
   */
  private maskPhone(phone: string): string {
    if (!phone || phone.length < 8) return phone;

    const visible = 4; // Nombre de chiffres visibles au début et à la fin
    const start = phone.substring(0, visible);
    const end = phone.substring(phone.length - visible);
    const middle = '*'.repeat(phone.length - visible * 2);

    return `${start}${middle}${end}`;
  }
}
