// migration-scripts/migrate-all.js
// Migration complète de TOUTES les données importantes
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

async function fullMigration() {
  console.log('🚀 MIGRATION COMPLÈTE - AFRIK SURVEY PANEL');
  console.log('='.repeat(60));

  const startTime = Date.now();

  try {
    // ÉTAPE 1: Données de base
    console.log('\n🔴 ÉTAPE 1: Données de base');
    await migrateCountries();
    await migrateUsers();

    // ÉTAPE 2: Sondages
    console.log('\n🔴 ÉTAPE 2: Sondages SurveyJS');
    await migrateSurveys();

    // ÉTAPE 3: Participations
    console.log('\n🔴 ÉTAPE 3: Participations et réponses');
    await migrateUserSurveys();

    // ÉTAPE 4: Fonctionnalités sociales
    console.log('\n🟠 ÉTAPE 4: Fonctionnalités sociales');
    await migrateBadges();
    await migrateUserBadges();
    await migrateSurveyAnalyses();
    await migrateComments();
    await migrateLikes();

    // ÉTAPE 5: Paiements (optionnel)
    console.log('\n💰 ÉTAPE 5: Système de paiements');
    await migratePaymentMethods();
    await migratePayments();

    // ÉTAPE 6: Configuration
    console.log('\n⚙️ ÉTAPE 6: Configuration système');
    await migrateXpSettings();

    // Statistiques finales
    await showFinalStatistics();

    const duration = Math.round((Date.now() - startTime) / 1000);
    console.log(`\n🎉 MIGRATION TERMINÉE EN ${duration} SECONDES !`);

  } catch (error) {
    console.error('❌ Erreur lors de la migration:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// ÉTAPE 1: Pays
async function migrateCountries() {
  console.log('🌍 Migration des pays...');
  const mysql_connection = await connectMySQL();

  try {
    const [countries] = await mysql_connection.execute(`
      SELECT id, code, name, short_name, created_at, updated_at
      FROM country WHERE etat = 1 ORDER BY id ASC
    `);

    console.log(`📊 ${countries.length} pays trouvés`);

    for (const country of countries) {
      await prisma.country.upsert({
        where: { legacy_id: country.id },
        update: { name: country.name, code: country.code, short_name: country.short_name },
        create: {
          legacy_id: country.id,
          code: country.code,
          name: country.name,
          short_name: country.short_name,
          is_active: true,
          created_at: new Date(country.created_at),
          updated_at: new Date(country.updated_at),
        }
      });
    }

    console.log('✅ Pays migrés avec succès');
  } finally {
    await mysql_connection.end();
  }
}


// 1. CORRECTION: Utilisateurs - Prendre TOUS les statuts valides
async function migrateUsers() {
  console.log('👥 Migration des utilisateurs...');
  const mysql_connection = await connectMySQL();

  try {
    // CORRECTION: Utiliser les mêmes critères que votre dashboard
    const [users] = await mysql_connection.execute(`
      SELECT id, username, email, firstname, lastname, phone,
             country_id, xp, total_mark, created_at, updated_at,
             user_parent_id, referral_code, status
      FROM user
      WHERE status IN (10, 20, 9, 1, 2)  -- Tous les statuts valides
      ORDER BY created_at ASC
    `);

    console.log(`📊 ${users.length} utilisateurs trouvés (tous statuts valides)`);

    let migrated = 0;
    let errors = 0;

    for (const user of users) {
      try {
        // Trouver le pays
        let countryId = null;
        if (user.country_id) {
          const country = await prisma.country.findFirst({
            where: { legacy_id: user.country_id }
          });
          countryId = country?.id || null;
        }

        // Trouver le parent (referral)
        let parentUserId = null;
        if (user.user_parent_id) {
          const parentUser = await prisma.user.findFirst({
            where: { legacy_id: user.user_parent_id }
          });
          parentUserId = parentUser?.id || null;
        }

        // CORRECTION: Mapper TOUS les statuts de votre système
        let userStatus = 'active';
        if (user.status === 10 || user.status === 1) {        // ETAT_USER_ACTIVE
          userStatus = 'active';
        } else if (user.status === 20 || user.status === 2) { // ETAT_USER_INACTIVE
          userStatus = 'inactive';
        } else if (user.status === 9) {                       // Non vérifié
          userStatus = 'inactive'; // Non vérifié = inactif temporairement
        } else if (user.status === 30) {                      // ETAT_USER_DELETE
          userStatus = 'suspended';
        }

        await prisma.user.upsert({
          where: { legacy_id: user.id },
          update: {
            firstname: user.firstname,
            lastname: user.lastname,
            xp: user.xp || 0,
            total_points: Math.round((user.total_mark || 0) * 100),
            available_points: Math.round((user.total_mark || 0) * 100),
            status: userStatus,
          },
          create: {
            legacy_id: user.id,
            firstname: user.firstname,
            lastname: user.lastname,
            email: user.email,
            phone: user.phone,
            password_hash: 'MIGRATED_PASSWORD',

            // Gamification
            xp: user.xp || 0,
            level: Math.floor((user.xp || 0) / 100) + 1,
            next_level_xp: ((Math.floor((user.xp || 0) / 100) + 1) * 100),
            total_points: Math.round((user.total_mark || 0) * 100),
            available_points: Math.round((user.total_mark || 0) * 100),

            // Relations
            country_id: countryId,
            parent_user_id: parentUserId,
            referral_code: user.referral_code,

            // Status
            status: userStatus,
            email_verified: user.status === 9 ? false : true, // Non vérifié si status = 9

            // Dates
            created_at: new Date(user.created_at * 1000),
            updated_at: new Date(user.updated_at * 1000),
          }
        });

        migrated++;
        if (migrated % 100 === 0) {
          console.log(`   📈 ${migrated}/${users.length} utilisateurs migrés...`);
        }

      } catch (error) {
        errors++;
        if (!error.message.includes('Unique constraint')) {
          console.error(`   ❌ Erreur pour ${user.email}:`, error.message);
        }
      }
    }

    console.log(`✅ ${migrated} utilisateurs migrés, ${errors} erreurs`);

    // VÉRIFICATION: Compter les utilisateurs actifs migrés
    const activeUsers = await prisma.user.count({ where: { status: 'active' } });
    console.log(`📊 Vérification: ${activeUsers} utilisateurs actifs dans PostgreSQL`);

  } finally {
    await mysql_connection.end();
  }
}

// 2. CORRECTION: Sondages - Supprimer la référence à paymentStatus
async function migrateSurveys() {
  console.log('📋 Migration des sondages SurveyJS...');
  const mysql_connection = await connectMySQL();

  try {
    const [surveys] = await mysql_connection.execute(`
      SELECT s.id, s.name, s.description, s.definition, s.mark, s.type,
             s.average_time, s.id_user_create, s.created_at, s.updated_at,
             s.max_participant, s.start_date, s.end_date, s.is_open,
             t.name as theme_name
      FROM survey s
             LEFT JOIN theme t ON s.theme_id = t.id
      WHERE s.etat = 1 AND s.is_surveyjs = 1 AND s.definition IS NOT NULL
      ORDER BY s.created_at ASC
    `);

    console.log(`📊 ${surveys.length} sondages SurveyJS trouvés`);

    let migrated = 0;

    for (const survey of surveys) {
      try {
        // Trouver le créateur
        let createdBy = null;
        if (survey.id_user_create) {
          const creator = await prisma.user.findFirst({
            where: { legacy_id: survey.id_user_create }
          });
          createdBy = creator?.id || null;
        }

        // Parser la définition SurveyJS
        let definition;
        try {
          definition = JSON.parse(survey.definition);
        } catch (error) {
          console.warn(`⚠️ Définition SurveyJS corrompue pour ${survey.name}`);
          continue;
        }

        // CORRECTION: Statut du sondage (sans référence à paymentStatus)
        let surveyStatus = 'active';
        if (!survey.is_open) {
          surveyStatus = 'paused';
        } else if (survey.end_date && new Date(survey.end_date) < new Date()) {
          surveyStatus = 'completed';
        }

        await prisma.survey.upsert({
          where: { legacy_id: survey.id },
          update: {
            title: survey.name,
            description: survey.description || '',
            definition: definition,
            status: surveyStatus,
          },
          create: {
            legacy_id: survey.id,
            title: survey.name,
            description: survey.description || '',
            definition: definition,

            // Targeting & Limits
            max_participants: survey.max_participant || 1000,

            // Rewards
            xp_reward: Math.round((survey.mark || 0) * 10),
            points_reward: Math.round((survey.mark || 0) * 100),

            // Status & Dates
            status: surveyStatus,
            published_at: survey.start_date ? new Date(survey.start_date) : new Date(survey.created_at),
            expires_at: survey.end_date ? new Date(survey.end_date) : null,

            // Metadata
            estimated_duration: Math.round(survey.average_time || 10),
            category: survey.theme_name || (survey.type ? `type_${survey.type}` : null),

            // Tracking
            created_by: createdBy || 1,

            // Dates
            created_at: new Date(survey.created_at),
            updated_at: new Date(survey.updated_at),
          }
        });

        migrated++;
        console.log(`✅ Sondage migré (${migrated}/${surveys.length}): ${survey.name}`);

      } catch (error) {
        console.error(`❌ Erreur pour ${survey.name}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} sondages migrés`);

  } finally {
    await mysql_connection.end();
  }
}

// 3. CORRECTION: UserSurveys - Bon mapping des statuts de participation
async function migrateUserSurveys() {
  console.log('🎯 Migration des participations...');
  const mysql_connection = await connectMySQL();

  try {
    const [userSurveys] = await mysql_connection.execute(`
      SELECT us.id, us.user_id, us.survey_id, us.is_participated,
             us.response_json, us.start_time, us.completed_at, us.finished_at,
             us.total_time_spent, us.survey_mark, us.created_at, us.updated_at,
             us.verification_state
      FROM user_survey us
             INNER JOIN survey s ON us.survey_id = s.id
      WHERE us.etat = 1 AND s.is_surveyjs = 1
      ORDER BY us.created_at ASC
    `);

    console.log(`📊 ${userSurveys.length} participations trouvées`);

    let migrated = 0;

    for (const userSurvey of userSurveys) {
      try {
        // Trouver l'utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: userSurvey.user_id }
        });

        if (!user) continue;

        // Trouver le sondage
        const survey = await prisma.survey.findFirst({
          where: { legacy_id: userSurvey.survey_id }
        });

        if (!survey) continue;

        // CORRECTION: Mapper avec les bons codes de votre système
        let status = 'in_progress';
        let isValid = true;

        // Mapping du statut de participation (selon CodeStatus.php)
        if (userSurvey.is_participated === 4) {        // PARTICIPATED_STATUS_ENDED
          status = 'completed';
        } else if (userSurvey.is_participated === 2) {  // PARTICIPATED_STATUS_REJECTED
          status = 'abandoned';
        } else if (userSurvey.is_participated === 1) {  // PARTICIPATED_STATUS_ACCEPTED
          status = 'in_progress';
        } else {                                        // PARTICIPATED_STATUS_WAITING (0)
          status = 'in_progress';
        }

        // Mapping de l'état de vérification
        if (userSurvey.verification_state === 2) {      // VERIFICATION_STATE_REJECTED
          isValid = false;
        } else if (userSurvey.verification_state === 1) { // VERIFICATION_STATE_ACCEPTED
          isValid = true;
        } else {                                        // VERIFICATION_STATE_WAITING (0)
          isValid = true;
        }

        // Parser les réponses JSON
        let responseData = {};
        if (userSurvey.response_json) {
          try {
            responseData = JSON.parse(userSurvey.response_json);
          } catch (error) {
            responseData = await buildResponseDataFromSurveyResponses(mysql_connection, userSurvey.id);
          }
        }

        // Calculer completion
        let completionPercent = 0;
        if (status === 'completed') {
          completionPercent = 100;
        } else if (responseData && Object.keys(responseData).length > 0) {
          const responseCount = Object.keys(responseData).length;
          const totalQuestions = survey.definition?.pages?.reduce((sum, page) => sum + (page.elements?.length || 0), 0) || 1;
          completionPercent = Math.min(100, Math.round((responseCount / totalQuestions) * 100));
        }

        await prisma.userSurvey.upsert({
          where: { legacy_id: userSurvey.id },
          update: {
            status: status,
            response_data: responseData,
            completion_percent: completionPercent,
            is_valid: isValid,
          },
          create: {
            legacy_id: userSurvey.id,
            user_id: user.id,
            survey_id: survey.id,

            status: status,
            response_data: responseData,
            completion_percent: completionPercent,

            // Timing
            started_at: userSurvey.start_time ? new Date(userSurvey.start_time) : new Date(userSurvey.created_at),
            completed_at: userSurvey.completed_at || userSurvey.finished_at ?
              new Date(userSurvey.completed_at || userSurvey.finished_at) : null,
            duration_seconds: userSurvey.total_time_spent ? Math.round(userSurvey.total_time_spent * 60) : null,

            // Validation & Quality
            is_valid: isValid,
            quality_score: status === 'completed' ? (isValid ? 1.0 : 0.5) : null,
            validation_notes: !isValid ? 'Migré avec état de vérification rejeté' : null,

            // Rewards
            xp_awarded: Math.round((userSurvey.survey_mark || 0) * 10),
            points_awarded: Math.round((userSurvey.survey_mark || 0) * 100),
          }
        });

        migrated++;
        if (migrated % 1000 === 0) {
          console.log(`   📈 ${migrated}/${userSurveys.length} participations migrées...`);
        }

      } catch (error) {
        console.error(`❌ Erreur participation ${userSurvey.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} participations migrées`);

  } finally {
    await mysql_connection.end();
  }
}

// Helper pour construire response_data depuis survey_responses
async function buildResponseDataFromSurveyResponses(mysql_connection, userSurveyId) {
  try {
    const [responses] = await mysql_connection.execute(`
      SELECT question_key, text_value, numeric_value, boolean_value, json_value
      FROM survey_responses WHERE user_survey_id = ? ORDER BY question_key
    `, [userSurveyId]);

    if (responses.length === 0) return {};

    const responseData = {};

    for (const response of responses) {
      let value = null;

      if (response.json_value) {
        try {
          value = JSON.parse(response.json_value);
        } catch (e) {
          value = response.text_value;
        }
      } else if (response.boolean_value !== null) {
        value = response.boolean_value ? true : false;
      } else if (response.numeric_value !== null) {
        value = response.numeric_value || 0;
      } else {
        value = response.text_value || '';
      }

      responseData[response.question_key] = value;
    }

    return responseData;
  } catch (error) {
    return {};
  }
}

// ÉTAPE 4: Badges
async function migrateBadges() {
  console.log('🏆 Migration des badges...');
  const mysql_connection = await connectMySQL();

  try {
    const [badges] = await mysql_connection.execute(`
      SELECT id, name, description, icon, color, xp_required, conditions, rarity, is_active, sort_order, created_at, updated_at
      FROM badge WHERE etat = 1 ORDER BY sort_order ASC
    `);

    console.log(`📊 ${badges.length} badges trouvés`);

    for (const badge of badges) {
      try {
        let conditions = {};
        if (badge.conditions) {
          try {
            conditions = JSON.parse(badge.conditions);
          } catch (e) {
            conditions = {};
          }
        }

        await prisma.badge.upsert({
          where: { legacy_id: badge.id },
          update: {
            name: badge.name,
            description: badge.description,
            icon: badge.icon,
            color: badge.color,
            xp_required: badge.xp_required || 0,
            conditions: conditions,
            rarity: badge.rarity || 'common',
            is_active: badge.is_active || true,
            sort_order: badge.sort_order || 0,
          },
          create: {
            legacy_id: badge.id,
            name: badge.name,
            description: badge.description,
            icon: badge.icon,
            color: badge.color,
            xp_required: badge.xp_required || 0,
            conditions: conditions,
            rarity: badge.rarity || 'common',
            is_active: badge.is_active || true,
            sort_order: badge.sort_order || 0,
            created_at: new Date(badge.created_at),
            updated_at: new Date(badge.updated_at),
          }
        });

        console.log(`✅ Badge migré: ${badge.name}`);

      } catch (error) {
        console.error(`❌ Erreur badge ${badge.name}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// ÉTAPE 4: User Badges
async function migrateUserBadges() {
  console.log('🎖️ Migration des badges utilisateurs...');
  const mysql_connection = await connectMySQL();

  try {
    const [userBadges] = await mysql_connection.execute(`
      SELECT id, user_id, badge_id, earned_at, progress
      FROM user_badge WHERE etat = 1 ORDER BY earned_at ASC
    `);

    console.log(`📊 ${userBadges.length} attributions de badges trouvées`);

    for (const userBadge of userBadges) {
      try {
        // Trouver l'utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: userBadge.user_id }
        });

        if (!user) continue;

        // Trouver le badge
        const badge = await prisma.badge.findFirst({
          where: { legacy_id: userBadge.badge_id }
        });

        if (!badge) continue;

        let progress = {};
        if (userBadge.progress) {
          try {
            progress = JSON.parse(userBadge.progress);
          } catch (e) {
            progress = {};
          }
        }

        await prisma.userBadge.upsert({
          where: { legacy_id: userBadge.id },
          update: {
            progress: progress,
          },
          create: {
            legacy_id: userBadge.id,
            user_id: user.id,
            badge_id: badge.id,
            earned_at: userBadge.earned_at ? new Date(userBadge.earned_at) : new Date(),
            progress: progress,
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

// ÉTAPE 4: Survey Analyses
async function migrateSurveyAnalyses() {
  console.log('🧠 Migration des analyses de sondages...');
  const mysql_connection = await connectMySQL();

  try {
    const [analyses] = await mysql_connection.execute(`
      SELECT id, survey_id, title, content, ai_generated, is_published,
             view_count, like_count, comment_count, share_count,
             popularity_score, trending_score, created_at, updated_at, published_at
      FROM survey_analysis WHERE etat = 1 ORDER BY created_at ASC
    `);

    console.log(`📊 ${analyses.length} analyses trouvées`);

    for (const analysis of analyses) {
      try {
        // Trouver le sondage
        const survey = await prisma.survey.findFirst({
          where: { legacy_id: analysis.survey_id }
        });

        if (!survey) continue;

        await prisma.surveyAnalysis.upsert({
          where: { legacy_id: analysis.id },
          update: {
            title: analysis.title,
            content: analysis.content,
            ai_generated: analysis.ai_generated || true,
            is_published: analysis.is_published || false,
            view_count: analysis.view_count || 0,
            like_count: analysis.like_count || 0,
            comment_count: analysis.comment_count || 0,
            share_count: analysis.share_count || 0,
            popularity_score: analysis.popularity_score || 0,
            trending_score: analysis.trending_score || 0,
          },
          create: {
            legacy_id: analysis.id,
            survey_id: survey.id,
            title: analysis.title,
            content: analysis.content,
            ai_generated: analysis.ai_generated || true,
            is_published: analysis.is_published || false,
            view_count: analysis.view_count || 0,
            like_count: analysis.like_count || 0,
            comment_count: analysis.comment_count || 0,
            share_count: analysis.share_count || 0,
            popularity_score: analysis.popularity_score || 0,
            trending_score: analysis.trending_score || 0,
            created_at: new Date(analysis.created_at),
            updated_at: new Date(analysis.updated_at),
            published_at: analysis.published_at ? new Date(analysis.published_at) : null,
          }
        });

        console.log(`✅ Analyse migrée: ${analysis.title}`);

      } catch (error) {
        console.error(`❌ Erreur analyse ${analysis.id}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// ÉTAPE 4: Comments
async function migrateComments() {
  console.log('💬 Migration des commentaires...');
  const mysql_connection = await connectMySQL();

  try {
    const [comments] = await mysql_connection.execute(`
      SELECT id, user_id, content, user_survey_id, question_id, parent_id, depth,
             is_approved, is_flagged, like_count, reply_count, created_at, updated_at
      FROM comment WHERE etat = 1 ORDER BY created_at ASC
    `);

    console.log(`📊 ${comments.length} commentaires trouvés`);

    let migrated = 0;

    for (const comment of comments) {
      try {
        // Trouver l'utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: comment.user_id }
        });

        if (!user) continue;

        // Déterminer le target polymorphique
        let targetType = null;
        let targetId = null;

        if (comment.user_survey_id) {
          const userSurvey = await prisma.userSurvey.findFirst({
            where: { legacy_id: comment.user_survey_id }
          });
          if (userSurvey) {
            targetType = 'user_survey';
            targetId = userSurvey.id;
          }
        } else if (comment.question_id) {
          // Mapping vers survey si c'est une question
          const survey = await prisma.survey.findFirst({
            where: { legacy_id: comment.question_id }
          });
          if (survey) {
            targetType = 'survey';
            targetId = survey.id;
          }
        }

        if (!targetType || !targetId) continue;

        // Trouver le parent comment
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
            content: comment.content,
            is_approved: comment.is_approved || true,
            is_flagged: comment.is_flagged || false,
            like_count: comment.like_count || 0,
            reply_count: comment.reply_count || 0,
          },
          create: {
            legacy_id: comment.id,
            user_id: user.id,
            content: comment.content,
            target_type: targetType,
            target_id: targetId,
            parent_id: parentId,
            depth: comment.depth || 0,
            is_approved: comment.is_approved || true,
            is_flagged: comment.is_flagged || false,
            like_count: comment.like_count || 0,
            reply_count: comment.reply_count || 0,
            created_at: new Date(comment.created_at),
            updated_at: new Date(comment.updated_at),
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

// ÉTAPE 4: Likes
async function migrateLikes() {
  console.log('👍 Migration des likes...');
  const mysql_connection = await connectMySQL();

  try {
    const [likes] = await mysql_connection.execute(`
      SELECT id, user_id, analysis_id, created_at
      FROM liked_analyses WHERE etat = 1 ORDER BY created_at ASC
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

        console.log(`✅ Like migré: User ${user.firstname} → Analyse ${analysis.title}`);

      } catch (error) {
        console.error(`❌ Erreur like ${like.id}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// ÉTAPE 5: Payment Methods
async function migratePaymentMethods() {
  console.log('💳 Migration des moyens de paiement...');
  const mysql_connection = await connectMySQL();

  try {
    const [paymentMethods] = await mysql_connection.execute(`
      SELECT id, name, provider, type, country_id, config, is_active,
             min_amount, max_amount, fees, created_at, updated_at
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

        let config = {};
        if (method.config) {
          try {
            config = JSON.parse(method.config);
          } catch (e) {
            config = {};
          }
        }

        let fees = {};
        if (method.fees) {
          try {
            fees = JSON.parse(method.fees);
          } catch (e) {
            fees = {};
          }
        }

        await prisma.paymentMethod.upsert({
          where: { legacy_id: method.id },
          update: {
            name: method.name,
            provider: method.provider,
            type: method.type || 'mobile_money',
            country_id: countryId,
            config: config,
            is_active: method.is_active || true,
            min_amount: method.min_amount || 500,
            max_amount: method.max_amount || 50000000,
            fees: fees,
          },
          create: {
            legacy_id: method.id,
            name: method.name,
            provider: method.provider,
            type: method.type || 'mobile_money',
            country_id: countryId,
            config: config,
            is_active: method.is_active || true,
            min_amount: method.min_amount || 500,
            max_amount: method.max_amount || 50000000,
            fees: fees,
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

// ÉTAPE 5: Payments
async function migratePayments() {
  console.log('💰 Migration des paiements...');
  const mysql_connection = await connectMySQL();

  try {
    const [payments] = await mysql_connection.execute(`
      SELECT p.id, p.amount, p.status, p.created_at, p.updated_at,
             p.participant_id, p.group_payment_id,
             pa.user_id, pa.mobile_money_actor_id, pa.phone, pa.email,
             pa.full_name, pa.metadata
      FROM payment p
      INNER JOIN participant pa ON p.participant_id = pa.id
      WHERE p.etat = 1 AND pa.etat = 1
      ORDER BY p.created_at ASC
    `);

    console.log(`📊 ${payments.length} paiements trouvés`);

    let migrated = 0;

    for (const payment of payments) {
      try {
        // Trouver l'utilisateur
        const user = await prisma.user.findFirst({
          where: { legacy_id: payment.user_id }
        });

        if (!user) continue;

        // Trouver la méthode de paiement
        const paymentMethod = await prisma.paymentMethod.findFirst({
          where: { legacy_id: payment.mobile_money_actor_id }
        });

        if (!paymentMethod) continue;

        // Préparer les infos du destinataire
        let recipientInfo = {};
        if (payment.phone) recipientInfo.phone = payment.phone;
        if (payment.email) recipientInfo.email = payment.email;
        if (payment.full_name) recipientInfo.name = payment.full_name;

        // Métadonnées
        let metadata = {};
        if (payment.metadata) {
          try {
            metadata = JSON.parse(payment.metadata);
          } catch (e) {
            metadata = {};
          }
        }
        metadata.legacy_group_payment_id = payment.group_payment_id;

        // Mapper le statut de paiement (système amélioré)
        let paymentStatus = 'pending';
        if (payment.status === 0) {        // PAYMENT_WAITING
          paymentStatus = 'pending';
        } else if (payment.status === 1) { // PAYMENT_CANCELED
          paymentStatus = 'cancelled';
        } else if (payment.status === 2) { // PAYMENT_VALIDATED
          paymentStatus = 'processing';
        } else if (payment.status === 3) { // PAYMENT_EFFECTUATED
          paymentStatus = 'completed';
        } else if (payment.status === 4) { // PAYMENT_REJECT
          paymentStatus = 'failed';
        }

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
            user_id: user.id,
            payment_method_id: paymentMethod.id,
            amount_requested: Math.round(payment.amount * 100),
            amount_final: Math.round(payment.amount * 100),
            status: status,
            recipient_info: recipientInfo,
            metadata: metadata,
            requested_at: new Date(payment.created_at),
            processed_at: paymentStatus !== 'pending' ? new Date(payment.updated_at) : null,
            completed_at: paymentStatus === 'completed' ? new Date(payment.updated_at) : null,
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

// ÉTAPE 6: XP Settings
async function migrateXpSettings() {
  console.log('⚙️ Migration des paramètres XP...');
  const mysql_connection = await connectMySQL();

  try {
    const [xpSettings] = await mysql_connection.execute(`
      SELECT id, action_type, xp_amount, description, is_active, created_at, updated_at
      FROM xp_settings WHERE etat = 1 ORDER BY id ASC
    `);

    console.log(`📊 ${xpSettings.length} paramètres XP trouvés`);

    for (const setting of xpSettings) {
      try {
        const key = `xp_${setting.action_type}`;
        const value = setting.xp_amount ? setting.xp_amount.toString() : '0';
        const description = setting.description || `XP pour ${setting.action_type}`;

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

// Statistiques finales
async function showFinalStatistics() {
  console.log('\n📊 STATISTIQUES FINALES');
  console.log('='.repeat(60));

  const stats = {
    countries: await prisma.country.count(),
    users: await prisma.user.count(),
    surveys: await prisma.survey.count(),
    userSurveys: await prisma.userSurvey.count(),
    completedSurveys: await prisma.userSurvey.count({ where: { status: 'completed' } }),
    badges: await prisma.badge.count(),
    userBadges: await prisma.userBadge.count(),
    surveyAnalyses: await prisma.surveyAnalysis.count(),
    comments: await prisma.comment.count(),
    likes: await prisma.like.count(),
    paymentMethods: await prisma.paymentMethod.count(),
    paymentRequests: await prisma.paymentRequest.count(),
    appSettings: await prisma.appSetting.count(),
  };

  console.log(`🌍 Pays: ${stats.countries}`);
  console.log(`👥 Utilisateurs: ${stats.users}`);
  console.log(`📋 Sondages: ${stats.surveys}`);
  console.log(`🎯 Participations: ${stats.userSurveys}`);
  console.log(`✅ Participations terminées: ${stats.completedSurveys}`);
  console.log(`🏆 Badges: ${stats.badges}`);
  console.log(`🎖️ Badges utilisateurs: ${stats.userBadges}`);
  console.log(`🧠 Analyses IA: ${stats.surveyAnalyses}`);
  console.log(`💬 Commentaires: ${stats.comments}`);
  console.log(`👍 Likes: ${stats.likes}`);
  console.log(`💳 Moyens de paiement: ${stats.paymentMethods}`);
  console.log(`💰 Paiements: ${stats.paymentRequests}`);
  console.log(`⚙️ Paramètres: ${stats.appSettings}`);

  // Vérifier l'intégrité
  console.log('\n🔍 VÉRIFICATION D\'INTÉGRITÉ');
  console.log('-'.repeat(40));

  const completedWithResponses = await prisma.userSurvey.count({
    where: {
      status: 'completed',
      NOT: { response_data: {} }
    }
  });

  console.log(`💬 Participations avec réponses: ${completedWithResponses}/${stats.completedSurveys}`);

  const usersWithPoints = await prisma.user.count({
    where: { total_points: { gt: 0 } }
  });

  console.log(`💰 Utilisateurs avec points: ${usersWithPoints}/${stats.users}`);

  // Exemple de données
  const sampleUser = await prisma.user.findFirst({
    where: { total_points: { gt: 0 } },
    include: {
      user_surveys: {
        where: { status: 'completed' },
        take: 1
      }
    }
  });

  if (sampleUser) {
    console.log('\n🎭 Exemple de données migrées:');
    console.log(`   👤 ${sampleUser.firstname} ${sampleUser.lastname}`);
    console.log(`   ⚡ XP: ${sampleUser.xp}, Level: ${sampleUser.level}`);
    console.log(`   💰 Points: ${sampleUser.total_points}`);
    if (sampleUser.user_surveys.length > 0) {
      const responseCount = Object.keys(sampleUser.user_surveys[0].response_data || {}).length;
      console.log(`   💬 Réponses: ${responseCount} questions`);
    }
  }
}

// Fonction pour migration par étapes
async function stepByStepMigration() {
  console.log('🎯 MIGRATION PAR ÉTAPES');
  console.log('='.repeat(60));

  const steps = [
    { name: 'Données de base', fn: async () => { await migrateCountries(); await migrateUsers(); } },
    { name: 'Sondages', fn: migrateSurveys },
    { name: 'Participations', fn: migrateUserSurveys },
    { name: 'Badges', fn: async () => { await migrateBadges(); await migrateUserBadges(); } },
    { name: 'Social', fn: async () => { await migrateSurveyAnalyses(); await migrateComments(); await migrateLikes(); } },
    { name: 'Paiements', fn: async () => { await migratePaymentMethods(); await migratePayments(); } },
    { name: 'Configuration', fn: migrateXpSettings },
  ];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    console.log(`\n🔄 ÉTAPE ${i + 1}: ${step.name}`);
    console.log('-'.repeat(40));

    try {
      await step.fn();
      console.log(`✅ Étape ${i + 1} terminée avec succès`);
    } catch (error) {
      console.error(`❌ Erreur étape ${i + 1}:`, error.message);
      console.log('🛑 Arrêt de la migration');
      break;
    }
  }

  await showFinalStatistics();
}

// Scripts d'export
module.exports = {
  fullMigration,
  stepByStepMigration,
  migrateCountries,
  migrateUsers,
  migrateSurveys,
  migrateUserSurveys,
  migrateBadges,
  migrateUserBadges,
  migrateSurveyAnalyses,
  migrateComments,
  migrateLikes,
  migratePaymentMethods,
  migratePayments,
  migrateXpSettings
};

// Exécution selon l'argument
if (require.main === module) {
  const arg = process.argv[2];

  if (arg === 'full') {
    fullMigration().catch(console.error);
  } else if (arg === 'step') {
    stepByStepMigration().catch(console.error);
  } else {
    console.log('Usage: node migrate-all.js [full|step]');
    console.log('  full: Migration complète en une fois');
    console.log('  step: Migration par étapes avec pause entre chaque');
  }
}
