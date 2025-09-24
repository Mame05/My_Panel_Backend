// ================================================================
// MIGRATION DES PERMISSIONS PAYMENTS
// ================================================================
// Fichier: migration-scripts/migrate-payment-permissions.js

const { PrismaClient } = require('@prisma/client');
const dotenv = require('dotenv');
const path = require('path');

// Charger les variables d'environnement
dotenv.config({ path: path.join(__dirname, '../.env') });

// Vérifier que DATABASE_URL est bien définie
if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL non définie dans le fichier .env');
  console.log('📝 Assurez-vous que votre fichier .env contient DATABASE_URL');
  process.exit(1);
}

const prisma = new PrismaClient();

async function migratePaymentPermissions() {
  console.log('💰 MIGRATION DES PERMISSIONS PAYMENTS');
  console.log('============================================================');

  try {
    // ÉTAPE 1: Créer les permissions Payments
    console.log('\n📝 ÉTAPE 1: Création des permissions Payments...');
    const paymentPermissions = await createPaymentPermissions();

    // ÉTAPE 2: Attribuer les permissions au super-admin
    console.log('\n👑 ÉTAPE 2: Attribution au super-admin...');
    await assignPermissionsToSuperAdmin(paymentPermissions);

    // ÉTAPE 3: Attribuer les permissions à l'admin
    console.log('\n👤 ÉTAPE 3: Attribution à l\'admin...');
    await assignPermissionsToAdmin(paymentPermissions);

    // ÉTAPE 4: Attribuer permissions limitées au moderator
    console.log('\n🛡️ ÉTAPE 4: Attribution au modérateur...');
    await assignPermissionsToModerator(paymentPermissions);

    // ÉTAPE 5: Afficher les statistiques
    console.log('\n📊 ÉTAPE 5: Statistiques...');
    await showStats();

    console.log('\n✅ MIGRATION DES PERMISSIONS PAYMENTS TERMINÉE !');

  } catch (error) {
    console.error('❌ ERREUR:', error.message);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Créer les permissions Payments
async function createPaymentPermissions() {
  const permissions = [
    // Dashboard et vue d'ensemble
    {
      key: 'payments.dashboard.read',
      name: 'Voir le dashboard paiements',
      resource: 'payments',
      description: 'Accès au tableau de bord des paiements'
    },
    {
      key: 'payments.stats.read',
      name: 'Voir les statistiques de paiements',
      resource: 'payments',
      description: 'Consultation des statistiques et analytics'
    },

    // Gestion des paiements
    {
      key: 'payments.list.read',
      name: 'Voir la liste des paiements',
      resource: 'payments',
      description: 'Consultation de tous les paiements'
    },
    {
      key: 'payments.details.read',
      name: 'Voir les détails d\'un paiement',
      resource: 'payments',
      description: 'Consultation détaillée d\'un paiement'
    },
    {
      key: 'payments.pending.read',
      name: 'Voir les paiements en attente',
      resource: 'payments',
      description: 'Consultation des paiements en attente'
    },

    // Actions sur les paiements
    {
      key: 'payments.approve',
      name: 'Approuver des paiements',
      resource: 'payments',
      description: 'Validation et approbation des paiements'
    },
    {
      key: 'payments.reject',
      name: 'Rejeter des paiements',
      resource: 'payments',
      description: 'Rejet des paiements avec motif'
    },
    {
      key: 'payments.cancel',
      name: 'Annuler des paiements',
      resource: 'payments',
      description: 'Annulation des paiements'
    },
    {
      key: 'payments.process',
      name: 'Traiter des paiements',
      resource: 'payments',
      description: 'Traitement et processing des paiements'
    },

    // Opérations en masse
    {
      key: 'payments.bulk.process',
      name: 'Traitement en masse des paiements',
      resource: 'payments',
      description: 'Validation ou rejet groupé des paiements'
    },
    {
      key: 'payments.bulk.export',
      name: 'Export en masse des paiements',
      resource: 'payments',
      description: 'Export CSV/Excel des paiements'
    },

    // Vérification et synchronisation
    {
      key: 'payments.check.status',
      name: 'Vérifier les statuts de paiement',
      resource: 'payments',
      description: 'Vérification des statuts avec les providers'
    },
    {
      key: 'payments.sync.provider',
      name: 'Synchroniser avec les providers',
      resource: 'payments',
      description: 'Synchronisation PayDunya, Orange Money, etc.'
    },

    // Rapports et analyses
    {
      key: 'payments.reports.create',
      name: 'Créer des rapports de paiement',
      resource: 'payments',
      description: 'Génération de rapports personnalisés'
    },
    {
      key: 'payments.reports.export',
      name: 'Exporter des rapports',
      resource: 'payments',
      description: 'Export des rapports en différents formats'
    },

    // Configuration
    {
      key: 'payments.methods.manage',
      name: 'Gérer les méthodes de paiement',
      resource: 'payments',
      description: 'Configuration des méthodes de paiement'
    },
    {
      key: 'payments.settings.manage',
      name: 'Gérer les paramètres de paiement',
      resource: 'payments',
      description: 'Configuration des seuils, frais, etc.'
    },

    // Audit
    {
      key: 'payments.audit.read',
      name: 'Voir l\'audit des paiements',
      resource: 'payments',
      description: 'Consultation de l\'historique des actions'
    },
    {
      key: 'payments.fraud.detect',
      name: 'Détecter les fraudes de paiement',
      resource: 'payments',
      description: 'Analyse et détection des paiements frauduleux'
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

// Attribuer TOUTES les permissions au super-admin
async function assignPermissionsToSuperAdmin(permissions) {
  const superAdminRole = await prisma.role.findFirst({
    where: { key: 'super-admin' }
  });

  if (!superAdminRole) {
    console.error('❌ Rôle super-admin non trouvé');
    return;
  }

  let assigned = 0;
  let updated = 0;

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
        updated++;
      } else {
        // Créer la relation avec TOUS les droits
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
            constraints: {}, // Aucune contrainte pour super-admin
            is_active: true
          }
        });
        assigned++;
      }

    } catch (error) {
      console.error(`❌ Erreur attribution ${permission.key}:`, error.message);
    }
  }

  console.log(`✅ Super-Admin: ${assigned} nouvelles permissions, ${updated} mises à jour (accès TOTAL)`);
}

// Attribuer les permissions à l'admin (quelques restrictions)
async function assignPermissionsToAdmin(permissions) {
  const adminRole = await prisma.role.findFirst({
    where: { key: 'admin' }
  });

  if (!adminRole) {
    console.error('❌ Rôle admin non trouvé');
    return;
  }

  // Permissions que l'admin NE peut PAS avoir
  const restrictedKeys = [
    'payments.methods.manage',    // Ne peut pas gérer les méthodes de paiement
    'payments.settings.manage',   // Ne peut pas modifier les paramètres système
    'payments.fraud.detect'       // Réservé au super-admin pour la sécurité
  ];

  let assigned = 0;
  let updated = 0;

  for (const permission of permissions) {
    try {
      const isRestricted = restrictedKeys.includes(permission.key);

      // Si c'est une permission restreinte, on passe
      if (isRestricted) {
        console.log(`   ⚠️ Permission restreinte pour admin: ${permission.key}`);
        continue;
      }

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
            can_create: true,
            can_read: true,
            can_update: true,
            can_delete: false,  // Admin ne peut pas supprimer définitivement
            can_export: true,
            can_approve: true,
            can_publish: false, // Admin ne peut pas publier
            is_active: true
          }
        });
        updated++;
      } else {
        // Créer la relation
        await prisma.rolePermission.create({
          data: {
            role_id: adminRole.id,
            permission_id: permission.id,
            can_create: true,
            can_read: true,
            can_update: true,
            can_delete: false,
            can_export: true,
            can_approve: true,
            can_publish: false,
            constraints: {},
            is_active: true
          }
        });
        assigned++;
      }

    } catch (error) {
      console.error(`❌ Erreur attribution ${permission.key}:`, error.message);
    }
  }

  console.log(`✅ Admin: ${assigned} nouvelles permissions, ${updated} mises à jour (avec restrictions)`);
}

// Attribuer permissions limitées au modérateur
async function assignPermissionsToModerator(permissions) {
  const moderatorRole = await prisma.role.findFirst({
    where: { key: 'moderator' }
  });

  if (!moderatorRole) {
    console.log('⚠️ Rôle moderator non trouvé, passage...');
    return;
  }

  // Le modérateur ne peut que CONSULTER
  const allowedKeys = [
    'payments.dashboard.read',
    'payments.stats.read',
    'payments.list.read',
    'payments.details.read',
    'payments.pending.read',
    'payments.audit.read'
  ];

  let assigned = 0;

  for (const permission of permissions) {
    if (!allowedKeys.includes(permission.key)) continue;

    try {
      // Vérifier si la relation existe déjà
      const existing = await prisma.rolePermission.findFirst({
        where: {
          role_id: moderatorRole.id,
          permission_id: permission.id
        }
      });

      if (!existing) {
        // Créer avec accès en lecture seule
        await prisma.rolePermission.create({
          data: {
            role_id: moderatorRole.id,
            permission_id: permission.id,
            can_create: false,
            can_read: true,     // Lecture seule
            can_update: false,
            can_delete: false,
            can_export: false,
            can_approve: false,
            can_publish: false,
            constraints: {},
            is_active: true
          }
        });
        assigned++;
      }

    } catch (error) {
      console.error(`❌ Erreur attribution ${permission.key}:`, error.message);
    }
  }

  console.log(`✅ Modérateur: ${assigned} permissions (lecture seule)`);
}

// Afficher les statistiques
async function showStats() {
  // Compter les permissions payments
  const paymentPermissions = await prisma.permission.count({
    where: { resource: 'payments' }
  });

  console.log(`\n📊 STATISTIQUES PAYMENTS:`);
  console.log(`💰 Permissions payments: ${paymentPermissions}`);

  // Permissions du super-admin pour payments
  const superAdmin = await prisma.role.findFirst({
    where: { key: 'super-admin' },
    include: {
      permissions: {
        where: {
          permission: { resource: 'payments' }
        },
        include: { permission: true }
      }
    }
  });

  if (superAdmin) {
    console.log(`\n👑 Super-Admin - Permissions Payments: ${superAdmin.permissions.length}`);

    // Afficher quelques exemples
    const sample = superAdmin.permissions.slice(0, 5);
    sample.forEach(rp => {
      const actions = [];
      if (rp.can_read) actions.push('READ');
      if (rp.can_create) actions.push('CREATE');
      if (rp.can_update) actions.push('UPDATE');
      if (rp.can_delete) actions.push('DELETE');
      if (rp.can_approve) actions.push('APPROVE');
      if (rp.can_export) actions.push('EXPORT');

      console.log(`   - ${rp.permission.name}: ${actions.join(', ')}`);
    });

    if (superAdmin.permissions.length > 5) {
      console.log(`   ... et ${superAdmin.permissions.length - 5} autres permissions`);
    }
  }

  // Permissions de l'admin pour payments
  const admin = await prisma.role.findFirst({
    where: { key: 'admin' },
    include: {
      permissions: {
        where: {
          permission: { resource: 'payments' }
        },
        include: { permission: true }
      }
    }
  });

  if (admin) {
    console.log(`\n👤 Admin - Permissions Payments: ${admin.permissions.length}`);
    admin.permissions.slice(0, 3).forEach(rp => {
      const actions = [];
      if (rp.can_read) actions.push('READ');
      if (rp.can_create) actions.push('CREATE');
      if (rp.can_update) actions.push('UPDATE');
      if (rp.can_approve) actions.push('APPROVE');
      console.log(`   - ${rp.permission.name}: ${actions.join(', ')}`);
    });
  }

  // Toutes les ressources dans le système
  const resourceCounts = await prisma.permission.groupBy({
    by: ['resource'],
    _count: true
  });

  console.log(`\n🗂️ TOUTES LES PERMISSIONS PAR RESSOURCE:`);
  resourceCounts.forEach(rc => {
    console.log(`   ${rc.resource}: ${rc._count._all} permissions`);
  });

  // Total général
  const totalPermissions = await prisma.permission.count();
  const totalRolePermissions = await prisma.rolePermission.count();

  console.log(`\n📈 TOTAUX GÉNÉRAUX:`);
  console.log(`   Total permissions: ${totalPermissions}`);
  console.log(`   Total relations rôle-permission: ${totalRolePermissions}`);
}

// Export et exécution
module.exports = { migratePaymentPermissions };

if (require.main === module) {
  migratePaymentPermissions().catch(error => {
    console.error('\n💥 ÉCHEC DE LA MIGRATION:', error);
    process.exit(1);
  });
}