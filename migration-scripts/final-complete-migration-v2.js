// migration-scripts/final-complete-migration-v2.js
// Migration complète avec Categories, Professions, EducationLevels et fixes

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

async function finalCompleteMigration() {
  console.log('🚀 MIGRATION COMPLÈTE V2 - AFRIK SURVEY PANEL');
  console.log('='.repeat(70));
  console.log('📋 Migration MySQL → PostgreSQL avec tables référentielles');
  console.log('🎯 Categories, Professions, EducationLevels + Fixes\n');

  const startTime = Date.now();

  try {
    // ÉTAPE 1: Tables référentielles
    console.log('🔴 ÉTAPE 1: Tables référentielles');
    await migrateCountries();
    await migrateCategories();
    await migrateProfessions();
    await migrateEducationLevels();

    // ÉTAPE 2: Utilisateurs avec relations
    console.log('\n🔴 ÉTAPE 2: Utilisateurs');
    await migrateUsers();
    await fixUserPasswords();

    // ÉTAPE 3: Sondages avec categories
    console.log('\n🔴 ÉTAPE 3: Sondages SurveyJS');
    await migrateSurveys();
    await migrateUserSurveys();

    // ÉTAPE 4: Gamification
    console.log('\n🟠 ÉTAPE 4: Gamification');
    await migrateBadges();
    await migrateUserBadges();

    // ÉTAPE 5: Analyses IA
    console.log('\n🟠 ÉTAPE 5: Analyses IA');
    await migrateSurveyAnalyses();

    // ÉTAPE 6: Social (avec validation stricte)
    console.log('\n🟠 ÉTAPE 6: Fonctionnalités sociales');
    await migrateCommentsValidated();
    await migrateLikesValidated();

    // ÉTAPE 7: Paiements
    console.log('\n💰 ÉTAPE 7: Paiements panélistes');
    await migratePaymentMethods();
    await migratePayments();

    // ÉTAPE 8: Configuration
    console.log('\n⚙️ ÉTAPE 8: Configuration');
    await migrateAppSettings();

    // Stats finales
    await showFinalCompleteStats();

    const duration = Math.round((Date.now() - startTime) / 1000);
    console.log(`\n🎉 MIGRATION V2 TERMINÉE EN ${duration} SECONDES !`);

  } catch (error) {
    console.error('\n❌ ERREUR CRITIQUE:', error.message);
    console.error('📍 Stack:', error.stack);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// ================================================================
// ÉTAPE 1: TABLES RÉFÉRENTIELLES
// ================================================================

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
        update: {
          name: country.name,
          code: country.code,
          short_name: country.short_name,
        },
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

async function migrateCategories() {
  console.log('📂 Migration des catégories (themes)...');
  const mysql_connection = await connectMySQL();

  try {
    // Sélectionner uniquement les colonnes existantes
    const [themes] = await mysql_connection.execute(`
      SELECT id, name, created_at, updated_at
      FROM theme
      WHERE etat = 1
      ORDER BY id ASC
    `);

    console.log(`📊 ${themes.length} catégories trouvées`);

    for (const theme of themes) {
      // Générer clé unique
      const key = theme.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '');

      // Mapper les icônes selon le nom exact de vos catégories
      let icon = 'category';
      const name = theme.name.toLowerCase();

      // Page 1 (IDs 1-25)
      if (name.includes('automobile')) icon = 'directions_car';
      else if (name.includes('sante') || name.includes('santé')) icon = 'medical_services';
      else if (name.includes('medecine') || name.includes('médecine')) icon = 'local_hospital';
      else if (name.includes('sport')) icon = 'sports_soccer';
      else if (name.includes('alimentation')) icon = 'restaurant';
      else if (name.includes('entrepreneuriat')) icon = 'business_center';
      else if (name.includes('societe') || name.includes('société')) icon = 'people';
      else if (name.includes('service') || name.includes('mobile money')) icon = 'phone_android';
      else if (name.includes('transport')) icon = 'local_shipping';
      else if (name.includes('internet')) icon = 'language';
      else if (name.includes('telecommunication')) icon = 'router';
      else if (name.includes('education') || name.includes('éducation')) icon = 'school';
      else if (name.includes('jeux') || name.includes('jeu')) icon = 'sports_esports';
      else if (name.includes('achat')) icon = 'shopping_cart';
      else if (name.includes('profil')) icon = 'account_circle';
      else if (name.includes('sociologie')) icon = 'psychology';
      else if (name.includes('voyage')) icon = 'flight';
      else if (name.includes('histoire')) icon = 'history_edu';
      else if (name.includes('audiovisuel')) icon = 'movie';
      else if (name.includes('musique')) icon = 'music_note';
      else if (name.includes('celebration') || name.includes('célébration')) icon = 'celebration';
      else if (name.includes('loisir')) icon = 'beach_access';
      else if (name.includes('finance')) icon = 'attach_money';
      else if (name.includes('sante') || name.includes('santé')) icon = 'favorite';

      // Page 2 (IDs 26-39)
      else if (name.includes('intelligence') || name.includes('artificielle')) icon = 'smart_toy';
      else if (name.includes('panel')) icon = 'dashboard';
      else if (name.includes('divers')) icon = 'widgets';
      else if (name.includes('travail') || name.includes('emploi')) icon = 'work';
      else if (name.includes('jeunes') || name.includes('insertion') || name.includes('etude')) icon = 'school';
      else if (name.includes('reseaux') || name.includes('sociaux') || name.includes('media')) icon = 'share';
      else if (name.includes('actualite') || name.includes('actualité') || name.includes('conflits')) icon = 'newspaper';
      else if (name.includes('avis') || name.includes('paneliste')) icon = 'rate_review';
      else if (name.includes('environnement') || name.includes('developpement') || name.includes('durable')) icon = 'eco';
      else if (name.includes('mode') || name.includes('vie') || name.includes('choix')) icon = 'checkroom';
      else if (name.includes('tabous')) icon = 'warning';
      else if (name.includes('activites') || name.includes('activités') || name.includes('chelou')) icon = 'explore';
      else if (name.includes('sexualite') || name.includes('sexualité')) icon = 'favorite_border';
      else if (name.includes('socio') || name.includes('economique') || name.includes('économique')) icon = 'account_balance';

      // Marketing, satisfaction, produit (catégories classiques)
      else if (name.includes('marketing')) icon = 'campaign';
      else if (name.includes('satisfaction')) icon = 'sentiment_satisfied';
      else if (name.includes('produit')) icon = 'inventory';
      else if (name.includes('marche') || name.includes('marché')) icon = 'analytics';
      else if (name.includes('rh') || name.includes('ressources')) icon = 'groups';
      else if (name.includes('tech')) icon = 'computer';
      else if (name.includes('politique')) icon = 'how_to_vote';

      // Description générée
      const description = `Sondages et enquêtes sur ${theme.name.toLowerCase()}`;

      await prisma.category.upsert({
        where: { legacy_id: theme.id },
        update: {
          name: theme.name,
          description: description,
        },
        create: {
          legacy_id: theme.id,
          key: key,
          name: theme.name,
          description: description,
          icon: icon,
          is_active: true,
          sort_order: theme.id,
          created_at: new Date(theme.created_at),
          updated_at: new Date(theme.updated_at),
        }
      });

      console.log(`✅ Catégorie migrée: ${theme.name} (${key}) - ${icon}`);
    }

    console.log(`✅ ${themes.length} catégories migrées`);

  } finally {
    await mysql_connection.end();
  }
}

async function migrateProfessions() {
  console.log('💼 Migration des professions...');

  const professions = [
    { key: 'student', name: 'Étudiant', icon: 'school', category: 'education' },
    { key: 'teacher', name: 'Enseignant', icon: 'person', category: 'education' },
    { key: 'professor', name: 'Professeur', icon: 'school', category: 'education' },
    { key: 'engineer', name: 'Ingénieur', icon: 'engineering', category: 'tech' },
    { key: 'developer', name: 'Développeur', icon: 'code', category: 'tech' },
    { key: 'doctor', name: 'Médecin', icon: 'medical_services', category: 'health' },
    { key: 'nurse', name: 'Infirmier(ère)', icon: 'medical_services', category: 'health' },
    { key: 'pharmacist', name: 'Pharmacien', icon: 'local_pharmacy', category: 'health' },
    { key: 'farmer', name: 'Agriculteur', icon: 'agriculture', category: 'agriculture' },
    { key: 'trader', name: 'Commerçant', icon: 'store', category: 'commerce' },
    { key: 'shopkeeper', name: 'Boutiquier', icon: 'storefront', category: 'commerce' },
    { key: 'civil_servant', name: 'Fonctionnaire', icon: 'account_balance', category: 'public' },
    { key: 'entrepreneur', name: 'Entrepreneur', icon: 'business', category: 'business' },
    { key: 'manager', name: 'Manager', icon: 'business_center', category: 'business' },
    { key: 'accountant', name: 'Comptable', icon: 'calculate', category: 'finance' },
    { key: 'lawyer', name: 'Avocat', icon: 'gavel', category: 'legal' },
    { key: 'journalist', name: 'Journaliste', icon: 'newspaper', category: 'media' },
    { key: 'artist', name: 'Artiste', icon: 'palette', category: 'arts' },
    { key: 'driver', name: 'Chauffeur', icon: 'local_taxi', category: 'transport' },
    { key: 'mechanic', name: 'Mécanicien', icon: 'build', category: 'tech' },
    { key: 'electrician', name: 'Électricien', icon: 'electrical_services', category: 'tech' },
    { key: 'plumber', name: 'Plombier', icon: 'plumbing', category: 'construction' },
    { key: 'construction', name: 'Ouvrier BTP', icon: 'construction', category: 'construction' },
    { key: 'security', name: 'Agent de sécurité', icon: 'security', category: 'security' },
    { key: 'retired', name: 'Retraité', icon: 'elderly', category: 'other' },
    { key: 'unemployed', name: 'Sans emploi', icon: 'work_off', category: 'other' },
    { key: 'other', name: 'Autre', icon: 'work', category: 'other' },
  ];

  for (let i = 0; i < professions.length; i++) {
    const prof = professions[i];
    await prisma.profession.upsert({
      where: { key: prof.key },
      update: { name: prof.name },
      create: {
        key: prof.key,
        name: prof.name,
        icon: prof.icon,
        category: prof.category,
        is_active: true,
        sort_order: i,
      }
    });
  }

  console.log(`✅ ${professions.length} professions migrées`);
}

async function migrateEducationLevels() {
  console.log('🎓 Migration des niveaux d\'éducation...');

  const levels = [
    { key: 'none', name: 'Aucun', level: 0, icon: 'block' },
    { key: 'primary', name: 'Primaire', level: 1, icon: 'school' },
    { key: 'secondary', name: 'Secondaire', level: 2, icon: 'school' },
    { key: 'high_school', name: 'Lycée', level: 3, icon: 'school' },
    { key: 'bachelor', name: 'License/Bachelor', level: 4, icon: 'school' },
    { key: 'master', name: 'Master', level: 5, icon: 'school' },
    { key: 'phd', name: 'Doctorat/PhD', level: 6, icon: 'school' },
  ];

  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    await prisma.educationLevel.upsert({
      where: { key: level.key },
      update: { name: level.name },
      create: {
        key: level.key,
        name: level.name,
        level: level.level,
        icon: level.icon,
        is_active: true,
        sort_order: i,
      }
    });
  }

  console.log(`✅ ${levels.length} niveaux d'éducation migrés`);
}

// ================================================================
// ÉTAPE 2: UTILISATEURS AVEC RELATIONS
// ================================================================

async function migrateUsers() {
  console.log('👥 Migration des utilisateurs...');
  const mysql_connection = await connectMySQL();

  try {
    const [users] = await mysql_connection.execute(`
      SELECT id, username, email, firstname, lastname, phone,
             country_id, xp, total_mark, created_at, updated_at,
             user_parent_id, referral_code, status
      FROM user
      WHERE status IN (10, 20, 9, 1, 2)
      ORDER BY created_at ASC
    `);

    console.log(`📊 ${users.length} utilisateurs trouvés`);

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

        // Trouver le parent
        let parentUserId = null;
        if (user.user_parent_id) {
          const parentUser = await prisma.user.findFirst({
            where: { legacy_id: user.user_parent_id }
          });
          parentUserId = parentUser?.id || null;
        }

        // Mapper le statut
        let userStatus = 'active';
        if (user.status === 10 || user.status === 1) {
          userStatus = 'active';
        } else if (user.status === 20 || user.status === 2) {
          userStatus = 'inactive';
        } else if (user.status === 9) {
          userStatus = 'inactive';
        } else if (user.status === 30) {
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
            email_verified: user.status === 9 ? false : true,

            // Dates
            created_at: new Date(user.created_at * 1000),
            updated_at: new Date(user.updated_at * 1000),
          }
        });

        migrated++;
        if (migrated % 1000 === 0) {
          console.log(`   📈 ${migrated}/${users.length} utilisateurs migrés...`);
        }

      } catch (error) {
        errors++;
        if (!error.message.includes('Unique constraint')) {
          console.error(`   ❌ Erreur utilisateur ${user.email}:`, error.message);
        }
      }
    }

    const activeUsers = await prisma.user.count({ where: { status: 'active' } });
    console.log(`✅ ${migrated} utilisateurs migrés, ${errors} erreurs`);
    console.log(`📊 ${activeUsers} utilisateurs actifs`);

  } finally {
    await mysql_connection.end();
  }
}

async function fixUserPasswords() {
  console.log('🔑 Correction des mots de passe...');
  const mysql_connection = await connectMySQL();

  try {
    const [rows] = await mysql_connection.execute(`
      SELECT id, password_hash
      FROM user
      WHERE password_hash IS NOT NULL AND password_hash <> ''
    `);

    let updated = 0;
    for (const r of rows) {
      try {
        const res = await prisma.user.updateMany({
          where: { legacy_id: r.id, password_hash: 'MIGRATED_PASSWORD' },
          data: { password_hash: r.password_hash },
        });
        updated += res.count;
      } catch (e) {
        console.error(`❌ legacy_id ${r.id}:`, e.message);
      }
    }

    console.log(`✅ ${updated} passwords mis à jour`);

  } finally {
    await mysql_connection.end();
  }
}

// ================================================================
// ÉTAPE 3: SONDAGES AVEC CATEGORIES
// ================================================================

async function migrateSurveys() {
  console.log('📋 Migration des sondages...');
  const mysql_connection = await connectMySQL();

  try {
    const [surveys] = await mysql_connection.execute(`
      SELECT s.id, s.name, s.description, s.definition, s.mark, s.type,
             s.average_time, s.id_user_create, s.created_at, s.updated_at,
             s.max_participant, s.start_date, s.end_date, s.is_open,
             s.theme_id, t.name as theme_name
      FROM survey s
      LEFT JOIN theme t ON s.theme_id = t.id
      WHERE s.etat = 1 AND s.is_surveyjs = 1 AND s.definition IS NOT NULL
      ORDER BY s.created_at ASC
    `);

    console.log(`📊 ${surveys.length} sondages trouvés`);

    let migrated = 0;

    for (const survey of surveys) {
      try {
        let createdBy = 1;
        if (survey.id_user_create) {
          const creator = await prisma.user.findFirst({
            where: { legacy_id: survey.id_user_create }
          });
          createdBy = creator?.id || 1;
        }

        // Trouver la catégorie
        let categoryId = null;
        if (survey.theme_id) {
          const category = await prisma.category.findFirst({
            where: { legacy_id: survey.theme_id }
          });
          categoryId = category?.id || null;
        }

        let definition;
        try {
          definition = JSON.parse(survey.definition);
        } catch (error) {
          console.warn(`⚠️ Définition corrompue pour ${survey.name}`);
          continue;
        }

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
            category_id: categoryId,
          },
          create: {
            legacy_id: survey.id,
            title: survey.name,
            description: survey.description || '',
            definition: definition,
            category_id: categoryId,
            max_participants: survey.max_participant || 1000,
            xp_reward: Math.round((survey.mark || 0) * 10),
            points_reward: Math.round((survey.mark || 0) * 100),
            status: surveyStatus,
            published_at: survey.start_date ? new Date(survey.start_date) : new Date(survey.created_at),
            expires_at: survey.end_date ? new Date(survey.end_date) : null,
            estimated_duration: Math.round(survey.average_time || 10),
            created_by: createdBy,
            created_at: new Date(survey.created_at),
            updated_at: new Date(survey.updated_at),
          }
        });

        migrated++;
        if (migrated % 100 === 0) {
          console.log(`   📈 ${migrated}/${surveys.length} sondages...`);
        }

      } catch (error) {
        console.error(`❌ Erreur sondage ${survey.name}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} sondages migrés`);

  } finally {
    await mysql_connection.end();
  }
}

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
        const user = await prisma.user.findFirst({
          where: { legacy_id: userSurvey.user_id }
        });
        if (!user) continue;

        const survey = await prisma.survey.findFirst({
          where: { legacy_id: userSurvey.survey_id }
        });
        if (!survey) continue;

        let status = 'in_progress';
        let isValid = true;

        if (userSurvey.is_participated === 4) {
          status = 'completed';
        } else if (userSurvey.is_participated === 2) {
          status = 'abandoned';
        } else if (userSurvey.is_participated === 1) {
          status = 'in_progress';
        }

        if (userSurvey.verification_state === 2) {
          isValid = false;
        }

        let responseData = {};
        if (userSurvey.response_json) {
          try {
            responseData = JSON.parse(userSurvey.response_json);
          } catch (error) {
            responseData = await buildResponseDataFromSurveyResponses(mysql_connection, userSurvey.id);
          }
        } else {
          responseData = await buildResponseDataFromSurveyResponses(mysql_connection, userSurvey.id);
        }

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
            started_at: userSurvey.start_time ? new Date(userSurvey.start_time) : new Date(userSurvey.created_at),
            completed_at: userSurvey.completed_at || userSurvey.finished_at ?
              new Date(userSurvey.completed_at || userSurvey.finished_at) : null,
            duration_seconds: userSurvey.total_time_spent ? Math.round(userSurvey.total_time_spent * 60) : null,
            is_valid: isValid,
            quality_score: status === 'completed' ? (isValid ? 1.0 : 0.5) : null,
            validation_notes: !isValid ? 'Migré avec état rejeté' : null,
            xp_awarded: Math.round((userSurvey.survey_mark || 0) * 10),
            points_awarded: Math.round((userSurvey.survey_mark || 0) * 100),
          }
        });

        migrated++;
        if (migrated % 5000 === 0) {
          console.log(`   📈 ${migrated}/${userSurveys.length} participations...`);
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
        value = response.boolean_value === 1;
      } else if (response.numeric_value !== null) {
        value = response.numeric_value;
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

// ================================================================
// ÉTAPE 4: GAMIFICATION
// ================================================================

async function migrateBadges() {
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
        let conditions = {};
        if (badge.actions) {
          conditions = { actions: badge.actions };
        }

        await prisma.badge.upsert({
          where: { legacy_id: badge.id },
          update: {
            name: badge.name,
            description: badge.description,
          },
          create: {
            legacy_id: badge.id,
            name: badge.name,
            description: badge.description,
            icon: badge.image || badge.icon,
            color: null,
            xp_required: badge.xp_required || 0,
            conditions: conditions,
            rarity: badge.xp_required > 10000 ? 'epic' : badge.xp_required > 5000 ? 'rare' : 'common',
            is_active: true,
            sort_order: badge.id,
            created_at: new Date(badge.created_at),
            updated_at: new Date(badge.updated_at),
          }
        });
      } catch (error) {
        console.error(`❌ Badge ${badge.name}:`, error.message);
      }
    }

    console.log('✅ Badges migrés');

  } finally {
    await mysql_connection.end();
  }
}

async function migrateUserBadges() {
  console.log('🎖️ Migration des badges utilisateurs...');
  const mysql_connection = await connectMySQL();

  try {
    const [userBadges] = await mysql_connection.execute(`
      SELECT id, user_id, badge_id, unlocked_at
      FROM user_badge ORDER BY unlocked_at ASC
    `);

    console.log(`📊 ${userBadges.length} attributions trouvées`);

    for (const userBadge of userBadges) {
      try {
        const user = await prisma.user.findFirst({
          where: { legacy_id: userBadge.user_id }
        });
        if (!user) continue;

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
            progress: {},
          }
        });
      } catch (error) {
        console.error(`❌ user_badge ${userBadge.id}:`, error.message);
      }
    }

    console.log('✅ User badges migrés');

  } finally {
    await mysql_connection.end();
  }
}

// ================================================================
// ÉTAPE 5: ANALYSES IA
// ================================================================

async function migrateSurveyAnalyses() {
  console.log('🧠 Migration des analyses IA...');
  const mysql_connection = await connectMySQL();

  try {
    const [analyses] = await mysql_connection.execute(`
      SELECT id, survey_id, analysis_result, is_validated, created_at,
             like_count, share_count, last_shared_at
      FROM survey_analysis ORDER BY created_at ASC
    `);

    console.log(`📊 ${analyses.length} analyses trouvées`);

    for (const analysis of analyses) {
      try {
        const survey = await prisma.survey.findFirst({
          where: { legacy_id: analysis.survey_id }
        });
        if (!survey) continue;

        const title = analysis.analysis_result ?
          analysis.analysis_result.substring(0, 100).replace(/[^\w\s]/gi, ' ').trim() + '...' :
          `Analyse du sondage ${survey.title}`;

        await prisma.surveyAnalysis.upsert({
          where: { legacy_id: analysis.id },
          update: {
            title: title,
            content: analysis.analysis_result,
            is_published: Boolean(analysis.is_validated),
          },
          create: {
            legacy_id: analysis.id,
            survey_id: survey.id,
            title: title,
            content: analysis.analysis_result,
            ai_generated: true,
            is_published: Boolean(analysis.is_validated),
            view_count: 0,
            like_count: analysis.like_count || 0,
            comment_count: 0,
            share_count: analysis.share_count || 0,
            popularity_score: (analysis.like_count || 0) * 2 + (analysis.share_count || 0) * 3,
            trending_score: 0,
            created_at: new Date(analysis.created_at),
            updated_at: new Date(analysis.created_at),
            published_at: analysis.is_validated ? new Date(analysis.created_at) : null,
          }
        });
      } catch (error) {
        console.error(`❌ analyse ${analysis.id}:`, error.message);
      }
    }

    console.log('✅ Analyses migrées');

  } finally {
    await mysql_connection.end();
  }
}

// ================================================================
// ÉTAPE 6: SOCIAL (VALIDATION STRICTE)
// ================================================================

async function migrateCommentsValidated() {
  console.log('💬 Migration des commentaires (validation stricte)...');
  const mysql_connection = await connectMySQL();

  try {
    const [comments] = await mysql_connection.execute(`
      SELECT c.id, c.survey_analysis_id, c.message, c.id_user_create,
             c.created_at, c.updated_at, c.like_count, c.parent_id
      FROM comment c
      INNER JOIN survey_analysis sa ON c.survey_analysis_id = sa.id
      WHERE c.etat = 1 AND c.message IS NOT NULL AND c.message != ''
        AND c.survey_analysis_id IS NOT NULL
      ORDER BY c.created_at ASC
    `);

    console.log(`📊 ${comments.length} commentaires validés trouvés`);

    let migrated = 0;
    let skipped = 0;

    for (const comment of comments) {
      try {
        const user = await prisma.user.findFirst({
          where: { legacy_id: comment.id_user_create }
        });
        if (!user) {
          skipped++;
          continue;
        }

        const analysis = await prisma.surveyAnalysis.findFirst({
          where: { legacy_id: comment.survey_analysis_id }
        });
        if (!analysis) {
          skipped++;
          continue;
        }

        const existing = await prisma.comment.findFirst({
          where: { legacy_id: comment.id }
        });
        if (existing) {
          skipped++;
          continue;
        }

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
        if (migrated % 100 === 0) {
          console.log(`   📈 ${migrated} commentaires...`);
        }

      } catch (error) {
        console.error(`❌ commentaire ${comment.id}:`, error.message);
        skipped++;
      }
    }

    console.log(`✅ ${migrated} commentaires migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

async function migrateLikesValidated() {
  console.log('👍 Migration des likes (validation stricte)...');
  const mysql_connection = await connectMySQL();

  try {
    const [likes] = await mysql_connection.execute(`
      SELECT la.id, la.user_id, la.analysis_id, la.created_at
      FROM liked_analyses la
      INNER JOIN survey_analysis sa ON la.analysis_id = sa.id
      ORDER BY la.created_at ASC
    `);

    console.log(`📊 ${likes.length} likes validés trouvés`);

    let migrated = 0;
    let skipped = 0;

    for (const like of likes) {
      try {
        const user = await prisma.user.findFirst({
          where: { legacy_id: like.user_id }
        });
        if (!user) {
          skipped++;
          continue;
        }

        const analysis = await prisma.surveyAnalysis.findFirst({
          where: { legacy_id: like.analysis_id }
        });
        if (!analysis) {
          skipped++;
          continue;
        }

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
        console.error(`❌ like ${like.id}:`, error.message);
        skipped++;
      }
    }

    console.log(`✅ ${migrated} likes migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// ================================================================
// ÉTAPE 7: PAIEMENTS
// ================================================================

async function migratePaymentMethods() {
  console.log('💳 Migration moyens de paiement...');
  const mysql_connection = await connectMySQL();

  try {
    const [paymentMethods] = await mysql_connection.execute(`
      SELECT id, name, country_id, valid_number_prefix, created_at, updated_at
      FROM mobile_money_actor WHERE etat = 1 ORDER BY id ASC
    `);

    console.log(`📊 ${paymentMethods.length} moyens trouvés`);

    for (const method of paymentMethods) {
      try {
        let countryId = null;
        if (method.country_id) {
          const country = await prisma.country.findFirst({
            where: { legacy_id: method.country_id }
          });
          countryId = country?.id || null;
        }

        let provider = method.name.toLowerCase();
        if (provider.includes('orange')) provider = 'orange_money';
        else if (provider.includes('moov')) provider = 'moov_money';
        else if (provider.includes('tmoney')) provider = 'tmoney';
        else if (provider.includes('mtn')) provider = 'mtn_money';
        else provider = 'mobile_money';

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
            min_amount: 100,
            max_amount: 50000000,
            fees: {},
            created_at: new Date(method.created_at),
            updated_at: new Date(method.updated_at),
          }
        });
      } catch (error) {
        console.error(`❌ payment method ${method.id}:`, error.message);
      }
    }

    console.log('✅ Moyens migrés');

  } finally {
    await mysql_connection.end();
  }
}

async function migratePayments() {
  console.log('💰 Migration paiements...');
  const mysql_connection = await connectMySQL();

  try {
    const [payments] = await mysql_connection.execute(`
      SELECT id, reference, amount, mark, date_paiement, mobile_money_actor_id,
             state_paiement, created_at, updated_at, validated_at, canceled_at,
             firstname, lastname, phone, transaction_id, id_user
      FROM payment
      WHERE etat = 1 AND id_user IS NOT NULL
      ORDER BY created_at ASC
    `);

    console.log(`📊 ${payments.length} paiements trouvés`);

    let migrated = 0;
    let skipped = 0;

    for (const payment of payments) {
      try {
        const user = await prisma.user.findFirst({
          where: { legacy_id: payment.id_user }
        });
        if (!user) {
          skipped++;
          continue;
        }

        const paymentMethod = await prisma.paymentMethod.findFirst({
          where: { legacy_id: payment.mobile_money_actor_id }
        });
        if (!paymentMethod) {
          skipped++;
          continue;
        }

        const existing = await prisma.paymentRequest.findFirst({
          where: { legacy_id: payment.id }
        });
        if (existing) {
          skipped++;
          continue;
        }

        let status = 'pending';
        if (payment.state_paiement === 3) status = 'completed';
        else if (payment.state_paiement === 1) status = 'cancelled';
        else if (payment.state_paiement === 4) status = 'failed';
        else if (payment.state_paiement === 2) status = 'processing';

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
        if (migrated % 50 === 0) {
          console.log(`   📈 ${migrated} paiements...`);
        }

      } catch (error) {
        console.error(`❌ payment ${payment.id}:`, error.message);
      }
    }

    console.log(`✅ ${migrated} paiements migrés, ${skipped} ignorés`);

  } finally {
    await mysql_connection.end();
  }
}

// ================================================================
// ÉTAPE 8: CONFIGURATION
// ================================================================

async function migrateAppSettings() {
  console.log('⚙️ Migration configuration...');
  const mysql_connection = await connectMySQL();

  try {
    const [xpSettings] = await mysql_connection.execute(`
      SELECT id, action_name, xp_value, description, created_at, updated_at
      FROM xp_settings ORDER BY id ASC
    `);

    console.log(`📊 ${xpSettings.length} paramètres trouvés`);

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
      } catch (error) {
        console.error(`❌ setting ${setting.id}:`, error.message);
      }
    }

    console.log('✅ Configuration migrée');

  } finally {
    await mysql_connection.end();
  }
}

// ================================================================
// STATISTIQUES FINALES
// ================================================================

async function showFinalCompleteStats() {
  console.log('\n📊 STATISTIQUES FINALES');
  console.log('='.repeat(80));

  const stats = {
    countries: await prisma.country.count(),
    categories: await prisma.category.count(),
    professions: await prisma.profession.count(),
    educationLevels: await prisma.educationLevel.count(),
    users: await prisma.user.count(),
    activeUsers: await prisma.user.count({ where: { status: 'active' } }),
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

  console.log('🌍 DONNÉES RÉFÉRENTIELLES:');
  console.log(`   Pays: ${stats.countries}`);
  console.log(`   Catégories: ${stats.categories}`);
  console.log(`   Professions: ${stats.professions}`);
  console.log(`   Niveaux d'éducation: ${stats.educationLevels}`);

  console.log('\n👥 UTILISATEURS:');
  console.log(`   Total: ${stats.users} (${stats.activeUsers} actifs)`);

  console.log('\n📋 SONDAGES:');
  console.log(`   Sondages: ${stats.surveys}`);
  console.log(`   Participations: ${stats.userSurveys}`);
  console.log(`   Terminées: ${stats.completedSurveys}`);

  console.log('\n🏆 GAMIFICATION:');
  console.log(`   Badges: ${stats.badges}`);
  console.log(`   Attributions: ${stats.userBadges}`);

  console.log('\n💬 SOCIAL:');
  console.log(`   Analyses IA: ${stats.surveyAnalyses}`);
  console.log(`   Commentaires: ${stats.comments}`);
  console.log(`   Likes: ${stats.likes}`);

  console.log('\n💰 PAIEMENTS:');
  console.log(`   Moyens: ${stats.paymentMethods}`);
  console.log(`   Demandes: ${stats.paymentRequests}`);

  console.log('\n⚙️ CONFIG:');
  console.log(`   Paramètres: ${stats.appSettings}`);

  console.log('\n✅ MIGRATION V2 COMPLÈTE !');
}

// ================================================================
// EXECUTION
// ================================================================

module.exports = {
  finalCompleteMigration,
  migrateCountries,
  migrateCategories,
  migrateProfessions,
  migrateEducationLevels,
  migrateUsers,
  fixUserPasswords,
  migrateSurveys,
  migrateUserSurveys,
  migrateBadges,
  migrateUserBadges,
  migrateSurveyAnalyses,
  migrateCommentsValidated,
  migrateLikesValidated,
  migratePaymentMethods,
  migratePayments,
  migrateAppSettings
};

if (require.main === module) {
  finalCompleteMigration().catch(error => {
    console.error('\n💥 ÉCHEC MIGRATION:', error.message);
    process.exit(1);
  });
}