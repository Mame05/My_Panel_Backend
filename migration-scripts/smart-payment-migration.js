// migration-scripts/smart-payment-migration.js
// Migration intelligente des paiements : panélistes + groupes externes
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

async function smartPaymentMigration() {
  console.log('💰 MIGRATION INTELLIGENTE DES PAIEMENTS');
  console.log('='.repeat(60));

  try {
    // 1. Analyser la structure des paiements
    await analyzePaymentStructure();

    // 2. Migrer seulement les paiements de panélistes
    await migratePanelistPayments();

    // 3. Créer des utilisateurs externes pour les groupes (optionnel)
    await handleGroupPayments();

    // 4. Corriger les commentaires
    await fixComments();

    await showFinalStats();

  } catch (error) {
    console.error('❌ Erreur:', error);
  } finally {
    await prisma.$disconnect();
  }
}

// ANALYSER LA STRUCTURE
async function analyzePaymentStructure() {
  console.log('\n🔍 ANALYSE: Structure des paiements');
  const mysql_connection = await connectMySQL();

  try {
    // Structure de participant
    const [participantCols] = await mysql_connection.execute('DESCRIBE participant');
    console.log('📋 Colonnes participant:');
    participantCols.forEach(col => {
      console.log(`   ${col.Field} (${col.Type})`);
    });

    // Analyse des types de paiements
    const [paymentAnalysis] = await mysql_connection.execute(`
      SELECT
        COUNT(*) as total_payments,
        COUNT(participant_id) as with_participant,
        COUNT(group_payment_id) as with_group,
        COUNT(CASE WHEN participant_id IS NOT NULL AND group_payment_id IS NOT NULL THEN 1 END) as with_both
      FROM payment WHERE etat = 1
    `);

    console.log('\n📊 Analyse des paiements:');
    console.log(`   Total paiements: ${paymentAnalysis[0].total_payments}`);
    console.log(`   Avec participant: ${paymentAnalysis[0].with_participant}`);
    console.log(`   Avec groupe: ${paymentAnalysis[0].with_group}`);
    console.log(`   Les deux: ${paymentAnalysis[0].with_both}`);

    // Analyser les participants - panélistes vs externes
    const [participantAnalysis] = await mysql_connection.execute(`
      SELECT
        COUNT(*) as total_participants,
        COUNT(CASE WHEN email LIKE '%@%' THEN 1 END) as with_email,
        COUNT(DISTINCT group_id) as unique_groups
      FROM participant WHERE etat = 1
    `);

    console.log('\n📊 Analyse des participants:');
    console.log(`   Total participants: ${participantAnalysis[0].total_participants}`);
    console.log(`   Avec email: ${participantAnalysis[0].with_email}`);
    console.log(`   Groupes uniques: ${participantAnalysis[0].unique_groups}`);

  } finally {
    await mysql_connection.end();
  }
}

// MIGRER PAIEMENTS DES PANÉLISTES
async function migratePanelistPayments() {
  console.log('\n👥 MIGRATION: Paiements des panélistes');
  const mysql_connection = await connectMySQL();

  try {
    // Stratégie : trouver les participants qui correspondent à des panélistes par email
    const [panelistPayments] = await mysql_connection.execute(`
      SELECT
        p.id, p.reference, p.amount, p.mark, p.date_paiement, p.mobile_money_actor_id,
        p.state_paiement, p.created_at, p.updated_at, p.validated_at, p.canceled_at,
        p.firstname, p.lastname, p.phone, p.transaction_id, p.participant_id,
        pt.email, pt.firstname as pt_firstname, pt.lastname as pt_lastname, pt.phone as pt_phone
      FROM payment p
             INNER JOIN participant pt ON p.participant_id = pt.id
      WHERE p.etat = 1 AND pt.etat = 1 AND pt.email IS NOT NULL AND pt.email != ''
      ORDER BY p.created_at ASC
    `);

    console.log(`📊 ${panelistPayments.length} paiements avec participants + email trouvés`);

    let migrated = 0;
    let notFound = 0;

    for (const payment of panelistPayments) {
      try {
        // Chercher le panéliste par email
        const user = await prisma.user.findFirst({
          where: { email: payment.email.trim() }
        });

        if (!user) {
          notFound++;
          if (notFound <= 5) {
            console.log(`⚠️ Panéliste non trouvé: ${payment.email}`);
          }
          continue;
        }

        // Vérifier la méthode de paiement
        const paymentMethod = await prisma.paymentMethod.findFirst({
          where: { legacy_id: payment.mobile_money_actor_id }
        });

        if (!paymentMethod) {
          continue;
        }

        // Vérifier si déjà migré
        const existing = await prisma.paymentRequest.findFirst({
          where: { legacy_id: payment.id }
        });

        if (existing) {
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
          name: `${payment.pt_firstname || payment.firstname || ''} ${payment.pt_lastname || payment.lastname || ''}`.trim(),
          email: payment.email,
          phone: payment.pt_phone || payment.phone || '',
          type: 'panelist'
        };

        const metadata = {
          legacy_payment_id: payment.id,
          legacy_participant_id: payment.participant_id,
          transaction_id: payment.transaction_id || '',
          mark_equivalent: payment.mark || 0,
          payment_type: 'panelist'
        };

        // Créer le paiement
        await prisma.paymentRequest.create({
          data: {
            legacy_id: payment.id,
            user_id: user.id,
            payment_method_id: paymentMethod.id,
            amount_requested: Math.round((payment.amount || 0) * 100),
            amount_final: Math.round((payment.amount || 0) * 100),
            fees: 0,
            recipient_info: recipientInfo,
            reference: payment.reference || `PAN_${payment.id}`,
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
        if (migrated % 50 === 0) {
          console.log(`   📈 ${migrated} paiements panélistes migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur payment panéliste ${payment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} paiements panélistes migrés`);
    console.log(`⚠️ ${notFound} participants non trouvés dans les panélistes`);

  } finally {
    await mysql_connection.end();
  }
}

// GÉRER LES PAIEMENTS GROUPÉS
async function handleGroupPayments() {
  console.log('\n👥 ANALYSE: Paiements de groupes externes');
  const mysql_connection = await connectMySQL();

  try {
    // Analyser les paiements de groupes (non-panélistes)
    const [groupPayments] = await mysql_connection.execute(`
      SELECT
        COUNT(*) as total,
        SUM(amount) as total_amount,
        COUNT(DISTINCT pt.group_id) as unique_groups
      FROM payment p
             INNER JOIN participant pt ON p.participant_id = pt.id
             LEFT JOIN user u ON u.email = pt.email
      WHERE p.etat = 1 AND pt.etat = 1 AND u.id IS NULL
    `);

    console.log(`📊 Paiements de groupes externes:`);
    console.log(`   Total: ${groupPayments[0].total}`);
    console.log(`   Montant total: ${groupPayments[0].total_amount} FCFA`);
    console.log(`   Groupes uniques: ${groupPayments[0].unique_groups}`);

    // Exemples de groupes
    const [sampleGroups] = await mysql_connection.execute(`
      SELECT DISTINCT
        pt.group_id,
        COUNT(*) as participants_count,
        SUM(p.amount) as group_amount
      FROM payment p
             INNER JOIN participant pt ON p.participant_id = pt.id
             LEFT JOIN user u ON u.email = pt.email
      WHERE p.etat = 1 AND pt.etat = 1 AND u.id IS NULL
      GROUP BY pt.group_id
      ORDER BY group_amount DESC
        LIMIT 5
    `);

    console.log('\n📋 Top 5 groupes externes:');
    sampleGroups.forEach(group => {
      console.log(`   Groupe ${group.group_id}: ${group.participants_count} participants, ${group.group_amount} FCFA`);
    });

    console.log('\n💡 RECOMMANDATION:');
    console.log('   Les paiements de groupes externes ne sont pas migrés vers les panélistes');
    console.log('   Ils peuvent être traités séparément si nécessaire');

  } finally {
    await mysql_connection.end();
  }
}

// CORRIGER LES COMMENTAIRES
async function fixComments() {
  console.log('\n💬 CORRECTION: Commentaires avec cibles valides');
  const mysql_connection = await connectMySQL();

  try {
    // Ne migrer que les commentaires sur analyses existantes
    const [validComments] = await mysql_connection.execute(`
      SELECT c.id, c.user_survey_id, c.survey_analysis_id, c.parent_id, c.message,
             c.id_user_create, c.created_at, c.updated_at, c.like_count
      FROM comment c
      WHERE c.etat = 1
        AND c.message IS NOT NULL
        AND c.message != ''
        AND c.survey_analysis_id IS NOT NULL
      ORDER BY c.created_at ASC
    `);

    console.log(`📊 ${validComments.length} commentaires sur analyses trouvés`);

    let migrated = 0;
    let skipped = 0;

    for (const comment of validComments) {
      try {
        // Vérifier l'utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: comment.id_user_create }
        });

        if (!user) {
          skipped++;
          continue;
        }

        // Vérifier l'analyse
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

        // Parent comment (si c'est une réponse)
        let parentId = null;
        if (comment.parent_id) {
          const parentComment = await prisma.comment.findFirst({
            where: { legacy_id: comment.parent_id }
          });
          parentId = parentComment?.id || null;
        }

        // Créer le commentaire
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
        if (migrated % 100 === 0) {
          console.log(`   📈 ${migrated} commentaires migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur commentaire ${comment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} commentaires migrés, ${skipped} ignorés`);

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
    panelistPayments: await prisma.paymentRequest.count({
      where: {
        metadata: { path: ['payment_type'], equals: 'panelist' }
      }
    }),
  };

  console.log(`👥 Utilisateurs (panélistes): ${stats.users}`);
  console.log(`📋 Sondages: ${stats.surveys}`);
  console.log(`🎯 Participations: ${stats.userSurveys}`);
  console.log(`🏆 Badges: ${stats.badges} (${stats.userBadges} attributions)`);
  console.log(`🧠 Analyses IA: ${stats.surveyAnalyses}`);
  console.log(`💬 Commentaires: ${stats.comments}`);
  console.log(`👍 Likes: ${stats.likes}`);
  console.log(`💰 Paiements totaux: ${stats.paymentRequests}`);
  console.log(`💰 Paiements panélistes: ${stats.panelistPayments}`);

  // Montants des paiements
  const amounts = await prisma.paymentRequest.aggregate({
    _sum: { amount_requested: true },
    where: { status: 'completed' }
  });

  const amountFCFA = amounts._sum.amount_requested ?
    (amounts._sum.amount_requested / 100).toLocaleString() : '0';

  console.log(`💰 Montant total payé: ${amountFCFA} FCFA`);

  console.log('\n🎉 MIGRATION INTELLIGENTE TERMINÉE !');
  console.log('✅ Paiements panélistes migrés');
  console.log('ℹ️ Paiements groupes externes documentés');
  console.log('✅ Commentaires sur analyses migrés');
}

// Lancer la migration intelligente
smartPaymentMigration().catch(console.error);
