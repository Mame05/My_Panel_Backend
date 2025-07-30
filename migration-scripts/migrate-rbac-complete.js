// migration-scripts/migrate-rbac-complete.js
// Migration complète du système RBAC depuis votre ancien système
const { PrismaClient } = require('@prisma/client');
const mysql = require('mysql2/promise');
require('dotenv').config();

const prisma = new PrismaClient();

async function connectMySQL() {
  return await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    user: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });
}

async function migrateCompleteRBAC() {
  console.log('🚀 MIGRATION RBAC COMPLÈTE');
  console.log('============================================================');

  try {
    console.log('🔴 ÉTAPE 1: Migration des rôles (UserProfil → Role)');
    await migrateRoles();

    console.log('\n🟠 ÉTAPE 2: Migration des permissions (AccessRight → Permission)');
    await migratePermissions();

    console.log('\n🟡 ÉTAPE 3: Migration de la matrice (ProfilAccess → RolePermission)');
    await migrateRolePermissions();

    console.log('\n🟢 ÉTAPE 4: Attribution des rôles aux utilisateurs');
    await assignRolesToUsers();

    console.log('\n📊 ÉTAPE 5: Validation et statistiques');
    await showRBACStats();

    console.log('\n🎉 MIGRATION RBAC TERMINÉE AVEC SUCCÈS !');

  } catch (error) {
    console.error('❌ ERREUR RBAC:', error.message);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// ÉTAPE 1: ROLES (UserProfil → Role)
async function migrateRoles() {
  console.log('👥 Migration des profils utilisateurs → rôles...');
  const mysql_connection = await connectMySQL();

  try {
    const [profils] = await mysql_connection.execute(`
      SELECT id, name, description, \`key\`, etat, created_at, updated_at
      FROM user_profil
      WHERE etat = 1
      ORDER BY id ASC
    `);

    console.log(`📊 ${profils.length} profils trouvés`);

    // Mapping des priorités selon les clés
    const priorityMap = {
      'super-admin': 100,
      'admin': 80,
      'moderator': 60,
      'analyst': 40,
      'panelist': 20,
      'customer': 10
    };

    for (const profil of profils) {
      try {
        const priority = priorityMap[profil.key] || 20;

        await prisma.role.upsert({
          where: { legacy_id: profil.id },
          update: {
            name: profil.name,
            description: profil.description,
            key: profil.key,
            priority: priority,
          },
          create: {
            legacy_id: profil.id,
            name: profil.name,
            description: profil.description || '',
            key: profil.key,
            priority: priority,
            is_active: true,
            created_at: new Date(profil.created_at),
            updated_at: new Date(profil.updated_at),
          }
        });

        console.log(`✅ Rôle migré: ${profil.name} (${profil.key}) - Priorité: ${priority}`);

      } catch (error) {
        console.error(`❌ Erreur rôle ${profil.name}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// ÉTAPE 2: PERMISSIONS (AccessRight → Permission)
async function migratePermissions() {
  console.log('🔑 Migration des droits d\'accès → permissions...');
  const mysql_connection = await connectMySQL();

  try {
    const [accessRights] = await mysql_connection.execute(`
      SELECT id, wording, \`key\`, created_at, updated_at
      FROM access_right
      WHERE etat = 1
      ORDER BY id ASC
    `);

    console.log(`📊 ${accessRights.length} droits d'accès trouvés`);

    // Mapping automatique resource depuis la key
    function extractResource(key) {
      if (key.includes('survey') || key.includes('sondage')) return 'survey';
      if (key.includes('user') || key.includes('utilisateur')) return 'user';
      if (key.includes('payment') || key.includes('paiement')) return 'payment';
      if (key.includes('analysis') || key.includes('analyse')) return 'analysis';
      if (key.includes('comment') || key.includes('commentaire')) return 'comment';
      if (key.includes('badge')) return 'badge';
      if (key.includes('setting') || key.includes('configuration')) return 'setting';
      if (key.includes('report') || key.includes('rapport')) return 'report';
      return 'system';
    }

    for (const right of accessRights) {
      try {
        const resource = extractResource(right.key);

        await prisma.permission.upsert({
          where: { legacy_id: right.id },
          update: {
            name: right.wording,
            key: right.key,
            resource: resource,
          },
          create: {
            legacy_id: right.id,
            name: right.wording,
            key: right.key,
            resource: resource,
            description: `Permission pour ${right.wording}`,
            is_active: true,
            created_at: new Date(right.created_at),
            updated_at: new Date(right.updated_at),
          }
        });

        console.log(`✅ Permission migrée: ${right.wording} → ressource: ${resource}`);

      } catch (error) {
        console.error(`❌ Erreur permission ${right.wording}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// ÉTAPE 3: ROLE PERMISSIONS (ProfilAccess → RolePermission)
async function migrateRolePermissions() {
  console.log('🔗 Migration de la matrice profil-accès → rôle-permission...');
  const mysql_connection = await connectMySQL();

  try {
    const [profilAccess] = await mysql_connection.execute(`
      SELECT pa.id, pa.user_profil_id, pa.access_right_id,
             pa.pcreate, pa.pread, pa.pupdate, pa.pdelete,
             pa.created_at, pa.updated_at,
             up.name as profil_name, up.key as profil_key,
             ar.wording as permission_name, ar.key as permission_key
      FROM profil_access pa
      INNER JOIN user_profil up ON up.id = pa.user_profil_id
      INNER JOIN access_right ar ON ar.id = pa.access_right_id
      WHERE pa.etat = 1 AND up.etat = 1 AND ar.etat = 1
      ORDER BY pa.id ASC
    `);

    console.log(`📊 ${profilAccess.length} relations profil-accès trouvées`);

    let migrated = 0;
    let skipped = 0;

    for (const access of profilAccess) {
      try {
        // Trouver le rôle migré
        const role = await prisma.role.findFirst({
          where: { legacy_id: access.user_profil_id }
        });

        if (!role) {
          skipped++;
          continue;
        }

        // Trouver la permission migrée
        const permission = await prisma.permission.findFirst({
          where: { legacy_id: access.access_right_id }
        });

        if (!permission) {
          skipped++;
          continue;
        }

        // Vérifier si déjà migré
        const existing = await prisma.rolePermission.findFirst({
          where: {
            role_id: role.id,
            permission_id: permission.id
          }
        });

        if (existing) {
          skipped++;
          continue;
        }

        // Logique étendue pour les permissions modernes
        let canExport = false;
        let canApprove = false;
        let canPublish = false;

        // Super-admin et admin peuvent tout faire
        if (access.profil_key === 'super-admin') {
          canExport = true;
          canApprove = true;
          canPublish = true;
        } else if (access.profil_key === 'admin') {
          canExport = true;
          canApprove = access.pupdate === 1; // Approver si peut modifier
          canPublish = access.pupdate === 1;
        } else if (access.profil_key === 'moderator') {
          canApprove = access.pupdate === 1;
          canPublish = access.pupdate === 1;
        }

        // Contraintes par rôle
        let constraints = {};
        if (access.profil_key === 'panelist') {
          constraints = { own_only: true }; // Ne peut gérer que ses propres données
        } else if (access.profil_key === 'customer') {
          constraints = { limited_access: true };
        }

        await prisma.rolePermission.create({
          data: {
            legacy_id: access.id,
            role_id: role.id,
            permission_id: permission.id,

            // Permissions CRUD de base
            can_create: access.pcreate === 1,
            can_read: access.pread === 1,
            can_update: access.pupdate === 1,
            can_delete: access.pdelete === 1,

            // Permissions étendues
            can_export: canExport,
            can_approve: canApprove,
            can_publish: canPublish,

            // Contraintes
            constraints: constraints,

            is_active: true,
            created_at: new Date(access.created_at),
            updated_at: new Date(access.updated_at),
          }
        });

        migrated++;
        if (migrated % 10 === 0) {
          console.log(`   📈 ${migrated} relations migrées...`);
        }

      } catch (error) {
        console.error(`❌ Erreur relation ${access.id}:`, error.message);
        skipped++;
      }
    }

    console.log(`✅ ${migrated} relations rôle-permission migrées, ${skipped} ignorées`);

  } finally {
    await mysql_connection.end();
  }
}

// ÉTAPE 4: ATTRIBUTION DES RÔLES AUX UTILISATEURS
async function assignRolesToUsers() {
  console.log('👤 Attribution des rôles aux utilisateurs...');
  const mysql_connection = await connectMySQL();

  try {
    const [users] = await mysql_connection.execute(`
      SELECT u.id, u.email, u.user_profil_id,
             up.name as profil_name, up.key as profil_key
      FROM user u
      INNER JOIN user_profil up ON u.user_profil_id = up.id
      WHERE u.status IN (10, 20, 9, 1, 2) AND up.etat = 1
      ORDER BY u.created_at ASC
    `);

    console.log(`📊 ${users.length} utilisateurs avec profils trouvés`);

    let assigned = 0;
    let skipped = 0;

    for (const user of users) {
      try {
        // Trouver l'utilisateur migré
        const migratedUser = await prisma.user.findFirst({
          where: { legacy_id: user.id }
        });

        if (!migratedUser) {
          skipped++;
          continue;
        }

        // Trouver le rôle migré
        const role = await prisma.role.findFirst({
          where: { legacy_id: user.user_profil_id }
        });

        if (!role) {
          skipped++;
          continue;
        }

        // Mettre à jour l'utilisateur avec son rôle
        await prisma.user.update({
          where: { id: migratedUser.id },
          data: { role_id: role.id }
        });

        assigned++;
        if (assigned % 1000 === 0) {
          console.log(`   📈 ${assigned} utilisateurs assignés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur assignation ${user.email}:`, error.message);
        skipped++;
      }
    }

    console.log(`✅ ${assigned} utilisateurs assignés à leur rôle, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// ÉTAPE 5: STATISTIQUES RBAC
async function showRBACStats() {
  console.log('📊 STATISTIQUES DU SYSTÈME RBAC');
  console.log('--------------------------------------------------');

  // Compter les données RBAC
  const stats = {
    roles: await prisma.role.count(),
    permissions: await prisma.permission.count(),
    rolePermissions: await prisma.rolePermission.count(),
    usersWithRoles: await prisma.user.count({ where: { role_id: { not: null } } }),
    totalUsers: await prisma.user.count(),
  };

  console.log(`🎭 Rôles: ${stats.roles}`);
  console.log(`🔑 Permissions: ${stats.permissions}`);
  console.log(`🔗 Relations rôle-permission: ${stats.rolePermissions}`);
  console.log(`👥 Utilisateurs avec rôle: ${stats.usersWithRoles}/${stats.totalUsers}`);

  // Répartition par rôle
  const roleDistribution = await prisma.user.groupBy({
    by: ['role_id'],
    _count: { id: true },
    where: { role_id: { not: null } }
  });

  console.log('\n👥 RÉPARTITION PAR RÔLE:');
  for (const distribution of roleDistribution) {
    if (distribution.role_id) {
      const role = await prisma.role.findUnique({
        where: { id: distribution.role_id }
      });
      if (role) {
        console.log(`   ${role.name} (${role.key}): ${distribution._count.id} utilisateurs`);
      }
    }
  }

  // Permissions par ressource
  const permissionsByResource = await prisma.permission.groupBy({
    by: ['resource'],
    _count: { id: true }
  });

  console.log('\n🔑 PERMISSIONS PAR RESSOURCE:');
  permissionsByResource.forEach(group => {
    console.log(`   ${group.resource}: ${group._count.id} permissions`);
  });

  // Exemple de permissions d'un rôle
  const adminRole = await prisma.role.findFirst({
    where: { key: 'admin' },
    include: {
      permissions: {
        include: { permission: true },
        where: { is_active: true }
      }
    }
  });

  if (adminRole && adminRole.permissions.length > 0) {
    console.log(`\n🔍 EXEMPLE - Permissions du rôle "${adminRole.name}":`);
    adminRole.permissions.slice(0, 5).forEach(rp => {
      const actions = [];
      if (rp.can_create) actions.push('CREATE');
      if (rp.can_read) actions.push('READ');
      if (rp.can_update) actions.push('UPDATE');
      if (rp.can_delete) actions.push('DELETE');
      if (rp.can_export) actions.push('EXPORT');
      if (rp.can_approve) actions.push('APPROVE');
      if (rp.can_publish) actions.push('PUBLISH');

      console.log(`   ${rp.permission.name}: ${actions.join(', ')}`);
    });

    if (adminRole.permissions.length > 5) {
      console.log(`   ... et ${adminRole.permissions.length - 5} autres permissions`);
    }
  }

  console.log('\n✅ SYSTÈME RBAC OPÉRATIONNEL !');
  console.log('💡 Prochaines étapes:');
  console.log('   1. Créer des middlewares de vérification des permissions');
  console.log('   2. Implémenter les guards NestJS pour chaque endpoint');
  console.log('   3. Créer une interface d\'administration des rôles');
  console.log('   4. Tester les permissions avec différents utilisateurs');
}

// Export et exécution
module.exports = {
  migrateCompleteRBAC,
  migrateRoles,
  migratePermissions,
  migrateRolePermissions,
  assignRolesToUsers
};

if (require.main === module) {
  migrateCompleteRBAC().catch(error => {
    console.error('\n💥 ÉCHEC DE LA MIGRATION RBAC:', error.message);
    process.exit(1);
  });
}
