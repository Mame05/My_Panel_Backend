// src/tenant/tenant-admin.service.ts
// ================================================================
// TENANT ADMIN SERVICE - Gestion complète des tenants (Admin)
// COHÉRENT avec les seeds existants (tenant-seed.ts, seed-tenant-larcher.ts, update-home-configs.ts)
// ================================================================

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

// DTOs
import {
  CreateTenantDto,
  UpdateTenantDto,
  TenantThemeInputDto,
  TenantSettingsInputDto,
  TenantModuleInputDto,
  TenantMenuItemInputDto,
} from './dto/create-tenant.dto';
import { TenantHomeConfigInputDto } from './dto/tenant-home-config.dto';
import { TenantNavigationConfigInputDto } from './dto/tenant-navigation-config.dto';
import { TenantContentInputDto } from './dto/tenant-content.dto';

// ================================================================
// CONSTANTES PAR DÉFAUT (Cohérentes avec les seeds existants)
// ================================================================

/**
 * Types de modules valides (SINGULIER - convention des seeds)
 */
export const VALID_MODULE_TYPES = [
  'survey',    // Sondages
  'quiz',      // Quiz
  'vote',      // Votes
  'debate',    // Débats
  'activity',  // Activités génériques
  'news',      // Actualités
  'analysis',  // Analyses
  'badges',    // Badges/Gamification
  'payments',  // Paiements
] as const;

export type ModuleType = typeof VALID_MODULE_TYPES[number];

/**
 * Thème par défaut (Orange Afrik - exactement comme material-theme.scss et tenant-seed.ts)
 */
const DEFAULT_THEME = {
  primary_color: '#f97316',      // --primary-500 (EXACTEMENT comme seeds)
  secondary_color: '#ea580c',    // --primary-600
  accent_color: '#10b981',       // --success (vert)
  background_color: '#f9fafb',   // --bg-gray-50
  text_color: '#1f2937',         // --text-primary
  error_color: '#ef4444',        // --error
  success_color: '#10b981',      // --success
  warning_color: '#f59e0b',      // --warning
  icon_pack: 'material',
  border_radius: 'lg',           // --radius-lg: 0.75rem
  font_family: 'Inter',
  dark_mode_enabled: false,
  metadata: JSON.stringify({
    // Palette primary complète (identique à tenant-seed.ts)
    primary: {
      50: '#fff8f1',
      100: '#ffecd4',
      200: '#ffd4a8',
      300: '#ffb571',
      400: '#ff8838',
      500: '#f97316',
      600: '#ea580c',
      700: '#c2410c',
      800: '#9a3412',
      900: '#7c2d12',
    },
    // Couleurs système
    system: {
      success: '#10b981',
      warning: '#f59e0b',
      error: '#ef4444',
      info: '#3b82f6',
    },
    // Textes
    text: {
      primary: '#1f2937',
      secondary: '#6b7280',
      light: '#9ca3af',
      white: '#ffffff',
    },
    // Backgrounds
    bg: {
      white: '#ffffff',
      gray50: '#f9fafb',
      gray100: '#f3f4f6',
      gray200: '#e5e7eb',
    },
    // Bordures
    border: {
      light: '#e5e7eb',
      medium: '#d1d5db',
      dark: '#9ca3af',
    },
    // Radius
    radius: {
      sm: '0.375rem',
      md: '0.5rem',
      lg: '0.75rem',
      xl: '1rem',
      '2xl': '1.5rem',
    },
    // Shadows
    shadow: {
      sm: '0 1px 3px rgba(0, 0, 0, 0.1)',
      md: '0 4px 6px rgba(0, 0, 0, 0.1)',
      lg: '0 10px 15px rgba(0, 0, 0, 0.1)',
      xl: '0 20px 25px rgba(0, 0, 0, 0.1)',
    },
  }),
};

/**
 * Settings par défaut (identique à tenant-seed.ts)
 */
const DEFAULT_SETTINGS = {
  default_language: 'fr',
  supported_languages: ['fr'],
  supported_countries: [],
  reward_system: 'both',
  points_to_xp_ratio: 10,
  allow_point_transfer: false,
  allow_shared_surveys: true,
  can_create_surveys: false,  // false pour clients, true pour master
  default_survey_reward: 50,
  require_profile_complete: false,
  registration_mode: 'open',
  require_phone_verify: true,
  require_email_verify: false,
  min_age: 18,
  enable_comments: true,
  enable_likes: true,
  enable_shares: true,
  enable_leaderboard: true,
  enable_push: true,
  enable_email: true,
  enable_sms: false,
};

/**
 * Modules par défaut pour un nouveau tenant client
 * (SINGULIER - cohérent avec les seeds)
 */
const DEFAULT_MODULES = [
  { module_type: 'survey', is_enabled: true, default_points_reward: 50, default_xp_reward: 10 },
  { module_type: 'quiz', is_enabled: true, default_points_reward: 30, default_xp_reward: 5 },
  { module_type: 'vote', is_enabled: true, default_points_reward: 10, default_xp_reward: 2 },
  { module_type: 'debate', is_enabled: true, default_points_reward: 20, default_xp_reward: 5 },
  { module_type: 'activity', is_enabled: true, default_points_reward: 30, default_xp_reward: 5 },
  { module_type: 'news', is_enabled: true, default_points_reward: 0, default_xp_reward: 0 },
  { module_type: 'analysis', is_enabled: true, default_points_reward: 0, default_xp_reward: 0 },
  { module_type: 'badges', is_enabled: true, default_points_reward: 0, default_xp_reward: 0 },
  { module_type: 'payments', is_enabled: true, default_points_reward: 0, default_xp_reward: 0 },
];

/**
 * Navigation par défaut (sidebar pour desktop - identique à tenant-seed.ts)
 */
const DEFAULT_NAVIGATION = {
  navigation_type: 'sidebar',
  nav_style: 'elevated',
  nav_background_color: '#FFFFFF',
  nav_active_color: '#f97316',    // Orange (cohérent avec thème)
  nav_inactive_color: '#9E9E9E',
  icon_style: 'outlined',
  icon_size: 'medium',
  show_labels: true,
  show_labels_active_only: false,
  enable_animations: true,
  animation_type: 'scale',
  show_badges: true,
  badge_style: 'count',
  hide_on_scroll: false,
  haptic_feedback: true,
};

/**
 * Menu items par défaut (7 items - identique à tenant-seed.ts)
 */
const DEFAULT_MENU_ITEMS = [
  { key: 'dashboard', label_fr: 'Tableau de bord', icon_name: 'dashboard', route: '/dashboard', sort_order: 1 },
  { key: 'home', label_fr: 'Accueil', icon_name: 'home', route: '/home', sort_order: 2 },
  { key: 'surveys', label_fr: 'Sondages', icon_name: 'poll', route: '/surveys', sort_order: 3, depends_on_module: 'survey', show_badge: true, badge_source: 'pending_surveys' },
  { key: 'analysis', label_fr: 'Analyses', icon_name: 'article', route: '/analysis', sort_order: 4, depends_on_module: 'analysis' },
  { key: 'badges', label_fr: 'Mes Badges', icon_name: 'military_tech', route: '/rewards/badges', sort_order: 5, depends_on_module: 'badges' },
  { key: 'payments', label_fr: 'Paiements', icon_name: 'account_balance_wallet', route: '/payments', sort_order: 6, depends_on_module: 'payments' },
  { key: 'profile', label_fr: 'Mon Profil', icon_name: 'person', route: '/profile', sort_order: 7 },
];

/**
 * Home sections par défaut (10 sections - identique à update-home-configs.ts pour PANEL)
 */
const DEFAULT_HOME_SECTIONS = [
  { type: 'welcome', enabled: true, order: 1 },
  { type: 'quick_actions', enabled: true, order: 2, config: {
      style: 'cards',
      items: [
        { key: 'surveys', label: 'Sondages', icon: 'poll', route: '/surveys', color: '#3b82f6' },
        { key: 'activities', label: 'Activités', icon: 'sports_esports', route: '/activities', color: '#8b5cf6' },
        { key: 'payments', label: 'Gains', icon: 'account_balance_wallet', route: '/payments', color: '#10b981' },
        { key: 'badges', label: 'Badges', icon: 'military_tech', route: '/rewards/badges', color: '#f59e0b' },
      ],
    }},
  { type: 'stats', enabled: true, order: 3 },
  { type: 'featured_surveys', enabled: true, order: 4, config: { limit: 3, title: '🎯 Sondages en vedette', showViewAll: true } },
  { type: 'surveys_list', enabled: true, order: 5, config: { limit: 5, title: '📊 Sondages disponibles', showViewAll: true } },
  { type: 'activities', enabled: true, order: 6, config: { limit: 4, type: 'all', title: '🎮 Activités', showViewAll: true } },
  { type: 'analyses', enabled: true, order: 7, config: { limit: 2, trending: false, title: '📊 Analyses récentes', showViewAll: true } },
  { type: 'news', enabled: true, order: 8, config: { limit: 3, featured: true, title: '📰 Actualités', showViewAll: true } },
  { type: 'badges', enabled: true, order: 9, config: { limit: 6, title: '🏅 Mes Badges', showViewAll: true } },
  { type: 'leaderboard', enabled: true, order: 10, config: { limit: 10, title: '🏆 Classement' } },
];

/**
 * Quick actions par défaut (identique à update-home-configs.ts)
 */
const DEFAULT_QUICK_ACTIONS = [
  { key: 'surveys', label: 'Sondages', icon: 'poll', route: '/surveys', color: '#3b82f6' },
  { key: 'activities', label: 'Activités', icon: 'sports_esports', route: '/activities', color: '#8b5cf6' },
  { key: 'payments', label: 'Gains', icon: 'account_balance_wallet', route: '/payments', color: '#10b981' },
  { key: 'badges', label: 'Badges', icon: 'military_tech', route: '/rewards/badges', color: '#f59e0b' },
];

@Injectable()
export class TenantAdminService {
  constructor(private prisma: PrismaService) {}

  // ============================================================
  // CRUD TENANTS
  // ============================================================

  /**
   * Lister tous les tenants avec pagination et filtres
   */
  async findAll(params: {
    page: number;
    limit: number;
    status?: string;
    type?: string;
    search?: string;
  }) {
    const { page, limit, status, type, search } = params;
    const skip = (page - 1) * limit;

    const where: Prisma.TenantWhereInput = {
      ...(status && status !== 'all' && { status }),
      ...(type && type !== 'all' && { type }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
          { domain: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [tenants, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        skip,
        take: limit,
        include: {
          theme: {
            select: {
              primary_color: true,
              logo_url: true,
            },
          },
          _count: {
            select: {
              panelists: true,
              admins: true,
              modules: { where: { is_enabled: true } },
            },
          },
        },
        orderBy: [
          { is_master: 'desc' },
          { created_at: 'desc' },
        ],
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return {
      data: tenants.map(t => ({
        ...t,
        panelists_count: t._count.panelists,
        admins_count: t._count.admins,
        modules_count: t._count.modules,
      })),
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Récupérer un tenant avec toutes ses relations
   */
  async findByIdFull(id: number) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        theme: true,
        settings: true,
        modules: {
          orderBy: { module_type: 'asc' },
        },
        navigation_config: {
          include: {
            menu_items: {
              orderBy: { sort_order: 'asc' },
            },
          },
        },
        home_config: true,
        contents: {
          orderBy: { sort_order: 'asc' },
        },
        _count: {
          select: {
            panelists: true,
            admins: true,
            surveys: true,
            activities: true,
            news_articles: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant #${id} non trouvé`);
    }

    return tenant;
  }

  /**
   * Créer un nouveau tenant avec configuration complète
   */
  async create(dto: CreateTenantDto, createdBy: number) {
    // Vérifier que le code n'existe pas
    const existing = await this.prisma.tenant.findUnique({
      where: { code: dto.code.toLowerCase() },
    });

    if (existing) {
      throw new ConflictException(`Le code "${dto.code}" est déjà utilisé`);
    }

    // Créer le tenant avec toutes les configurations par défaut
    const tenant = await this.prisma.tenant.create({
      data: {
        code: dto.code.toLowerCase(),
        name: dto.name,
        domain: dto.domain,
        custom_domain: dto.custom_domain,
        max_panelists: dto.max_panelists ?? 10000,
        max_surveys: dto.max_surveys ?? 100,
        max_admins: dto.max_admins ?? 10,
        parent_id: dto.parent_id,
        type: 'client',
        is_master: false,
        status: 'active',

        // Créer le thème par défaut
        theme: {
          create: DEFAULT_THEME,
        },

        // Créer les settings par défaut
        settings: {
          create: DEFAULT_SETTINGS,
        },

        // Créer la navigation par défaut
        navigation_config: {
          create: DEFAULT_NAVIGATION,
        },

        // Créer la config home par défaut
        home_config: {
          create: {
            layout_type: 'sections',
            sections_config: JSON.stringify(DEFAULT_HOME_SECTIONS),
            welcome_section_enabled: true,
            welcome_show_avatar: true,
            welcome_show_level: true,
            welcome_show_points: true,
            quick_actions_enabled: true,
            quick_actions_style: 'cards',
            quick_actions_config: JSON.stringify(DEFAULT_QUICK_ACTIONS),
            carousel_enabled: false,
            section_spacing: 'normal',
            card_style: 'elevated',
            card_border_radius: 'lg',
          },
        },
      },
      include: {
        theme: true,
        settings: true,
        navigation_config: true,
        home_config: true,
      },
    });

    // Créer les modules par défaut
    await this.prisma.tenantModule.createMany({
      data: DEFAULT_MODULES.map(m => ({
        ...m,
        tenant_id: tenant.id,
      })),
    });

    // Créer les menu items par défaut
    const navConfig = await this.prisma.tenantNavigationConfig.findUnique({
      where: { tenant_id: tenant.id },
    });

    if (navConfig) {
      await this.prisma.tenantMenuItem.createMany({
        data: DEFAULT_MENU_ITEMS.map(item => ({
          tenant_id: tenant.id,
          nav_config_id: navConfig.id,
          key: item.key,
          label_fr: item.label_fr,
          label_en: item.label_fr,
          icon_name: item.icon_name,
          icon_library: 'material',
          route: item.route,
          position: 'main',
          sort_order: item.sort_order,
          is_visible: true,
          require_auth: true,
          depends_on_module: item.depends_on_module || null,
          min_level: 0,
          show_badge: item.show_badge || false,
          badge_source: item.badge_source || null,
          highlight: false,
        })),
      });
    }

    // Créer le message de bienvenue par défaut
    await this.prisma.tenantContent.create({
      data: {
        tenant_id: tenant.id,
        content_type: 'welcome_message',
        content_key: 'default',
        title_fr: `Bienvenue sur ${tenant.name} !`,
        title_en: `Welcome to ${tenant.name}!`,
        content_fr: 'Participez à nos sondages et gagnez des récompenses. Votre avis compte !',
        content_en: 'Take our surveys and earn rewards. Your opinion matters!',
        is_active: true,
        sort_order: 0,
      },
    });

    return this.findByIdFull(tenant.id);
  }

  /**
   * Mettre à jour un tenant
   */
  async update(id: number, dto: UpdateTenantDto) {
    await this.ensureTenantExists(id);

    const tenant = await this.prisma.tenant.update({
      where: { id },
      data: {
        name: dto.name,
        domain: dto.domain,
        custom_domain: dto.custom_domain,
        max_panelists: dto.max_panelists,
        max_surveys: dto.max_surveys,
        max_admins: dto.max_admins,
        status: dto.status,
      },
      include: {
        theme: true,
        settings: true,
      },
    });

    return tenant;
  }

  /**
   * Soft delete d'un tenant
   */
  async softDelete(id: number) {
    const tenant = await this.ensureTenantExists(id);

    if (tenant.is_master) {
      throw new BadRequestException('Impossible de supprimer le tenant master');
    }

    await this.prisma.tenant.update({
      where: { id },
      data: { status: 'deleted' },
    });
  }

  /**
   * Restaurer un tenant supprimé
   */
  async restore(id: number) {
    await this.ensureTenantExists(id);

    return this.prisma.tenant.update({
      where: { id },
      data: { status: 'active' },
    });
  }

  /**
   * Dupliquer un tenant
   */
  async duplicate(id: number, newCode: string, newName: string, createdBy: number) {
    const source = await this.findByIdFull(id);

    // Vérifier que le nouveau code n'existe pas
    const existing = await this.prisma.tenant.findUnique({
      where: { code: newCode.toLowerCase() },
    });

    if (existing) {
      throw new ConflictException(`Le code "${newCode}" est déjà utilisé`);
    }

    // Créer le nouveau tenant
    const newTenant = await this.prisma.tenant.create({
      data: {
        code: newCode.toLowerCase(),
        name: newName,
        type: 'client',
        is_master: false,
        status: 'active',
        max_panelists: source.max_panelists,
        max_surveys: source.max_surveys,
        max_admins: source.max_admins,
        parent_id: source.parent_id,
      },
    });

    // Dupliquer le thème
    if (source.theme) {
      await this.prisma.tenantTheme.create({
        data: {
          tenant_id: newTenant.id,
          primary_color: source.theme.primary_color,
          secondary_color: source.theme.secondary_color,
          accent_color: source.theme.accent_color,
          background_color: source.theme.background_color,
          text_color: source.theme.text_color,
          error_color: source.theme.error_color,
          success_color: source.theme.success_color,
          warning_color: source.theme.warning_color,
          logo_url: source.theme.logo_url,
          logo_public_id: source.theme.logo_public_id,
          favicon_url: source.theme.favicon_url,
          login_bg_url: source.theme.login_bg_url,
          icon_pack: source.theme.icon_pack,
          border_radius: source.theme.border_radius,
          font_family: source.theme.font_family,
          dark_mode_enabled: source.theme.dark_mode_enabled,
          dark_primary: source.theme.dark_primary,
          dark_background: source.theme.dark_background,
          metadata: source.theme.metadata ?? Prisma.JsonNull,
        },
      });
    }

    // Dupliquer les settings
    if (source.settings) {
      await this.prisma.tenantSettings.create({
        data: {
          tenant_id: newTenant.id,
          default_language: source.settings.default_language,
          supported_languages: source.settings.supported_languages,
          supported_countries: source.settings.supported_countries,
          reward_system: source.settings.reward_system,
          points_to_xp_ratio: source.settings.points_to_xp_ratio,
          allow_point_transfer: source.settings.allow_point_transfer,
          allow_shared_surveys: source.settings.allow_shared_surveys,
          can_create_surveys: source.settings.can_create_surveys,
          default_survey_reward: source.settings.default_survey_reward,
          require_profile_complete: source.settings.require_profile_complete,
          registration_mode: source.settings.registration_mode,
          require_phone_verify: source.settings.require_phone_verify,
          require_email_verify: source.settings.require_email_verify,
          min_age: source.settings.min_age,
          enable_comments: source.settings.enable_comments,
          enable_likes: source.settings.enable_likes,
          enable_shares: source.settings.enable_shares,
          enable_leaderboard: source.settings.enable_leaderboard,
          enable_push: source.settings.enable_push,
          enable_email: source.settings.enable_email,
          enable_sms: source.settings.enable_sms,
        },
      });
    }

    // Dupliquer les modules
    if (source.modules.length > 0) {
      await this.prisma.tenantModule.createMany({
        data: source.modules.map(m => ({
          tenant_id: newTenant.id,
          module_type: m.module_type,
          is_enabled: m.is_enabled,
          default_points_reward: m.default_points_reward,
          default_xp_reward: m.default_xp_reward,
          config: m.config ?? Prisma.JsonNull,
        })),
      });
    }

    // Dupliquer la navigation
    if (source.navigation_config) {
      const navConfig = await this.prisma.tenantNavigationConfig.create({
        data: {
          tenant_id: newTenant.id,
          navigation_type: source.navigation_config.navigation_type,
          nav_style: source.navigation_config.nav_style,
          nav_background_color: source.navigation_config.nav_background_color,
          nav_active_color: source.navigation_config.nav_active_color,
          nav_inactive_color: source.navigation_config.nav_inactive_color,
          icon_style: source.navigation_config.icon_style,
          icon_size: source.navigation_config.icon_size,
          show_labels: source.navigation_config.show_labels,
          show_labels_active_only: source.navigation_config.show_labels_active_only,
          enable_animations: source.navigation_config.enable_animations,
          animation_type: source.navigation_config.animation_type,
          show_badges: source.navigation_config.show_badges,
          badge_style: source.navigation_config.badge_style,
          hide_on_scroll: source.navigation_config.hide_on_scroll,
          haptic_feedback: source.navigation_config.haptic_feedback,
        },
      });

      // Dupliquer les menu items
      if (source.navigation_config.menu_items.length > 0) {
        await this.prisma.tenantMenuItem.createMany({
          data: source.navigation_config.menu_items.map(item => ({
            tenant_id: newTenant.id,
            nav_config_id: navConfig.id,
            key: item.key,
            label_fr: item.label_fr,
            label_en: item.label_en,
            icon_name: item.icon_name,
            icon_active: item.icon_active,
            icon_library: item.icon_library,
            custom_icon_url: item.custom_icon_url,
            route: item.route,
            position: item.position,
            sort_order: item.sort_order,
            is_visible: item.is_visible,
            require_auth: item.require_auth,
            depends_on_module: item.depends_on_module,
            min_level: item.min_level,
            show_badge: item.show_badge,
            badge_source: item.badge_source,
            custom_color: item.custom_color,
            highlight: item.highlight,
          })),
        });
      }
    }

    // Dupliquer le home config
    if (source.home_config) {
      await this.prisma.tenantHomeConfig.create({
        data: {
          tenant_id: newTenant.id,
          layout_type: source.home_config.layout_type,
          sections_config: source.home_config.sections_config ?? Prisma.JsonNull,
          welcome_section_enabled: source.home_config.welcome_section_enabled,
          welcome_show_avatar: source.home_config.welcome_show_avatar,
          welcome_show_level: source.home_config.welcome_show_level,
          welcome_show_points: source.home_config.welcome_show_points,
          quick_actions_enabled: source.home_config.quick_actions_enabled,
          quick_actions_style: source.home_config.quick_actions_style,
          quick_actions_config: source.home_config.quick_actions_config ?? Prisma.JsonNull,
          carousel_enabled: source.home_config.carousel_enabled,
          carousel_autoplay: source.home_config.carousel_autoplay,
          carousel_interval: source.home_config.carousel_interval,
          section_spacing: source.home_config.section_spacing,
          card_style: source.home_config.card_style,
          card_border_radius: source.home_config.card_border_radius,
        },
      });
    }

    // Dupliquer les contenus
    if (source.contents.length > 0) {
      await this.prisma.tenantContent.createMany({
        data: source.contents.map(c => ({
          tenant_id: newTenant.id,
          content_type: c.content_type,
          content_key: c.content_key,
          title_fr: c.title_fr,
          title_en: c.title_en,
          content_fr: c.content_fr,
          content_en: c.content_en,
          image_url: c.image_url,
          video_url: c.video_url,
          cta_text_fr: c.cta_text_fr,
          cta_text_en: c.cta_text_en,
          cta_link: c.cta_link,
          is_active: c.is_active,
          sort_order: c.sort_order,
        })),
      });
    }

    return this.findByIdFull(newTenant.id);
  }

  // ============================================================
  // GESTION DU THÈME
  // ============================================================

  async getTheme(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantTheme.findUnique({
      where: { tenant_id: tenantId },
    });
  }

  async updateTheme(tenantId: number, dto: TenantThemeInputDto) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantTheme.upsert({
      where: { tenant_id: tenantId },
      update: dto,
      create: {
        tenant_id: tenantId,
        ...DEFAULT_THEME,
        ...dto,
      },
    });
  }

  async resetTheme(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantTheme.upsert({
      where: { tenant_id: tenantId },
      update: {
        primary_color: DEFAULT_THEME.primary_color,
        secondary_color: DEFAULT_THEME.secondary_color,
        accent_color: DEFAULT_THEME.accent_color,
        background_color: DEFAULT_THEME.background_color,
        text_color: DEFAULT_THEME.text_color,
        error_color: DEFAULT_THEME.error_color,
        success_color: DEFAULT_THEME.success_color,
        warning_color: DEFAULT_THEME.warning_color,
        icon_pack: DEFAULT_THEME.icon_pack,
        border_radius: DEFAULT_THEME.border_radius,
        font_family: DEFAULT_THEME.font_family,
        dark_mode_enabled: DEFAULT_THEME.dark_mode_enabled,
        logo_url: null,
        logo_public_id: null,
        favicon_url: null,
        login_bg_url: null,
      },
      create: {
        tenant_id: tenantId,
        ...DEFAULT_THEME,
      },
    });
  }

  // ============================================================
  // GESTION DES SETTINGS
  // ============================================================

  async getSettings(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantSettings.findUnique({
      where: { tenant_id: tenantId },
    });
  }

  async updateSettings(tenantId: number, dto: TenantSettingsInputDto) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantSettings.upsert({
      where: { tenant_id: tenantId },
      update: dto,
      create: {
        tenant_id: tenantId,
        ...DEFAULT_SETTINGS,
        ...dto,
      },
    });
  }

  // ============================================================
  // GESTION DES MODULES
  // ============================================================

  async getModules(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantModule.findMany({
      where: { tenant_id: tenantId },
      orderBy: { module_type: 'asc' },
    });
  }

  /**
   * Valider un type de module
   */
  private validateModuleType(moduleType: string): void {
    if (!VALID_MODULE_TYPES.includes(moduleType as ModuleType)) {
      throw new BadRequestException(
        `Type de module invalide: "${moduleType}". Types valides: ${VALID_MODULE_TYPES.join(', ')}`
      );
    }
  }

  async updateModules(tenantId: number, modules: TenantModuleInputDto[]) {
    await this.ensureTenantExists(tenantId);

    // Valider tous les types de modules
    modules.forEach(m => this.validateModuleType(m.module_type));

    const results = await Promise.all(
      modules.map(m =>
        this.prisma.tenantModule.upsert({
          where: {
            tenant_id_module_type: {
              tenant_id: tenantId,
              module_type: m.module_type,
            },
          },
          update: {
            is_enabled: m.is_enabled,
            default_points_reward: m.default_points_reward,
            default_xp_reward: m.default_xp_reward,
          },
          create: {
            tenant_id: tenantId,
            module_type: m.module_type,
            is_enabled: m.is_enabled,
            default_points_reward: m.default_points_reward ?? 0,
            default_xp_reward: m.default_xp_reward ?? 0,
          },
        }),
      ),
    );

    return results;
  }

  async updateModule(tenantId: number, moduleType: string, dto: TenantModuleInputDto) {
    await this.ensureTenantExists(tenantId);
    this.validateModuleType(moduleType);

    return this.prisma.tenantModule.upsert({
      where: {
        tenant_id_module_type: {
          tenant_id: tenantId,
          module_type: moduleType,
        },
      },
      update: {
        is_enabled: dto.is_enabled,
        default_points_reward: dto.default_points_reward,
        default_xp_reward: dto.default_xp_reward,
      },
      create: {
        tenant_id: tenantId,
        module_type: moduleType,
        is_enabled: dto.is_enabled,
        default_points_reward: dto.default_points_reward ?? 0,
        default_xp_reward: dto.default_xp_reward ?? 0,
      },
    });
  }

  // ============================================================
  // GESTION DE LA NAVIGATION
  // ============================================================

  async getNavigation(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantNavigationConfig.findUnique({
      where: { tenant_id: tenantId },
      include: {
        menu_items: {
          orderBy: { sort_order: 'asc' },
        },
      },
    });
  }

  async updateNavigation(tenantId: number, dto: TenantNavigationConfigInputDto) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantNavigationConfig.upsert({
      where: { tenant_id: tenantId },
      update: dto,
      create: {
        tenant_id: tenantId,
        ...DEFAULT_NAVIGATION,
        ...dto,
      },
    });
  }

  // ============================================================
  // GESTION DES MENU ITEMS
  // ============================================================

  async getMenuItems(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantMenuItem.findMany({
      where: { tenant_id: tenantId },
      orderBy: { sort_order: 'asc' },
    });
  }

  async addMenuItem(tenantId: number, dto: TenantMenuItemInputDto) {
    const navConfig = await this.getOrCreateNavigationConfig(tenantId);

    const existing = await this.prisma.tenantMenuItem.findUnique({
      where: {
        tenant_id_key: {
          tenant_id: tenantId,
          key: dto.key,
        },
      },
    });

    if (existing) {
      throw new ConflictException(`L'item "${dto.key}" existe déjà`);
    }

    // Valider depends_on_module si fourni
    if (dto.depends_on_module) {
      this.validateModuleType(dto.depends_on_module);
    }

    return this.prisma.tenantMenuItem.create({
      data: {
        tenant_id: tenantId,
        nav_config_id: navConfig.id,
        key: dto.key,
        label_fr: dto.label_fr,
        label_en: dto.label_en ?? dto.label_fr,
        icon_name: dto.icon_name,
        icon_active: dto.icon_active,
        icon_library: dto.icon_library ?? 'material',
        route: dto.route,
        position: dto.position ?? 'main',
        sort_order: dto.sort_order ?? 0,
        is_visible: dto.is_visible ?? true,
        require_auth: dto.require_auth ?? true,
        depends_on_module: dto.depends_on_module,
        min_level: dto.min_level ?? 0,
        show_badge: dto.show_badge ?? false,
        badge_source: dto.badge_source,
      },
    });
  }

  async updateMenuItem(tenantId: number, itemId: number, dto: TenantMenuItemInputDto) {
    await this.ensureTenantExists(tenantId);

    const item = await this.prisma.tenantMenuItem.findFirst({
      where: { id: itemId, tenant_id: tenantId },
    });

    if (!item) {
      throw new NotFoundException(`Item #${itemId} non trouvé`);
    }

    // Valider depends_on_module si fourni
    if (dto.depends_on_module) {
      this.validateModuleType(dto.depends_on_module);
    }

    return this.prisma.tenantMenuItem.update({
      where: { id: itemId },
      data: {
        label_fr: dto.label_fr,
        label_en: dto.label_en,
        icon_name: dto.icon_name,
        icon_active: dto.icon_active,
        icon_library: dto.icon_library,
        route: dto.route,
        position: dto.position,
        sort_order: dto.sort_order,
        is_visible: dto.is_visible,
        require_auth: dto.require_auth,
        depends_on_module: dto.depends_on_module,
        min_level: dto.min_level,
        show_badge: dto.show_badge,
        badge_source: dto.badge_source,
      },
    });
  }

  async removeMenuItem(tenantId: number, itemId: number) {
    await this.ensureTenantExists(tenantId);

    const item = await this.prisma.tenantMenuItem.findFirst({
      where: { id: itemId, tenant_id: tenantId },
    });

    if (!item) {
      throw new NotFoundException(`Item #${itemId} non trouvé`);
    }

    await this.prisma.tenantMenuItem.delete({
      where: { id: itemId },
    });
  }

  async reorderMenuItems(tenantId: number, items: { id: number; sort_order: number }[]) {
    await this.ensureTenantExists(tenantId);

    await Promise.all(
      items.map(item =>
        this.prisma.tenantMenuItem.updateMany({
          where: { id: item.id, tenant_id: tenantId },
          data: { sort_order: item.sort_order },
        }),
      ),
    );
  }

  // ============================================================
  // GESTION DU HOME CONFIG
  // ============================================================

  async getHomeConfig(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantHomeConfig.findUnique({
      where: { tenant_id: tenantId },
    });
  }

  async updateHomeConfig(tenantId: number, dto: TenantHomeConfigInputDto) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantHomeConfig.upsert({
      where: { tenant_id: tenantId },
      update: {
        layout_type: dto.layout_type,
        sections_config: dto.sections_config ? JSON.stringify(dto.sections_config) : undefined,
        welcome_section_enabled: dto.welcome_section_enabled,
        welcome_show_avatar: dto.welcome_show_avatar,
        welcome_show_level: dto.welcome_show_level,
        welcome_show_points: dto.welcome_show_points,
        quick_actions_enabled: dto.quick_actions_enabled,
        quick_actions_style: dto.quick_actions_style,
        quick_actions_config: dto.quick_actions_config ? JSON.stringify(dto.quick_actions_config) : undefined,
        carousel_enabled: dto.carousel_enabled,
        carousel_autoplay: dto.carousel_autoplay,
        carousel_interval: dto.carousel_interval,
        section_spacing: dto.section_spacing,
        card_style: dto.card_style,
        card_border_radius: dto.card_border_radius,
      },
      create: {
        tenant_id: tenantId,
        layout_type: dto.layout_type ?? 'sections',
        sections_config: JSON.stringify(dto.sections_config ?? DEFAULT_HOME_SECTIONS),
        welcome_section_enabled: dto.welcome_section_enabled ?? true,
        welcome_show_avatar: dto.welcome_show_avatar ?? true,
        welcome_show_level: dto.welcome_show_level ?? true,
        welcome_show_points: dto.welcome_show_points ?? true,
        quick_actions_enabled: dto.quick_actions_enabled ?? true,
        quick_actions_style: dto.quick_actions_style ?? 'cards',
        quick_actions_config: JSON.stringify(dto.quick_actions_config ?? DEFAULT_QUICK_ACTIONS),
        carousel_enabled: dto.carousel_enabled ?? false,
        section_spacing: dto.section_spacing ?? 'normal',
        card_style: dto.card_style ?? 'elevated',
        card_border_radius: dto.card_border_radius ?? 'lg',
      },
    });
  }

  // ============================================================
  // GESTION DES CONTENUS
  // ============================================================

  async getContents(tenantId: number, contentType?: string) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantContent.findMany({
      where: {
        tenant_id: tenantId,
        ...(contentType && { content_type: contentType }),
      },
      orderBy: { sort_order: 'asc' },
    });
  }

  async addContent(tenantId: number, dto: TenantContentInputDto) {
    await this.ensureTenantExists(tenantId);

    return this.prisma.tenantContent.create({
      data: {
        tenant_id: tenantId,
        content_type: dto.content_type,
        content_key: dto.content_key,
        title_fr: dto.title_fr,
        title_en: dto.title_en,
        content_fr: dto.content_fr,
        content_en: dto.content_en,
        image_url: dto.image_url,
        video_url: dto.video_url,
        cta_text_fr: dto.cta_text_fr,
        cta_text_en: dto.cta_text_en,
        cta_link: dto.cta_link,
        is_active: dto.is_active ?? true,
        start_date: dto.start_date ? new Date(dto.start_date) : null,
        end_date: dto.end_date ? new Date(dto.end_date) : null,
        sort_order: dto.sort_order ?? 0,
      },
    });
  }

  async updateContent(tenantId: number, contentId: number, dto: TenantContentInputDto) {
    await this.ensureTenantExists(tenantId);

    const content = await this.prisma.tenantContent.findFirst({
      where: { id: contentId, tenant_id: tenantId },
    });

    if (!content) {
      throw new NotFoundException(`Contenu #${contentId} non trouvé`);
    }

    return this.prisma.tenantContent.update({
      where: { id: contentId },
      data: {
        title_fr: dto.title_fr,
        title_en: dto.title_en,
        content_fr: dto.content_fr,
        content_en: dto.content_en,
        image_url: dto.image_url,
        video_url: dto.video_url,
        cta_text_fr: dto.cta_text_fr,
        cta_text_en: dto.cta_text_en,
        cta_link: dto.cta_link,
        is_active: dto.is_active,
        start_date: dto.start_date ? new Date(dto.start_date) : undefined,
        end_date: dto.end_date ? new Date(dto.end_date) : undefined,
        sort_order: dto.sort_order,
      },
    });
  }

  async removeContent(tenantId: number, contentId: number) {
    await this.ensureTenantExists(tenantId);

    const content = await this.prisma.tenantContent.findFirst({
      where: { id: contentId, tenant_id: tenantId },
    });

    if (!content) {
      throw new NotFoundException(`Contenu #${contentId} non trouvé`);
    }

    await this.prisma.tenantContent.delete({
      where: { id: contentId },
    });
  }

  // ============================================================
  // STATISTIQUES
  // ============================================================

  async getGlobalStats() {
    const [
      totalTenants,
      activeTenants,
      totalPanelists,
      totalSurveys,
    ] = await Promise.all([
      this.prisma.tenant.count({ where: { status: { not: 'deleted' } } }),
      this.prisma.tenant.count({ where: { status: 'active' } }),
      this.prisma.tenantPanelist.count(),
      this.prisma.survey.count(),
    ]);

    const byStatus = await this.prisma.tenant.groupBy({
      by: ['status'],
      _count: true,
    });

    const byType = await this.prisma.tenant.groupBy({
      by: ['type'],
      _count: true,
    });

    const topTenants = await this.prisma.tenant.findMany({
      take: 5,
      where: { status: 'active' },
      include: {
        _count: {
          select: { panelists: true },
        },
      },
      orderBy: {
        panelists: { _count: 'desc' },
      },
    });

    return {
      total_tenants: totalTenants,
      active_tenants: activeTenants,
      total_panelists: totalPanelists,
      total_surveys: totalSurveys,
      by_status: byStatus.reduce((acc, item) => {
        acc[item.status] = item._count;
        return acc;
      }, {} as Record<string, number>),
      by_type: byType.reduce((acc, item) => {
        acc[item.type] = item._count;
        return acc;
      }, {} as Record<string, number>),
      top_tenants: topTenants.map(t => ({
        id: t.id,
        code: t.code,
        name: t.name,
        panelists_count: t._count.panelists,
      })),
    };
  }

  async getTenantStats(tenantId: number) {
    await this.ensureTenantExists(tenantId);

    const [
      panelistsCount,
      activePanelists,
      surveysCount,
      activitiesCount,
      newsCount,
      totalXp,
      totalPoints,
    ] = await Promise.all([
      this.prisma.tenantPanelist.count({ where: { tenant_id: tenantId } }),
      this.prisma.tenantPanelist.count({ where: { tenant_id: tenantId, status: 'active' } }),
      this.prisma.survey.count({ where: { tenant_id: tenantId } }),
      this.prisma.activity.count({ where: { tenant_id: tenantId } }),
      this.prisma.newsArticle.count({ where: { tenant_id: tenantId } }),
      this.prisma.tenantPanelist.aggregate({
        where: { tenant_id: tenantId },
        _sum: { xp: true },
      }),
      this.prisma.tenantPanelist.aggregate({
        where: { tenant_id: tenantId },
        _sum: { total_points: true },
      }),
    ]);

    const levelDistribution = await this.prisma.tenantPanelist.groupBy({
      by: ['level'],
      where: { tenant_id: tenantId },
      _count: true,
      orderBy: { level: 'asc' },
    });

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentSignups = await this.prisma.tenantPanelist.count({
      where: {
        tenant_id: tenantId,
        joined_at: { gte: thirtyDaysAgo },
      },
    });

    return {
      panelists: {
        total: panelistsCount,
        active: activePanelists,
        recent_signups: recentSignups,
      },
      content: {
        surveys: surveysCount,
        activities: activitiesCount,
        news: newsCount,
      },
      engagement: {
        total_xp: totalXp._sum.xp ?? 0,
        total_points: totalPoints._sum.total_points ?? 0,
        avg_xp: panelistsCount > 0 ? Math.round((totalXp._sum.xp ?? 0) / panelistsCount) : 0,
      },
      level_distribution: levelDistribution.map(l => ({
        level: l.level,
        count: l._count,
      })),
    };
  }

  async getPanelists(tenantId: number, params: { page: number; limit: number; status?: string }) {
    await this.ensureTenantExists(tenantId);

    const { page, limit, status } = params;
    const skip = (page - 1) * limit;

    const where: Prisma.TenantPanelistWhereInput = {
      tenant_id: tenantId,
      ...(status && { status }),
    };

    const [panelists, total] = await Promise.all([
      this.prisma.tenantPanelist.findMany({
        where,
        skip,
        take: limit,
        include: {
          user: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              email: true,
              phone: true,
              avatar_url: true,
              created_at: true,
            },
          },
        },
        orderBy: { joined_at: 'desc' },
      }),
      this.prisma.tenantPanelist.count({ where }),
    ]);

    return {
      data: panelists,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  // ============================================================
  // HELPERS
  // ============================================================

  private async ensureTenantExists(id: number) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant #${id} non trouvé`);
    }

    return tenant;
  }

  private async getOrCreateNavigationConfig(tenantId: number) {
    let navConfig = await this.prisma.tenantNavigationConfig.findUnique({
      where: { tenant_id: tenantId },
    });

    if (!navConfig) {
      navConfig = await this.prisma.tenantNavigationConfig.create({
        data: {
          tenant_id: tenantId,
          ...DEFAULT_NAVIGATION,
        },
      });
    }

    return navConfig;
  }
}
