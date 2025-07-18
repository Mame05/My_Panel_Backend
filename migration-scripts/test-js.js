// Test de migration en JavaScript (sans TypeScript)
const { PrismaClient } = require('@prisma/client');
const mysql = require('mysql2/promise');
require('dotenv').config();

const prisma = new PrismaClient();

async function connectMySQL() {
  return await mysql.createConnection({
    host: process.env.MYSQL_HOST || 'localhost',
    user: process.env.MYSQL_USERNAME || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'panel',
  });
}

async function testMigration() {
  console.log('🧪 TEST - Migration de 10 éléments de chaque...');
  console.log('=====================================\n');

  try {
    // Nettoyer d'abord
    console.log('🧹 Nettoyage...');
    await prisma.userSurvey.deleteMany({});
    await prisma.survey.deleteMany({});
    await prisma.user.deleteMany({});
    await prisma.country.deleteMany({});

    // Test des connexions
    console.log('🔗 Test des connexions...');
    const mysql_connection = await connectMySQL();
    await mysql_connection.end();
    console.log('✅ MySQL OK');

    await prisma.$connect();
    console.log('✅ PostgreSQL OK');

    // Migration test des pays
    await migrateCountries();

    // Migration test des utilisateurs
    await migrateUsers(10);

    // Migration test des sondages
    await migrateSurveys(5);

    // Vérifications
    const counts = {
      countries: await prisma.country.count(),
      users: await prisma.user.count(),
      surveys: await prisma.survey.count(),
    };

    console.log('\n📊 Résultats du test:');
    console.log(`   🌍 Pays: ${counts.countries}`);
    console.log(`   👥 Utilisateurs: ${counts.users}`);
    console.log(`   📋 Sondages: ${counts.surveys}`);

    console.log('\n✅ Test terminé avec succès!');

  } catch (error) {
    console.error('❌ Erreur lors du test:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

async function migrateCountries() {
  console.log('🌍 Migration des pays...');

  const mysql_connection = await connectMySQL();

  try {
    const [countries] = await mysql_connection.execute(`
      SELECT id, code, name, short_name, created_at, updated_at
      FROM country
      WHERE etat = 1
      ORDER BY id ASC
    `);

    console.log(`📊 ${countries.length} pays trouvés`);

    for (const country of countries) {
      await prisma.country.create({
        data: {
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

async function migrateUsers(limit) {
  console.log('👥 Migration des utilisateurs...');

  const mysql_connection = await connectMySQL();

  try {
    const [users] = await mysql_connection.execute(`
      SELECT id, username, email, firstname, lastname, phone,
             country_id, xp, total_mark, created_at, updated_at, etat
      FROM user
      WHERE etat = 1
      ORDER BY created_at ASC
      LIMIT ${limit}
    `);

    console.log(`📊 ${users.length} utilisateurs trouvés`);

    for (const user of users) {
      try {
        // Trouver le pays migré
        let countryId = null;
        if (user.country_id) {
          const country = await prisma.country.findFirst({
            where: { legacy_id: user.country_id }
          });
          countryId = country ? country.id : null;
        }

        await prisma.user.create({
          data: {
            legacy_id: user.id,
            firstname: user.firstname,
            lastname: user.lastname,
            email: user.email,
            phone: user.phone,
            password_hash: 'MIGRATED_PASSWORD',

            // Gamification
            xp: user.xp || 0,
            level: Math.floor((user.xp || 0) / 100) + 1,
            total_points: Math.round((user.total_mark || 0) * 100),
            available_points: Math.round((user.total_mark || 0) * 100),

            // Localisation
            country_id: countryId,

            // Status
            status: 'active',
            email_verified: true,

            // Dates (convertir timestamp Unix vers DateTime)
            created_at: new Date(user.created_at * 1000),
            updated_at: new Date(user.updated_at * 1000),
          }
        });

        console.log(`✅ Utilisateur migré: ${user.email}`);

      } catch (error) {
        console.error(`❌ Erreur pour ${user.email}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

async function migrateSurveys(limit) {
  console.log('📋 Migration des sondages SurveyJS...');

  const mysql_connection = await connectMySQL();

  try {
    const [surveys] = await mysql_connection.execute(`
      SELECT id, name, description, definition, is_surveyjs, mark, type,
             average_time, id_user_create, created_at, updated_at, etat
      FROM survey
      WHERE etat = 1 AND is_surveyjs = 1 AND definition IS NOT NULL
      ORDER BY created_at ASC
      LIMIT ${limit}
    `);

    console.log(`📊 ${surveys.length} sondages SurveyJS trouvés`);

    for (const survey of surveys) {
      try {
        // Trouver le créateur
        let createdBy = null;
        if (survey.id_user_create) {
          const creator = await prisma.user.findFirst({
            where: { legacy_id: survey.id_user_create }
          });
          createdBy = creator ? creator.id : null;
        }

        // Parser la définition SurveyJS
        let definition;
        try {
          definition = JSON.parse(survey.definition);
        } catch (error) {
          console.warn(`⚠️ Définition SurveyJS corrompue pour ${survey.name}`);
          continue;
        }

        await prisma.survey.create({
          data: {
            legacy_id: survey.id,
            title: survey.name,
            description: survey.description || '',
            definition: definition,

            // Rewards (convertir en centimes)
            xp_reward: Math.round((survey.mark || 0) * 10),
            points_reward: Math.round((survey.mark || 0) * 100),

            // Metadata
            status: 'active',
            estimated_duration: Math.round(survey.average_time || 10),
            category: survey.type ? `type_${survey.type}` : null,

            // Tracking
            created_by: createdBy || 1,

            // Dates
            created_at: new Date(survey.created_at),
            updated_at: new Date(survey.updated_at),
          }
        });

        console.log(`✅ Sondage migré: ${survey.name}`);

      } catch (error) {
        console.error(`❌ Erreur pour ${survey.name}:`, error.message);
      }
    }

  } finally {
    await mysql_connection.end();
  }
}

// Lancer le test
testMigration().catch(console.error);
