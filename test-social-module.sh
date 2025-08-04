#!/bin/bash

# ========================================================================================
# SCRIPT DE TEST MODULE SOCIAL - HEADERS CORRIGÉS
# ========================================================================================

echo "🎯 TEST MODULE SOCIAL - HEADERS CORRIGÉS"
echo "========================================"

API_BASE="http://localhost:3000"
ADMIN_TOKEN=""
USER_TOKEN=""
TOTAL_TESTS=0
PASSED_TESTS=0
FAILED_TESTS=0

# Fonction de test CORRIGÉE avec headers appropriés
test_endpoint() {
  local name="$1"
  local method="$2"
  local endpoint="$3"
  local use_auth="$4"
  local data="$5"
  local expected_status="$6"

  TOTAL_TESTS=$((TOTAL_TESTS + 1))
  echo -n "[TEST $TOTAL_TESTS] $name... "

  # Construction des headers
  local headers=""
  if [ "$use_auth" = "true" ] && [ -n "$USER_TOKEN" ]; then
    headers="-H \"Authorization: Bearer $USER_TOKEN\""
  fi

  if [ "$method" = "GET" ]; then
    if [ "$use_auth" = "true" ] && [ -n "$USER_TOKEN" ]; then
      response=$(curl -s -w "%{http_code}" -H "Authorization: Bearer $USER_TOKEN" "$API_BASE$endpoint")
    else
      response=$(curl -s -w "%{http_code}" "$API_BASE$endpoint")
    fi
  else
    if [ "$use_auth" = "true" ] && [ -n "$USER_TOKEN" ]; then
      response=$(curl -s -w "%{http_code}" -X $method \
        -H "Authorization: Bearer $USER_TOKEN" \
        -H "Content-Type: application/json" \
        -d "$data" "$API_BASE$endpoint")
    else
      response=$(curl -s -w "%{http_code}" -X $method \
        -H "Content-Type: application/json" \
        -d "$data" "$API_BASE$endpoint")
    fi
  fi

  status_code="${response: -3}"
  body="${response%???}"

  if [ "$status_code" = "$expected_status" ]; then
    echo "✅ PASS ($status_code)"
    PASSED_TESTS=$((PASSED_TESTS + 1))
    if [ ${#body} -gt 120 ]; then
      echo "   📄 ${body:0:120}..."
    else
      echo "   📄 $body"
    fi
  else
    echo "❌ FAIL ($status_code, attendu: $expected_status)"
    FAILED_TESTS=$((FAILED_TESTS + 1))
    if [ ${#body} -gt 150 ]; then
      echo "   ❌ ${body:0:150}..."
    else
      echo "   ❌ $body"
    fi
  fi

  echo ""
}

# Fonction d'extraction JSON
extract_json_value() {
  local json="$1"
  local key="$2"
  echo "$json" | grep -o "\"$key\":[^,}]*" | head -1 | cut -d':' -f2 | tr -d '"' | tr -d ' ' | tr -d ','
}

# ===== AUTHENTIFICATION =====
echo "🔐 AUTHENTIFICATION"
echo "==================="

# Connexion admin
echo "Connexion admin..."
ADMIN_RESPONSE=$(curl -s -X POST "$API_BASE/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "login": "surveysadmin@test.com",
    "password": "AdminTest123!"
  }')

ADMIN_TOKEN=$(extract_json_value "$ADMIN_RESPONSE" "accessToken")

if [ -n "$ADMIN_TOKEN" ] && [ "$ADMIN_TOKEN" != "null" ]; then
  echo "✅ Admin connecté - Token: ${ADMIN_TOKEN:0:30}..."
  USER_TOKEN="$ADMIN_TOKEN"

  # Validation du token avec /users/me
  echo "Validation token..."
  VALIDATION_RESPONSE=$(curl -s -w "%{http_code}" \
    -H "Authorization: Bearer $USER_TOKEN" \
    "$API_BASE/users/me")

  VALIDATION_STATUS="${VALIDATION_RESPONSE: -3}"
  if [ "$VALIDATION_STATUS" = "200" ]; then
    echo "✅ Token validé avec succès"
    VALIDATION_BODY="${VALIDATION_RESPONSE%???}"
    USER_NAME=$(extract_json_value "$VALIDATION_BODY" "firstname")
    echo "   Utilisateur: $USER_NAME"
  else
    echo "❌ Validation token échouée ($VALIDATION_STATUS)"
    exit 1
  fi
else
  echo "❌ Échec connexion admin"
  exit 1
fi

echo ""

# ===== TEST MODULE SOCIAL =====
echo "🎯 VÉRIFICATION MODULE SOCIAL"
echo "============================="

# Test direct du module sans auth d'abord
echo "Test module Social (sans auth)..."
MODULE_TEST=$(curl -s -w "%{http_code}" "$API_BASE/social/stats")
MODULE_STATUS="${MODULE_TEST: -3}"
MODULE_BODY="${MODULE_TEST%???}"

echo "   Status: $MODULE_STATUS"
echo "   Response: ${MODULE_BODY:0:100}..."

if [ "$MODULE_STATUS" = "200" ]; then
  echo "✅ Module Social public accessible"
elif [ "$MODULE_STATUS" = "401" ]; then
  echo "⚠️ Module Social nécessite authentification (attendu)"
elif [ "$MODULE_STATUS" = "404" ]; then
  echo "❌ Module Social non trouvé - Vérifiez app.module.ts"
  exit 1
else
  echo "⚠️ Réponse inattendue: $MODULE_STATUS"
fi

echo ""

# ===== PHASE 1: STATISTIQUES =====
echo "📊 PHASE 1: STATISTIQUES"
echo "========================="

# 1. Statistiques globales (test si public ou privé)
test_endpoint "Stats sociales globales (sans auth)" "GET" "/social/stats" "false" "" "200"

# 2. Stats avec auth si échec précédent
if [ $FAILED_TESTS -gt 0 ]; then
  test_endpoint "Stats sociales globales (avec auth)" "GET" "/social/stats" "true" "" "200"
fi

# 3. Mes stats (nécessite auth)
test_endpoint "Mes stats sociales" "GET" "/social/stats/user" "true" "" "200"

# 4. Tendances engagement
test_endpoint "Tendances engagement" "GET" "/social/analytics/engagement-trends?days=7" "false" "" "200"

# 5. Si échec, retry avec auth
if [ $((TOTAL_TESTS - PASSED_TESTS)) -gt 2 ]; then
  test_endpoint "Tendances engagement (avec auth)" "GET" "/social/analytics/engagement-trends?days=7" "true" "" "200"
fi

# 6. Contenu populaire
test_endpoint "Contenu populaire" "GET" "/social/analytics/popular-content?limit=5" "false" "" "200"

# 7. Contenu trending
test_endpoint "Contenu trending" "GET" "/social/feed/trending?limit=5" "false" "" "200"

echo ""

# ===== PHASE 2: TESTS COMMENTAIRES =====
echo "💬 PHASE 2: TESTS COMMENTAIRES"
echo "==============================="

# Test avec ID fictif (peut échouer si analyse n'existe pas, mais teste la logique)
TEST_ANALYSIS_ID="1"

# 8. Créer commentaire
test_endpoint "Créer commentaire" "POST" "/social/comments" "true" \
  "{
    \"content\": \"Test commentaire module Social - super implémentation!\",
    \"targetType\": \"survey_analysis\",
    \"targetId\": $TEST_ANALYSIS_ID
  }" "201"

# 9. Récupérer commentaires
test_endpoint "Récupérer commentaires" "GET" \
  "/social/comments/survey_analysis/$TEST_ANALYSIS_ID?limit=10" "true" "" "200"

# 10. Stats commentaires
test_endpoint "Stats mes commentaires" "GET" "/social/comments/user/stats" "true" "" "200"

echo ""

# ===== PHASE 3: TESTS LIKES =====
echo "👍 PHASE 3: TESTS LIKES"
echo "========================"

# 11. Créer like
test_endpoint "Créer like" "POST" "/social/likes" "true" \
  "{
    \"targetType\": \"survey_analysis\",
    \"targetId\": $TEST_ANALYSIS_ID
  }" "201"

# 12. Vérifier like
test_endpoint "Vérifier like" "GET" \
  "/social/likes/check/survey_analysis/$TEST_ANALYSIS_ID" "true" "" "200"

# 13. Toggle like
test_endpoint "Toggle like" "POST" "/social/likes/toggle" "true" \
  "{
    \"targetType\": \"survey_analysis\",
    \"targetId\": $TEST_ANALYSIS_ID
  }" "200"

# 14. Mes likes
test_endpoint "Mes likes" "GET" "/social/likes/user?limit=5" "true" "" "200"

# 15. Stats likes
test_endpoint "Stats likes contenu" "GET" \
  "/social/likes/stats/survey_analysis/$TEST_ANALYSIS_ID" "false" "" "200"

echo ""

# ===== PHASE 4: FEED SOCIAL =====
echo "🌊 PHASE 4: FEED SOCIAL"
echo "======================="

# 16. Feed personnalisé
test_endpoint "Feed personnalisé" "GET" "/social/feed?limit=10" "true" "" "200"

# 17. Recommandations
test_endpoint "Recommandations" "GET" "/social/feed/recommendations?limit=3" "true" "" "200"

echo ""

# ===== PHASE 5: SÉCURITÉ =====
echo "🔒 PHASE 5: SÉCURITÉ"
echo "===================="

# 18. Sans auth (doit échouer)
test_endpoint "Commentaire sans auth (doit échouer)" "POST" "/social/comments" "false" \
  "{
    \"content\": \"Test sans auth\",
    \"targetType\": \"survey_analysis\",
    \"targetId\": 1
  }" "401"

# 19. Stats sans auth (doit échouer)
test_endpoint "Stats user sans auth (doit échouer)" "GET" "/social/stats/user" "false" "" "401"

# 20. Contenu invalide
test_endpoint "Commentaire invalide (doit échouer)" "POST" "/social/comments" "true" \
  "{
    \"content\": \"KO\",
    \"targetType\": \"survey_analysis\",
    \"targetId\": 1
  }" "400"

echo ""

# ===== TEST MANUEL SIMPLE =====
echo "🧪 TEST MANUEL SIMPLE"
echo "====================="

echo "Test direct stats avec curl..."
DIRECT_TEST=$(curl -s -w "%{http_code}" \
  -H "Authorization: Bearer $USER_TOKEN" \
  "$API_BASE/social/stats/user")

DIRECT_STATUS="${DIRECT_TEST: -3}"
DIRECT_BODY="${DIRECT_TEST%???}"

echo "Status: $DIRECT_STATUS"
echo "Response: ${DIRECT_BODY:0:200}..."

if [ "$DIRECT_STATUS" = "200" ]; then
  echo "✅ Test manuel réussi - Module Social fonctionne!"
else
  echo "❌ Test manuel échoué - Problème de configuration"
fi

echo ""

# ===== RÉSULTATS FINAUX =====
echo "🏁 RÉSULTATS FINAUX"
echo "==================="

SUCCESS_RATE=0
if [ $TOTAL_TESTS -gt 0 ]; then
  SUCCESS_RATE=$(( (PASSED_TESTS * 100) / TOTAL_TESTS ))
fi

echo "📊 STATISTIQUES:"
echo "   📋 Total tests: $TOTAL_TESTS"
echo "   ✅ Réussis: $PASSED_TESTS"
echo "   ❌ Échoués: $FAILED_TESTS"
echo "   📈 Taux de réussite: $SUCCESS_RATE%"
echo ""

if [ $SUCCESS_RATE -ge 70 ]; then
  echo "🎉 EXCELLENT ! Module Social opérationnel !"
elif [ $SUCCESS_RATE -ge 40 ]; then
  echo "✅ CORRECT - Module Social fonctionne avec ajustements"
else
  echo "⚠️ PROBLÈMES DÉTECTÉS"
  echo ""
  echo "🔧 ACTIONS SUGGÉRÉES:"
  echo "   1. Vérifiez que SocialModule est dans app.module.ts"
  echo "   2. Vérifiez les imports des services"
  echo "   3. Vérifiez les permissions RBAC"
  echo "   4. Testez manuellement un endpoint simple"
fi

echo ""
echo "🎯 COMMANDE TEST MANUEL:"
echo "curl -H \"Authorization: Bearer $USER_TOKEN\" \"$API_BASE/social/stats/user\""
