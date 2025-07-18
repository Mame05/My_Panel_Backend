// migration-scripts/migrate-robust.js
// Migration robuste avec gestion d'erreurs complète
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

async function robustMigration() {
  console.log('🛡️ MIGRATION ROBUSTE AVEC GESTION D\'ERREURS');
  console.log('='.repeat(60));

  try {
    // Continuer seulement les parties qui ont échoué
    console.log('\n💬 Migration des commentaires (robuste)...');
    await migrateCommentsRobust();

    console.log('\n👍 Migration des likes (robuste)...');
    await migrateLikesRobust();

    console.log('\n💰 Migration des paiements (robuste)...');
    await migratePaymentsRobust();

    // Statistiques finales
    await showFinalStats();

  } catch (error) {
    console.error('❌ Erreur:', error);
  } finally {
    await prisma.$disconnect();
  }
}

// COMMENTAIRES ROBUSTES
async function migrateCommentsRobust() {
  const mysql_connection = await connectMySQL();

  try {
    const [comments] = await mysql_connection.execute(`
      SELECT id, user_survey_id, question_id, parent_id, message,
             id_user_create, created_at, updated_at, like_count, survey_analysis_id
      FROM comment WHERE etat = 1 ORDER BY created_at ASC
    `);

    console.log(`📊 ${comments.length} commentaires trouvés`);

    let migrated = 0;
    let skipped = 0;
    let errors = 0;

    for (const comment of comments) {
      try {
        // Vérifications préliminaires
        if (!comment.message || comment.message.trim() === '') {
          skipped++;
          continue;
        }

        // Trouver l'utilisateur créateur (avec vérification)
        const user = await prisma.user.findFirst({
          where: { legacy_id: comment.id_user_create }
        });

        if (!user) {
          console.log(`⚠️ Utilisateur non trouvé: ${comment.id_user_create}`);
          skipped++;
          continue;
        }

        // Déterminer le target polymorphique avec vérifications
        let targetType = null;
        let targetId = null;

        if (comment.survey_analysis_id) {
          const analysis = await prisma.surveyAnalysis.findFirst({
            where: { legacy_id: comment.survey_analysis_id }
          });
          if (analysis) {
            targetType = 'survey_analysis';
            targetId = analysis.id;
          }
        } else if (comment.user_survey_id) {
          const userSurvey = await prisma.userSurvey.findFirst({
            where: { legacy_id: comment.user_survey_id }
          });
          if (userSurvey) {
            targetType = 'user_survey';
            targetId = userSurvey.id;
          }
        } else if (comment.question_id) {
          // Essayer de trouver le survey via la question
          const [questionSurvey] = await mysql_connection.execute(
            'SELECT survey_id FROM question WHERE id = ? AND etat = 1',
            [comment.question_id]
          );

          if (questionSurvey.length > 0) {
            const survey = await prisma.survey.findFirst({
              where: { legacy_id: questionSurvey[0].survey_id }
            });
            if (survey) {
              targetType = 'survey';
              targetId = survey.id;
            }
          }
        }

        if (!targetType || !targetId) {
          console.log(`⚠️ Cible non trouvée pour commentaire ${comment.id}`);
          skipped++;
          continue;
        }

        // Trouver le parent comment avec vérification
        let parentId = null;
        if (comment.parent_id) {
          const parentComment = await prisma.comment.findFirst({
            where: { legacy_id: comment.parent_id }
          });
          parentId = parentComment?.id || null;
        }

        // Vérifier si le commentaire existe déjà
        const existingComment = await prisma.comment.findFirst({
          where: { legacy_id: comment.id }
        });

        if (existingComment) {
          skipped++;
          continue;
        }

        // Créer le commentaire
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
        if (migrated % 1000 === 0) {
          console.log(`   📈 ${migrated} commentaires migrés...`);
        }

      } catch (error) {
        errors++;
        if (errors <= 5) { // Montrer seulement les 5 premières erreurs
          console.error(`❌ Erreur commentaire ${comment.id}:`, error.message);
        }
      }
    }

    console.log(`✅ ${migrated} commentaires migrés, ${skipped} ignorés, ${errors} erreurs`);

  } finally {
    await mysql_connection.end();
  }
}

// LIKES ROBUSTES
async function migrateLikesRobust() {
  const mysql_connection = await connectMySQL();

  try {
    const [likes] = await mysql_connection.execute(`
      SELECT id, user_id, analysis_id, created_at
      FROM liked_analyses ORDER BY created_at ASC
    `);

    console.log(`📊 ${likes.length} likes trouvés`);

    let migrated = 0;
    let skipped = 0;

    for (const like of likes) {
      try {
        // Vérifier l'utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: like.user_id }
        });

        if (!user) {
          skipped++;
          continue;
        }

        // Vérifier l'analyse
        const analysis = await prisma.surveyAnalysis.findFirst({
          where: { legacy_id: like.analysis_id }
        });

        if (!analysis) {
          skipped++;
          continue;
        }

        // Vérifier si le like existe déjà
        const existingLike = await prisma.like.findFirst({
          where: {
            user_id: user.id,
            target_type: 'survey_analysis',
            target_id: analysis.id
          }
        });

        if (existingLike) {
          skipped++;
          continue;
        }

        // Créer le like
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
      }
    }

    console.log(`✅ ${migrated} likes migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// PAIEMENTS ROBUSTES
async function migratePaymentsRobust() {
  const mysql_connection = await connectMySQL();

  try {
    const [payments] = await mysql_connection.execute(`
      SELECT p.id, p.reference, p.amount, p.mark, p.date_paiement, p.mobile_money_actor_id,
             p.state_paiement, p.created_at, p.updated_at, p.validated_at, p.canceled_at,
             p.firstname, p.lastname, p.phone, p.transaction_id, p.participant_id
      FROM payment p
      WHERE p.etat = 1 AND p.participant_id IS NOT NULL
      ORDER BY p.created_at ASC
    `);

    console.log(`📊 ${payments.length} paiements avec participant trouvés`);

    let migrated = 0;
    let skipped = 0;

    for (const payment of payments) {
      try {
        // Trouver l'utilisateur via participant_id avec vérifications
        let userId = null;

        const [participant] = await mysql_connection.execute(
          'SELECT user_id, email, phone FROM participant WHERE id = ? AND etat = 1',
          [payment.participant_id]
        );

        if (participant.length > 0) {
          const participantData = participant[0];

          // Chercher l'utilisateur par user_id d'abord
          if (participantData.user_id) {
            const user = await prisma.user.findFirst({
              where: { legacy_id: participantData.user_id }
            });
            if (user) {
              userId = user.id;
            }
          }

          // Si pas trouvé, chercher par email/phone (avec vérifications NULL)
          if (!userId) {
            const whereConditions = [];

            if (participantData.email && participantData.email.trim() !== '') {
              whereConditions.push({ email: participantData.email.trim() });
            }

            if (participantData.phone && participantData.phone.trim() !== '') {
              whereConditions.push({ phone: participantData.phone.trim() });
            }

            if (whereConditions.length > 0) {
              const user = await prisma.user.findFirst({
                where: { OR: whereConditions }
              });
              if (user) {
                userId = user.id;
              }
            }
          }
        }

        if (!userId) {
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

        // Vérifier si le paiement existe déjà
        const existingPayment = await prisma.paymentRequest.findFirst({
          where: { legacy_id: payment.id }
        });

        if (existingPayment) {
          skipped++;
          continue;
        }

        // Mapper le statut
        let status = 'pending';
        if (payment.state_paiement === 3) status = 'completed';
        else if (payment.state_paiement === 1) status = 'cancelled';
        else if (payment.state_paiement === 4) status = 'failed';
        else if (payment.state_paiement === 2) status = 'processing';

        // Informations du destinataire
        const recipientInfo = {
          name: `${payment.firstname || ''} ${payment.lastname || ''}`.trim(),
          phone: payment.phone || '',
          firstname: payment.firstname || '',
          lastname: payment.lastname || ''
        };

        const metadata = {
          legacy_payment_id: payment.id,
          transaction_id: payment.transaction_id || '',
          mark_equivalent: payment.mark || 0
        };

        // Créer le paiement
        await prisma.paymentRequest.create({
          data: {
            legacy_id: payment.id,
            user_id: userId,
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
        if (migrated % 100 === 0) {
          console.log(`   📈 ${migrated} paiements migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur payment ${payment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} paiements migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// STATISTIQUES FINALES
async function showFinalStats() {
  console.log('\n📊 STATISTIQUES FINALES');
  console.log('='.repeat(50));

  const stats = {
    users: await prisma.user.count(),
    surveys: await prisma.survey.count(),
    userSurveys: await prisma.userSurvey.count(),
    badges: await prisma.badge.count(),
    userBadges: await prisma.userBadge.count(),
    surveyAnalyses: await prisma.surveyAnalysis.count(),
    comments: await prisma.comment.count(),
    likes: await prisma.like.count(),
    paymentRequests: await prisma.paymentRequest.count(),
  };

  console.log(`👥 Utilisateurs: ${stats.users}`);
  console.log(`📋 Sondages: ${stats.surveys}`);
  console.log(`🎯 Participations: ${stats.userSurveys}`);
  console.log(`🏆 Badges: ${stats.badges} (${stats.userBadges} attributions)`);
  console.log(`🧠 Analyses IA: ${stats.surveyAnalyses}`);
  console.log(`💬 Commentaires: ${stats.comments}`);
  console.log(`👍 Likes: ${stats.likes}`);
  console.log(`💰 Paiements: ${stats.paymentRequests}`);

  console.log('\n🎉 MIGRATION ROBUSTE TERMINÉE !');
}

// Lancer la migration robuste
robustMigration().catch(console.error);
