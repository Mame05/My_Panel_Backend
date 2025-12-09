// ================================================================
// MISE À JOUR DES TENANT HOME CONFIGS
// prisma/seeds/update-home-configs.ts
// ================================================================
// Exécuter avec: npx ts-node prisma/seeds/update-home-configs.ts

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function updateHomeConfigs() {
  console.log('🏠 Mise à jour des configurations Home...\n');

  try {
    // ========================================
    // 1. MISE À JOUR PANEL (Master)
    // ========================================
    const panelTenant = await prisma.tenant.findUnique({
      where: { code: 'panel' },
    });

    if (panelTenant) {
      await prisma.tenantHomeConfig.upsert({
        where: { tenant_id: panelTenant.id },
        update: {
          layout_type: 'sections',
          sections_config: JSON.stringify([
            {
              type: 'welcome',
              enabled: true,
              order: 1,
            },
            {
              type: 'quick_actions',
              enabled: true,
              order: 2,
              config: {
                style: 'cards',
                items: [
                  { key: 'surveys', label: 'Sondages', icon: 'poll', route: '/surveys', color: '#3b82f6' },
                  { key: 'activities', label: 'Activités', icon: 'sports_esports', route: '/activities', color: '#8b5cf6' },
                  { key: 'payments', label: 'Gains', icon: 'account_balance_wallet', route: '/payments', color: '#10b981' },
                  { key: 'badges', label: 'Badges', icon: 'military_tech', route: '/rewards/badges', color: '#f59e0b' },
                ],
              },
            },
            {
              type: 'stats',
              enabled: true,
              order: 3,
            },
            {
              type: 'featured_surveys',
              enabled: true,
              order: 4,
              config: {
                limit: 3,
                title: '🎯 Sondages en vedette',
                showViewAll: true,
              },
            },
            {
              type: 'surveys_list',
              enabled: true,
              order: 5,
              config: {
                limit: 5,
                title: '📊 Sondages disponibles',
                showViewAll: true,
              },
            },
            {
              type: 'activities',
              enabled: true,
              order: 6,
              config: {
                limit: 4,
                type: 'all',
                title: '🎮 Activités',
                showViewAll: true,
              },
            },
            {
              type: 'analyses',  // ✅ NOUVEAU
              enabled: true,
              order: 7,
              config: {
                limit: 2,
                trending: false,
                title: '📊 Analyses récentes',
                showViewAll: true,
              },
            },
            {
              type: 'news',
              enabled: true,
              order: 8,  // ✅ Décalé
              config: {
                limit: 3,
                featured: true,
                title: '📰 Actualités',
                showViewAll: true,
              },
            },
            {
              type: 'badges',  // ✅ NOUVEAU
              enabled: true,
              order: 9,
              config: {
                limit: 6,
                title: '🏅 Mes Badges',
                showViewAll: true,
              },
            },
            {
              type: 'leaderboard',
              enabled: true,
              order: 10,  // ✅ Décalé
              config: {
                limit: 10,
                title: '🏆 Classement',
              },
            },
          ]),
          welcome_section_enabled: true,
          welcome_show_avatar: true,
          welcome_show_level: true,
          welcome_show_points: true,
          quick_actions_enabled: true,
          quick_actions_style: 'cards',
          quick_actions_config: JSON.stringify([
            { key: 'surveys', label: 'Sondages', icon: 'poll', route: '/surveys', color: '#3b82f6' },
            { key: 'activities', label: 'Activités', icon: 'sports_esports', route: '/activities', color: '#8b5cf6' },
            { key: 'payments', label: 'Gains', icon: 'account_balance_wallet', route: '/payments', color: '#10b981' },
            { key: 'badges', label: 'Badges', icon: 'military_tech', route: '/rewards/badges', color: '#f59e0b' },
          ]),
          carousel_enabled: false,
          section_spacing: 'normal',
          card_style: 'elevated',
          card_border_radius: 'lg',
        },
        create: {
          tenant_id: panelTenant.id,
          layout_type: 'sections',
          sections_config: JSON.stringify([
            { type: 'welcome', enabled: true, order: 1 },
            { type: 'stats', enabled: true, order: 2 },
            { type: 'surveys_list', enabled: true, order: 3, config: { limit: 5 } },
            { type: 'leaderboard', enabled: true, order: 4, config: { limit: 10 } },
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
          card_border_radius: 'lg',
        },
      });

      console.log('✅ PANEL Home Config mise à jour');
      console.log('   Sections: welcome, quick_actions, stats, featured_surveys,');
      console.log('             surveys_list, activities, analyses, news, badges, leaderboard');
    }

    // ========================================
    // 2. MISE À JOUR L'ARCHER (Client - PAS DE SONDAGES)
    // ========================================
    const larcherTenant = await prisma.tenant.findUnique({
      where: { code: 'larcher' },
    });

    if (larcherTenant) {
      // D'abord, activer les modules nécessaires pour L'ARCHER
      const modulesToEnable = [
        { type: 'quiz', points: 50, xp: 10 },
        { type: 'vote', points: 10, xp: 2 },
        { type: 'debate', points: 25, xp: 5 },
        { type: 'activity', points: 30, xp: 5 },
        { type: 'news', points: 0, xp: 0 },
      ];

      for (const mod of modulesToEnable) {
        await prisma.tenantModule.upsert({
          where: {
            tenant_id_module_type: {
              tenant_id: larcherTenant.id,
              module_type: mod.type,
            },
          },
          update: { is_enabled: true },
          create: {
            tenant_id: larcherTenant.id,
            module_type: mod.type,
            is_enabled: true,
            default_points_reward: mod.points,
            default_xp_reward: mod.xp,
          },
        });
      }
      console.log("✅ L'ARCHER Modules activés (quiz, vote, debate, activity, news)");

      // Désactiver le module survey pour L'ARCHER
      await prisma.tenantModule.upsert({
        where: {
          tenant_id_module_type: {
            tenant_id: larcherTenant.id,
            module_type: 'survey',
          },
        },
        update: { is_enabled: false },
        create: {
          tenant_id: larcherTenant.id,
          module_type: 'survey',
          is_enabled: false,
          default_points_reward: 0,
          default_xp_reward: 0,
        },
      });
      console.log("✅ L'ARCHER Module survey DÉSACTIVÉ");

      // Mettre à jour la Home Config
      await prisma.tenantHomeConfig.upsert({
        where: { tenant_id: larcherTenant.id },
        update: {
          layout_type: 'sections',
          sections_config: JSON.stringify([
            {
              type: 'welcome',
              enabled: true,
              order: 1,
            },
            {
              type: 'stats',
              enabled: true,
              order: 2,
            },
            {
              type: 'quiz',  // ✅ Utilise ActivitiesSection avec type='quiz'
              enabled: true,
              order: 3,
              config: {
                limit: 2,
                title: '🧠 Quiz du jour',
                showViewAll: true,
              },
            },
            {
              type: 'news',
              enabled: true,
              order: 4,
              config: {
                limit: 3,
                featured: true,
                title: "📰 Actualités L'ARCHER",
                showViewAll: true,
              },
            },
            {
              type: 'votes',  // ✅ Utilise ActivitiesSection avec type='vote'
              enabled: true,
              order: 5,
              config: {
                limit: 2,
                title: '🗳️ Votes en cours',
                showViewAll: true,
              },
            },
            {
              type: 'debates',  // ✅ Utilise ActivitiesSection avec type='debate'
              enabled: true,
              order: 6,
              config: {
                limit: 2,
                title: '💬 Débats populaires',
                showViewAll: true,
              },
            },
          ]),
          welcome_section_enabled: true,
          welcome_show_avatar: true,
          welcome_show_level: false, // Pas de gamification visible pour L'ARCHER
          welcome_show_points: true,
          quick_actions_enabled: false, // Pas d'actions rapides
          carousel_enabled: false,
          section_spacing: 'normal',
          card_style: 'elevated',
          card_border_radius: 'lg',
        },
        create: {
          tenant_id: larcherTenant.id,
          layout_type: 'sections',
          sections_config: JSON.stringify([
            { type: 'welcome', enabled: true, order: 1 },
            { type: 'stats', enabled: true, order: 2 },
            { type: 'quiz', enabled: true, order: 3, config: { limit: 2 } },
            { type: 'news', enabled: true, order: 4, config: { limit: 3 } },
          ]),
          welcome_section_enabled: true,
          welcome_show_avatar: true,
          welcome_show_level: false,
          welcome_show_points: true,
          quick_actions_enabled: false,
          carousel_enabled: false,
          section_spacing: 'normal',
          card_style: 'elevated',
          card_border_radius: 'lg',
        },
      });

      console.log("✅ L'ARCHER Home Config mise à jour");
      console.log('   Sections: welcome, stats, quiz, news, votes, debates');
      console.log('   (PAS de sondages)');

      // Mettre à jour le menu de navigation pour L'ARCHER
      const navConfig = await prisma.tenantNavigationConfig.findUnique({
        where: { tenant_id: larcherTenant.id },
      });

      if (navConfig) {
        // Supprimer l'ancien item surveys s'il existe
        await prisma.tenantMenuItem.deleteMany({
          where: {
            tenant_id: larcherTenant.id,
            key: 'surveys',
          },
        });

        // Ajouter les nouveaux items de menu
        const newMenuItems = [
          {
            key: 'home',
            label_fr: 'Accueil',
            icon_name: 'home',
            route: '/home',
            sort_order: 1,
          },
          {
            key: 'quiz',
            label_fr: 'Quiz',
            icon_name: 'quiz',
            route: '/activities?type=quiz',
            sort_order: 2,
            depends_on_module: 'quiz',
          },
          {
            key: 'votes',
            label_fr: 'Votes',
            icon_name: 'how_to_vote',
            route: '/activities?type=vote',
            sort_order: 3,
            depends_on_module: 'vote',
          },
          {
            key: 'debates',
            label_fr: 'Débats',
            icon_name: 'forum',
            route: '/activities?type=debate',
            sort_order: 4,
            depends_on_module: 'debate',
          },
          {
            key: 'news',
            label_fr: 'Actualités',
            icon_name: 'newspaper',
            route: '/news',
            sort_order: 5,
            depends_on_module: 'news',
          },
          {
            key: 'profile',
            label_fr: 'Profil',
            icon_name: 'person',
            route: '/profile',
            sort_order: 6,
          },
        ];

        for (const item of newMenuItems) {
          await prisma.tenantMenuItem.upsert({
            where: {
              tenant_id_key: {
                tenant_id: larcherTenant.id,
                key: item.key,
              },
            },
            update: {
              label_fr: item.label_fr,
              label_en: item.label_fr,
              icon_name: item.icon_name,
              route: item.route,
              sort_order: item.sort_order,
              depends_on_module: item.depends_on_module || null,
              is_visible: true,
            },
            create: {
              tenant_id: larcherTenant.id,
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
            },
          });
        }

        console.log("✅ L'ARCHER Menu mis à jour");
        console.log('   Items: home, quiz, votes, debates, news, profile');
      }
    }

    // ========================================
    // RÉSUMÉ
    // ========================================
    console.log('\n========================================');
    console.log('🎉 MISE À JOUR TERMINÉE !');
    console.log('========================================\n');

    console.log('📊 PANEL (Master):');
    console.log('   - 10 sections: welcome, quick_actions, stats,');
    console.log('     featured_surveys, surveys_list, activities,');
    console.log('     analyses, news, badges, leaderboard');
    console.log('   - Quick actions activées');
    console.log('   - Tous modules activés');

    console.log("\n🏹 L'ARCHER (Client):");
    console.log('   - 6 sections: welcome, stats, quiz, news, votes, debates');
    console.log('   - PAS de sondages (module désactivé)');
    console.log('   - Menu: home, quiz, votes, debates, news, profile');
    console.log('   - Niveau masqué (showLevel: false)');

    console.log('\n');

  } catch (error) {
    console.error('❌ Erreur:', error);
    throw error;
  }
}

// Exécution
updateHomeConfigs()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
