-- Script automatique de création admin complet
-- Généré le Tue Jul 29 10:20:55     2025

-- 1. Créer le rôle admin
INSERT INTO roles (name, description, key, is_active, priority, created_at, updated_at)
VALUES ('Admin', 'Administrateur système avec tous les droits', 'admin', true, 100, NOW(), NOW())
ON CONFLICT (key) DO UPDATE SET
    is_active = true,
    priority = 100,
    updated_at = NOW();

-- 2. Assigner le rôle admin à l'utilisateur
UPDATE users SET
    role_id = (SELECT id FROM roles WHERE key = 'admin'),
    status = 'active',
    email_verified = true,
    phone_verified = true,
    failed_login_attempts = 0,
    account_locked_until = NULL,
    updated_at = NOW()
WHERE email = 'admin@afriksurvey.com';

-- 3. Créer TOUTES les permissions nécessaires
INSERT INTO permissions (name, key, resource, description, is_active, created_at, updated_at) VALUES
    ('Users Read', 'users:read', 'users', 'Voir les utilisateurs', true, NOW(), NOW()),
    ('Users Create', 'users:create', 'users', 'Créer des utilisateurs', true, NOW(), NOW()),
    ('Users Update', 'users:update', 'users', 'Modifier les utilisateurs', true, NOW(), NOW()),
    ('Users Delete', 'users:delete', 'users', 'Supprimer les utilisateurs', true, NOW(), NOW()),
    ('Users Moderate', 'users:moderate', 'users', 'Modérer les utilisateurs', true, NOW(), NOW()),
    ('Analytics Read', 'analytics:read', 'analytics', 'Voir les statistiques', true, NOW(), NOW()),
    ('Analytics Create', 'analytics:create', 'analytics', 'Créer des rapports', true, NOW(), NOW()),
    ('Payments Read', 'payments:read', 'payments', 'Voir les paiements', true, NOW(), NOW()),
    ('Payments Create', 'payments:create', 'payments', 'Traiter les paiements', true, NOW(), NOW()),
    ('Surveys Read', 'surveys:read', 'surveys', 'Voir les sondages', true, NOW(), NOW()),
    ('Surveys Create', 'surveys:create', 'surveys', 'Créer des sondages', true, NOW(), NOW()),
    ('Surveys Update', 'surveys:update', 'surveys', 'Modifier des sondages', true, NOW(), NOW()),
    ('Surveys Delete', 'surveys:delete', 'surveys', 'Supprimer des sondages', true, NOW(), NOW())
ON CONFLICT (key) DO UPDATE SET
    is_active = true,
    updated_at = NOW();

-- 4. Assigner TOUTES les permissions au rôle admin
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
WHERE r.key = 'admin' AND p.is_active = true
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

-- 5. VERIFICATION FINALE
SELECT
    'VERIFICATION ADMIN' as titre,
    u.id as user_id,
    u.email,
    u.status,
    u.email_verified,
    r.name as role_name,
    COUNT(rp.id) as permissions_count
FROM users u
LEFT JOIN roles r ON u.role_id = r.id
LEFT JOIN role_permissions rp ON r.id = rp.role_id AND rp.is_active = true
WHERE u.email = 'admin@afriksurvey.com'
GROUP BY u.id, u.email, u.status, u.email_verified, r.name;

-- 6. LISTE DES PERMISSIONS ADMIN
SELECT
    'PERMISSIONS ADMIN' as titre,
    p.resource,
    p.key as permission,
    CASE
        WHEN rp.can_create THEN 'CREATE ' ELSE ''
    END ||
    CASE
        WHEN rp.can_read THEN 'READ ' ELSE ''
    END ||
    CASE
        WHEN rp.can_update THEN 'UPDATE ' ELSE ''
    END ||
    CASE
        WHEN rp.can_delete THEN 'DELETE ' ELSE ''
    END ||
    CASE
        WHEN rp.can_moderate THEN 'MODERATE ' ELSE ''
    END as actions_autorisees
FROM users u
JOIN roles r ON u.role_id = r.id
JOIN role_permissions rp ON r.id = rp.role_id AND rp.is_active = true
JOIN permissions p ON rp.permission_id = p.id AND p.is_active = true
WHERE u.email = 'admin@afriksurvey.com'
ORDER BY p.resource, p.key;
