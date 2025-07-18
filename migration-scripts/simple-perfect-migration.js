// migration-scripts/simple-perfect-migration.js
// Script complet de migration simple et parfait - Relations directes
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

// PAIEMENTS SIMPLES - Utiliser id_user directement
async function migratePaymentsSimple() {
  console.log('💰 Migration des paiements panélistes (SIMPLE)...');
  const mysql_connection = await connectMySQL();

  try {
    // SIMPLE: Prendre seulement les paiements avec id_user (panélistes)
    const [payments] = await mysql_connection.execute(`
      SELECT id, reference, amount, mark, date_paiement, mobile_money_actor_id,
             state_paiement, created_at, updated_at, validated_at, canceled_at,
             firstname, lastname, phone, transaction_id, id_user
      FROM payment
      WHERE etat = 1 AND id_user IS NOT NULL
      ORDER BY created_at ASC
    `);

    console.log(`📊 ${payments.length} paiements panélistes trouvés`);

    let migrated = 0;
    let skipped = 0;

    for (const payment of payments) {
      try {
        // SIMPLE: Chercher l'utilisateur par id_user directement
        const user = await prisma.user.findFirst({
          where: { legacy_id: payment.id_user }
        });

        if (!user) {
          console.log(`⚠️ User non trouvé: ${payment.id_user}`);
          skipped++;
          continue;
        }

        // Vérifier la méthode de paiement
        const paymentMethod = await prisma.paymentMethod.findFirst({
          where: { legacy_id: payment.mobile_money_actor_id }
        });

        if (!paymentMethod) {
          skipped++;
          continue;
        }

        // Vérifier si déjà migré
        const existing = await prisma.paymentRequest.findFirst({
          where: { legacy_id: payment.id }
        });

        if (existing) {
          skipped++;
          continue;
        }

        // Mapper le statut (selon votre CodeStatus.php)
        let status = 'pending';
        if (payment.state_paiement === 3) status = 'completed';      // PAYMENT_EFFECTUATED
        else if (payment.state_paiement === 1) status = 'cancelled'; // PAYMENT_CANCELED
        else if (payment.state_paiement === 4) status = 'failed';    // PAYMENT_REJECT
        else if (payment.state_paiement === 2) status = 'processing';// PAYMENT_VALIDATED

        // Informations du destinataire
        const recipientInfo = {
          name: `${payment.firstname} ${payment.lastname}`.trim(),
          phone: payment.phone,
          type: 'panelist'
        };

        const metadata = {
          legacy_payment_id: payment.id,
          transaction_id: payment.transaction_id || '',
          mark_equivalent: payment.mark || 0,
          payment_type: 'panelist'
        };

        await prisma.paymentRequest.create({
          data: {
            legacy_id: payment.id,
            user_id: user.id,
            payment_method_id: paymentMethod.id,
            amount_requested: Math.round((payment.amount || 0) * 100),
            amount_final: Math.round((payment.amount || 0) * 100),
            fees: 0,
            recipient_info: recipientInfo,
            reference: payment.reference || `PAY_${payment.id}`,
            external_ref: payment.transaction_id || null,
            status: status,
            metadata: metadata,
            requested_at: new Date(payment.created_at),
            processed_at: payment.validated_at ? new Date(payment.validated_at) : null,
            completed_at: status === 'completed' ?
              (payment.validated_at ? new Date(payment.validated_at) : new Date(payment.updated_at)) : null,
          }
        });

        migrated++;
        if (migrated % 10 === 0) {
          console.log(`   📈 ${migrated} paiements migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur payment ${payment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} paiements panélistes migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// COMMENTAIRES CORRECTS - Selon votre logique métier
async function migrateCommentsCorrect() {
  console.log('💬 Migration des commentaires (LOGIQUE MÉTIER)...');
  const mysql_connection = await connectMySQL();

  try {
    const [comments] = await mysql_connection.execute(`
      SELECT id, user_survey_id, survey_analysis_id, question_id, parent_id,
             message, id_user_create, created_at, updated_at, like_count
      FROM comment
      WHERE etat = 1 AND message IS NOT NULL AND message != ''
      ORDER BY created_at ASC
    `);

    console.log(`📊 ${comments.length} commentaires trouvés`);

    let migrated = 0;
    let skipped = 0;
    let onSurveyAnalysis = 0;
    let onUserSurvey = 0;

    for (const comment of comments) {
      try {
        // Chercher l'utilisateur créateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: comment.id_user_create }
        });

        if (!user) {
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

        // Déterminer le target selon votre logique
        let targetType = null;
        let targetId = null;

        // PRIORITÉ 1: Commentaires sur analyses (direct)
        if (comment.survey_analysis_id) {
          const analysis = await prisma.surveyAnalysis.findFirst({
            where: { legacy_id: comment.survey_analysis_id }
          });
          if (analysis) {
            targetType = 'survey_analysis';
            targetId = analysis.id;
            onSurveyAnalysis++;
          }
        }

        // PRIORITÉ 2: Commentaires sur sondages (via user_survey)
        if (!targetType && comment.user_survey_id) {
          const userSurvey = await prisma.userSurvey.findFirst({
            where: { legacy_id: comment.user_survey_id }
          });
          if (userSurvey) {
            targetType = 'user_survey';
            targetId = userSurvey.id;
            onUserSurvey++;
          }
        }

        if (!targetType || !targetId) {
          skipped++;
          continue;
        }

        // Parent comment (pour les réponses)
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
            target_type: targetType,
            target_id: targetId,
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
        if (migrated % 100 === 0) {
          console.log(`   📈 ${migrated} commentaires migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur commentaire ${comment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} commentaires migrés, ${skipped} ignorés`);
    console.log(`   🧠 Sur analyses: ${onSurveyAnalysis}`);
    console.log(`   🎯 Sur participations: ${onUserSurvey}`);

  } finally {
    await mysql_connection.end();
  }
}

// LIKES CORRECTS - Selon votre logique métier (user_survey.liked = 1)
async function migrateLikesCorrect() {
  console.log('👍 Migration des likes (LOGIQUE MÉTIER)...');
  const mysql_connection = await connectMySQL();

  try {
    // OPTION 1: Likes sur analyses (table liked_analyses)
    const [analysisLikes] = await mysql_connection.execute(`
      SELECT id, user_id, analysis_id, created_at
      FROM liked_analyses ORDER BY created_at ASC
    `);

    console.log(`📊 ${analysisLikes.length} likes sur analyses trouvés`);

    let migratedAnalysis = 0;
    let skippedAnalysis = 0;

    for (const like of analysisLikes) {
      try {
        const user = await prisma.user.findFirst({
          where: { legacy_id: like.user_id }
        });

        if (!user) {
          skippedAnalysis++;
          continue;
        }

        const analysis = await prisma.surveyAnalysis.findFirst({
          where: { legacy_id: like.analysis_id }
        });

        if (!analysis) {
          skippedAnalysis++;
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
          skippedAnalysis++;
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

        migratedAnalysis++;

      } catch (error) {
        console.error(`❌ Erreur like analyse ${like.id}:`, error.message);
      }
    }

    // OPTION 2: Likes sur sondages (via user_survey.liked = 1)
    const [surveyLikes] = await mysql_connection.execute(`
      SELECT us.id, us.user_id, us.survey_id, us.created_at
      FROM user_survey us
      WHERE us.etat = 1 AND us.liked = 1
      ORDER BY us.created_at ASC
    `);

    console.log(`📊 ${surveyLikes.length} likes sur sondages trouvés`);

    let migratedSurvey = 0;
    let skippedSurvey = 0;

    for (const like of surveyLikes) {
      try {
        const user = await prisma.user.findFirst({
          where: { legacy_id: like.user_id }
        });

        if (!user) {
          skippedSurvey++;
          continue;
        }

        const survey = await prisma.survey.findFirst({
          where: { legacy_id: like.survey_id }
        });

        if (!survey) {
          skippedSurvey++;
          continue;
        }

        // Vérifier si déjà migré
        const existing = await prisma.like.findFirst({
          where: {
            user_id: user.id,
            target_type: 'survey',
            target_id: survey.id
          }
        });

        if (existing) {
          skippedSurvey++;
          continue;
        }

        await prisma.like.create({
          data: {
            user_id: user.id,
            target_type: 'survey',
            target_id: survey.id,
            created_at: new Date(like.created_at),
          }
        });

        migratedSurvey++;

      } catch (error) {
        console.error(`❌ Erreur like sondage ${like.id}:`, error.message);
      }
    }

    console.log(`✅ ${migratedAnalysis} likes sur analyses migrés, ${skippedAnalysis} ignorés`);
    console.log(`✅ ${migratedSurvey} likes sur sondages migrés, ${skippedSurvey} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// MIGRATION FINALE SIMPLE
async function simplePerfectMigration() {
  console.log('🚀 MIGRATION SIMPLE ET PARFAITE');
  console.log('='.repeat(50));

  const startTime = Date.now();

  try {
    // Corriger seulement les parties qui ont échoué
    console.log('\n💰 CORRECTION: Paiements panélistes');
    await migratePaymentsSimple();

    console.log('\n💬 CORRECTION: Commentaires');
    await migrateCommentsCorrect();

    console.log('\n👍 CORRECTION: Likes');
    await migrateLikesCorrect();

    // Statistiques finales
    await showSimpleStats();

    const duration = Math.round((Date.now() - startTime) / 1000);
    console.log(`\n🎉 MIGRATION SIMPLE TERMINÉE EN ${duration} SECONDES !`);

  } catch (error) {
    console.error('❌ Erreur:', error);
  } finally {
    await prisma.$disconnect();
  }
}

async function showSimpleStats() {
  console.log('\n📊 STATISTIQUES FINALES SIMPLES');
  console.log('='.repeat(40));

  const stats = {
    users: await prisma.user.count(),
    activeUsers: await prisma.user.count({ where: { status: 'active' } }),
    surveys: await prisma.survey.count(),
    userSurveys: await prisma.userSurvey.count(),
    completedSurveys: await prisma.userSurvey.count({ where: { status: 'completed' } }),
    badges: await prisma.badge.count(),
    userBadges: await prisma.userBadge.count(),
    surveyAnalyses: await prisma.surveyAnalysis.count(),
    publishedAnalyses: await prisma.surveyAnalysis.count({ where: { is_published: true } }),
    comments: await prisma.comment.count(),
    commentsOnAnalysis: await prisma.comment.count({ where: { target_type: 'survey_analysis' } }),
    commentsOnSurvey: await prisma.comment.count({ where: { target_type: 'user_survey' } }),
    likes: await prisma.like.count(),
    likesOnAnalysis: await prisma.like.count({ where: { target_type: 'survey_analysis' } }),
    likesOnSurvey: await prisma.like.count({ where: { target_type: 'survey' } }),
    paymentRequests: await prisma.paymentRequest.count(),
    completedPayments: await prisma.paymentRequest.count({ where: { status: 'completed' } }),
  };

  console.log('👥 UTILISATEURS:');
  console.log(`   Total: ${stats.users} (${stats.activeUsers} actifs)`);

  console.log('\n📋 SONDAGES ET PARTICIPATIONS:');
  console.log(`   Sondages: ${stats.surveys}`);
  console.log(`   Participations: ${stats.userSurveys}`);
  console.log(`   Terminées: ${stats.completedSurveys}`);

  console.log('\n🏆 GAMIFICATION:');
  console.log(`   Badges: ${stats.badges}`);
  console.log(`   Badges attribués: ${stats.userBadges}`);

  console.log('\n🧠 ANALYSES IA:');
  console.log(`   Total: ${stats.surveyAnalyses}`);
  console.log(`   Publiées: ${stats.publishedAnalyses}`);

  console.log('\n💬 COMMENTAIRES:');
  console.log(`   Total: ${stats.comments}`);
  console.log(`   Sur analyses: ${stats.commentsOnAnalysis}`);
  console.log(`   Sur participations: ${stats.commentsOnSurvey}`);

  console.log('\n👍 LIKES:');
  console.log(`   Total: ${stats.likes}`);
  console.log(`   Sur analyses: ${stats.likesOnAnalysis}`);
  console.log(`   Sur sondages: ${stats.likesOnSurvey}`);

  console.log('\n💰 PAIEMENTS:');
  console.log(`   Total: ${stats.paymentRequests}`);
  console.log(`   Terminés: ${stats.completedPayments}`);

  // Montant des paiements
  const amounts = await prisma.paymentRequest.aggregate({
    _sum: { amount_requested: true },
    where: { status: 'completed' }
  });

  if (amounts._sum.amount_requested) {
    const totalFCFA = (amounts._sum.amount_requested / 100).toLocaleString();
    console.log(`   Montant total payé: ${totalFCFA} FCFA`);
  }

  // Métriques d'engagement
  console.log('\n📈 MÉTRIQUES D\'ENGAGEMENT:');
  if (stats.activeUsers > 0) {
    const engagementRate = Math.round((stats.completedSurveys / stats.activeUsers) * 100) / 100;
    console.log(`   Participations par utilisateur actif: ${engagementRate}`);
  }

  if (stats.userSurveys > 0) {
    const commentRate = Math.round((stats.comments / stats.userSurveys) * 100) / 100;
    console.log(`   Commentaires par participation: ${commentRate}`);
  }

  if (stats.surveyAnalyses > 0) {
    const likesPerAnalysis = Math.round((stats.likesOnAnalysis / stats.surveyAnalyses) * 100) / 100;
    console.log(`   Likes par analyse: ${likesPerAnalysis}`);
  }

  // Exemple d'utilisateur
  const sampleUser = await prisma.user.findFirst({
    where: {
      status: 'active',
      user_surveys: { some: { status: 'completed' } }
    },
    include: {
      user_surveys: {
        where: { status: 'completed' },
        take: 1
      }
    }
  });

  if (sampleUser) {
    console.log('\n🎭 EXEMPLE D\'UTILISATEUR:');
    console.log(`   👤 ${sampleUser.firstname} ${sampleUser.lastname}`);
    console.log(`   📧 ${sampleUser.email}`);
    console.log(`   ⚡ XP: ${sampleUser.xp}, Level: ${sampleUser.level}`);
    console.log(`   💰 Points: ${sampleUser.total_points}`);
    if (sampleUser.user_surveys.length > 0) {
      const responseCount = Object.keys(sampleUser.user_surveys[0].response_data || {}).length;
      console.log(`   💬 Dernière participation: ${responseCount} réponses`);
    }
  }

  console.log('\n🎯 RÉSUMÉ:');
  console.log('   ✅ Paiements panélistes: Relations directes id_user');
  console.log('   ✅ Commentaires: Logique métier respectée');
  console.log('   ✅ Likes: Analyses + Sondages (user_survey.liked)');
  console.log('   ✅ Migration simple et efficace terminée !');
}

module.exports = {
  simplePerfectMigration,
  migratePaymentsSimple,
  migrateCommentsCorrect,
  migrateLikesCorrect
};

if (require.main === module) {
  simplePerfectMigration().catch(console.error);
}
