// setup-modern-rbac.js
// Ajout des permissions modernes pour votre système migré
const { PrismaClient } = require('@prisma/client');
require('dotenv').config();

const prisma = new PrismaClient();

async function setupModernRBAC() {
  console.log('🔧 CONFIGURATION DES PERMISSIONS MODERNES');
  console.log('============================================================');

  try {
    // 1. Ajouter les permissions modernes pour les nouvelles fonctionnalités
    console.log('🔑 Ajout des permissions modernes...');

    const modernPermissions = [
      // Sondages (nouvelles fonctionnalités)
      { name: 'Gestion des sondages', key: 'survey_management', resource: 'survey' },
      { name: 'Publication de sondages', key: 'survey_publish', resource: 'survey' },
      { name: 'Export de sondages', key: 'survey_export', resource: 'survey' },
      { name: 'Analyse de sondages', key: 'survey_analyze', resource: 'survey' },

      // Utilisateurs (gestion moderne)
      { name: 'Gestion des utilisateurs', key: 'user_management', resource: 'user' },
      { name: 'Export des utilisateurs', key: 'user_export', resource: 'user' },
      { name: 'Modération des utilisateurs', key: 'user_moderation', resource: 'user' },

      // Paiements (nouveau système)
      { name: 'Gestion des paiements', key: 'payment_management', resource: 'payment' },
      { name: 'Validation des paiements', key: 'payment_approval', resource: 'payment' },
      { name: 'Export des paiements', key: 'payment_export', resource: 'payment' },

      // Analyses IA
      { name: 'Gestion des analyses IA', key: 'analysis_management', resource: 'analysis' },
      { name: 'Publication des analyses', key: 'analysis_publish', resource: 'analysis' },
      { name: 'Modération des analyses', key: 'analysis_moderation', resource: 'analysis' },

      // Commentaires et social
      { name: 'Modération des commentaires', key: 'comment_moderation', resource: 'comment' },
      { name: 'Gestion des commentaires', key: 'comment_management', resource: 'comment' },

      // Badges et gamification
      { name: 'Gestion des badges', key: 'badge_management', resource: 'badge' },
      { name: 'Attribution des badges', key: 'badge_assignment', resource: 'badge' },

      // RBAC (gestion des rôles)
      { name: 'Gestion des rôles', key: 'role_management', resource: 'role' },
      { name: 'Gestion des permissions', key: 'permission_management', resource: 'permission' },

      // Système et audit
      { name: 'Configuration système', key: 'system_config', resource: 'system' },
      { name: 'Audit et logs', key: 'system_audit', resource: 'system' },
      { name: 'Statistiques avancées', key: 'system_stats', resource: 'system' },
    ];

    for (const perm of modernPermissions) {
      try {
        await prisma.permission.upsert({
          where: { key: perm.key },
          update: perm,
          create: {
            ...perm,
            description: `Permission pour ${perm.name}`,
            is_active: true,
          },
        });
        console.log(`✅ Permission moderne: ${perm.name} (${perm.resource})`);
      } catch (error) {
        if (!error.message.includes('Unique constraint')) {
          console.error(`❌ Erreur permission ${perm.key}:`, error.message);
        }
      }
    }

    // 2. Créer des rôles modernes s'ils n'existent pas
    console.log('\n🎭 Configuration des rôles modernes...');

    const modernRoles = [
      {
        name: 'Modérateur',
        key: 'moderator',
        description: 'Modération des contenus et utilisateurs',
        priority: 60,
      },
      {
        name: 'Analyste',
        key: 'analyst',
        description: 'Accès aux analyses et rapports',
        priority: 40,
      },
    ];

    for (const role of modernRoles) {
      try {
        const createdRole = await prisma.role.upsert({
          where: { key: role.key },
          update: role,
          create: {
            ...role,
            is_active: true,
          },
        });
        console.log(`✅ Rôle moderne: ${role.name} (priorité: ${role.priority})`);
      } catch (error) {
        console.log(`⚠️ Rôle ${role.key} existe déjà`);
      }
    }

    // 3. Attribuer les permissions modernes aux rôles existants
    console.log('\n🔗 Attribution des permissions modernes...');

    // Super Admin - Toutes les permissions
    const superAdminRole = await prisma.role.findFirst({ where: { key: 'super-admin' } });
    if (superAdminRole) {
      const allPermissions = await prisma.permission.findMany({
        where: { is_active: true },
        select: { id: true, name: true, resource: true }
      });

      for (const permission of allPermissions) {
        try {
          await prisma.rolePermission.upsert({
            where: {
              role_id_permission_id: {
                role_id: superAdminRole.id,
                permission_id: permission.id,
              },
            },
            update: {},
            create: {
              role_id: superAdminRole.id,
              permission_id: permission.id,
              can_create: true,
              can_read: true,
              can_update: true,
              can_delete: true,
              can_export: true,
              can_approve: true,
              can_publish: true,
              is_active: true,
            },
          });
        } catch (error) {
          // Ignore les doublons
        }
      }
      console.log(`✅ Super Admin: ${allPermissions.length} permissions (accès total)`);
    }

    // Admin - Permissions de gestion
    const adminRole = await prisma.role.findFirst({ where: { key: 'admin' } });
    if (adminRole) {
      const adminPermissions = await prisma.permission.findMany({
        where: {
          resource: { in: ['survey', 'user', 'payment', 'analysis', 'badge', 'comment'] },
          is_active: true,
        },
      });

      for (const permission of adminPermissions) {
        try {
          await prisma.rolePermission.upsert({
            where: {
              role_id_permission_id: {
                role_id: adminRole.id,
                permission_id: permission.id,
              },
            },
            update: {},
            create: {
              role_id: adminRole.id,
              permission_id: permission.id,
              can_create: true,
              can_read: true,
              can_update: true,
              can_delete: false, // Admin ne supprime pas
              can_export: true,
              can_approve: true,
              can_publish: true,
              is_active: true,
            },
          });
        } catch (error) {
          // Ignore les doublons
        }
      }
      console.log(`✅ Admin: ${adminPermissions.length} permissions de gestion`);
    }

    // Panéliste - Permissions de base
    const panelistRole = await prisma.role.findFirst({ where: { key: 'panelist' } });
    if (panelistRole) {
      const panelistPermissions = await prisma.permission.findMany({
        where: {
          key: { in: ['survey_management', 'comment_management'] },
          is_active: true,
        },
      });

      for (const permission of panelistPermissions) {
        try {
          await prisma.rolePermission.upsert({
            where: {
              role_id_permission_id: {
                role_id: panelistRole.id,
                permission_id: permission.id,
              },
            },
            update: {},
            create: {
              role_id: panelistRole.id,
              permission_id: permission.id,
              can_create: permission.key === 'comment_management',
              can_read: true,
              can_update: false,
              can_delete: false,
              can_export: false,
              can_approve: false,
              can_publish: false,
              constraints: { own_only: true }, // Seulement ses propres données
              is_active: true,
            },
          });
        } catch (error) {
          // Ignore les doublons
        }
      }
      console.log(`✅ Panéliste: ${panelistPermissions.length} permissions de base (avec contraintes)`);
    }

    // 4. Statistiques finales
    console.log('\n📊 STATISTIQUES FINALES');
    console.log('--------------------------------------------------');

    const finalStats = {
      roles: await prisma.role.count({ where: { is_active: true } }),
      permissions: await prisma.permission.count({ where: { is_active: true } }),
      rolePermissions: await prisma.rolePermission.count({ where: { is_active: true } }),
      usersWithRoles: await prisma.user.count({ where: { role_id: { not: null } } }),
    };

    console.log(`🎭 Rôles actifs: ${finalStats.roles}`);
    console.log(`🔑 Permissions actives: ${finalStats.permissions}`);
    console.log(`🔗 Relations actives: ${finalStats.rolePermissions}`);
    console.log(`👥 Utilisateurs avec rôle: ${finalStats.usersWithRoles}`);

    // Permissions par ressource
    const permissionsByResource = await prisma.permission.groupBy({
      by: ['resource'],
      _count: { id: true },
      where: { is_active: true },
    });

    console.log('\n🔑 PERMISSIONS PAR RESSOURCE:');
    permissionsByResource.forEach(group => {
      console.log(`   ${group.resource}: ${group._count.id} permissions`);
    });

    console.log('\n✅ CONFIGURATION MODERNE TERMINÉE !');
    console.log('🎯 Votre système RBAC est maintenant complet et moderne');
    console.log('💡 Vous pouvez commencer à utiliser les guards NestJS');

  } catch (error) {
    console.error('❌ Erreur configuration moderne:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Lancer la configuration
if (require.main === module) {
  setupModernRBAC().catch(error => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { setupModernRBAC };
