// // migration-scripts/migrate-optimized.ts
// // Migration optimisée avec stockage JSON pur (plus efficace)
// import { PrismaClient } from '@prisma/client';
// import * as mysql from 'mysql2/promise';
// import * as dotenv from 'dotenv';
//
// dotenv.config();
//
// const prisma = new PrismaClient();
//
// interface MySQLUser {
//   id: number;
//   username: string;
//   email: string;
//   firstname: string;
//   lastname: string;
//   phone: string;
//   country_id: number;
//   xp: number;
//   total_mark: number;
//   created_at: number;
//   updated_at: number;
//   etat: number;
// }
//
// interface MySQLSurvey {
//   id: number;
//   name: string;
//   description: string;
//   definition: string;
//   is_surveyjs: number;
//   mark: number;
//   type: number;
//   average_time: number;
//   id_user_create: number;
//   created_at: string;
//   updated_at: string;
//   etat: number;
// }
//
// interface MySQLUserSurvey {
//   id: number;
//   user_id: number;
//   survey_id: number;
//   is_participated: number;
//   response_json: string;
//   start_time: string;
//   completed_at: string;
//   total_time_spent: number;
//   survey_mark: number;
//   created_at: string;
//   updated_at: string;
// }
//
// async function connectMySQL() {
//   return await mysql.createConnection({
//     host: process.env.MYSQL_HOST || 'localhost',
//     user: process.env.MYSQL_USERNAME || 'root',
//     password: process.env.MYSQL_PASSWORD || '',
//     database: process.env.MYSQL_DATABASE || 'panel',
//   });
// }
//
// // 1. Migration des pays
// async function migrateCountries() {
//   console.log('🌍 Migration des pays...');
//
//   const mysql_connection = await connectMySQL();
//
//   try {
//     const [countries] = await mysql_connection.execute(`
//       SELECT id, code, name, short_name, created_at, updated_at
//       FROM country
//       WHERE etat = 1
//       ORDER BY id ASC
//     `) as [any[], any];
//
//     console.log(`📊 ${countries.length} pays trouvés`);
//
//     for (const country of countries) {
//       await prisma.country.upsert({
//         where: { legacy_id: country.id },
//         update: {
//           name: country.name,
//           code: country.code,
//           short_name: country.short_name,
//         },
//         create: {
//           legacy_id: country.id,
//           code: country.code,
//           name: country.name,
//           short_name: country.short_name,
//           is_active: true,
//           created_at: new Date(country.created_at),
//           updated_at: new Date(country.updated_at),
//         }
//       });
//     }
//
//     console.log('✅ Pays migrés avec succès');
//   } finally {
//     await mysql_connection.end();
//   }
// }
//
// // 2. Migration des utilisateurs
// async function migrateUsers(limit?: number) {
//   console.log('👥 Migration des utilisateurs...');
//
//   const mysql_connection = await connectMySQL();
//
//   try {
//     let query = `
//       SELECT id, username, email, firstname, lastname, phone,
//              country_id, xp, total_mark, created_at, updated_at, etat
//       FROM user
//       WHERE etat = 1
//       ORDER BY created_at ASC
//     `;
//
//     if (limit) {
//       query += ` LIMIT ${limit}`;
//     }
//
//     const [users] = await mysql_connection.execute(query) as [MySQLUser[], any];
//
//     console.log(`📊 ${users.length} utilisateurs trouvés`);
//
//     for (const user of users) {
//       try {
//         // Trouver le pays migré
//         let countryId: number | null = null;
//         if (user.country_id) {
//           const country = await prisma.country.findFirst({
//             where: { legacy_id: user.country_id }
//           });
//           countryId = country?.id || null;
//         }
//
//         await prisma.user.create({
//           data: {
//             legacy_id: user.id,
//             firstname: user.firstname,
//             lastname: user.lastname,
//             email: user.email,
//             phone: user.phone,
//             password_hash: 'MIGRATED_PASSWORD', // À changer lors de la première connexion
//
//             // Gamification
//             xp: user.xp || 0,
//             level: Math.floor((user.xp || 0) / 100) + 1,
//             total_points: Math.round((user.total_mark || 0) * 100), // Convertir en centimes
//             available_points: Math.round((user.total_mark || 0) * 100),
//
//             // Localisation
//             country_id: countryId,
//
//             // Status
//             status: 'active',
//             email_verified: true, // Supposer que les anciens users sont vérifiés
//
//             // Dates (convertir timestamp Unix vers DateTime)
//             created_at: new Date(user.created_at * 1000),
//             updated_at: new Date(user.updated_at * 1000),
//           }
//         });
//
//         console.log(`✅ Utilisateur migré: ${user.email}`);
//
//       } catch (error) {
//         console.error(`❌ Erreur pour ${user.email}:`, error.message);
//       }
//     }
//
//   } finally {
//     await mysql_connection.end();
//   }
// }
//
// // 3. Migration des sondages SurveyJS
// async function migrateSurveys(limit?: number) {
//   console.log('📋 Migration des sondages SurveyJS...');
//
//   const mysql_connection = await connectMySQL();
//
//   try {
//     let query = `
//       SELECT id, name, description, definition, is_surveyjs, mark, type,
//              average_time, id_user_create, created_at, updated_at, etat
//       FROM survey
//       WHERE etat = 1 AND is_surveyjs = 1 AND definition IS NOT NULL
//       ORDER BY created_at ASC
//     `;
//
//     if (limit) {
//       query += ` LIMIT ${limit}`;
//     }
//
//     const [surveys] = await mysql_connection.execute(query) as [MySQLSurvey[], any];
//
//     console.log(`📊 ${surveys.length} sondages SurveyJS trouvés`);
//
//     for (const survey of surveys) {
//       try {
//         // Trouver le créateur
//         let createdBy: number | null = null;
//         if (survey.id_user_create) {
//           const creator = await prisma.user.findFirst({
//             where: { legacy_id: survey.id_user_create }
//           });
//           createdBy = creator?.id || null;
//         }
//
//         // Parser la définition SurveyJS
//         let definition;
//         try {
//           definition = JSON.parse(survey.definition);
//         } catch (error) {
//           console.warn(`⚠️ Définition SurveyJS corrompue pour ${survey.name}`);
//           continue;
//         }
//
//         await prisma.survey.create({
//           data: {
//             legacy_id: survey.id,
//             title: survey.name,
//             description: survey.description || '',
//             definition: definition,
//
//             // Rewards (convertir en centimes)
//             xp_reward: Math.round((survey.mark || 0) * 10),
//             points_reward: Math.round((survey.mark || 0) * 100),
//
//             // Metadata
//             status: 'active',
//             estimated_duration: Math.round(survey.average_time || 10),
//             category: survey.type ? `type_${survey.type}` : null,
//
//             // Tracking
//             created_by: createdBy || 1, // Fallback si créateur non trouvé
//
//             // Dates
//             created_at: new Date(survey.created_at),
//             updated_at: new Date(survey.updated_at),
//           }
//         });
//
//         console.log(`✅ Sondage migré: ${survey.name}`);
//
//       } catch (error) {
//         console.error(`❌ Erreur pour ${survey.name}:`, error.message);
//       }
//     }
//
//   } finally {
//     await mysql_connection.end();
//   }
// }
//
// // 4. Migration des participations avec réponses JSON
// async function migrateUserSurveys(limit?: number) {
//   console.log('🎯 Migration des participations avec réponses JSON...');
//
//   const mysql_connection = await connectMySQL();
//
//   try {
//     let query = `
//       SELECT us.id, us.user_id, us.survey_id, us.is_participated,
//              us.response_json, us.start_time, us.completed_at,
//              us.total_time_spent, us.survey_mark, us.created_at, us.updated_at
//       FROM user_survey us
//       INNER JOIN survey s ON us.survey_id = s.id
//       WHERE us.etat = 1 AND s.is_surveyjs = 1
//       ORDER BY us.created_at ASC
//     `;
//
//     if (limit) {
//       query += ` LIMIT ${limit}`;
//     }
//
//     const [userSurveys] = await mysql_connection.execute(query) as [MySQLUserSurvey[], any];
//
//     console.log(`📊 ${userSurveys.length} participations SurveyJS trouvées`);
//
//     for (const userSurvey of userSurveys) {
//       try {
//         // Trouver l'utilisateur migré
//         const user = await prisma.user.findFirst({
//           where: { legacy_id: userSurvey.user_id }
//         });
//
//         if (!user) {
//           console.warn(`⚠️ Utilisateur non trouvé: ${userSurvey.user_id}`);
//           continue;
//         }
//
//         // Trouver le sondage migré
//         const survey = await prisma.survey.findFirst({
//           where: { legacy_id: userSurvey.survey_id }
//         });
//
//         if (!survey) {
//           console.warn(`⚠️ Sondage non trouvé: ${userSurvey.survey_id}`);
//           continue;
//         }
//
//         // Mapper le statut
//         let status = 'in_progress';
//         if (userSurvey.is_participated === 3) {
//           status = 'completed';
//         } else if (userSurvey.is_participated === 2) {
//           status = 'abandoned';
//         }
//
//         // Parser les réponses JSON
//         let responseData = null;
//         if (userSurvey.response_json) {
//           try {
//             responseData = JSON.parse(userSurvey.response_json);
//           } catch (error) {
//             console.warn(`⚠️ Réponses JSON corrompues pour participation ${userSurvey.id}`);
//           }
//         }
//
//         // Si pas de response_json, récupérer depuis les anciennes tables
//         if (!responseData && status === 'completed') {
//           responseData = await buildResponseDataFromOldTables(mysql_connection, userSurvey.id);
//         }
//
//         await prisma.userSurvey.create({
//           data: {
//             legacy_id: userSurvey.id,
//             user_id: user.id,
//             survey_id: survey.id,
//
//             status: status,
//             response_data: responseData,
//             completion_percent: status === 'completed' ? 100 : 0,
//
//             // Timing
//             started_at: userSurvey.start_time ? new Date(userSurvey.start_time) : new Date(userSurvey.created_at),
//             completed_at: userSurvey.completed_at ? new Date(userSurvey.completed_at) : null,
//             duration_seconds: userSurvey.total_time_spent ? Math.round(userSurvey.total_time_spent * 60) : null,
//
//             // Rewards
//             xp_awarded: Math.round((userSurvey.survey_mark || 0) * 10),
//             points_awarded: Math.round((userSurvey.survey_mark || 0) * 100),
//
//             // Quality
//             is_valid: true,
//             quality_score: status === 'completed' ? 1.0 : null,
//           }
//         });
//
//         console.log(`✅ Participation migrée: User ${user.firstname} -> ${survey.title}`);
//
//       } catch (error) {
//         console.error(`❌ Erreur participation ${userSurvey.id}:`, error.message);
//       }
//     }
//
//   } finally {
//     await mysql_connection.end();
//   }
// }
//
// // Fonction helper pour construire response_data depuis les anciennes tables
// async function buildResponseDataFromOldTables(mysql_connection: mysql.Connection, userSurveyId: number) {
//   try {
//     // Essayer depuis survey_responses d'abord
//     const [surveyResponses] = await mysql_connection.execute(`
//       SELECT question_key, text_value, numeric_value, boolean_value, json_value
//       FROM survey_responses
//       WHERE user_survey_id = ?
//       ORDER BY question_key
//     `, [userSurveyId]) as [any[], any];
//
//     if (surveyResponses.length > 0) {
//       const responseData: any = {};
//
//       for (const response of surveyResponses) {
//         let value: any;
//
//         if (response.json_value) {
//           try {
//             value = JSON.parse(response.json_value);
//           } catch (e) {
//             value = response.text_value;
//           }
//         } else if (response.boolean_value !== null) {
//           value = response.boolean_value ? true : false;
//         } else if (response.numeric_value !== null) {
//           value = response.numeric_value || 0;
//         } else {
//           value = response.text_value;
//         }
//
//         responseData[response.question_key] = value;
//       }
//
//       return responseData;
//     }
//
//     // Sinon essayer depuis les anciennes tables answers
//     const [answers] = await mysql_connection.execute(`
//       SELECT a.value, q.position
//       FROM answers a
//       INNER JOIN question q ON a.question_id = q.id
//       WHERE a.user_survey_id = ? AND a.etat = 1
//       ORDER BY q.position
//     `, [userSurveyId]) as [any[], any];
//
//     if (answers.length > 0) {
//       const responseData: any = {};
//
//       for (const answer of answers) {
//         const questionKey = `q${answer.position}`;
//         responseData[questionKey] = answer.value;
//       }
//
//       return responseData;
//     }
//
//     return null;
//
//   } catch (error) {
//     console.warn(`⚠️ Erreur construction responseData: ${error.message}`);
//     return null;
//   }
// }
//
// // Script de test
// async function testMigration() {
//   console.log('🧪 TEST - Migration avec 10 éléments de chaque...');
//   console.log('=====================================\n');
//
//   try {
//     // Nettoyer d'abord
//     console.log('🧹 Nettoyage...');
//     await prisma.userSurvey.deleteMany({});
//     await prisma.survey.deleteMany({});
//     await prisma.user.deleteMany({});
//     await prisma.country.deleteMany({});
//
//     // Migration test
//     await migrateCountries();
//     await migrateUsers(10);
//     await migrateSurveys(5);
//     await migrateUserSurveys(20);
//
//     // Vérifications
//     const counts = {
//       countries: await prisma.country.count(),
//       users: await prisma.user.count(),
//       surveys: await prisma.survey.count(),
//       userSurveys: await prisma.userSurvey.count(),
//     };
//
//     console.log('\n📊 Résultats du test:');
//     console.log(`   🌍 Pays: ${counts.countries}`);
//     console.log(`   👥 Utilisateurs: ${counts.users}`);
//     console.log(`   📋 Sondages: ${counts.surveys}`);
//     console.log(`   🎯 Participations: ${counts.userSurveys}`);
//
//     // Test des réponses JSON
//     const sampleUserSurvey = await prisma.userSurvey.findFirst({
//       where: { status: 'completed' },
//       include: { survey: true, user: true }
//     });
//
//     if (sampleUserSurvey?.response_data) {
//       console.log('\n🎭 Exemple de réponses JSON:');
//       console.log(`   👤 ${sampleUserSurvey.user.firstname} ${sampleUserSurvey.user.lastname}`);
//       console.log(`   📋 ${sampleUserSurvey.survey.title}`);
//       console.log(`   💬 Réponses:`, Object.keys(sampleUserSurvey.response_data as any).length, 'questions');
//     }
//
//     console.log('\n✅ Test terminé avec succès!');
//
//   } catch (error) {
//     console.error('❌ Erreur lors du test:', error);
//   }
// }
//
// // Migration complète
// async function fullMigration() {
//   console.log('🚀 MIGRATION COMPLÈTE...');
//   console.log('=====================================\n');
//
//   try {
//     await migrateCountries();
//     await migrateUsers();
//     await migrateSurveys();
//     await migrateUserSurveys();
//
//     console.log('\n🎉 Migration complète terminée avec succès!');
//
//   } catch (error) {
//     console.error('❌ Erreur lors de la migration complète:', error);
//   } finally {
//     await prisma.$disconnect();
//   }
// }
//
// // Export des fonctions
// export { testMigration, fullMigration };
//
// // Exécution selon l'argument
// if (require.main === module) {
//   const arg = process.argv[2];
//
//   if (arg === 'test') {
//     testMigration().catch(console.error);
//   } else if (arg === 'full') {
//     fullMigration().catch(console.error);
//   } else {
//     console.log('Usage: ts-node migrate-optimized.ts [test|full]');
//   }
// }
