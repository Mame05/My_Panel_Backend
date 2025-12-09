// src/tenant/tenant.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TenantService {
  constructor(private prisma: PrismaService) {}

  // ============================================================
  // RÉCUPÉRATION DES TENANTS
  // ============================================================

  /**
   * Trouver un tenant par son code
   */
  async findByCode(code: string) {
    return this.prisma.tenant.findUnique({
      where: { code },
      include: {
        theme: true,
        settings: true,
        modules: { where: { is_enabled: true } },
        navigation_config: {
          include: {
            menu_items: {
              where: { is_visible: true },
              orderBy: { sort_order: 'asc' },
            },
          },
        },
        home_config: true,
      },
    });
  }

  /**
   * Trouver un tenant par son domaine
   */
  async findByDomain(domain: string) {
    return this.prisma.tenant.findFirst({
      where: {
        OR: [{ domain }, { custom_domain: domain }],
        status: 'active',
      },
      include: {
        theme: true,
        settings: true,
        modules: { where: { is_enabled: true } },
      },
    });
  }

  /**
   * Récupérer le tenant Master
   */
  async getMasterTenant() {
    const master = await this.prisma.tenant.findFirst({
      where: { is_master: true },
      include: {
        theme: true,
        settings: true,
        modules: { where: { is_enabled: true } },
        navigation_config: {
          include: {
            menu_items: {
              where: { is_visible: true },
              orderBy: { sort_order: 'asc' },
            },
          },
        },
        home_config: true,
      },
    });

    if (!master) {
      throw new NotFoundException('Tenant master non trouvé');
    }

    return master;
  }

  /**
   * Trouver un tenant par ID
   */
  async findById(id: number) {
    return this.prisma.tenant.findUnique({
      where: { id },
      include: {
        theme: true,
        settings: true,
        modules: { where: { is_enabled: true } },
        navigation_config: {
          include: {
            menu_items: {
              where: { is_visible: true },
              orderBy: { sort_order: 'asc' },
            },
          },
        },
        home_config: true,
        contents: {
          where: { is_active: true },
          orderBy: { sort_order: 'asc' },
        },
      },
    });
  }

  // ============================================================
  // CONFIGURATION COMPLÈTE (pour le frontend)
  // ============================================================

  /**
   * Récupérer la configuration complète formatée pour le frontend
   */
  async getFullConfig(tenantId: number) {
    const tenant = await this.findById(tenantId);

    if (!tenant) {
      throw new NotFoundException('Tenant non trouvé');
    }

    return this.formatConfigForFrontend(tenant);
  }

  /**
   * Formater la config pour le frontend
   */
  private formatConfigForFrontend(tenant: any) {
    // Parser les métadonnées du thème si c'est une string
    let themeMetadata = {};
    if (tenant.theme?.metadata) {
      themeMetadata =
        typeof tenant.theme.metadata === 'string'
          ? JSON.parse(tenant.theme.metadata)
          : tenant.theme.metadata;
    }

    return {
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      is_master: tenant.is_master,
      status: tenant.status,

      // Thème
      theme: tenant.theme
        ? {
          colors: {
            primary: tenant.theme.primary_color,
            secondary: tenant.theme.secondary_color,
            accent: tenant.theme.accent_color,
            background: tenant.theme.background_color,
            text: tenant.theme.text_color,
            error: tenant.theme.error_color,
            success: tenant.theme.success_color,
            warning: tenant.theme.warning_color,
          },
          logo: {
            url: tenant.theme.logo_url,
            publicId: tenant.theme.logo_public_id,
          },
          favicon: tenant.theme.favicon_url,
          loginBg: tenant.theme.login_bg_url,
          iconPack: tenant.theme.icon_pack,
          borderRadius: tenant.theme.border_radius,
          fontFamily: tenant.theme.font_family,
          darkMode: {
            enabled: tenant.theme.dark_mode_enabled,
            primary: tenant.theme.dark_primary,
            background: tenant.theme.dark_background,
          },
          // Métadonnées étendues (palette complète, shadows, etc.)
          ...themeMetadata,
        }
        : null,

      // Settings
      settings: tenant.settings
        ? {
          language: {
            default: tenant.settings.default_language,
            supported: tenant.settings.supported_languages,
          },
          countries: tenant.settings.supported_countries,
          rewards: {
            system: tenant.settings.reward_system,
            pointsToXpRatio: tenant.settings.points_to_xp_ratio,
            allowTransfer: tenant.settings.allow_point_transfer,
            defaultSurveyReward: tenant.settings.default_survey_reward,
          },
          surveys: {
            allowShared: tenant.settings.allow_shared_surveys,
            canCreate: tenant.settings.can_create_surveys,
            requireProfileComplete: tenant.settings.require_profile_complete,
          },
          registration: {
            mode: tenant.settings.registration_mode,
            requirePhoneVerify: tenant.settings.require_phone_verify,
            requireEmailVerify: tenant.settings.require_email_verify,
            minAge: tenant.settings.min_age,
          },
          social: {
            enableComments: tenant.settings.enable_comments,
            enableLikes: tenant.settings.enable_likes,
            enableShares: tenant.settings.enable_shares,
            enableLeaderboard: tenant.settings.enable_leaderboard,
          },
          notifications: {
            push: tenant.settings.enable_push,
            email: tenant.settings.enable_email,
            sms: tenant.settings.enable_sms,
          },
        }
        : null,

      // Modules activés
      modules: tenant.modules.map((m: any) => ({
        type: m.module_type,
        enabled: m.is_enabled,
        rewards: {
          points: m.default_points_reward,
          xp: m.default_xp_reward,
        },
        config: m.config,
      })),

      // Navigation
      navigation: tenant.navigation_config
        ? {
          type: tenant.navigation_config.navigation_type,
          style: tenant.navigation_config.nav_style,
          colors: {
            background: tenant.navigation_config.nav_background_color,
            active: tenant.navigation_config.nav_active_color,
            inactive: tenant.navigation_config.nav_inactive_color,
          },
          icons: {
            style: tenant.navigation_config.icon_style,
            size: tenant.navigation_config.icon_size,
          },
          labels: {
            show: tenant.navigation_config.show_labels,
            activeOnly: tenant.navigation_config.show_labels_active_only,
          },
          animations: {
            enabled: tenant.navigation_config.enable_animations,
            type: tenant.navigation_config.animation_type,
          },
          badges: {
            show: tenant.navigation_config.show_badges,
            style: tenant.navigation_config.badge_style,
          },
          behavior: {
            hideOnScroll: tenant.navigation_config.hide_on_scroll,
            hapticFeedback: tenant.navigation_config.haptic_feedback,
          },
          items: tenant.navigation_config.menu_items.map((item: any) => ({
            key: item.key,
            label: item.label_fr, // FR uniquement pour l'instant
            icon: {
              name: item.icon_name,
              active: item.icon_active,
              library: item.icon_library,
              custom: item.custom_icon_url,
            },
            route: item.route,
            position: item.position,
            sortOrder: item.sort_order,
            requireAuth: item.require_auth,
            dependsOnModule: item.depends_on_module,
            minLevel: item.min_level,
            badge: {
              show: item.show_badge,
              source: item.badge_source,
            },
            style: {
              color: item.custom_color,
              highlight: item.highlight,
            },
          })),
        }
        : null,

      // Page d'accueil
      home: tenant.home_config
        ? {
          layout: tenant.home_config.layout_type,
          sections: this.parseSectionsConfig(tenant.home_config.sections_config),
          welcome: {
            enabled: tenant.home_config.welcome_section_enabled,
            showAvatar: tenant.home_config.welcome_show_avatar,
            showLevel: tenant.home_config.welcome_show_level,
            showPoints: tenant.home_config.welcome_show_points,
          },
          quickActions: {
            enabled: tenant.home_config.quick_actions_enabled,
            style: tenant.home_config.quick_actions_style,
            items: this.parseSectionsConfig(tenant.home_config.quick_actions_config),
          },
          carousel: {
            enabled: tenant.home_config.carousel_enabled,
            autoplay: tenant.home_config.carousel_autoplay,
            interval: tenant.home_config.carousel_interval,
          },
          style: {
            sectionSpacing: tenant.home_config.section_spacing,
            cardStyle: tenant.home_config.card_style,
            cardBorderRadius: tenant.home_config.card_border_radius,
          },
        }
        : null,

      // Contenus (bannières, messages, etc.)
      contents: tenant.contents
        ? tenant.contents.map((c: any) => ({
          type: c.content_type,
          key: c.content_key,
          title: c.title_fr,
          content: c.content_fr,
          image: c.image_url,
          video: c.video_url,
          cta: {
            text: c.cta_text_fr,
            link: c.cta_link,
          },
          sortOrder: c.sort_order,
        }))
        : [],
    };
  }

  private parseSectionsConfig(config: any): any[] {
    if (!config) return [];
    if (typeof config === 'string') {
      try {
        return JSON.parse(config);
      } catch {
        return [];
      }
    }
    return Array.isArray(config) ? config : [];
  }

  // ============================================================
  // MODULES
  // ============================================================

  /**
   * Vérifier si un module est activé pour un tenant
   */
  async isModuleEnabled(tenantId: number, moduleType: string): Promise<boolean> {
    const module = await this.prisma.tenantModule.findUnique({
      where: {
        tenant_id_module_type: {
          tenant_id: tenantId,
          module_type: moduleType,
        },
      },
    });

    return module?.is_enabled ?? false;
  }

  /**
   * Récupérer la liste des modules activés
   */
  async getEnabledModules(tenantId: number): Promise<string[]> {
    const modules = await this.prisma.tenantModule.findMany({
      where: {
        tenant_id: tenantId,
        is_enabled: true,
      },
    });

    return modules.map((m) => m.module_type);
  }

  /**
   * Récupérer les récompenses par défaut d'un module
   */
  async getModuleRewards(tenantId: number, moduleType: string) {
    const module = await this.prisma.tenantModule.findUnique({
      where: {
        tenant_id_module_type: {
          tenant_id: tenantId,
          module_type: moduleType,
        },
      },
    });

    return {
      points: module?.default_points_reward ?? 0,
      xp: module?.default_xp_reward ?? 0,
    };
  }

  // ============================================================
  // PANÉLISTES
  // ============================================================

  /**
   * Ajouter un panéliste à un tenant
   */
  async addPanelist(tenantId: number, userId: number) {
    return this.prisma.tenantPanelist.upsert({
      where: {
        tenant_id_user_id: {
          tenant_id: tenantId,
          user_id: userId,
        },
      },
      update: {
        status: 'active',
        updated_at: new Date(),
      },
      create: {
        tenant_id: tenantId,
        user_id: userId,
        status: 'active',
      },
    });
  }

  /**
   * Récupérer le solde d'un panéliste pour un tenant
   */
  async getPanelistBalance(tenantId: number, userId: number) {
    const panelist = await this.prisma.tenantPanelist.findUnique({
      where: {
        tenant_id_user_id: {
          tenant_id: tenantId,
          user_id: userId,
        },
      },
    });

    if (!panelist) {
      return {
        total_points: 0,
        available_points: 0,
        xp: 0,
        level: 1,
        surveys_completed: 0,
        activities_completed: 0,
      };
    }

    return {
      total_points: panelist.total_points,
      available_points: panelist.available_points,
      xp: panelist.xp,
      level: panelist.level,
      surveys_completed: panelist.surveys_completed,
      activities_completed: panelist.activities_completed,
    };
  }

  /**
   * Mettre à jour les points/XP d'un panéliste
   */
  async updatePanelistRewards(
    tenantId: number,
    userId: number,
    points: number,
    xp: number,
    actionType: string,
    sourceType?: string,
    sourceId?: number,
  ) {
    // Upsert du panéliste
    const panelist = await this.prisma.tenantPanelist.upsert({
      where: {
        tenant_id_user_id: {
          tenant_id: tenantId,
          user_id: userId,
        },
      },
      update: {
        total_points: { increment: points },
        available_points: { increment: points },
        xp: { increment: xp },
        last_activity_at: new Date(),
      },
      create: {
        tenant_id: tenantId,
        user_id: userId,
        total_points: points,
        available_points: points,
        xp: xp,
        level: 1,
      },
    });

    // Calculer le nouveau niveau (floor(xp / 100) + 1)
    const newLevel = Math.floor(panelist.xp / 100) + 1;
    if (newLevel !== panelist.level) {
      await this.prisma.tenantPanelist.update({
        where: { id: panelist.id },
        data: { level: newLevel },
      });
    }

    // Enregistrer la transaction
    await this.prisma.tenantPointTransaction.create({
      data: {
        panelist_id: panelist.id,
        amount: points,
        type: points >= 0 ? 'credit' : 'debit',
        action_type: actionType,
        source_type: sourceType,
        source_id: sourceId,
        balance_after: panelist.available_points + points,
      },
    });

    return panelist;
  }

  /**
   * Incrémenter le compteur de sondages complétés
   */
  async incrementSurveysCompleted(tenantId: number, userId: number) {
    await this.prisma.tenantPanelist.upsert({
      where: {
        tenant_id_user_id: {
          tenant_id: tenantId,
          user_id: userId,
        },
      },
      update: {
        surveys_completed: { increment: 1 },
        last_activity_at: new Date(),
      },
      create: {
        tenant_id: tenantId,
        user_id: userId,
        surveys_completed: 1,
      },
    });
  }

  // ============================================================
  // CONTENUS
  // ============================================================

  /**
   * Récupérer un contenu spécifique
   */
  async getContent(tenantId: number, contentType: string, contentKey: string) {
    return this.prisma.tenantContent.findUnique({
      where: {
        tenant_id_content_type_content_key: {
          tenant_id: tenantId,
          content_type: contentType,
          content_key: contentKey,
        },
      },
    });
  }

  /**
   * Récupérer tous les contenus actifs d'un type
   */
  async getContentsByType(tenantId: number, contentType: string) {
    return this.prisma.tenantContent.findMany({
      where: {
        tenant_id: tenantId,
        content_type: contentType,
        is_active: true,
        OR: [
          { start_date: null },
          { start_date: { lte: new Date() } },
        ],
        AND: [
          {
            OR: [
              { end_date: null },
              { end_date: { gte: new Date() } },
            ],
          },
        ],
      },
      orderBy: { sort_order: 'asc' },
    });
  }

  // ============================================================
  // ADMIN
  // ============================================================

  /**
   * Lister tous les tenants (admin)
   */
  async findAll(params?: { skip?: number; take?: number; status?: string }) {
    const { skip = 0, take = 20, status } = params || {};

    const where: Prisma.TenantWhereInput = status ? { status } : {};

    const [tenants, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        skip,
        take,
        include: {
          theme: true,
          _count: {
            select: {
              panelists: true,
              admins: true,
            },
          },
        },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return {
      data: tenants,
      meta: {
        total,
        page: Math.floor(skip / take) + 1,
        per_page: take,
        total_pages: Math.ceil(total / take),
      },
    };
  }

  /**
   * Créer un nouveau tenant (admin)
   */
  async create(data: Prisma.TenantCreateInput) {
    return this.prisma.tenant.create({
      data,
      include: {
        theme: true,
        settings: true,
      },
    });
  }

  /**
   * Mettre à jour un tenant (admin)
   */
  async update(id: number, data: Prisma.TenantUpdateInput) {
    return this.prisma.tenant.update({
      where: { id },
      data,
      include: {
        theme: true,
        settings: true,
      },
    });
  }


  /**
   * Récupérer le classement des panélistes
   */
  async getLeaderboard(tenantId: number, limit: number = 10) {
    const panelists = await this.prisma.tenantPanelist.findMany({
      where: {
        tenant_id: tenantId,
        status: 'active',
      },
      orderBy: [
        { xp: 'desc' },
        { level: 'desc' },
      ],
      take: limit,
      include: {
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true,
          },
        },
      },
    });

    return panelists.map((p, index) => ({
      rank: index + 1,
      odlderId: p.user.id,
      odldern: p.user.firstname || 'Utilisateur',
      lastname: p.user.lastname || '',
      avatarUrl: p.user.avatar_url,
      xp: p.xp,
      level: p.level,
      surveysCompleted: p.surveys_completed,
      activitiesCompleted: p.activities_completed,
    }));
  }

  /**
   * Récupérer la position d'un utilisateur dans le classement
   */
  async getUserLeaderboardPosition(tenantId: number, userId: number) {
    // D'abord, récupérer le panéliste
    const panelist = await this.prisma.tenantPanelist.findUnique({
      where: {
        tenant_id_user_id: {
          tenant_id: tenantId,
          user_id: userId,
        },
      },
      include: {
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true,
          },
        },
      },
    });

    if (!panelist) {
      return null;
    }

    // Compter combien de panélistes ont plus de XP
    const rank = await this.prisma.tenantPanelist.count({
      where: {
        tenant_id: tenantId,
        status: 'active',
        xp: { gt: panelist.xp },
      },
    });

    return {
      rank: rank + 1,
      userId: panelist.user.id,
      firstname: panelist.user.firstname || 'Utilisateur',
      lastname: panelist.user.lastname || '',
      avatarUrl: panelist.user.avatar_url,
      xp: panelist.xp,
      level: panelist.level,
      surveysCompleted: panelist.surveys_completed,
      activitiesCompleted: panelist.activities_completed,
    };
  }


}
