// ================================================================
// MIGRATION DES PERMISSIONS SECURITY
// ================================================================
// Fichier: migration-scripts/migrate-security-permissions.js

const { PrismaClient } = require('@prisma/client');
const dotenv = require('dotenv');
const path = require('path');

// Charger les variables d'environnement depuis le fichier .env
dotenv.config({ path: path.join(__dirname, '../.env') });

// Vérifier que DATABASE_URL est bien définie
if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL non définie dans le fichier .env');
  console.log('📝 Assurez-vous que votre fichier .env contient DATABASE_URL');
  process.exit(1);
}

const prisma = new PrismaClient();

async function migrateSecurityPermissions() {
  console.log('🔒 MIGRATION DES PERMISSIONS SECURITY');
  console.log('============================================================');

  try {
    // ÉTAPE 1: Créer les permissions Security
    console.log('\n📝 ÉTAPE 1: Création des permissions Security...');
    const securityPermissions = await createSecurityPermissions();

    // ÉTAPE 2: Attribuer les permissions au super-admin
    console.log('\n👑 ÉTAPE 2: Attribution au super-admin...');
    await assignPermissionsToSuperAdmin(securityPermissions);

    // ÉTAPE 3: Attribuer les permissions à l'admin
    console.log('\n👤 ÉTAPE 3: Attribution à l\'admin...');
    await assignPermissionsToAdmin(securityPermissions);

    // ÉTAPE 4: Afficher les statistiques
    console.log('\n📊 ÉTAPE 4: Statistiques...');
    await showStats();

    console.log('\n✅ MIGRATION TERMINÉE AVEC SUCCÈS !');

  } catch (error) {
    console.error('❌ ERREUR:', error.message);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Créer les permissions Security
async function createSecurityPermissions() {
  const permissions = [
    {
      key: 'security.dashboard.read',
      name: 'Voir le dashboard sécurité',
      resource: 'security',
      description: 'Accès au tableau de bord de sécurité'
    },
    {
      key: 'security.fraud.read',
      name: 'Voir la détection de fraude',
      resource: 'security',
      description: 'Consultation des données de détection de fraude'
    },
    {
      key: 'security.fraud.manage',
      name: 'Gérer la détection de fraude',
      resource: 'security',
      description: 'Bloquer des IPs, marquer comme faux positifs'
    },
    {
      key: 'security.sessions.read',
      name: 'Voir les sessions actives',
      resource: 'security',
      description: 'Consultation des sessions utilisateurs'
    },
    {
      key: 'security.sessions.terminate',
      name: 'Terminer des sessions',
      resource: 'security',
      description: 'Forcer la déconnexion de sessions'
    },
    {
      key: 'security.events.read',
      name: 'Voir les événements de sécurité',
      resource: 'security',
      description: 'Consultation des événements de sécurité'
    },
    {
      key: 'security.events.resolve',
      name: 'Résoudre les événements',
      resource: 'security',
      description: 'Marquer les événements comme résolus'
    },
    {
      key: 'security.rules.read',
      name: 'Voir les règles anti-fraude',
      resource: 'security',
      description: 'Consultation des règles de détection'
    },
    {
      key: 'security.rules.manage',
      name: 'Gérer les règles anti-fraude',
      resource: 'security',
      description: 'Créer, modifier, supprimer des règles'
    },
    {
      key: 'security.suspicious.read',
      name: 'Voir les comptes suspects',
      resource: 'security',
      description: 'Consultation des comptes suspects'
    },
    {
      key: 'security.suspicious.manage',
      name: 'Gérer les comptes suspects',
      resource: 'security',
      description: 'Bloquer, débloquer, investiguer les comptes'
    },
    {
      key: 'security.audit.read',
      name: 'Voir les logs d\'audit',
      resource: 'security',
      description: 'Consultation des logs d\'audit'
    },
    {
      key: 'security.audit.export',
      name: 'Exporter les logs d\'audit',
      resource: 'security',
      description: 'Export des logs pour analyse'
    },
    {
      key: 'security.alerts.manage',
      name: 'Gérer les alertes de sécurité',
      resource: 'security',
      description: 'Configuration des alertes et notifications'
    },
    {
      key: 'security.ip.block',
      name: 'Bloquer des adresses IP',
      resource: 'security',
      description: 'Blocage manuel d\'adresses IP'
    }
  ];

  const createdPermissions = [];

  for (const perm of permissions) {
    try {
      const created = await prisma.permission.upsert({
        where: { key: perm.key },
        update: {
          name: perm.name,
          description: perm.description,
          resource: perm.resource,
          is_active: true
        },
        create: {
          ...perm,
          is_active: true
        }
      });

      createdPermissions.push(created);
      console.log(`✅ Permission créée: ${perm.name}`);

    } catch (error) {
      console.error(`❌ Erreur création permission ${perm.key}:`, error.message);
    }
  }

  return createdPermissions;
}

// Attribuer les permissions au super-admin
async function assignPermissionsToSuperAdmin(permissions) {
  const superAdminRole = await prisma.role.findFirst({
    where: { key: 'super-admin' }
  });

  if (!superAdminRole) {
    console.error('❌ Rôle super-admin non trouvé');
    return;
  }

  let assigned = 0;

  for (const permission of permissions) {
    try {
      // Vérifier si la relation existe déjà
      const existing = await prisma.rolePermission.findFirst({
        where: {
          role_id: superAdminRole.id,
          permission_id: permission.id
        }
      });

      if (existing) {
        // Mettre à jour pour s'assurer que tout est activé
        await prisma.rolePermission.update({
          where: { id: existing.id },
          data: {
            can_create: true,
            can_read: true,
            can_update: true,
            can_delete: true,
            can_export: true,
            can_approve: true,
            can_publish: true,
            is_active: true
          }
        });
      } else {
        // Créer la relation avec tous les droits
        await prisma.rolePermission.create({
          data: {
            role_id: superAdminRole.id,
            permission_id: permission.id,
            can_create: true,
            can_read: true,
            can_update: true,
            can_delete: true,
            can_export: true,
            can_approve: true,
            can_publish: true,
            constraints: {},
            is_active: true
          }
        });
      }

      assigned++;

    } catch (error) {
      console.error(`❌ Erreur attribution ${permission.key}:`, error.message);
    }
  }

  console.log(`✅ ${assigned} permissions attribuées au super-admin`);
}

// Attribuer les permissions à l'admin (avec quelques restrictions)
async function assignPermissionsToAdmin(permissions) {
  const adminRole = await prisma.role.findFirst({
    where: { key: 'admin' }
  });

  if (!adminRole) {
    console.error('❌ Rôle admin non trouvé');
    return;
  }

  // Permissions restreintes pour l'admin
  const restrictedKeys = [
    'security.rules.manage',  // Ne peut pas modifier les règles
    'security.alerts.manage'  // Ne peut pas configurer les alertes
  ];

  let assigned = 0;

  for (const permission of permissions) {
    try {
      const isRestricted = restrictedKeys.includes(permission.key);

      // Vérifier si la relation existe déjà
      const existing = await prisma.rolePermission.findFirst({
        where: {
          role_id: adminRole.id,
          permission_id: permission.id
        }
      });

      if (existing) {
        // Mettre à jour
        await prisma.rolePermission.update({
          where: { id: existing.id },
          data: {
            can_create: !isRestricted,
            can_read: true,
            can_update: !isRestricted,
            can_delete: false,  // Admin ne peut pas supprimer
            can_export: true,
            can_approve: !isRestricted,
            can_publish: false,  // Admin ne peut pas publier
            is_active: true
          }
        });
      } else {
        // Créer la relation
        await prisma.rolePermission.create({
          data: {
            role_id: adminRole.id,
            permission_id: permission.id,
            can_create: !isRestricted,
            can_read: true,
            can_update: !isRestricted,
            can_delete: false,
            can_export: true,
            can_approve: !isRestricted,
            can_publish: false,
            constraints: {},
            is_active: true
          }
        });
      }

      assigned++;

    } catch (error) {
      console.error(`❌ Erreur attribution ${permission.key}:`, error.message);
    }
  }

  console.log(`✅ ${assigned} permissions attribuées à l\'admin (avec restrictions)`);
}

// Afficher les statistiques
async function showStats() {
  // Compter les permissions security
  const securityPermissions = await prisma.permission.count({
    where: { resource: 'security' }
  });

  console.log(`\n📊 STATISTIQUES SECURITY:`);
  console.log(`🔑 Permissions security: ${securityPermissions}`);

  // Permissions du super-admin
  const superAdmin = await prisma.role.findFirst({
    where: { key: 'super-admin' },
    include: {
      permissions: {
        where: {
          permission: { resource: 'security' }
        },
        include: { permission: true }
      }
    }
  });

  if (superAdmin) {
    console.log(`\n👑 Super-Admin - Permissions Security: ${superAdmin.permissions.length}`);
    superAdmin.permissions.slice(0, 5).forEach(rp => {
      const actions = [];
      if (rp.can_read) actions.push('READ');
      if (rp.can_create) actions.push('CREATE');
      if (rp.can_update) actions.push('UPDATE');
      if (rp.can_delete) actions.push('DELETE');
      console.log(`   - ${rp.permission.name}: ${actions.join(', ')}`);
    });
  }

  // Permissions de l'admin
  const admin = await prisma.role.findFirst({
    where: { key: 'admin' },
    include: {
      permissions: {
        where: {
          permission: { resource: 'security' }
        },
        include: { permission: true }
      }
    }
  });

  if (admin) {
    console.log(`\n👤 Admin - Permissions Security: ${admin.permissions.length}`);
    admin.permissions.slice(0, 5).forEach(rp => {
      const actions = [];
      if (rp.can_read) actions.push('READ');
      if (rp.can_create) actions.push('CREATE');
      if (rp.can_update) actions.push('UPDATE');
      if (rp.can_delete) actions.push('DELETE');
      console.log(`   - ${rp.permission.name}: ${actions.join(', ')}`);
    });
  }

  // Toutes les ressources
  const resourceCounts = await prisma.permission.groupBy({
    by: ['resource'],
    _count: true
  });

  console.log(`\n🗂️ PERMISSIONS PAR RESSOURCE:`);
  resourceCounts.forEach(rc => {
    console.log(`   ${rc.resource}: ${rc._count._all} permissions`);
  });
}

// Export et exécution
module.exports = { migrateSecurityPermissions };

if (require.main === module) {
  migrateSecurityPermissions().catch(error => {
    console.error('\n💥 ÉCHEC DE LA MIGRATION:', error);
    process.exit(1);
  });
}