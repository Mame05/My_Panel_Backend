// migration-scripts/migrate-final-optimized.js
// Migration finale avec TOUTES les données importantes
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

async function finalOptimizedMigration() {
  console.log('🚀 MIGRATION FINALE OPTIMISÉE - MODÈLE EFFICACE');
  console.log('='.repeat(70));

  const startTime = Date.now();

  try {
    // Les données critiques sont déjà migrées, continuer avec les importantes

    // ÉTAPE 4: Système de gamification (CRITIQUE)
    console.log('\n🏆 ÉTAPE 4: Système de gamification');
    await migrateBadgesOptimized();
    await migrateUserBadgesOptimized();

    // ÉTAPE 5: Fonctionnalités sociales IA (TRÈS IMPORTANTES)
    console.log('\n🧠 ÉTAPE 5: Système social et IA');
    await migrateSurveyAnalysesOptimized();
    await migrateCommentsOptimized();
    await migrateLikesOptimized();

    // ÉTAPE 6: Système de paiements (IMPORTANT)
    console.log('\n💰 ÉTAPE 6: Système de paiements');
    await migratePaymentMethodsOptimized();
    await migratePaymentsOptimized();

    // ÉTAPE 7: Configuration XP (UTILE)
    console.log('\n⚙️ ÉTAPE 7: Configuration XP');
    await migrateXpSettingsOptimized();

    // Statistiques finales optimisées
    await showOptimizedStatistics();

    const duration = Math.round((Date.now() - startTime) / 1000);
    console.log(`\n🎉 MIGRATION OPTIMISÉE TERMINÉE EN ${duration} SECONDES !`);

  } catch (error) {
    console.error('❌ Erreur lors de la migration:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// BADGES OPTIMISÉS (structure adaptée à vos données)
async function migrateBadgesOptimized() {
  console.log('🏆 Migration des badges...');
  const mysql_connection = await connectMySQL();

  try {
    const [badges] = await mysql_connection.execute(`
      SELECT id, name, description, image, actions, xp_required, icon, created_at, updated_at
      FROM badge ORDER BY id ASC
    `);

    console.log(`📊 ${badges.length} badges trouvés`);

    for (const badge of badges) {
      try {
        // Parser les actions pour les conditions
        let conditions = {};
        if (badge.actions) {
          conditions = { actions: badge.actions };
        }

        await prisma.badge.upsert({
          where: { legacy_id: badge.id },
          update: {
            name: badge.name,
            description: badge.description,
            icon: badge.image || badge.icon, // Utiliser image en priorité
            xp_required: badge.xp_required || 0,
            conditions: conditions,
          },
          create: {
            legacy_id: badge.id,
            name: badge.name,
            description: badge.description,
            icon: badge.image || badge.icon,
            color: null, // Pas de color dans votre schéma
            xp_required: badge.xp_required || 0,
            conditions: conditions,
            rarity: badge.xp_required > 10000 ? 'epic' : badge.xp_required > 5000 ? 'rare' : 'common',
            is_active: true,
            sort_order: badge.id,
            created_at: new Date(badge.created_at),
            updated_at: new Date(badge.updated_at),
          }
        });

        console.log(`✅ Badge migré: ${badge.name} (${badge.xp_required} XP)`);

      } catch (error) {
        console.error(`❌ Erreur badge ${badge.name}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// USER BADGES OPTIMISÉS
async function migrateUserBadgesOptimized() {
  console.log('🎖️ Migration des badges utilisateurs...');
  const mysql_connection = await connectMySQL();

  try {
    const [userBadges] = await mysql_connection.execute(`
      SELECT id, user_id, badge_id, unlocked_at
      FROM user_badge ORDER BY unlocked_at ASC
    `);

    console.log(`📊 ${userBadges.length} attributions de badges trouvées`);

    for (const userBadge of userBadges) {
      try {
        // Trouver l'utilisateur migré
        const user = await prisma.user.findFirst({
          where: { legacy_id: userBadge.user_id }
        });

        if (!user) continue;

        // Trouver le badge migré
        const badge = await prisma.badge.findFirst({
          where: { legacy_id: userBadge.badge_id }
        });

        if (!badge) continue;

        await prisma.userBadge.upsert({
          where: {
            user_id_badge_id: {
              user_id: user.id,
              badge_id: badge.id
            }
          },
          update: {
            earned_at: userBadge.unlocked_at ? new Date(userBadge.unlocked_at) : new Date(),
          },
          create: {
            user_id: user.id,
            badge_id: badge.id,
            earned_at: userBadge.unlocked_at ? new Date(userBadge.unlocked_at) : new Date(),
            progress: {}, // Pas de progress dans votre ancien système
          }
        });

        console.log(`✅ Badge attribué: User ${user.firstname} → ${badge.name}`);

      } catch (error) {
        console.error(`❌ Erreur user_badge ${userBadge.id}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// SURVEY ANALYSES OPTIMISÉES (adaptées à votre structure)
async function migrateSurveyAnalysesOptimized() {
  console.log('🧠 Migration des analyses IA...');
  const mysql_connection = await connectMySQL();

  try {
    const [analyses] = await mysql_connection.execute(`
      SELECT id, survey_id, analysis_result, is_validated, created_at,
             like_count, share_count, last_shared_at
      FROM survey_analysis ORDER BY created_at ASC
    `);

    console.log(`📊 ${analyses.length} analyses IA trouvées`);

    for (const analysis of analyses) {
      try {
        // Trouver le sondage migré
        const survey = await prisma.survey.findFirst({
          where: { legacy_id: analysis.survey_id }
        });

        if (!survey) continue;

        // Extraire le titre du contenu (premiers 100 caractères)
        const title = analysis.analysis_result ?
          analysis.analysis_result.substring(0, 100).replace(/[^\w\s]/gi, ' ').trim() + '...' :
          `Analyse du sondage ${survey.title}`;

        await prisma.surveyAnalysis.upsert({
          where: { legacy_id: analysis.id },
          update: {
            title: title,
            content: analysis.analysis_result,
            is_published: analysis.is_validated || false,
            like_count: analysis.like_count || 0,
            share_count: analysis.share_count || 0,
          },
          create: {
            legacy_id: analysis.id,
            survey_id: survey.id,
            title: title,
            content: analysis.analysis_result,
            ai_generated: true, // Toutes vos analyses sont générées par IA
            is_published: analysis.is_validated || false,
            view_count: 0,
            like_count: analysis.like_count || 0,
            comment_count: 0, // Sera mis à jour après migration des commentaires
            share_count: analysis.share_count || 0,
            popularity_score: (analysis.like_count || 0) * 2 + (analysis.share_count || 0) * 3,
            trending_score: 0,
            created_at: new Date(analysis.created_at),
            updated_at: new Date(analysis.created_at),
            published_at: analysis.is_validated ? new Date(analysis.created_at) : null,
          }
        });

        console.log(`✅ Analyse IA migrée: ${title.substring(0, 50)}...`);

      } catch (error) {
        console.error(`❌ Erreur analyse ${analysis.id}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// COMMENTAIRES OPTIMISÉS (mapping polymorphique intelligent)
async function migrateCommentsOptimized() {
  console.log('💬 Migration des commentaires...');
  const mysql_connection = await connectMySQL();

  try {
    const [comments] = await mysql_connection.execute(`
      SELECT id, user_survey_id, question_id, parent_id, message,
             id_user_create, created_at, updated_at, like_count, survey_analysis_id
      FROM comment WHERE etat = 1 ORDER BY created_at ASC
    `);

    console.log(`📊 ${comments.length} commentaires trouvés`);

    let migrated = 0;

    for (const comment of comments) {
      try {
        // Trouver l'utilisateur créateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: comment.id_user_create }
        });

        if (!user) continue;

        // Déterminer le target polymorphique intelligent
        let targetType = null;
        let targetId = null;

        if (comment.survey_analysis_id) {
          // Commentaire sur une analyse
          const analysis = await prisma.surveyAnalysis.findFirst({
            where: { legacy_id: comment.survey_analysis_id }
          });
          if (analysis) {
            targetType = 'survey_analysis';
            targetId = analysis.id;
          }
        } else if (comment.user_survey_id) {
          // Commentaire sur une participation
          const userSurvey = await prisma.userSurvey.findFirst({
            where: { legacy_id: comment.user_survey_id }
          });
          if (userSurvey) {
            targetType = 'user_survey';
            targetId = userSurvey.id;
          }
        }

        if (!targetType || !targetId) continue;

        // Trouver le parent comment si existe
        let parentId = null;
        if (comment.parent_id) {
          const parentComment = await prisma.comment.findFirst({
            where: { legacy_id: comment.parent_id }
          });
          parentId = parentComment?.id || null;
        }

        await prisma.comment.upsert({
          where: { legacy_id: comment.id },
          update: {
            content: comment.message,
            like_count: comment.like_count || 0,
          },
          create: {
            legacy_id: comment.id,
            user_id: user.id,
            content: comment.message,
            target_type: targetType,
            target_id: targetId,
            parent_id: parentId,
            depth: parentId ? 1 : 0, // Simple depth pour l'instant
            is_approved: true,
            is_flagged: false,
            like_count: comment.like_count || 0,
            reply_count: 0, // Sera calculé après
            created_at: new Date(comment.created_at),
            updated_at: new Date(comment.updated_at || comment.created_at),
          }
        });

        migrated++;
        if (migrated % 1000 === 0) {
          console.log(`   📈 ${migrated}/${comments.length} commentaires migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur commentaire ${comment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} commentaires migrés`);

  } finally {
    await mysql_connection.end();
  }
}

// LIKES OPTIMISÉS
async function migrateLikesOptimized() {
  console.log('👍 Migration des likes...');
  const mysql_connection = await connectMySQL();

  try {
    const [likes] = await mysql_connection.execute(`
      SELECT id, user_id, analysis_id, created_at
      FROM liked_analyses ORDER BY created_at ASC
    `);

    console.log(`📊 ${likes.length} likes trouvés`);

    for (const like of likes) {
      try {
        // Trouver l'utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: like.user_id }
        });

        if (!user) continue;

        // Trouver l'analyse
        const analysis = await prisma.surveyAnalysis.findFirst({
          where: { legacy_id: like.analysis_id }
        });

        if (!analysis) continue;

        await prisma.like.upsert({
          where: {
            user_id_target_type_target_id: {
              user_id: user.id,
              target_type: 'survey_analysis',
              target_id: analysis.id
            }
          },
          update: {},
          create: {
            user_id: user.id,
            target_type: 'survey_analysis',
            target_id: analysis.id,
            created_at: new Date(like.created_at),
          }
        });

        console.log(`✅ Like migré: ${user.firstname} → Analyse`);

      } catch (error) {
        console.error(`❌ Erreur like ${like.id}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// PAYMENT METHODS OPTIMISÉS
async function migratePaymentMethodsOptimized() {
  console.log('💳 Migration des moyens de paiement...');
  const mysql_connection = await connectMySQL();

  try {
    const [paymentMethods] = await mysql_connection.execute(`
      SELECT id, name, country_id, valid_number_prefix, created_at, updated_at
      FROM mobile_money_actor WHERE etat = 1 ORDER BY id ASC
    `);

    console.log(`📊 ${paymentMethods.length} moyens de paiement trouvés`);

    for (const method of paymentMethods) {
      try {
        // Trouver le pays
        let countryId = null;
        if (method.country_id) {
          const country = await prisma.country.findFirst({
            where: { legacy_id: method.country_id }
          });
          countryId = country?.id || null;
        }

        // Extraire le provider du nom
        let provider = method.name.toLowerCase();
        if (provider.includes('orange')) provider = 'orange_money';
        else if (provider.includes('moov')) provider = 'moov_money';
        else if (provider.includes('tmoney')) provider = 'tmoney';
        else if (provider.includes('mtn')) provider = 'mtn_money';
        else provider = 'mobile_money';

        // Configuration avec préfixes
        let config = {};
        if (method.valid_number_prefix) {
          config.valid_prefixes = method.valid_number_prefix.split('-').filter(p => p);
        }

        await prisma.paymentMethod.upsert({
          where: { legacy_id: method.id },
          update: {
            name: method.name,
            provider: provider,
            country_id: countryId,
            config: config,
          },
          create: {
            legacy_id: method.id,
            name: method.name,
            type: 'mobile_money',
            provider: provider,
            country_id: countryId,
            config: config,
            is_active: true,
            min_amount: 100, // 1 FCFA en centimes
            max_amount: 50000000, // 500,000 FCFA en centimes
            fees: {},
            created_at: new Date(method.created_at),
            updated_at: new Date(method.updated_at),
          }
        });

        console.log(`✅ Méthode paiement migrée: ${method.name}`);

      } catch (error) {
        console.error(`❌ Erreur payment method ${method.id}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// PAYMENTS OPTIMISÉS (structure complexe simplifiée)
async function migratePaymentsOptimized() {
  console.log('💰 Migration des paiements...');
  const mysql_connection = await connectMySQL();

  try {
    const [payments] = await mysql_connection.execute(`
      SELECT p.id, p.reference, p.amount, p.mark, p.date_paiement, p.mobile_money_actor_id,
             p.state_paiement, p.created_at, p.updated_at, p.validated_at, p.canceled_at,
             p.firstname, p.lastname, p.phone, p.transaction_id, p.participant_id
      FROM payment p
      WHERE p.etat = 1
      ORDER BY p.created_at ASC
    `);

    console.log(`📊 ${payments.length} paiements trouvés`);

    let migrated = 0;

    for (const payment of payments) {
      try {
        // Trouver l'utilisateur via participant_id
        let userId = null;
        if (payment.participant_id) {
          const [participant] = await mysql_connection.execute(
            'SELECT * FROM participant WHERE id = ? AND etat = 1',
            [payment.participant_id]
          );

          if (participant.length > 0) {
            // Chercher l'utilisateur par email/phone
            const user = await prisma.user.findFirst({
              where: {
                OR: [
                  { email: participant[0].email },
                  { phone: participant[0].phone }
                ]
              }
            });
            userId = user?.id;
          }
        }

        if (!userId) continue;

        // Trouver la méthode de paiement
        const paymentMethod = await prisma.paymentMethod.findFirst({
          where: { legacy_id: payment.mobile_money_actor_id }
        });

        if (!paymentMethod) continue;

        // Mapper le statut (selon CodeStatus.php)
        let status = 'pending';
        if (payment.state_paiement === 3) status = 'completed'; // PAYMENT_EFFECTUATED
        else if (payment.state_paiement === 1) status = 'cancelled'; // PAYMENT_CANCELED
        else if (payment.state_paiement === 4) status = 'failed'; // PAYMENT_REJECT
        else if (payment.state_paiement === 2) status = 'processing'; // PAYMENT_VALIDATED

        // Informations du destinataire
        const recipientInfo = {
          name: `${payment.firstname} ${payment.lastname}`,
          phone: payment.phone,
          firstname: payment.firstname,
          lastname: payment.lastname
        };

        const metadata = {
          legacy_payment_id: payment.id,
          transaction_id: payment.transaction_id,
          mark_equivalent: payment.mark
        };

        await prisma.paymentRequest.upsert({
          where: { legacy_id: payment.id },
          update: {
            amount_requested: Math.round(payment.amount * 100), // Convertir en centimes
            status: status,
            recipient_info: recipientInfo,
            metadata: metadata,
          },
          create: {
            legacy_id: payment.id,
            user_id: userId,
            payment_method_id: paymentMethod.id,
            amount_requested: Math.round(payment.amount * 100),
            amount_final: Math.round(payment.amount * 100),
            fees: 0,
            recipient_info: recipientInfo,
            reference: payment.reference,
            external_ref: payment.transaction_id,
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
          console.log(`   📈 ${migrated}/${payments.length} paiements migrés...`);
        }

      } catch (error) {
        console.error(`❌ Erreur payment ${payment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} paiements migrés`);

  } finally {
    await mysql_connection.end();
  }
}

// XP SETTINGS OPTIMISÉS
async function migrateXpSettingsOptimized() {
  console.log('⚙️ Migration des paramètres XP...');
  const mysql_connection = await connectMySQL();

  try {
    const [xpSettings] = await mysql_connection.execute(`
      SELECT id, action_name, xp_value, description, created_at, updated_at
      FROM xp_settings ORDER BY id ASC
    `);

    console.log(`📊 ${xpSettings.length} paramètres XP trouvés`);

    for (const setting of xpSettings) {
      try {
        const key = `xp_${setting.action_name.toLowerCase()}`;
        const value = setting.xp_value.toString();
        const description = setting.description || `XP pour ${setting.action_name}`;

        await prisma.appSetting.upsert({
          where: { key: key },
          update: {
            value: value,
            description: description,
          },
          create: {
            key: key,
            value: value,
            type: 'number',
            description: description,
            is_public: false,
            created_at: new Date(setting.created_at),
            updated_at: new Date(setting.updated_at),
          }
        });

        console.log(`✅ Paramètre XP migré: ${key} = ${value}`);

      } catch (error) {
        console.error(`❌ Erreur XP setting ${setting.id}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// STATISTIQUES OPTIMISÉES
async function showOptimizedStatistics() {
  console.log('\n📊 STATISTIQUES FINALES OPTIMISÉES');
  console.log('='.repeat(70));

  const stats = {
    countries: await prisma.country.count(),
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
    likes: await prisma.like.count(),
    paymentMethods: await prisma.paymentMethod.count(),
    paymentRequests: await prisma.paymentRequest.count(),
    completedPayments: await prisma.paymentRequest.count({ where: { status: 'completed' } }),
    appSettings: await prisma.appSetting.count(),
  };

  console.log(`🌍 Pays: ${stats.countries}`);
  console.log(`👥 Utilisateurs: ${stats.users} (${stats.activeUsers} actifs)`);
  console.log(`📋 Sondages: ${stats.surveys}`);
  console.log(`🎯 Participations: ${stats.userSurveys} (${stats.completedSurveys} terminées)`);
  console.log(`🏆 Badges: ${stats.badges} (${stats.userBadges} attributions)`);
  console.log(`🧠 Analyses IA: ${stats.surveyAnalyses} (${stats.publishedAnalyses} publiées)`);
  console.log(`💬 Commentaires: ${stats.comments}`);
  console.log(`👍 Likes: ${stats.likes}`);
  console.log(`💳 Moyens de paiement: ${stats.paymentMethods}`);
  console.log(`💰 Paiements: ${stats.paymentRequests} (${stats.completedPayments} terminés)`);
  console.log(`⚙️ Paramètres: ${stats.appSettings}`);

  // Métriques d'engagement
  const engagementRate = stats.activeUsers > 0 ?
    Math.round((stats.completedSurveys / stats.activeUsers) * 100) / 100 : 0;
  const commentRate = stats.userSurveys > 0 ?
    Math.round((stats.comments / stats.userSurveys) * 100) / 100 : 0;

  console.log('\n📈 MÉTRIQUES D\'ENGAGEMENT:');
  console.log(`   🎯 Taux d'engagement: ${engagementRate} participations/utilisateur actif`);
  console.log(`   💬 Taux de commentaires: ${commentRate} commentaires/participation`);
  console.log(`   🏆 Taux de badges: ${Math.round((stats.userBadges / stats.activeUsers) * 100) / 100} badges/utilisateur actif`);

  // Exemple de données riches
  const sampleWithBadge = await prisma.user.findFirst({
    where: {
      status: 'active',
      user_badges: { some: {} }
    },
    include: {
      user_badges: { include: { badge: true } },
      user_surveys: {
        where: { status: 'completed' },
        take: 1
      }
    }
  });

  if (sampleWithBadge) {
    console.log('\n🎭 Exemple d\'utilisateur avec gamification:');
    console.log(`   👤 ${sampleWithBadge.firstname} ${sampleWithBadge.lastname}`);
    console.log(`   ⚡ XP: ${sampleWithBadge.xp}, Level: ${sampleWithBadge.level}`);
    console.log(`   💰 Points: ${sampleWithBadge.total_points}`);
    console.log(`   🏆 Badges: ${sampleWithBadge.user_badges.map(ub => ub.badge.name).join(', ')}`);
  }
}

// Export et exécution
module.exports = { finalOptimizedMigration };

if (require.main === module) {
  finalOptimizedMigration().catch(console.error);
}
