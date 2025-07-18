// check-remaining-tables.js
// Script pour analyser la structure des tables restantes
const mysql = require('mysql2/promise');
require('dotenv').config();

async function checkRemainingTables() {
  console.log('🔍 ANALYSE DES TABLES RESTANTES');
  console.log('='.repeat(60));

  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    user: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE
  });

  try {
    // Tables restantes à analyser
    const remainingTables = [
      'badge',
      'user_badge',
      'survey_analysis',
      'comment',
      'liked_analyses',
      'mobile_money_actor',
      'payment',
      'participant',
      'xp_settings',
      'notification',
      'notification_setting'
    ];

    for (const tableName of remainingTables) {
      await analyzeTable(connection, tableName);
    }

  } finally {
    await connection.end();
  }
}

async function analyzeTable(connection, tableName) {
  try {
    console.log(`\n📋 TABLE: ${tableName.toUpperCase()}`);
    console.log('-'.repeat(50));

    // 1. Structure de la table
    const [columns] = await connection.execute(`DESCRIBE ${tableName}`);
    console.log('🔧 STRUCTURE:');
    columns.forEach(col => {
      const keyInfo = col.Key ? `[${col.Key}]` : '';
      const nullInfo = col.Null === 'YES' ? '(nullable)' : '(required)';
      console.log(`   ${col.Field.padEnd(25)} ${col.Type.padEnd(20)} ${nullInfo} ${keyInfo}`);
    });

    // 2. Nombre d'enregistrements
    const [totalCount] = await connection.execute(`SELECT COUNT(*) as count FROM ${tableName}`);
    let activeCount = { count: 0 };

    try {
      const [active] = await connection.execute(`SELECT COUNT(*) as count FROM ${tableName} WHERE etat = 1`);
      activeCount = active[0];
    } catch (error) {
      // Pas de colonne etat
      activeCount = totalCount[0];
    }

    console.log(`📊 DONNÉES: ${activeCount.count} actifs / ${totalCount[0].count} total`);

    // 3. Échantillon de données (3 premiers enregistrements)
    let sampleQuery = `SELECT * FROM ${tableName}`;
    if (columns.some(col => col.Field === 'etat')) {
      sampleQuery += ` WHERE etat = 1`;
    }
    sampleQuery += ` LIMIT 3`;

    const [sample] = await connection.execute(sampleQuery);

    if (sample.length > 0) {
      console.log('💡 ÉCHANTILLON:');
      sample.forEach((row, index) => {
        console.log(`   📄 Enregistrement ${index + 1}:`);
        Object.entries(row).forEach(([key, value]) => {
          let displayValue = value;
          if (typeof value === 'string' && value.length > 50) {
            displayValue = value.substring(0, 47) + '...';
          }
          if (value === null) {
            displayValue = 'NULL';
          }
          console.log(`      ${key}: ${displayValue}`);
        });
        console.log('');
      });
    } else {
      console.log('💡 ÉCHANTILLON: Aucune donnée trouvée');
    }

    // 4. Analyse de compatibilité avec Prisma
    console.log('🎯 COMPATIBILITÉ PRISMA:');
    analyzeCompatibility(tableName, columns, activeCount.count);

  } catch (error) {
    console.log(`❌ Erreur pour ${tableName}: ${error.message}`);
  }
}

function analyzeCompatibility(tableName, columns, recordCount) {
  const columnNames = columns.map(col => col.Field);

  switch (tableName) {
    case 'badge':
      console.log('   🏆 Badge System:');
      console.log(`      ✅ Colonnes requises: ${columnNames.includes('id') ? 'id ✓' : 'id ✗'}, ${columnNames.includes('name') ? 'name ✓' : 'name ✗'}`);
      console.log(`      🔧 Colonnes optionnelles: ${columnNames.includes('description') ? 'description ✓' : 'description ✗'}, ${columnNames.includes('icon') ? 'icon ✓' : 'icon ✗'}, ${columnNames.includes('color') ? 'color ✓' : 'color ✗'}`);
      console.log(`      📊 Données: ${recordCount} badges → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'user_badge':
      console.log('   🎖️ User Badge Relations:');
      console.log(`      ✅ Relations: ${columnNames.includes('user_id') ? 'user_id ✓' : 'user_id ✗'}, ${columnNames.includes('badge_id') ? 'badge_id ✓' : 'badge_id ✗'}`);
      console.log(`      📊 Données: ${recordCount} attributions → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'survey_analysis':
      console.log('   🧠 AI Analysis:');
      console.log(`      ✅ Colonnes requises: ${columnNames.includes('survey_id') ? 'survey_id ✓' : 'survey_id ✗'}, ${columnNames.includes('title') ? 'title ✓' : 'title ✗'}, ${columnNames.includes('content') ? 'content ✓' : 'content ✗'}`);
      console.log(`      🤖 IA: ${columnNames.includes('ai_generated') ? 'ai_generated ✓' : 'ai_generated ✗'}`);
      console.log(`      📊 Données: ${recordCount} analyses → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'comment':
      console.log('   💬 Comments System:');
      console.log(`      ✅ Colonnes requises: ${columnNames.includes('user_id') ? 'user_id ✓' : 'user_id ✗'}, ${columnNames.includes('content') ? 'content ✓' : 'content ✗'}`);
      console.log(`      🔗 Relations: ${columnNames.includes('user_survey_id') ? 'user_survey_id ✓' : 'user_survey_id ✗'}, ${columnNames.includes('question_id') ? 'question_id ✓' : 'question_id ✗'}`);
      console.log(`      📊 Données: ${recordCount} commentaires → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'liked_analyses':
      console.log('   👍 Likes System:');
      console.log(`      ✅ Relations: ${columnNames.includes('user_id') ? 'user_id ✓' : 'user_id ✗'}, ${columnNames.includes('analysis_id') ? 'analysis_id ✓' : 'analysis_id ✗'}`);
      console.log(`      📊 Données: ${recordCount} likes → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'mobile_money_actor':
      console.log('   💳 Payment Methods:');
      console.log(`      ✅ Colonnes: ${columnNames.includes('name') ? 'name ✓' : 'name ✗'}, ${columnNames.includes('provider') ? 'provider ✓' : 'provider ✗'}`);
      console.log(`      📊 Données: ${recordCount} moyens de paiement → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'payment':
      console.log('   💰 Payments:');
      console.log(`      ✅ Colonnes: ${columnNames.includes('amount') ? 'amount ✓' : 'amount ✗'}, ${columnNames.includes('status') ? 'status ✓' : 'status ✗'}`);
      console.log(`      🔗 Relations: ${columnNames.includes('participant_id') ? 'participant_id ✓' : 'participant_id ✗'}`);
      console.log(`      📊 Données: ${recordCount} paiements → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'participant':
      console.log('   👤 Payment Participants:');
      console.log(`      ✅ Relations: ${columnNames.includes('user_id') ? 'user_id ✓' : 'user_id ✗'}`);
      console.log(`      💳 Paiement: ${columnNames.includes('mobile_money_actor_id') ? 'mobile_money_actor_id ✓' : 'mobile_money_actor_id ✗'}`);
      console.log(`      📊 Données: ${recordCount} participants → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    case 'xp_settings':
      console.log('   ⚙️ XP Configuration:');
      console.log(`      ✅ Colonnes: ${columnNames.includes('action_type') ? 'action_type ✓' : 'action_type ✗'}, ${columnNames.includes('xp_amount') ? 'xp_amount ✓' : 'xp_amount ✗'}`);
      console.log(`      📊 Données: ${recordCount} paramètres → ${recordCount > 0 ? 'MIGRABLE' : 'VIDE'}`);
      break;

    default:
      console.log(`      📋 Table générique avec ${columns.length} colonnes`);
      console.log(`      📊 ${recordCount} enregistrements disponibles`);
  }
}

// Fonction pour générer un rapport de recommandations
async function generateMigrationRecommendations() {
  console.log('\n💡 RECOMMANDATIONS DE MIGRATION');
  console.log('='.repeat(60));

  console.log('🔴 HAUTE PRIORITÉ (Recommandé):');
  console.log('   🏆 badge + user_badge → Système de gamification');
  console.log('   🧠 survey_analysis → Analyses IA (valeur ajoutée)');
  console.log('   💬 comment → Engagement utilisateurs');
  console.log('   👍 liked_analyses → Interactions sociales');

  console.log('\n🟡 MOYENNE PRIORITÉ (Selon besoins):');
  console.log('   💰 payment + participant + mobile_money_actor → Système de paiement');
  console.log('   ⚙️ xp_settings → Configuration gamification');

  console.log('\n🟢 BASSE PRIORITÉ (Plus tard):');
  console.log('   📧 notification → Peut être reconfiguré manuellement');
  console.log('   ⚙️ notification_setting → Configuration système');

  console.log('\n🎯 PLAN SUGGÉRÉ:');
  console.log('   1. Migrer badge + user_badge (gamification)');
  console.log('   2. Migrer survey_analysis + comment + liked_analyses (social)');
  console.log('   3. Décider pour les paiements selon utilisation');
  console.log('   4. XP settings et notifications en dernier');
}

// Lancer l'analyse
checkRemainingTables()
  .then(() => generateMigrationRecommendations())
  .catch(console.error);
