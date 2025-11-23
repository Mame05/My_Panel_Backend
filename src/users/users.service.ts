// src/users/users.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException
} from '@nestjs/common';

import { UpdateUserDto } from './dto/update-user.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { SecurityService } from '../auth/services/security.service';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { Prisma } from '@prisma/client';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(
    public prisma: PrismaService, // Public pour être accessible depuis le controller
    private securityService: SecurityService,
    private cloudinaryService: CloudinaryService,  // ✅ AJOUTER
  ) {}

  /**
   * 👥 RÉCUPÉRER TOUS LES UTILISATEURS (avec filtres et pagination)
   */
  async getAllUsers(query: UserQueryDto) {
    const { page = 1, limit = 20, search, status, role, region, sort = 'created_at', order = 'desc' } = query;
    const skip = (page - 1) * limit;

    // Construction des filtres dynamiques
    const where: any = {};

    if (search) {
      where.OR = [
        { firstname: { contains: search, mode: 'insensitive' } },
        { lastname: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status) {
      where.status = status;
    }

    if (role) {
      where.role = {
        key: role
      };
    }

    if (region) {
      // Chercher dans le champ country ou ajouter un champ region
      where.country = {
        name: { contains: region, mode: 'insensitive' }
      };
    }

    // Construction du tri dynamique
    const orderBy: any = {};
    if (sort) {
      orderBy[sort] = order;
    } else {
      orderBy.created_at = 'desc';
    }

    // Récupération des données avec compte total
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          firstname: true,
          lastname: true,
          email: true,
          phone: true,
          status: true,
          available_points: true,
          level: true,
          xp: true,
          created_at: true,
          last_login_at: true,
          verification_level: true,
          fraud_score: true,
          country: {
            select: {
              name: true,
              code: true
            }
          },
          role: {
            select: {
              name: true,
              key: true
            }
          }
        }
      }),
      this.prisma.user.count({ where })
    ]);

    // Formatage des résultats
    const formattedUsers = users.map(user => ({
      ...user,
      full_name: `${user.firstname} ${user.lastname}`,
      region: user.country?.name || 'Non défini',
      role_name: user.role?.name || 'Panéliste'
    }));

    return {
      users: formattedUsers,
      pagination: {
        current_page: page,
        total_pages: Math.ceil(total / limit),
        total_items: total,
        items_per_page: limit,
        has_next: page < Math.ceil(total / limit),
        has_prev: page > 1
      }
    };
  }

  /**
   * 👤 RÉCUPÉRER UN UTILISATEUR PAR ID
   */
  async getUserById(id: number) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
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
                    name: true
                  }
                }
              }
            }
          }
        }
      }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Compter les sessions actives
    const activeSessions = await this.prisma.userSession.count({
      where: {
        user_id: id,
        is_active: true
      }
    });

    // Formatage des données
    const { password_hash, device_fingerprint_id, registration_ip, ...userWithoutSensitive } = user;

    return {
      ...userWithoutSensitive,
      full_name: `${user.firstname} ${user.lastname}`,
      permissions: user.role?.permissions?.map(rp => rp.permission.key) || [],
      active_sessions: activeSessions,
      phone: user.phone || undefined // Correction: null -> undefined
    };
  }

  /**
   * ✏️ METTRE À JOUR LE PROFIL UTILISATEUR
   */
  async updateUserProfile(userId: number, updateDto: UpdateUserDto, adminId?: number) {
    // Vérifier que l'utilisateur existe
    const existingUser = await this.prisma.user.findUnique({
      where: { id: userId }
    });

    if (!existingUser) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Vérifier unicité email
    if (updateDto.email && updateDto.email !== existingUser.email) {
      const emailExists = await this.prisma.user.findFirst({
        where: { email: updateDto.email, id: { not: userId } }
      });
      if (emailExists) {
        throw new ConflictException('Cette adresse email est déjà utilisée');
      }
    }

    // Vérifier unicité téléphone
    if (updateDto.phone && updateDto.phone !== existingUser.phone) {
      const phoneExists = await this.prisma.user.findFirst({
        where: { phone: updateDto.phone, id: { not: userId } }
      });
      if (phoneExists) {
        throw new ConflictException('Ce numéro de téléphone est déjà utilisé');
      }
    }

    // ✅ Construire l'objet de mise à jour (camelCase DTO → snake_case Prisma)
    const updateData: any = {};

    if (updateDto.firstname !== undefined) updateData.firstname = updateDto.firstname;
    if (updateDto.lastname !== undefined) updateData.lastname = updateDto.lastname;
    if (updateDto.email !== undefined) updateData.email = updateDto.email;
    if (updateDto.phone !== undefined) updateData.phone = updateDto.phone || null;
    if (updateDto.gender !== undefined) updateData.gender = updateDto.gender || null;

    // ✅ Date: camelCase → snake_case
    if (updateDto.birthDate !== undefined) {
      updateData.birth_date = updateDto.birthDate ? new Date(updateDto.birthDate) : null;
    }

    // ✅ IDs: camelCase → snake_case
    if (updateDto.countryId !== undefined) {
      updateData.country_id = updateDto.countryId || null;
    }
    if (updateDto.regionId !== undefined) {
      updateData.region_id = updateDto.regionId || null;
    }
    if (updateDto.cityId !== undefined) {
      updateData.city_id = updateDto.cityId || null;
    }

    // Exécuter la mise à jour
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        phone: true,
        gender: true,
        birth_date: true,
        status: true,
        level: true,
        xp: true,
        total_points: true,
        available_points: true,
        avatar_url: true,
        country: {
          select: { id: true, name: true, code: true }
        },
        region: {
          select: { id: true, name: true, code: true }
        },
        city_ref: {
          select: { id: true, name: true }
        },
        role: {
          select: { id: true, name: true, key: true }
        }
      }
    });

    // Audit log (optionnel)
    if (this.securityService) {
      await this.securityService.logEvent({
        user_id: adminId || userId,
        event_type: 'user_profile_updated',
        severity: 'low',
        description: `Profil utilisateur #${userId} modifié`,
        ip_address: '127.0.0.1',
        metadata: {
          updated_fields: Object.keys(updateDto).filter(k => (updateDto as any)[k] !== undefined),
          target_user: userId
        }
      });
    }

    return updatedUser;
  }

  /**
   * 🔐 CHANGER LE MOT DE PASSE
   */
  async changePassword(userId: number, changePasswordDto: ChangePasswordDto) {
    const { current_password, new_password } = changePasswordDto;

    // Récupérer l'utilisateur avec le mot de passe
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password_hash: true, email: true }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Vérifier l'ancien mot de passe
    const isCurrentPasswordValid = await bcrypt.compare(current_password, user.password_hash);
    if (!isCurrentPasswordValid) {
      // Log de tentative de changement avec mauvais mot de passe
      await this.securityService.logEvent({
        event_type: 'password_change_failed',
        user_id: userId,
        severity: 'medium',
        description: 'Tentative de changement mot de passe avec mot de passe incorrect',
        ip_address: '127.0.0.1',
        metadata: {
          reason: 'Invalid current password',
          user_email: user.email
        }
      });

      throw new BadRequestException('Mot de passe actuel incorrect');
    }

    // Vérifier que le nouveau mot de passe est différent
    const isSamePassword = await bcrypt.compare(new_password, user.password_hash);
    if (isSamePassword) {
      throw new BadRequestException('Le nouveau mot de passe doit être différent de l\'ancien');
    }

    // Hasher le nouveau mot de passe
    const hashedNewPassword = await bcrypt.hash(new_password, 12);

    // Mettre à jour le mot de passe
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password_hash: hashedNewPassword,
        last_password_change: new Date()
      }
    });

    // Déconnecter toutes les autres sessions (sécurité)
    await this.prisma.userSession.updateMany({
      where: {
        user_id: userId,
        is_active: true
      },
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });

    // Log de succès
    await this.securityService.logEvent({
      event_type: 'password_changed',
      user_id: userId,
      severity: 'low',
      description: 'Mot de passe modifié avec succès',
      ip_address: '127.0.0.1',
      metadata: {
        sessions_terminated: true,
        user_email: user.email
      }
    });

    return {
      message: 'Mot de passe modifié avec succès. Toutes les autres sessions ont été déconnectées.'
    };
  }

  /**
   * 👑 METTRE À JOUR LE STATUT D'UN UTILISATEUR (Admin seulement)
   */
  async updateUserStatus(userId: number, statusDto: UpdateUserStatusDto, adminId: number) {
    const { status, reason } = statusDto;

    // Vérifier que l'utilisateur existe
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, status: true }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Vérifier qu'on ne change pas un statut identique
    if (user.status === status) {
      throw new BadRequestException(`L'utilisateur a déjà le statut "${status}"`);
    }

    // Mise à jour du statut
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        status
      },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        status: true
      }
    });

    // Si l'utilisateur est banni ou désactivé, déconnecter toutes ses sessions
    if (status === 'banned' || status === 'inactive') {
      await this.prisma.userSession.updateMany({
        where: {
          user_id: userId,
          is_active: true
        },
        data: {
          is_active: false,
          logout_at: new Date()
        }
      });
    }

    // Log de l'événement de sécurité
    await this.securityService.logEvent({
      event_type: 'user_status_changed',
      user_id: userId,
      severity: status === 'banned' ? 'high' : 'medium',
      description: `Statut utilisateur modifié: ${user.status} -> ${status}`,
      ip_address: '127.0.0.1',
      metadata: {
        old_status: user.status,
        new_status: status,
        reason,
        admin_id: adminId,
        sessions_terminated: status === 'banned' || status === 'inactive'
      }
    });

    return {
      ...updatedUser,
      message: `Statut utilisateur modifié vers "${status}" avec succès`
    };
  }

  /**
   * 🗑️ SUPPRIMER UN UTILISATEUR (Soft delete)
   */
  async deleteUser(userId: number, adminId: number) {
    // Vérifier que l'utilisateur existe
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true
      }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Soft delete (marquer comme supprimé plutôt que supprimer réellement)
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        status: 'inactive',
        email: `deleted_${Date.now()}_${user.email}` // Éviter les conflits
        // Note: deleted_at n'existe pas dans le schéma Prisma, on utilise juste le status
      }
    });

    // Désactiver toutes les sessions
    await this.prisma.userSession.updateMany({
      where: { user_id: userId },
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });

    // Log de l'événement
    await this.securityService.logEvent({
      event_type: 'user_deleted',
      user_id: userId,
      severity: 'high',
      description: 'Utilisateur supprimé par admin',
      ip_address: '127.0.0.1',
      metadata: {
        admin_id: adminId,
        user_email: user.email,
        deletion_type: 'soft_delete'
      }
    });

    return {
      message: 'Utilisateur supprimé avec succès',
      user_id: userId
    };
  }

  /**
   * 📊 STATISTIQUES UTILISATEURS
   */
  async getUsersStatistics() {
    const [
      totalUsers,
      activeUsers,
      bannedUsers,
      inactiveUsers,
      usersLast30Days,
      topCountries,
      statusDistribution,
      roleDistribution
    ] = await Promise.all([
      // Total utilisateurs
      this.prisma.user.count(),

      // Utilisateurs actifs
      this.prisma.user.count({ where: { status: 'active' } }),

      // Utilisateurs bannis
      this.prisma.user.count({ where: { status: 'banned' } }),

      // Utilisateurs inactifs
      this.prisma.user.count({ where: { status: 'inactive' } }),

      // Utilisateurs inscrits derniers 30 jours
      this.prisma.user.count({
        where: {
          created_at: {
            gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
          }
        }
      }),

      // Top 10 des pays
      this.prisma.user.groupBy({
        by: ['country_id'],
        _count: { id: true },
        where: { country_id: { not: null } },
        orderBy: { _count: { id: 'desc' } },
        take: 10
      }),

      // Distribution par statut
      this.prisma.user.groupBy({
        by: ['status'],
        _count: { id: true }
      }),

      // Distribution par rôle
      this.prisma.user.groupBy({
        by: ['role_id'],
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } }
      })
    ]);

    return {
      overview: {
        total_users: totalUsers,
        active_users: activeUsers,
        banned_users: bannedUsers,
        inactive_users: inactiveUsers,
        new_users_last_30_days: usersLast30Days,
        activity_rate: totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0
      },
      countries: topCountries.map(country => ({
        country_id: country.country_id,
        count: country._count.id
      })),
      status_distribution: statusDistribution.map(stat => ({
        status: stat.status,
        count: stat._count.id,
        percentage: totalUsers > 0 ? Math.round((stat._count.id / totalUsers) * 100) : 0
      })),
      role_distribution: roleDistribution.map(role => ({
        role_id: role.role_id,
        count: role._count.id
      }))
    };
  }

  /**
   * 🎯 RECHERCHE AVANCÉE D'UTILISATEURS
   */
  async searchUsers(searchTerm: string, limit: number = 10) {
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { firstname: { contains: searchTerm, mode: 'insensitive' } },
          { lastname: { contains: searchTerm, mode: 'insensitive' } },
          { email: { contains: searchTerm, mode: 'insensitive' } },
          { phone: { contains: searchTerm } },
          {
            AND: [
              { firstname: { contains: searchTerm.split(' ')[0], mode: 'insensitive' } },
              { lastname: { contains: searchTerm.split(' ')[1] || '', mode: 'insensitive' } }
            ]
          }
        ],
        status: { not: 'banned' } // Exclure les utilisateurs bannis
      },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        phone: true,
        status: true,
        available_points: true,
        level: true,
        country: {
          select: {
            name: true,
            code: true
          }
        }
      },
      take: limit,
      orderBy: [
        { status: 'asc' }, // Actifs en premier
        { available_points: 'desc' } // Puis par points
      ]
    });

    return users.map(user => ({
      ...user,
      full_name: `${user.firstname} ${user.lastname}`,
      phone: user.phone || undefined // Correction: null -> undefined
    }));
  }

  /**
   * 🔍 RÉCUPÉRER LES SESSIONS ACTIVES D'UN UTILISATEUR
   */
  async getUserSessions(userId: number) {
    const sessions = await this.prisma.userSession.findMany({
      where: {
        user_id: userId,
        is_active: true
      },
      select: {
        id: true,
        device_type: true,
        ip_address: true,
        browser: true,
        os: true,
        country: true,
        city: true,
        login_at: true,
        last_activity: true,
        user_agent: true
      },
      orderBy: { last_activity: 'desc' }
    });

    return {
      user_id: userId,
      active_sessions: sessions.length,
      sessions: sessions.map(session => ({
        ...session,
        duration: Math.floor((new Date().getTime() - new Date(session.login_at).getTime()) / (1000 * 60)), // en minutes
        last_seen: Math.floor((new Date().getTime() - new Date(session.last_activity).getTime()) / (1000 * 60)) // en minutes
      }))
    };
  }

  /**
   * 🚫 DÉCONNECTER TOUTES LES SESSIONS D'UN UTILISATEUR
   */
  async logoutUserAllSessions(userId: number, adminId: number) {
    // Vérifier que l'utilisateur existe
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, firstname: true, lastname: true, email: true }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Déconnecter toutes les sessions
    const result = await this.prisma.userSession.updateMany({
      where: {
        user_id: userId,
        is_active: true
      },
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });

    // Log de l'événement
    await this.securityService.logEvent({
      event_type: 'admin_force_logout_all',
      user_id: userId,
      severity: 'medium',
      description: 'Toutes les sessions utilisateur déconnectées par admin',
      ip_address: '127.0.0.1',
      metadata: {
        admin_id: adminId,
        sessions_terminated: result.count,
        target_user: `${user.firstname} ${user.lastname} (${user.email})`
      }
    });

    return {
      message: `Toutes les sessions de l'utilisateur ont été déconnectées`,
      user_id: userId,
      sessions_terminated: result.count
    };
  }



  // ========================================================================
// 📸 MÉTHODES AVATAR - À AJOUTER À LA FIN DE users.service.ts
// ========================================================================

  /**
   * 📸 UPLOAD AVATAR UTILISATEUR
   */
  async uploadAvatar(userId: number, file: Express.Multer.File) {
    // 1. Vérifier que l'utilisateur existe
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, avatar_public_id: true, firstname: true, lastname: true },
    });

    if (!user) {
      throw new NotFoundException(`Utilisateur #${userId} non trouvé`);
    }

    // 2. Supprimer l'ancien avatar si existant
    if (user.avatar_public_id) {
      await this.cloudinaryService.deleteAvatar(user.avatar_public_id);
    }

    // 3. Upload le nouvel avatar
    const uploadResult = await this.cloudinaryService.uploadAvatar(file, userId);

    // 4. Mettre à jour en base de données
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        avatar_url: uploadResult.url,
        avatar_public_id: uploadResult.publicId,
        avatar_metadata: uploadResult.metadata,
      },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        avatar_url: true,
        avatar_metadata: true,
      },
    });

    // 5. Log de l'événement
    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'avatar_uploaded',
      severity: 'low',
      description: 'Avatar utilisateur mis à jour',
      ip_address: '127.0.0.1',
      metadata: {
        public_id: uploadResult.publicId,
        size: uploadResult.metadata.size,
      },
    });

    return {
      message: 'Avatar mis à jour avec succès',
      user: updatedUser,
      avatarUrls: this.cloudinaryService.getAvatarUrls(uploadResult.publicId),
    };
  }

  /**
   * 🗑️ SUPPRIMER AVATAR UTILISATEUR
   */
  /**
   * 🗑️ SUPPRIMER AVATAR UTILISATEUR
   */
  async deleteAvatar(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, avatar_public_id: true, email: true },
    });

    if (!user) {
      throw new NotFoundException(`Utilisateur #${userId} non trouvé`);
    }

    if (!user.avatar_public_id) {
      throw new BadRequestException('Aucun avatar à supprimer');
    }

    // Supprimer de Cloudinary
    await this.cloudinaryService.deleteAvatar(user.avatar_public_id);
    console.log('✅ Avatar supprimé de Cloudinary:', user.avatar_public_id);

    // Mettre à jour la DB - ✅ CORRECTION ICI
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        avatar_url: null,
        avatar_public_id: null,
        avatar_metadata: Prisma.JsonNull,  // ✅ CHANGÉ : null → Prisma.JsonNull
      },
    });

    // Log de l'événement
    await this.securityService.logEvent({
      user_id: userId,
      event_type: 'avatar_deleted',
      severity: 'low',
      description: 'Avatar utilisateur supprimé',
      ip_address: '127.0.0.1',
      metadata: {
        deleted_public_id: user.avatar_public_id,
      },
    });

    return {
      message: 'Avatar supprimé avec succès',
    };
  }

  /**
   * 🖼️ OBTENIR LES URLs DE L'AVATAR EN DIFFÉRENTES TAILLES
   */
  async getAvatarUrls(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatar_public_id: true },
    });

    if (!user?.avatar_public_id) {
      return null;
    }

    return this.cloudinaryService.getAvatarUrls(user.avatar_public_id);
  }







  // Dans users.service.ts (backend) - Ajouter ces méthodes

  /**
   * 📤 EXPORTER LES UTILISATEURS (CSV/Excel)
   */
  async exportUsers(
    filters: { status?: string; search?: string; role?: string; region?: string },
    format: 'csv' | 'xlsx' = 'xlsx'
  ): Promise<Buffer> {
    // Construire les filtres Prisma
    const where: any = {};

    if (filters.search) {
      where.OR = [
        { firstname: { contains: filters.search, mode: 'insensitive' } },
        { lastname: { contains: filters.search, mode: 'insensitive' } },
        { email: { contains: filters.search, mode: 'insensitive' } },
        { phone: { contains: filters.search } },
      ];
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.role) {
      where.role = { key: filters.role };
    }

    if (filters.region) {
      where.country = { name: { contains: filters.region, mode: 'insensitive' } };
    }

    console.log('📊 Export query where:', where);

    // Récupérer les utilisateurs
    const users = await this.prisma.user.findMany({
      where,
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        phone: true,
        gender: true,
        birth_date: true,
        status: true,
        level: true,
        xp: true,
        total_points: true,
        available_points: true,
        created_at: true,
        last_login_at: true,
        verification_level: true,
        country: {
          select: { name: true, code: true }
        },
        role: {
          select: { name: true, key: true }
        },
        _count: {
          select: { user_surveys: true }
        }
      }
    });

    console.log(`📊 Found ${users.length} users to export`);

    // Générer le fichier
    if (format === 'xlsx') {
      return this.generateUsersExcel(users);
    } else {
      return this.generateUsersCsv(users);
    }
  }

  /**
   * 📊 Générer Excel
   */
  private async generateUsersExcel(users: any[]): Promise<Buffer> {
    const ExcelJS = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Afrik Survey';
    workbook.created = new Date();

    // Feuille principale
    const worksheet = workbook.addWorksheet('Utilisateurs', {
      properties: { tabColor: { argb: 'F97316' } }
    });

    // Colonnes
    worksheet.columns = [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Prénom', key: 'firstname', width: 15 },
      { header: 'Nom', key: 'lastname', width: 15 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Téléphone', key: 'phone', width: 15 },
      { header: 'Genre', key: 'gender', width: 10 },
      { header: 'Statut', key: 'status', width: 12 },
      { header: 'Pays', key: 'country', width: 15 },
      { header: 'Rôle', key: 'role', width: 15 },
      { header: 'Niveau', key: 'level', width: 8 },
      { header: 'XP', key: 'xp', width: 10 },
      { header: 'Points Total', key: 'total_points', width: 12 },
      { header: 'Points Dispo', key: 'available_points', width: 12 },
      { header: 'Sondages', key: 'surveys_count', width: 10 },
      { header: 'Inscription', key: 'created_at', width: 18 },
      { header: 'Dernière connexion', key: 'last_login', width: 18 }
    ];

    // Styliser l'en-tête
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'F97316' }
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.height = 25;

    // Ajouter les données
    users.forEach((user, index) => {
      const row = worksheet.addRow({
        id: user.id,
        firstname: user.firstname || '',
        lastname: user.lastname || '',
        email: user.email || '',
        phone: user.phone || '',
        gender: this.formatGender(user.gender),
        status: this.formatStatus(user.status),
        country: user.country?.name || '',
        role: user.role?.name || 'Panéliste',
        level: user.level || 1,
        xp: user.xp || 0,
        total_points: user.total_points || 0,
        available_points: user.available_points || 0,
        surveys_count: user._count?.user_surveys || 0,
        created_at: user.created_at,
        last_login: user.last_login_at
      });

      // Alterner les couleurs
      if (index % 2 === 1) {
        row.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF7ED' }
        };
      }

      // Colorer selon le statut
      const statusCell = row.getCell('status');
      switch (user.status) {
        case 'active':
          statusCell.font = { color: { argb: '10B981' }, bold: true };
          break;
        case 'inactive':
          statusCell.font = { color: { argb: '6B7280' } };
          break;
        case 'suspended':
          statusCell.font = { color: { argb: 'F59E0B' }, bold: true };
          break;
        case 'banned':
          statusCell.font = { color: { argb: 'EF4444' }, bold: true };
          break;
      }
    });

    // Formater les dates
    worksheet.getColumn('created_at').numFmt = 'DD/MM/YYYY HH:mm';
    worksheet.getColumn('last_login').numFmt = 'DD/MM/YYYY HH:mm';

    // Figer la première ligne
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];

    // Filtres automatiques
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: worksheet.columns.length }
    };

    // ═══════════════════════════════════════════════════════════
    // FEUILLE RÉSUMÉ
    // ═══════════════════════════════════════════════════════════
    const summarySheet = workbook.addWorksheet('Résumé', {
      properties: { tabColor: { argb: '10B981' } }
    });

    summarySheet.mergeCells('A1:C1');
    const titleCell = summarySheet.getCell('A1');
    titleCell.value = '📊 Résumé Export Utilisateurs';
    titleCell.font = { size: 16, bold: true, color: { argb: 'F97316' } };
    titleCell.alignment = { horizontal: 'center' };

    summarySheet.getCell('A3').value = 'Date d\'export:';
    summarySheet.getCell('B3').value = new Date();
    summarySheet.getCell('B3').numFmt = 'DD/MM/YYYY HH:mm';

    const activeCount = users.filter(u => u.status === 'active').length;
    const inactiveCount = users.filter(u => u.status === 'inactive').length;
    const suspendedCount = users.filter(u => u.status === 'suspended').length;
    const bannedCount = users.filter(u => u.status === 'banned').length;
    const totalPoints = users.reduce((sum, u) => sum + (u.total_points || 0), 0);

    const stats = [
      ['Total exportés', users.length],
      ['Actifs', activeCount],
      ['Inactifs', inactiveCount],
      ['Suspendus', suspendedCount],
      ['Bannis', bannedCount],
      ['', ''],
      ['Total Points', totalPoints],
      ['Moyenne points/user', users.length > 0 ? Math.round(totalPoints / users.length) : 0]
    ];

    let currentRow = 5;
    stats.forEach(([label, value]) => {
      if (label) {
        summarySheet.getCell(`A${currentRow}`).value = label;
        summarySheet.getCell(`A${currentRow}`).font = { bold: true };
        summarySheet.getCell(`B${currentRow}`).value = value;
      }
      currentRow++;
    });

    summarySheet.getColumn('A').width = 25;
    summarySheet.getColumn('B').width = 15;

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as Buffer;
  }

  /**
   * 📄 Générer CSV
   */
  private generateUsersCsv(users: any[]): Buffer {
    const headers = [
      'ID', 'Prénom', 'Nom', 'Email', 'Téléphone', 'Genre',
      'Statut', 'Pays', 'Rôle', 'Niveau', 'XP', 'Points Total',
      'Points Dispo', 'Sondages', 'Inscription', 'Dernière connexion'
    ];

    const rows = users.map(user => [
      user.id,
      user.firstname || '',
      user.lastname || '',
      user.email || '',
      user.phone || '',
      this.formatGender(user.gender),
      this.formatStatus(user.status),
      user.country?.name || '',
      user.role?.name || 'Panéliste',
      user.level || 1,
      user.xp || 0,
      user.total_points || 0,
      user.available_points || 0,
      user._count?.user_surveys || 0,
      user.created_at ? new Date(user.created_at).toLocaleDateString('fr-FR') : '',
      user.last_login_at ? new Date(user.last_login_at).toLocaleDateString('fr-FR') : ''
    ]);

    const csvContent = [
      headers.join(';'),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
    ].join('\n');

    // BOM UTF-8 pour Excel
    return Buffer.from('\uFEFF' + csvContent, 'utf-8');
  }

// Helpers
  private formatGender(gender: string | null): string {
    if (!gender) return '';
    const map: Record<string, string> = {
      'M': 'Homme', 'F': 'Femme', 'male': 'Homme', 'female': 'Femme', 'other': 'Autre'
    };
    return map[gender] || gender;
  }

  private formatStatus(status: string): string {
    const map: Record<string, string> = {
      'active': 'Actif', 'inactive': 'Inactif', 'suspended': 'Suspendu', 'banned': 'Banni'
    };
    return map[status] || status;
  }



  /**
   * 🔐 RÉINITIALISER MOT DE PASSE (Admin)
   * Permet à un admin de réinitialiser le mot de passe sans connaître l'ancien
   */
  async adminResetPassword(userId: number, newPassword: string, adminId: number) {
    // Vérifier que l'utilisateur existe
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, firstname: true, lastname: true }
    });

    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Valider le nouveau mot de passe
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException('Le mot de passe doit contenir au moins 8 caractères');
    }

    // Hasher le nouveau mot de passe
    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    // Mettre à jour le mot de passe
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password_hash: hashedPassword,
        last_password_change: new Date(),
        failed_login_attempts: 0,
        account_locked_until: null
      }
    });

    // Invalider toutes les sessions de l'utilisateur
    const sessionsResult = await this.prisma.userSession.updateMany({
      where: { user_id: userId, is_active: true },
      data: {
        is_active: false,
        logout_at: new Date()
      }
    });

    // Log de sécurité
    await this.securityService.logEvent({
      user_id: adminId,
      event_type: 'admin_password_reset',
      severity: 'high',
      description: `Mot de passe réinitialisé pour l'utilisateur #${userId} par admin #${adminId}`,
      ip_address: '127.0.0.1',
      metadata: {
        target_user_id: userId,
        target_user_email: user.email,
        admin_id: adminId,
        sessions_invalidated: sessionsResult.count
      }
    });

    return {
      success: true,
      message: 'Mot de passe réinitialisé avec succès',
      sessions_invalidated: sessionsResult.count
    };
  }





  /**
   * 👤 CRÉER UN UTILISATEUR (Admin)
   */
  async createUser(createDto: CreateUserDto, adminId: number) {
    // Vérifier unicité email
    const existingEmail = await this.prisma.user.findFirst({
      where: { email: createDto.email }
    });

    if (existingEmail) {
      throw new ConflictException('Cette adresse email est déjà utilisée');
    }

    // Vérifier unicité téléphone si fourni
    if (createDto.phone) {
      const normalizedPhone = this.normalizePhone(createDto.phone);
      const existingPhone = await this.prisma.user.findFirst({
        where: { phone: normalizedPhone }
      });

      if (existingPhone) {
        throw new ConflictException('Ce numéro de téléphone est déjà utilisé');
      }
    }

    // Vérifier que le rôle existe
    const role = await this.prisma.role.findUnique({
      where: { id: createDto.roleId }
    });

    if (!role) {
      throw new BadRequestException('Rôle invalide');
    }

    // Hasher le mot de passe
    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(createDto.password, saltRounds);

    // Générer un code de parrainage unique
    const referralCode = await this.generateUniqueReferralCode();

    // Créer l'utilisateur
    const user = await this.prisma.user.create({
      data: {
        firstname: createDto.firstname,
        lastname: createDto.lastname,
        email: createDto.email,
        phone: createDto.phone ? this.normalizePhone(createDto.phone) : null,
        password_hash: hashedPassword,
        gender: createDto.gender || null,
        birth_date: createDto.birthDate ? new Date(createDto.birthDate) : null,
        country_id: createDto.countryId || null,
        region_id: createDto.regionId || null,
        city_id: createDto.cityId || null,
        role_id: createDto.roleId,
        status: createDto.status || 'active',
        referral_code: referralCode,
        email_verified: false,
        phone_verified: false,
        xp: 0,
        level: 1,
        next_level_xp: 100,
        total_points: 0,
        available_points: 0,
        language: 'fr',
        timezone: 'Africa/Dakar',
        verification_level: 'basic',
        fraud_score: 0
      },
      include: {
        country: { select: { id: true, name: true, code: true } },
        region: { select: { id: true, name: true, code: true } },
        city_ref: { select: { id: true, name: true } },
        role: { select: { id: true, name: true, key: true } }
      }
    });

    // Log de sécurité
    await this.securityService.logEvent({
      user_id: adminId,
      event_type: 'user_created_by_admin',
      severity: 'medium',
      description: `Utilisateur #${user.id} créé par admin #${adminId}`,
      ip_address: '127.0.0.1',
      metadata: {
        new_user_id: user.id,
        new_user_email: user.email,
        admin_id: adminId,
        role_assigned: role.key
      }
    });

    return user;
  }

// Méthodes utilitaires
  private normalizePhone(phone: string): string {
    let normalized = phone.replace(/[\s\-\(\)]/g, '');

    if (normalized.startsWith('7') && normalized.length === 9) {
      normalized = '+221' + normalized;
    } else if (normalized.startsWith('221') && normalized.length === 12) {
      normalized = '+' + normalized;
    } else if (normalized.startsWith('0')) {
      normalized = '+221' + normalized.substring(1);
    } else if (!normalized.startsWith('+')) {
      normalized = '+' + normalized;
    }

    return normalized;
  }

  private async generateUniqueReferralCode(): Promise<string> {
    let referralCode: string;
    let isUnique = false;

    do {
      referralCode = Math.random().toString(36).substr(2, 8).toUpperCase();
      const existingUser = await this.prisma.user.findFirst({
        where: { referral_code: referralCode }
      });
      isUnique = !existingUser;
    } while (!isUnique);

    return referralCode;
  }




}
