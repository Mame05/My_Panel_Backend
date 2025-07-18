// migration-scripts/fix-comments-likes.js
// Correction spécifique pour commentaires et likes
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

async function fixCommentsAndLikes() {
  console.log('🔧 CORRECTION COMMENTAIRES ET LIKES');
  console.log('='.repeat(50));

  try {
    // 1. Diagnostique d'abord
    await diagnoseComments();
    await diagnoseLikes();

    // 2. Corrections
    console.log('\n💬 CORRECTION: Commentaires');
    await fixComments();

    console.log('\n👍 CORRECTION: Likes');
    await fixLikes();

    // 3. Vérification finale
    await showFixedStats();

  } catch (error) {
    console.error('❌ Erreur:', error);
  } finally {
    await prisma.$disconnect();
  }
}

// DIAGNOSTIC COMMENTAIRES
async function diagnoseComments() {
  console.log('🔍 DIAGNOSTIC: Commentaires');
  const mysql_connection = await connectMySQL();

  try {
    // Analyser les types de commentaires
    const [commentTypes] = await mysql_connection.execute(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN survey_analysis_id IS NOT NULL THEN 1 ELSE 0 END) as on_analysis,
        SUM(CASE WHEN user_survey_id IS NOT NULL THEN 1 ELSE 0 END) as on_user_survey,
        SUM(CASE WHEN question_id IS NOT NULL THEN 1 ELSE 0 END) as on_question,
        SUM(CASE WHEN parent_id IS NOT NULL THEN 1 ELSE 0 END) as replies
      FROM comment WHERE etat = 1 AND message IS NOT NULL AND message != ''
    `);

    console.log(`   📊 Total commentaires: ${commentTypes[0].total}`);
    console.log(`   🧠 Sur analyses: ${commentTypes[0].on_analysis}`);
    console.log(`   🎯 Sur participations: ${commentTypes[0].on_user_survey}`);
    console.log(`   ❓ Sur questions: ${commentTypes[0].on_question}`);
    console.log(`   💬 Réponses: ${commentTypes[0].replies}`);

    // Vérifier si les analyses existent
    const [analysisCheck] = await mysql_connection.execute(`
      SELECT DISTINCT c.survey_analysis_id
      FROM comment c
      WHERE c.etat = 1 AND c.survey_analysis_id IS NOT NULL
      LIMIT 5
    `);

    console.log('\n   🔍 Vérification analyses:');
    for (const analysis of analysisCheck) {
      const exists = await prisma.surveyAnalysis.findFirst({
        where: { legacy_id: analysis.survey_analysis_id }
      });
      console.log(`      Analyse ${analysis.survey_analysis_id}: ${exists ? '✅ Existe' : '❌ Manquante'}`);
    }

  } finally {
    await mysql_connection.end();
  }
}

// DIAGNOSTIC LIKES
async function diagnoseLikes() {
  console.log('\n🔍 DIAGNOSTIC: Likes');
  const mysql_connection = await connectMySQL();

  try {
    // Vérifier liked_analyses
    const [likesAnalysis] = await mysql_connection.execute(`
      SELECT COUNT(*) as count FROM liked_analyses
    `);
    console.log(`   📊 Likes sur analyses: ${likesAnalysis[0].count}`);

    // Vérifier user_survey.liked
    const [likesSurvey] = await mysql_connection.execute(`
      SELECT COUNT(*) as count FROM user_survey WHERE etat = 1 AND liked = 1
    `);
    console.log(`   📊 Likes sur sondages: ${likesSurvey[0].count}`);

    // Vérifier quelques relations
    const [sampleLikes] = await mysql_connection.execute(`
      SELECT user_id, analysis_id FROM liked_analyses LIMIT 3
    `);

    console.log('\n   🔍 Vérification relations:');
    for (const like of sampleLikes) {
      const user = await prisma.user.findFirst({
        where: { legacy_id: like.user_id }
      });
      const analysis = await prisma.surveyAnalysis.findFirst({
        where: { legacy_id: like.analysis_id }
      });
      console.log(`      User ${like.user_id}: ${user ? '✅' : '❌'}, Analysis ${like.analysis_id}: ${analysis ? '✅' : '❌'}`);
    }

  } finally {
    await mysql_connection.end();
  }
}

// CORRECTION COMMENTAIRES
async function fixComments() {
  const mysql_connection = await connectMySQL();

  try {
    // Commencer par les commentaires sur analyses (plus fiables)
    const [comments] = await mysql_connection.execute(`
      SELECT c.id, c.survey_analysis_id, c.message, c.id_user_create,
             c.created_at, c.updated_at, c.like_count, c.parent_id
      FROM comment c
      INNER JOIN survey_analysis sa ON c.survey_analysis_id = sa.id
      WHERE c.etat = 1 AND c.message IS NOT NULL AND c.message != ''
        AND c.survey_analysis_id IS NOT NULL
      ORDER BY c.created_at ASC
    `);

    console.log(`📊 ${comments.length} commentaires sur analyses avec vérification`);

    let migrated = 0;
    let skipped = 0;

    for (const comment of comments) {
      try {
        // Vérifier utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: comment.id_user_create }
        });

        if (!user) {
          skipped++;
          continue;
        }

        // Vérifier analyse
        const analysis = await prisma.surveyAnalysis.findFirst({
          where: { legacy_id: comment.survey_analysis_id }
        });

        if (!analysis) {
          skipped++;
          continue;
        }

        // Vérifier si déjà migré
        const existing = await prisma.comment.findFirst({
          where: { legacy_id: comment.id }
        });

        if (existing) {
          skipped++;
          continue;
        }

        // Parent comment (optionnel)
        let parentId = null;
        if (comment.parent_id) {
          const parentComment = await prisma.comment.findFirst({
            where: { legacy_id: comment.parent_id }
          });
          parentId = parentComment?.id || null;
        }

        await prisma.comment.create({
          data: {
            legacy_id: comment.id,
            user_id: user.id,
            content: comment.message.trim(),
            target_type: 'survey_analysis',
            target_id: analysis.id,
            parent_id: parentId,
            depth: parentId ? 1 : 0,
            is_approved: true,
            is_flagged: false,
            like_count: comment.like_count || 0,
            reply_count: 0,
            created_at: new Date(comment.created_at),
            updated_at: new Date(comment.updated_at || comment.created_at),
          }
        });

        migrated++;
        if (migrated % 50 === 0) {
          console.log(`   📈 ${migrated} commentaires migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur commentaire ${comment.id}:`, error.message);
        skipped++;
      }
    }

    console.log(`✅ ${migrated} commentaires migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// CORRECTION LIKES
async function fixLikes() {
  const mysql_connection = await connectMySQL();

  try {
    // Seulement les likes sur analyses (plus sûr)
    const [likes] = await mysql_connection.execute(`
      SELECT la.id, la.user_id, la.analysis_id, la.created_at
      FROM liked_analyses la
      INNER JOIN survey_analysis sa ON la.analysis_id = sa.id
      ORDER BY la.created_at ASC
    `);

    console.log(`📊 ${likes.length} likes sur analyses avec vérification`);

    let migrated = 0;
    let skipped = 0;

    for (const like of likes) {
      try {
        // Vérifier utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: like.user_id }
        });

        if (!user) {
          skipped++;
          continue;
        }

        // Vérifier analyse
        const analysis = await prisma.surveyAnalysis.findFirst({
          where: { legacy_id: like.analysis_id }
        });

        if (!analysis) {
          skipped++;
          continue;
        }

        // Vérifier si déjà migré
        const existing = await prisma.like.findFirst({
          where: {
            user_id: user.id,
            target_type: 'survey_analysis',
            target_id: analysis.id
          }
        });

        if (existing) {
          skipped++;
          continue;
        }

        await prisma.like.create({
          data: {
            user_id: user.id,
            target_type: 'survey_analysis',
            target_id: analysis.id,
            created_at: new Date(like.created_at),
          }
        });

        migrated++;

      } catch (error) {
        console.error(`❌ Erreur like ${like.id}:`, error.message);
        skipped++;
      }
    }

    console.log(`✅ ${migrated} likes migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// STATISTIQUES CORRIGÉES
async function showFixedStats() {
  console.log('\n📊 STATISTIQUES APRÈS CORRECTION');
  console.log('='.repeat(40));

  const stats = {
    comments: await prisma.comment.count(),
    commentsOnAnalysis: await prisma.comment.count({ where: { target_type: 'survey_analysis' } }),
    likes: await prisma.like.count(),
    likesOnAnalysis: await prisma.like.count({ where: { target_type: 'survey_analysis' } }),
    surveyAnalyses: await prisma.surveyAnalysis.count(),
    paymentRequests: await prisma.paymentRequest.count(),
  };

  console.log(`💬 Commentaires: ${stats.comments} (${stats.commentsOnAnalysis} sur analyses)`);
  console.log(`👍 Likes: ${stats.likes} (${stats.likesOnAnalysis} sur analyses)`);
  console.log(`🧠 Analyses IA: ${stats.surveyAnalyses}`);
  console.log(`💰 Paiements: ${stats.paymentRequests}`);

  if (stats.surveyAnalyses > 0) {
    const engagementRate = Math.round((stats.commentsOnAnalysis / stats.surveyAnalyses) * 100) / 100;
    const likeRate = Math.round((stats.likesOnAnalysis / stats.surveyAnalyses) * 100) / 100;
    console.log(`📈 Engagement: ${engagementRate} commentaires/analyse, ${likeRate} likes/analyse`);
  }

  console.log('\n✅ CORRECTION TERMINÉE !');
}

if (require.main === module) {
  fixCommentsAndLikes().catch(console.error);
}
