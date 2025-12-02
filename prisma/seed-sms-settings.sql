-- ===== prisma/seed-sms-settings.sql =====
-- Script pour initialiser les paramètres SMS dans la table app_settings

-- ============================================================================
-- PARAMÈTRES GÉNÉRAUX SMS
-- ============================================================================

-- Provider actif (lafricamobile ou afriksms)
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_active_provider', 'lafricamobile', 'string', 'Provider SMS actif (lafricamobile ou afriksms)', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET value = 'lafricamobile', updated_at = NOW();

-- Fallback activé
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_fallback_enabled', 'true', 'boolean', 'Active le fallback vers un autre provider en cas d''échec', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET value = 'true', updated_at = NOW();

-- Provider de fallback
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_fallback_provider', 'afriksms', 'string', 'Provider de fallback en cas d''échec du provider principal', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET value = 'afriksms', updated_at = NOW();

-- ============================================================================
-- L'AFRIQUE MOBILE (LAMPUSH)
-- ============================================================================

-- Actif
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_lam_active', 'true', 'boolean', 'L''Afrique Mobile provider actif', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET updated_at = NOW();

-- Account ID (à remplir avec vos credentials)
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_lam_account_id', '', 'string', 'L''Afrique Mobile Account ID (accountid)', false, NOW(), NOW())
  ON CONFLICT (key) DO NOTHING;

-- Password (à remplir avec vos credentials)
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_lam_password', '', 'string', 'L''Afrique Mobile Password', false, NOW(), NOW())
  ON CONFLICT (key) DO NOTHING;

-- API URL
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_lam_api_url', 'https://lampush-tls.lafricamobile.com/api', 'string', 'L''Afrique Mobile API URL', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET value = 'https://lampush-tls.lafricamobile.com/api', updated_at = NOW();

-- Sender par défaut (LAM en attendant la validation de vos senders)
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_lam_default_sender', 'LAM', 'string', 'L''Afrique Mobile Sender par défaut', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET updated_at = NOW();

-- Mapping des senders par indicatif pays (en attendant validation, tous sur LAM)
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES (
         'sms_lam_sender_mapping',
         '{"221":"LAM","225":"LAM","228":"LAM","223":"LAM","229":"LAM","226":"LAM","243":"LAM"}',
         'json',
         'L''Afrique Mobile mapping des senders par indicatif pays. Mettre à jour quand vos senders seront validés.',
         false,
         NOW(),
         NOW()
       )
  ON CONFLICT (key) DO UPDATE SET updated_at = NOW();

-- ============================================================================
-- AFRIKSMS
-- ============================================================================

-- Actif
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_afriksms_active', 'true', 'boolean', 'AfrikSMS provider actif', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET updated_at = NOW();

-- Client ID (vos credentials existants)
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_afriksms_client_id', '44625604', 'string', 'AfrikSMS Client ID', false, NOW(), NOW())
  ON CONFLICT (key) DO NOTHING;

-- API Key (vos credentials existants)
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_afriksms_api_key', 'cHPs2YD8eg3Z_B1fSZeKWrS5ENcVtcw1', 'string', 'AfrikSMS API Key', false, NOW(), NOW())
  ON CONFLICT (key) DO NOTHING;

-- Base URL
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_afriksms_base_url', 'https://api.afriksms.com/api/web/web_v1/outbounds/send', 'string', 'AfrikSMS Base URL', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET updated_at = NOW();

-- Sender par défaut
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES ('sms_afriksms_default_sender', 'AFRIKSURVEY', 'string', 'AfrikSMS Sender par défaut', false, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET updated_at = NOW();

-- Mapping des senders par indicatif pays
INSERT INTO app_settings (key, value, type, description, is_public, created_at, updated_at)
VALUES (
         'sms_afriksms_sender_mapping',
         '{"226":"PANEL BF","229":"PANEL BJ","221":"PANEL SN","228":"PANEL TG","225":"PANEL CI","223":"PANEL ML","224":"PANEL GN"}',
         'json',
         'AfrikSMS mapping des senders par indicatif pays',
         false,
         NOW(),
         NOW()
       )
  ON CONFLICT (key) DO UPDATE SET updated_at = NOW();

-- ============================================================================
-- VERIFICATION
-- ============================================================================

SELECT key, value, description FROM app_settings WHERE key LIKE 'sms_%' ORDER BY key;
