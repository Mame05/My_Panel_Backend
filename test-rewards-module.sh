// ===== scripts/test-rewards-module.sh =====
/*
#!/bin/bash

# ========================================================================================
# SCRIPT DE TEST COMPLET - MODULE REWARDS
# ========================================================================================

echo "🎯 TESTS COMPLETS: MODULE REWARDS - SYSTÈME 1 POINT = 1 FCFA"
echo "================================================================="
echo "🎯 API: http://localhost:3000"
echo "📋 Focus: XP, Points, Badges, Attribution automatique"
echo "🔧 Système: 1 Point = 1 FCFA selon vos spécifications"
echo ""

API_BASE="http://localhost:3000"

# Connexions pour récupérer les tokens
echo "📋 PHASE 1: AUTHENTIFICATION ET RÉCUPÉRATION TOKENS"
echo "===================================================="

echo "🔐 Connexion admin..."
ADMIN_RES=$(curl -s -X POST "$API_BASE/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "login": "surveysadmin@test.com",
    "password": "AdminTest123!"
  }')

ADMIN_TOKEN=$(echo "$ADMIN_RES" | jq -r '.tokens.accessToken // empty')

if [ -n "$ADMIN_TOKEN" ]; then
    echo "✅ Token admin obtenu"
else
    echo "❌ Échec connexion admin"
    echo "Response: $ADMIN_RES"
    exit 1
fi

echo "🔐 Connexion utilisateur..."
USER_RES=$(curl -s -X POST "$API_BASE/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "login": "panelist.test@example.com",
    "password": "TestPass123!"
  }')

USER_TOKEN=$(echo "$USER_RES" | jq -r '.tokens.accessToken // empty')

if [ -n "$USER_TOKEN" ]; then
    echo "✅ Token utilisateur obtenu"
else
    echo "❌ Échec connexion utilisateur"
    echo "Response: $USER_RES"
fi

echo ""
echo "🎯 PHASE 2: TESTS PROFIL REWARDS UTILISATEUR"
echo "==========================================="

echo "👤 Test: Profil rewards utilisateur..."
PROFILE_RES=$(curl -s -X GET "$API_BASE/rewards/profile" \
  -H "Authorization: Bearer $USER_TOKEN")

echo "$PROFILE_RES" | jq '.user.level, .points.valueInFCFA, .badges.total'

if echo "$PROFILE_RES" | jq -e '.user.level' > /dev/null; then
    echo "✅ Profil rewards utilisateur - HTTP 200"
else
    echo "❌ Profil rewards - Expected 200, got error"
    echo "Response: $PROFILE_RES"
fi

echo ""
echo "⚡ PHASE 3: TESTS SYSTÈME XP"
echo "============================"

echo "📊 Test: Informations niveau utilisateur..."
LEVEL_RES=$(curl -s -X GET "$API_BASE/rewards/xp/level-info" \
  -H "Authorization: Bearer $USER_TOKEN")

if echo "$LEVEL_RES" | jq -e '.currentLevel' > /dev/null; then
    echo "✅ Informations niveau - HTTP 200"
    echo "   Niveau: $(echo "$LEVEL_RES" | jq '.currentLevel')"
    echo "   XP: $(echo "$LEVEL_RES" | jq '.currentXp')"
    echo "   Progression: $(echo "$LEVEL_RES" | jq '.progressPercent')%"
else
    echo "❌ Informations niveau - Expected 200, got error"
fi

echo "🎯 Test: Multiplicateur XP..."
MULT_RES=$(curl -s -X GET "$API_BASE/rewards/xp/multiplier" \
  -H "Authorization: Bearer $USER_TOKEN")

if echo "$MULT_RES" | jq -e '.multiplier' > /dev/null; then
    echo "✅ Multiplicateur XP - HTTP 200"
    echo "   Multiplicateur: $(echo "$MULT_RES" | jq '.multiplier')"
    echo "   Bonus: $(echo "$MULT_RES" | jq '.bonusPercent')%"
else
    echo "❌ Multiplicateur XP - Expected 200, got error"
fi

echo ""
echo "💰 PHASE 4: TESTS SYSTÈME POINTS (1 POINT = 1 FCFA)"
echo "=================================================="

echo "💳 Test: Solde points utilisateur..."
BALANCE_RES=$(curl -s -X GET "$API_BASE/rewards/points/balance" \
  -H "Authorization: Bearer $USER_TOKEN")

if echo "$BALANCE_RES" | jq -e '.available' > /dev/null; then
    echo "✅ Solde points - HTTP 200"
    echo "   Points disponibles: $(echo "$BALANCE_RES" | jq '.available') FCFA"
    echo "   Points totaux: $(echo "$BALANCE_RES" | jq '.total') FCFA"
else
    echo "❌ Solde points - Expected 200, got error"
fi

echo "📊 Test: Taux de conversion..."
RATE_RES=$(curl -s -X GET "$API_BASE/rewards/points/conversion-rate")

if echo "$RATE_RES" | jq -e '.rate' > /dev/null; then
    echo "✅ Taux conversion - HTTP 200"
    echo "   Taux: $(echo "$RATE_RES" | jq -r '.rate')"
    echo "   Description: $(echo "$RATE_RES" | jq -r '.description')"
else
    echo "❌ Taux conversion - Expected 200, got error"
fi

echo ""
echo "🏆 PHASE 5: TESTS SYSTÈME BADGES"
echo "==============================="

echo "🎖️ Test: Mes badges débloqués..."
BADGES_RES=$(curl -s -X GET "$API_BASE/rewards/badges/my-badges" \
  -H "Authorization: Bearer $USER_TOKEN")

if echo "$BADGES_RES" | jq -e '.total' > /dev/null; then
    echo "✅ Mes badges - HTTP 200"
    echo "   Total badges: $(echo "$BADGES_RES" | jq '.total')"
else
    echo "❌ Mes badges - Expected 200, got error"
fi

echo "📈 Test: Progression badges..."
PROGRESS_RES=$(curl -s -X GET "$API_BASE/rewards/badges/progress" \
  -H "Authorization: Bearer $USER_TOKEN")

if echo "$PROGRESS_RES" | jq -e 'length' > /dev/null; then
    BADGE_COUNT=$(echo "$PROGRESS_RES" | jq 'length')
    echo "✅ Progression badges - HTTP 200"
    echo "   Badges trackés: $BADGE_COUNT"
else
    echo "❌ Progression badges -
