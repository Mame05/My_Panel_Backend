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

    // ✅ VALIDATION SUPPLÉMENTAIRE CÔTÉ SERVICE
    if (updateDto.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updateDto.email)) {
      throw new BadRequestException('Format d\'email invalide');
    }

    // Vérifier que l'utilisateur existe
    const existingUser = await this.prisma.user.findUnique({
      where: { id: userId }
    });

    if (!existingUser) {
      throw new NotFoundException('Utilisateur non trouvé');
    }

    // Vérifier l'unicité de l'email si modifié
    if (updateDto.email && updateDto.email !== existingUser.email) {
      const emailExists = await this.prisma.user.findFirst({
        where: {
          email: updateDto.email,
          id: { not: userId }
        }
      });

      if (emailExists) {
        throw new ConflictException('Cette adresse email est déjà utilisée');
      }
    }

    // Vérifier l'unicité du téléphone si modifié
    if (updateDto.phone && updateDto.phone !== existingUser.phone) {
      const phoneExists = await this.prisma.user.findFirst({
        where: {
          phone: updateDto.phone,
          id: { not: userId }
        }
      });

      if (phoneExists) {
        throw new ConflictException('Ce numéro de téléphone est déjà utilisé');
      }
    }

    // Préparer les données de mise à jour
    const updateData: any = {};

    if (updateDto.firstname) updateData.firstname = updateDto.firstname;
    if (updateDto.lastname) updateData.lastname = updateDto.lastname;
    if (updateDto.email) updateData.email = updateDto.email;
    if (updateDto.phone) updateData.phone = updateDto.phone;
    if (updateDto.birthDate) updateData.birth_date = new Date(updateDto.birthDate);
    if (updateDto.gender) updateData.gender = updateDto.gender;
    if (updateDto.countryId) updateData.country_id = updateDto.countryId;

    // Mise à jour de l'utilisateur
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        phone: true,
        birth_date: true,
        gender: true,
        country: {
          select: {
            name: true,
            code: true
          }
        }
      }
    });

    // Log de l'audit
    await this.securityService.logEvent({
      user_id: adminId || userId,
      event_type: 'user_profile_updated',
      severity: 'low',
      description: 'Profil utilisateur modifié',
      ip_address: '127.0.0.1', // TODO: récupérer IP réelle
      metadata: {
        updated_fields: Object.keys(updateDto),
        target_user: userId,
        updated_by: adminId ? 'admin' : 'self'
      }
    });

    return {
      ...updatedUser,
      phone: updatedUser.phone || undefined // Correction: null -> undefined
    };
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



}
