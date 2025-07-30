-- Attribution des permissions admin pour surveysadmin@test.com

-- 1. S'assurer que le rôle admin existe
INSERT INTO roles (name, description, key, is_active, priority, created_at, updated_at)
VALUES ('Admin Surveys', 'Administrateur pour les tests surveys', 'admin', true, 100, NOW(), NOW())
ON CONFLICT (key) DO UPDATE SET
    is_active = true,
    priority = 100,
    updated_at = NOW();

-- 2. Attribuer le rôle admin à l'utilisateur
UPDATE users SET
    role_id = (SELECT id FROM roles WHERE key = 'admin'),
    status = 'active',
    email_verified = true,
    phone_verified = true,
    failed_login_attempts = 0,
    account_locked_until = NULL,
    updated_at = NOW()
WHERE email = 'surveysadmin@test.com';

-- 3. Créer toutes les permissions surveys nécessaires
INSERT INTO permissions (name, key, resource, description, is_active, created_at, updated_at) VALUES
    ('Surveys Read', 'surveys:read', 'surveys', 'Voir les sondages', true, NOW(), NOW()),
    ('Surveys Create', 'surveys:create', 'surveys', 'Créer des sondages', true, NOW(), NOW()),
    ('Surveys Update', 'surveys:update', 'surveys', 'Modifier des sondages', true, NOW(), NOW()),
    ('Surveys Delete', 'surveys:delete', 'surveys', 'Supprimer des sondages', true, NOW(), NOW()),
    ('Analytics Read', 'analytics:read', 'analytics', 'Voir les analytics', true, NOW(), NOW()),
    ('Analytics Create', 'analytics:create', 'analytics', 'Créer des rapports', true, NOW(), NOW())
ON CONFLICT (key) DO UPDATE SET
    is_active = true,
    updated_at = NOW();

-- 4. Attribuer toutes les permissions au rôle admin
INSERT INTO role_permissions (
    role_id, permission_id,
    can_create, can_read, can_update, can_delete,
    can_export, can_approve, can_publish,
    is_active, created_at, updated_at
)
SELECT
    r.id as role_id,
    p.id as permission_id,
    true, true, true, true,
    true, true, true,
    true, NOW(), NOW()
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'admin'
  AND p.resource IN ('surveys', 'analytics')
  AND p.is_active = true
ON CONFLICT (role_id, permission_id) DO UPDATE SET
    can_create = true,
    can_read = true,
    can_update = true,
    can_delete = true,
    can_export = true,
    can_approve = true,
    can_publish = true,
    is_active = true,
    updated_at = NOW();

-- 5. Vérification
SELECT
    'ADMIN SURVEYS CONFIGURÉ' as titre,
    u.email,
    r.name as role_name,
    COUNT(rp.id) as permissions_count
FROM users u
LEFT JOIN roles r ON u.role_id = r.id
LEFT JOIN role_permissions rp ON r.id = rp.role_id AND rp.is_active = true
WHERE u.email = 'surveysadmin@test.com'
GROUP BY u.email, r.name;
