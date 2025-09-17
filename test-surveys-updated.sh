#!/bin/bash

echo "🔍 DEBUG RBAC RAPIDE - IDENTIFICATION DU PROBLÈME"
echo "================================================="
echo ""

API_BASE="http://localhost:3000"

# 1. Connexion admin et extraction token
echo "1️⃣ Connexion admin..."
ADMIN_RESPONSE=$(curl -s -X POST "$API_BASE/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "login": "surveysadmin@test.com",0.
    0
    "password": "AdminTest123!"
  }')

ADMIN_TOKEN=$(echo "$ADMIN_RESPONSE" | jq -r '.tokens.accessToken // .accessToken // .access_token // empty' 2>/dev/null)

if [ -z "$ADMIN_TOKEN" ] || [ "$ADMIN_TOKEN" = "null" ]; then
  echo "❌ Échec extraction token"
  exit 1
fi

echo "✅ Token obtenu: ${ADMIN_TOKEN:0:50}..."
echo ""

# 2. Décodage JWT pour voir la structure
echo "2️⃣ Structure du JWT admin:"
JWT_PAYLOAD=$(echo "$ADMIN_TOKEN" | cut -d. -f2)
case $((${#JWT_PAYLOAD} % 4)) in
  2) JWT_PAYLOAD="${JWT_PAYLOAD}==" ;;
  3) JWT_PAYLOAD="${JWT_PAYLOAD}=" ;;
esac

echo "$JWT_PAYLOAD" | base64 -d 2>/dev/null | jq '.' 2>/dev/null || echo "Erreur décodage"
echo ""

# 3. Test endpoint profile pour voir la structure user complète
echo "3️⃣ Structure utilisateur via /users/profile:"
PROFILE_RESPONSE=$(curl -s -X GET "$API_BASE/users/profile" \
  -H "Authorization: Bearer $ADMIN_TOKEN")

echo "$PROFILE_RESPONSE" | jq '.' 2>/dev/null || echo "$PROFILE_RESPONSE"
echo ""

# 4. Test surveys avec erreur détaillée
echo "4️⃣ Test /surveys avec erreur détaillée:"
SURVEYS_RESPONSE=$(curl -s -w "HTTPCODE:%{http_code}" -X GET "$API_BASE/surveys" \
  -H "Authorization: Bearer $ADMIN_TOKEN")

HTTP_CODE=$(echo "$SURVEYS_RESPONSE" | grep -o "HTTPCODE:[0-9]*" | cut -d: -f2)
RESPONSE_BODY=$(echo "$SURVEYS_RESPONSE" | sed 's/HTTPCODE:[0-9]*$//')

echo "Code HTTP: $HTTP_CODE"
echo "Réponse: $RESPONSE_BODY" | jq '.' 2>/dev/null || echo "$RESPONSE_BODY"
echo ""

# 5. Vérifications SQL à faire
echo "5️⃣ Requêtes SQL pour vérifier les données:"
echo ""
echo "-- Vérifier l'admin et son rôle"
echo "SELECT u.id, u.email, u.role_id, r.name as role_name, r.key"
echo "FROM users u LEFT JOIN roles r ON u.role_id = r.id"
echo "WHERE u.email = 'surveysadmin@test.com';"
echo ""
echo "-- Vérifier les permissions surveys de l'admin"
echo "SELECT p.resource, p.key as permission_key, rp.can_read, rp.can_create"
echo "FROM users u"
echo "JOIN roles r ON u.role_id = r.id"
echo "JOIN role_permissions rp ON r.id = rp.role_id"
echo "JOIN permissions p ON rp.permission_id = p.id"
echo "WHERE u.email = 'surveysadmin@test.com' AND p.resource = 'surveys';"
echo ""

# 6. Diagnostic du problème probable
echo "6️⃣ DIAGNOSTIC PROBABLE:"
echo "======================"
echo "✅ Token admin valide"
echo "❌ RBACGuard rejette avec 'Utilisateur non authentifié ou sans rôle'"
echo ""
echo "🔍 Problèmes possibles:"
echo "• Le JWT ne contient pas les bonnes informations de rôle"
echo "• Le RBACGuard cherche une structure différente"
echo "• Les permissions ne sont pas correctement liées"
echo "• Le décorateur @RequirePermissions utilise un mauvais format"
echo ""
echo "💡 ACTIONS RECOMMANDÉES:"
echo "1. Vérifiez le contenu du JWT ci-dessus"
echo "2. Exécutez les requêtes SQL pour vérifier les permissions"
echo "3. Regardez votre fichier RBACGuard pour voir ce qu'il attend"
echo "4. Vérifiez le décorateur @RequirePermissions dans surveys.controller.ts"
echo ""
echo "✨ Debug terminé ! Partagez les résultats JWT et SQL."
