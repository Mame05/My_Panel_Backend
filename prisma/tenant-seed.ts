// prisma/seeds/tenant-seed.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seedTenants() {
  console.log('🌱 Création du tenant PANEL Master...\n');

  try {
    // ========================================
    // 1. CRÉER LE TENANT PANEL MASTER
    // ========================================
    const panelMaster = await prisma.tenant.upsert({
      where: { code: 'panel' },
      update: {},
      create: {
        code: 'panel',
        name: 'PANEL',
        type: 'master',
        is_master: true,
        domain: 'panel.sn',
        max_panelists: 100000,
        max_surveys: 10000,
        max_admins: 100,
        status: 'active',
      },
    });
    console.log('✅ Tenant PANEL Master créé (ID:', panelMaster.id, ')');

    // ========================================
    // 2. CRÉER LE THÈME (couleurs du material-theme.scss)
    // ========================================
    await prisma.tenantTheme.upsert({
      where: { tenant_id: panelMaster.id },
      update: {},
      create: {
        tenant_id: panelMaster.id,
        // Couleurs principales (Orange Afrik - exactement comme material-theme.scss)
        primary_color: '#f97316',      // --primary-500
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
        // Métadonnées étendues pour toutes les variables CSS
        metadata: JSON.stringify({
          // Palette primary complète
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
      },
    });
    console.log('✅ Thème PANEL créé (avec palette complète)');

    // ========================================
    // 3. CRÉER LES SETTINGS (FR uniquement)
    // ========================================
    await prisma.tenantSettings.upsert({
      where: { tenant_id: panelMaster.id },
      update: {},
      create: {
        tenant_id: panelMaster.id,
        default_language: 'fr',
        supported_languages: ['fr'],  // FR uniquement pour le moment
        supported_countries: [],
        reward_system: 'both',
        points_to_xp_ratio: 10,
        allow_point_transfer: false,
        allow_shared_surveys: true,
        can_create_surveys: true,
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
      },
    });
    console.log('✅ Settings PANEL créés (FR uniquement)');

    // ========================================
    // 4. ACTIVER LES MODULES
    // ========================================
    const modules = [
      { type: 'survey', points: 50, xp: 10 },
      { type: 'analysis', points: 0, xp: 0 },
      { type: 'badges', points: 0, xp: 0 },
      { type: 'payments', points: 0, xp: 0 },
    ];

    for (const mod of modules) {
      await prisma.tenantModule.upsert({
        where: {
          tenant_id_module_type: {
            tenant_id: panelMaster.id,
            module_type: mod.type,
          },
        },
        update: {},
        create: {
          tenant_id: panelMaster.id,
          module_type: mod.type,
          is_enabled: true,
          default_points_reward: mod.points,
          default_xp_reward: mod.xp,
        },
      });
    }
    console.log('✅ Modules activés (survey, analysis, badges, payments)');

    // ========================================
    // 5. CRÉER LA CONFIGURATION NAVIGATION
    // ========================================
    const navConfig = await prisma.tenantNavigationConfig.upsert({
      where: { tenant_id: panelMaster.id },
      update: {},
      create: {
        tenant_id: panelMaster.id,
        navigation_type: 'sidebar',      // Sidebar pour desktop
        nav_style: 'elevated',
        nav_background_color: '#FFFFFF',
        nav_active_color: '#FF6B00',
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
      },
    });
    console.log('✅ Navigation config créée (sidebar)');

    // ========================================
    // 6. CRÉER LES ITEMS DU MENU
    // Exactement comme dans DesktopSidebarComponent
    // ========================================
    const menuItems = [
      {
        key: 'dashboard',
        label_fr: 'Tableau de bord',
        icon_name: 'dashboard',
        route: '/dashboard',
        sort_order: 1,
      },
      {
        key: 'home',
        label_fr: 'Accueil',
        icon_name: 'home',
        route: '/home',
        sort_order: 2,
      },
      {
        key: 'surveys',
        label_fr: 'Sondages',
        icon_name: 'poll',
        route: '/surveys',
        sort_order: 3,
        depends_on_module: 'survey',
        show_badge: true,
        badge_source: 'pending_surveys',
      },
      {
        key: 'analysis',
        label_fr: 'Analyses',
        icon_name: 'article',
        route: '/analysis',
        sort_order: 4,
        depends_on_module: 'analysis',
      },
      {
        key: 'badges',
        label_fr: 'Mes Badges',
        icon_name: 'military_tech',
        route: '/rewards/badges',
        sort_order: 5,
        depends_on_module: 'badges',
      },
      {
        key: 'payments',
        label_fr: 'Paiements',
        icon_name: 'account_balance_wallet',
        route: '/payments',
        sort_order: 6,
        depends_on_module: 'payments',
      },
      {
        key: 'profile',
        label_fr: 'Mon Profil',
        icon_name: 'person',
        route: '/profile',
        sort_order: 7,
      },
    ];

    for (const item of menuItems) {
      await prisma.tenantMenuItem.upsert({
        where: {
          tenant_id_key: {
            tenant_id: panelMaster.id,
            key: item.key,
          },
        },
        update: {},
        create: {
          tenant_id: panelMaster.id,
          nav_config_id: navConfig.id,
          key: item.key,
          label_fr: item.label_fr,
          label_en: item.label_fr,  // Même valeur car FR uniquement
          icon_name: item.icon_name,
          icon_library: 'material',
          route: item.route,
          position: 'main',
          sort_order: item.sort_order,
          is_visible: true,
          require_auth: true,
          depends_on_module: item.depends_on_module || null,
          show_badge: item.show_badge || false,
          badge_source: item.badge_source || null,
        },
      });
    }
    console.log('✅ Menu items créés (7 items - exactement comme le frontend actuel)');

    // ========================================
    // 7. CRÉER LA CONFIG PAGE D'ACCUEIL
    // ========================================
    await prisma.tenantHomeConfig.upsert({
      where: { tenant_id: panelMaster.id },
      update: {},
      create: {
        tenant_id: panelMaster.id,
        layout_type: 'sections',
        sections_config: JSON.stringify([
          { type: 'welcome', enabled: true, order: 1 },
          { type: 'stats', enabled: true, order: 2 },
          { type: 'surveys_list', enabled: true, order: 3, config: { max_items: 5 } },
          { type: 'leaderboard', enabled: true, order: 4, config: { max_items: 10 } },
        ]),
        welcome_section_enabled: true,
        welcome_show_avatar: true,
        welcome_show_level: true,
        welcome_show_points: true,
        quick_actions_enabled: true,
        quick_actions_style: 'cards',
        carousel_enabled: false,
        section_spacing: 'normal',
        card_style: 'elevated',
        card_border_radius: 'medium',
      },
    });
    console.log('✅ Home config créée');

    // ========================================
    // 8. CRÉER LE MESSAGE DE BIENVENUE
    // ========================================
    await prisma.tenantContent.upsert({
      where: {
        tenant_id_content_type_content_key: {
          tenant_id: panelMaster.id,
          content_type: 'welcome_message',
          content_key: 'default',
        },
      },
      update: {},
      create: {
        tenant_id: panelMaster.id,
        content_type: 'welcome_message',
        content_key: 'default',
        title_fr: 'Bienvenue sur PANEL !',
        title_en: 'Bienvenue sur PANEL !',
        content_fr: 'Participez à nos sondages et gagnez des récompenses. Votre avis compte !',
        content_en: 'Participez à nos sondages et gagnez des récompenses. Votre avis compte !',
        is_active: true,
        sort_order: 0,
      },
    });
    console.log('✅ Message de bienvenue créé');

    // ========================================
    // RÉSUMÉ
    // ========================================
    console.log('\n========================================');
    console.log('🎉 SEED TERMINÉ AVEC SUCCÈS !');
    console.log('========================================');
    console.log('\nTenant PANEL Master créé avec :');
    console.log('  - ID:', panelMaster.id);
    console.log('  - Code:', panelMaster.code);
    console.log('  - Langue: FR uniquement');
    console.log('  - Thème: Orange (#f97316) - palette complète');
    console.log('  - Modules: survey, analysis, badges, payments');
    console.log('  - Menu: 7 items (identique au frontend actuel)');
    console.log('    1. Tableau de bord');
    console.log('    2. Accueil');
    console.log('    3. Sondages');
    console.log('    4. Analyses');
    console.log('    5. Mes Badges');
    console.log('    6. Paiements');
    console.log('    7. Mon Profil');
    console.log('\n✨ Le thème correspond exactement à material-theme.scss !');
    console.log('\n');

  } catch (error) {
    console.error('❌ Erreur lors du seed:', error);
    throw error;
  }
}

// ========================================
// EXÉCUTION
// ========================================
seedTenants()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
