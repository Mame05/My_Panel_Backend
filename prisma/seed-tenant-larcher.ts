// prisma/seeds/seed-tenant-larcher.ts
// ================================================================
// SEED TENANT L'ARCHER - Client avec thème bleu
// ================================================================

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seedTenantLarcher() {
  console.log("🏢 Création du tenant L'ARCHER...\n");

  try {
    // ========================================
    // 1. CRÉER LE TENANT L'ARCHER
    // ========================================
    const tenant = await prisma.tenant.upsert({
      where: { code: 'larcher' },
      update: {},
      create: {
        code: 'larcher',
        name: "L'ARCHER Sondages",
        type: 'client',
        is_master: false,
        domain: 'sondages.larcher.com',
        max_panelists: 10000,
        max_surveys: 100,
        max_admins: 10,
        status: 'active',
        metadata: {
          client_type: 'enterprise',
          contract_start: '2025-01-01',
          contact_email: 'contact@larcher.com',
          country: 'SN',
        },
      },
    });
    console.log("✅ Tenant L'ARCHER créé (ID:", tenant.id, ')');

    // ========================================
    // 2. CRÉER LE THÈME BLEU
    // ========================================
    await prisma.tenantTheme.upsert({
      where: { tenant_id: tenant.id },
      update: {},
      create: {
        tenant_id: tenant.id,
        // Couleurs principales - BLEU
        primary_color: '#3b82f6',      // Bleu
        secondary_color: '#1e40af',    // Bleu foncé
        accent_color: '#06b6d4',       // Cyan
        background_color: '#f8fafc',   // Gris très clair
        text_color: '#1e293b',         // Texte sombre
        error_color: '#ef4444',        // Rouge
        success_color: '#22c55e',      // Vert
        warning_color: '#eab308',      // Jaune
        icon_pack: 'material',
        border_radius: 'lg',
        font_family: 'Inter',
        // Métadonnées étendues
        metadata: {
          // Palette primary complète (bleu)
          primary: {
            50: '#eff6ff',
            100: '#dbeafe',
            200: '#bfdbfe',
            300: '#93c5fd',
            400: '#60a5fa',
            500: '#3b82f6',
            600: '#2563eb',
            700: '#1d4ed8',
            800: '#1e40af',
            900: '#1e3a8a',
          },
          // Couleurs système
          system: {
            success: '#22c55e',
            warning: '#eab308',
            error: '#ef4444',
            info: '#0ea5e9',
          },
          // Textes
          text: {
            primary: '#1e293b',
            secondary: '#64748b',
            light: '#94a3b8',
            white: '#ffffff',
          },
          // Backgrounds
          bg: {
            white: '#ffffff',
            gray50: '#f8fafc',
            gray100: '#f1f5f9',
            gray200: '#e2e8f0',
          },
          // Bordures
          border: {
            light: '#e2e8f0',
            medium: '#cbd5e1',
            dark: '#94a3b8',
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
        },
      },
    });
    console.log('✅ Thème créé (bleu #3b82f6)');

    // ========================================
    // 3. CRÉER LES SETTINGS
    // ========================================
    await prisma.tenantSettings.upsert({
      where: { tenant_id: tenant.id },
      update: {},
      create: {
        tenant_id: tenant.id,
        default_language: 'fr',
        supported_languages: ['fr'],  // Array directement, pas JSON.stringify
        supported_countries: [1],     // Sénégal uniquement
        reward_system: 'points',
        points_to_xp_ratio: 10,
        allow_point_transfer: false,
        allow_shared_surveys: false,  // Sondages exclusifs
        can_create_surveys: false,
        default_survey_reward: 150,   // Plus généreux
        require_profile_complete: true,
        registration_mode: 'invite',  // Sur invitation uniquement
        require_phone_verify: true,
        require_email_verify: false,
        min_age: 18,
        enable_comments: false,       // Pas de social
        enable_likes: false,
        enable_shares: false,
        enable_leaderboard: false,    // Pas de classement
        enable_push: true,
        enable_email: true,
        enable_sms: true,
      },
    });
    console.log('✅ Settings créés (invite-only, no social)');

    // ========================================
    // 4. ACTIVER LES MODULES (réduit)
    // ========================================
    const modules = [
      { type: 'survey', points: 150, xp: 15 },
      { type: 'payments', points: 0, xp: 0 },
      // Pas d'analysis, pas de badges
    ];

    for (const mod of modules) {
      await prisma.tenantModule.upsert({
        where: {
          tenant_id_module_type: {
            tenant_id: tenant.id,
            module_type: mod.type,
          },
        },
        update: {},
        create: {
          tenant_id: tenant.id,
          module_type: mod.type,
          is_enabled: true,
          default_points_reward: mod.points,
          default_xp_reward: mod.xp,
        },
      });
    }
    console.log('✅ Modules activés (2: survey, payments)');

    // ========================================
    // 5. CRÉER LA CONFIGURATION NAVIGATION
    // ========================================
    const navConfig = await prisma.tenantNavigationConfig.upsert({
      where: { tenant_id: tenant.id },
      update: {},
      create: {
        tenant_id: tenant.id,
        navigation_type: 'sidebar',
        nav_style: 'modern',
        nav_background_color: '#FFFFFF',
        nav_active_color: '#3b82f6',   // Bleu
        nav_inactive_color: '#64748b',
        icon_style: 'outlined',
        icon_size: 'medium',
        show_labels: true,
        show_labels_active_only: false,
        enable_animations: true,
        animation_type: 'fade',
        show_badges: true,
        badge_style: 'dot',
        hide_on_scroll: false,
        haptic_feedback: true,
      },
    });
    console.log('✅ Navigation config créée');

    // ========================================
    // 6. CRÉER LES ITEMS DU MENU (simplifié)
    // ========================================
    const menuItems = [
      {
        key: 'home',
        label_fr: 'Accueil',
        icon_name: 'home',
        route: '/home',
        sort_order: 1,
      },
      {
        key: 'surveys',
        label_fr: 'Sondages',
        icon_name: 'assignment',
        route: '/surveys',
        sort_order: 2,
        depends_on_module: 'survey',
        show_badge: true,
        badge_source: 'pending_surveys',
      },
      {
        key: 'payments',
        label_fr: 'Mes Gains',
        icon_name: 'account_balance_wallet',
        route: '/payments',
        sort_order: 3,
        depends_on_module: 'payments',
      },
      {
        key: 'profile',
        label_fr: 'Mon Profil',
        icon_name: 'person',
        route: '/profile',
        sort_order: 4,
      },
    ];

    for (const item of menuItems) {
      await prisma.tenantMenuItem.upsert({
        where: {
          tenant_id_key: {
            tenant_id: tenant.id,
            key: item.key,
          },
        },
        update: {},
        create: {
          tenant_id: tenant.id,
          nav_config_id: navConfig.id,
          key: item.key,
          label_fr: item.label_fr,
          label_en: item.label_fr,  // FR uniquement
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
    console.log('✅ Menu items créés (4 items: home, surveys, payments, profile)');

    // ========================================
    // 7. CRÉER LA CONFIG PAGE D'ACCUEIL
    // ========================================
    await prisma.tenantHomeConfig.upsert({
      where: { tenant_id: tenant.id },
      update: {},
      create: {
        tenant_id: tenant.id,
        layout_type: 'simple',
        sections_config: JSON.stringify([
          { type: 'welcome', enabled: true, order: 1 },
          { type: 'surveys_list', enabled: true, order: 2, config: { max_items: 5, style: 'list' } },
          { type: 'stats', enabled: true, order: 3 },
        ]),
        welcome_section_enabled: true,
        welcome_show_avatar: true,
        welcome_show_level: false,   // Pas de gamification visible
        welcome_show_points: true,
        quick_actions_enabled: false, // Pas d'actions rapides
        quick_actions_style: 'cards',
        carousel_enabled: false,      // Pas de carousel
        section_spacing: 'normal',
        card_style: 'elevated',
        card_border_radius: 'lg',
      },
    });
    console.log('✅ Home config créée (layout simple)');

    // ========================================
    // 8. CRÉER LES CONTENUS PERSONNALISÉS
    // ========================================
    await prisma.tenantContent.upsert({
      where: {
        tenant_id_content_type_content_key: {
          tenant_id: tenant.id,
          content_type: 'welcome_message',
          content_key: 'default',
        },
      },
      update: {},
      create: {
        tenant_id: tenant.id,
        content_type: 'welcome_message',
        content_key: 'default',
        title_fr: "Bienvenue sur L'ARCHER Sondages",
        title_en: "Bienvenue sur L'ARCHER Sondages",
        content_fr: 'Participez à nos études exclusives et gagnez des récompenses.',
        content_en: 'Participez à nos études exclusives et gagnez des récompenses.',
        is_active: true,
        sort_order: 0,
      },
    });

    await prisma.tenantContent.upsert({
      where: {
        tenant_id_content_type_content_key: {
          tenant_id: tenant.id,
          content_type: 'footer_text',
          content_key: 'copyright',
        },
      },
      update: {},
      create: {
        tenant_id: tenant.id,
        content_type: 'footer_text',
        content_key: 'copyright',
        title_fr: null,
        title_en: null,
        content_fr: "© 2025 L'ARCHER - Tous droits réservés",
        content_en: "© 2025 L'ARCHER - All rights reserved",
        is_active: true,
        sort_order: 0,
      },
    });
    console.log('✅ Contenus créés');

    // ========================================
    // RÉSUMÉ
    // ========================================
    console.log('\n========================================');
    console.log("🎉 TENANT L'ARCHER CRÉÉ AVEC SUCCÈS !");
    console.log('========================================');
    console.log("\nTenant L'ARCHER créé avec :");
    console.log('  - ID:', tenant.id);
    console.log('  - Code:', tenant.code);
    console.log('  - Couleur: Bleu (#3b82f6)');
    console.log('  - Modules: 2 (survey, payments)');
    console.log('  - Menu: 4 items');
    console.log('    1. Accueil');
    console.log('    2. Sondages');
    console.log('    3. Mes Gains');
    console.log('    4. Mon Profil');
    console.log('  - Mode inscription: Sur invitation');
    console.log('  - Social: Désactivé');
    console.log('');
    console.log('🧪 POUR TESTER:');
    console.log('   curl http://localhost:3000/api/tenant/current -H "X-Tenant-Code: larcher"');
    console.log('========================================\n');

  } catch (error) {
    console.error("❌ Erreur lors du seed L'ARCHER:", error);
    throw error;
  }
}

// ========================================
// EXÉCUTION
// ========================================
seedTenantLarcher()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
