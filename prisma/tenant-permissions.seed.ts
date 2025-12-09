// prisma/seeds/tenant-permissions.seed.ts
// ================================================================
// SEED - Permissions pour le module Tenants (Admin)
// ================================================================

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Permissions pour la gestion des tenants
 */
const TENANT_PERMISSIONS = [
  {
    key: 'tenants_read',
    name: 'Voir les tenants',
    resource: 'tenants',
    description: 'Permet de visualiser la liste des tenants et leurs détails',
  },
  {
    key: 'tenants_create',
    name: 'Créer des tenants',
    resource: 'tenants',
    description: 'Permet de créer de nouveaux tenants (marques blanches)',
  },
  {
    key: 'tenants_update',
    name: 'Modifier les tenants',
    resource: 'tenants',
    description: 'Permet de modifier les tenants existants (thème, settings, modules, navigation)',
  },
  {
    key: 'tenants_delete',
    name: 'Supprimer les tenants',
    resource: 'tenants',
    description: 'Permet de supprimer des tenants',
  },
  {
    key: 'tenants_export',
    name: 'Exporter les données tenants',
    resource: 'tenants',
    description: 'Permet d\'exporter les données des tenants',
  },
];

/**
 * Configuration des permissions par rôle
 */
const ROLE_PERMISSIONS: Record<string, {
  can_create: boolean;
  can_read: boolean;
  can_update: boolean;
  can_delete: boolean;
  can_export: boolean;
}> = {
  // Super Admin - Tous les droits
  super_admin: {
    can_create: true,
    can_read: true,
    can_update: true,
    can_delete: true,
    can_export: true,
  },
  // Admin - Lecture et modification, pas de suppression
  admin: {
    can_create: false,
    can_read: true,
    can_update: true,
    can_delete: false,
    can_export: true,
  },
  // Manager - Lecture seule
  manager: {
    can_create: false,
    can_read: true,
    can_update: false,
    can_delete: false,
    can_export: false,
  },
};

async function seedTenantPermissions() {
  console.log('🔐 Seeding tenant permissions...');

  // 1. Créer les permissions
  for (const perm of TENANT_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: {
        name: perm.name,
        description: perm.description,
      },
      create: {
        key: perm.key,
        name: perm.name,
        resource: perm.resource,
        description: perm.description,
        is_active: true,
      },
    });
    console.log(`  ✅ Permission: ${perm.key}`);
  }

  // 2. Récupérer la permission principale
  const tenantPermission = await prisma.permission.findUnique({
    where: { key: 'tenants_read' },
  });

  if (!tenantPermission) {
    console.error('❌ Permission tenants_read not found');
    return;
  }

  // 3. Associer aux rôles
  for (const [roleKey, permissions] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.findUnique({
      where: { key: roleKey },
    });

    if (!role) {
      console.log(`  ⚠️ Role ${roleKey} not found, skipping...`);
      continue;
    }

    // Créer ou mettre à jour la permission pour ce rôle
    await prisma.rolePermission.upsert({
      where: {
        role_id_permission_id: {
          role_id: role.id,
          permission_id: tenantPermission.id,
        },
      },
      update: permissions,
      create: {
        role_id: role.id,
        permission_id: tenantPermission.id,
        ...permissions,
        is_active: true,
      },
    });

    console.log(`  ✅ Role ${roleKey}: ${JSON.stringify(permissions)}`);
  }

  console.log('✅ Tenant permissions seeded successfully!');
}

// Exécuter si appelé directement
if (require.main === module) {
  seedTenantPermissions()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
}

export { seedTenantPermissions };
