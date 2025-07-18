// migration-scripts/precise-diagnostic.js
// Diagnostic précis pour comprendre les erreurs FK
const { PrismaClient } = require('@prisma/client');
const mysql = require('mysql2/promise');
require('dotenv').config();

const prisma = new PrismaClient();

async function connectMySQL() {
  return await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    user: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });
}

async function preciseDiagnostic() {
  console.log('🔍 DIAGNOSTIC PRÉCIS DES CONTRAINTES FK');
  console.log('='.repeat(60));

  try {
    // 1. Vérifier le schéma Prisma actuel
    await checkPrismaSchema();

    // 2. Problème spécifique avec les likes
    await diagnoseLikesProblem();

    // 3. Problème spécifique avec les commentaires
    await diagnoseCommentsProblem();

    // 4. Test d'insertion simple
    await testSimpleInsertions();

  } catch (error) {
    console.error('❌ Erreur diagnostic:', error);
  } finally {
    await prisma.$disconnect();
  }
}

// VÉRIFIER LE SCHÉMA PRISMA
async function checkPrismaSchema() {
  console.log('\n📋 VÉRIFICATION SCHÉMA PRISMA');
  console.log('-'.repeat(30));

  try {
    // Vérifier les tables existantes
    const users = await prisma.user.count();
    const surveys = await prisma.survey.count();
    const surveyAnalyses = await prisma.surveyAnalysis.count();
    const comments = await prisma.comment.count();
    const likes = await prisma.like.count();

    console.log(`✅ Users: ${users}`);
    console.log(`✅ Surveys: ${surveys}`);
    console.log(`✅ SurveyAnalyses: ${surveyAnalyses}`);
    console.log(`✅ Comments: ${comments}`);
    console.log(`✅ Likes: ${likes}`);

    // Tester une requête simple
    const sampleUser = await prisma.user.findFirst();
    const sampleAnalysis = await prisma.surveyAnalysis.findFirst();

    console.log(`\n📄 Échantillons:`);
    console.log(`   User: ${sampleUser ? `ID ${sampleUser.id}, Legacy ${sampleUser.legacy_id}` : 'Aucun'}`);
    console.log(`   Analysis: ${sampleAnalysis ? `ID ${sampleAnalysis.id}, Legacy ${sampleAnalysis.legacy_id}` : 'Aucune'}`);

  } catch (error) {
    console.error('❌ Erreur schéma Prisma:', error.message);
  }
}

// DIAGNOSTIQUER LES LIKES
async function diagnoseLikesProblem() {
  console.log('\n👍 DIAGNOSTIC LIKES');
  console.log('-'.repeat(20));

  const mysql_connection = await connectMySQL();

  try {
    // Prendre 3 likes qui échouent
    const [problemLikes] = await mysql_connection.execute(`
      SELECT la.id, la.user_id, la.analysis_id, la.created_at
      FROM liked_analyses la
      WHERE la.id IN (3523, 3524, 3526)
    `);

    console.log(`🔍 Analyse des likes qui échouent:`);

    for (const like of problemLikes) {
      console.log(`\n   📄 Like ${like.id}:`);
      console.log(`      user_id: ${like.user_id}`);
      console.log(`      analysis_id: ${like.analysis_id}`);

      // Vérifier si l'utilisateur existe dans Prisma
      const user = await prisma.user.findFirst({
        where: { legacy_id: like.user_id }
      });
      console.log(`      User dans Prisma: ${user ? `✅ ID ${user.id}` : '❌ NON TROUVÉ'}`);

      // Vérifier si l'analyse existe dans Prisma
      const analysis = await prisma.surveyAnalysis.findFirst({
        where: { legacy_id: like.analysis_id }
      });
      console.log(`      Analysis dans Prisma: ${analysis ? `✅ ID ${analysis.id}` : '❌ NON TROUVÉE'}`);

      // Vérifier si l'analyse existe dans MySQL
      const [mysqlAnalysis] = await mysql_connection.execute(
        'SELECT id FROM survey_analysis WHERE id = ?',
        [like.analysis_id]
      );
      console.log(`      Analysis dans MySQL: ${mysqlAnalysis.length > 0 ? '✅ EXISTE' : '❌ NON TROUVÉE'}`);
    }

  } finally {
    await mysql_connection.end();
  }
}

// DIAGNOSTIQUER LES COMMENTAIRES
async function diagnoseCommentsProblem() {
  console.log('\n💬 DIAGNOSTIC COMMENTAIRES');
  console.log('-'.repeat(25));

  const mysql_connection = await connectMySQL();

  try {
    // Statistiques commentaires
    const [commentStats] = await mysql_connection.execute(`
      SELECT
        COUNT(*) as total,
        COUNT(CASE WHEN survey_analysis_id IS NOT NULL THEN 1 END) as with_analysis,
        COUNT(CASE WHEN user_survey_id IS NOT NULL THEN 1 END) as with_user_survey
      FROM comment
      WHERE etat = 1 AND message IS NOT NULL AND message != ''
    `);

    console.log(`📊 Statistiques commentaires MySQL:`);
    console.log(`   Total: ${commentStats[0].total}`);
    console.log(`   Avec analysis_id: ${commentStats[0].with_analysis}`);
    console.log(`   Avec user_survey_id: ${commentStats[0].with_user_survey}`);

    // Prendre quelques commentaires sur analyses
    const [sampleComments] = await mysql_connection.execute(`
      SELECT c.id, c.survey_analysis_id, c.id_user_create, c.message
      FROM comment c
      WHERE c.etat = 1 AND c.survey_analysis_id IS NOT NULL
        AND c.message IS NOT NULL AND c.message != ''
      LIMIT 3
    `);

    console.log(`\n🔍 Échantillon commentaires sur analyses:`);

    for (const comment of sampleComments) {
      console.log(`\n   📄 Comment ${comment.id}:`);
      console.log(`      analysis_id: ${comment.survey_analysis_id}`);
      console.log(`      user_create: ${comment.id_user_create}`);
      console.log(`      message: "${comment.message.substring(0, 50)}..."`);

      // Vérifier utilisateur
      const user = await prisma.user.findFirst({
        where: { legacy_id: comment.id_user_create }
      });
      console.log(`      User dans Prisma: ${user ? `✅ ID ${user.id}` : '❌ NON TROUVÉ'}`);

      // Vérifier analyse
      const analysis = await prisma.surveyAnalysis.findFirst({
        where: { legacy_id: comment.survey_analysis_id }
      });
      console.log(`      Analysis dans Prisma: ${analysis ? `✅ ID ${analysis.id}` : '❌ NON TROUVÉE'}`);
    }

  } finally {
    await mysql_connection.end();
  }
}

// TEST D'INSERTIONS SIMPLES
async function testSimpleInsertions() {
  console.log('\n🧪 TEST D\'INSERTIONS SIMPLES');
  console.log('-'.repeat(30));

  try {
    // Test 1: Créer un commentaire simple
    const testUser = await prisma.user.findFirst();
    const testAnalysis = await prisma.surveyAnalysis.findFirst();

    if (testUser && testAnalysis) {
      console.log(`🧪 Test avec User ${testUser.id} et Analysis ${testAnalysis.id}`);

      try {
        // Vérifier si ce commentaire existe déjà
        const existingComment = await prisma.comment.findFirst({
          where: {
            user_id: testUser.id,
            target_type: 'survey_analysis',
            target_id: testAnalysis.id
          }
        });

        if (!existingComment) {
          const testComment = await prisma.comment.create({
            data: {
              user_id: testUser.id,
              content: 'Test comment',
              target_type: 'survey_analysis',
              target_id: testAnalysis.id,
              depth: 0,
              is_approved: true,
              is_flagged: false,
              like_count: 0,
              reply_count: 0,
            }
          });
          console.log(`✅ Test commentaire créé: ID ${testComment.id}`);

          // Supprimer le test
          await prisma.comment.delete({ where: { id: testComment.id } });
          console.log(`🗑️ Test commentaire supprimé`);
        } else {
          console.log(`ℹ️ Commentaire test déjà existant`);
        }

      } catch (error) {
        console.log(`❌ Erreur test commentaire: ${error.message}`);
      }

      // Test 2: Créer un like simple
      try {
        const existingLike = await prisma.like.findFirst({
          where: {
            user_id: testUser.id,
            target_type: 'survey_analysis',
            target_id: testAnalysis.id
          }
        });

        if (!existingLike) {
          const testLike = await prisma.like.create({
            data: {
              user_id: testUser.id,
              target_type: 'survey_analysis',
              target_id: testAnalysis.id,
            }
          });
          console.log(`✅ Test like créé: ID ${testLike.id}`);

          // Supprimer le test
          await prisma.like.delete({ where: { id: testLike.id } });
          console.log(`🗑️ Test like supprimé`);
        } else {
          console.log(`ℹ️ Like test déjà existant`);
        }

      } catch (error) {
        console.log(`❌ Erreur test like: ${error.message}`);
      }

    } else {
      console.log(`❌ Pas de données pour test (User: ${!!testUser}, Analysis: ${!!testAnalysis})`);
    }

  } catch (error) {
    console.error('❌ Erreur tests:', error.message);
  }
}

if (require.main === module) {
  preciseDiagnostic().catch(console.error);
}
