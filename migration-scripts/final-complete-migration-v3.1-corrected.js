// migration-scripts/final-complete-migration-v3-corrected.js
// Migration COMPLÈTE avec corrections points/XP (SANS MULTIPLICATION)
// ✅ CORRECTION V3.1 : Mapping correct de is_participated vers status
//
// - Référentiels: pays, catégories, professions, niveaux d'éducation
// - Utilisateurs (+ passwords)
// - Sondages + participations (SurveyJS)
// - Analyses IA
// - Badges + User Badges
// - Commentaires: analyses (survey_analysis) + sondages (survey)
// - Likes: analyses + sondages
// - Paiements: méthodes + paiements panélistes + participants
// - Réglages d'app
// - Statistiques finales
//
// ✅ CORRECTIONS V3: Pas de multiplication pour points et XP
// ✅ CORRECTIONS V3.1: Mapping correct de status (not_started au lieu de in_progress par défaut)
//
// Pré-requis : PRISMA connecté à PostgreSQL, MySQL accessible depuis .env
// Safe à relancer (upserts / contrôles d'existence)

const { PrismaClient } = require('@prisma/client');
const mysql = require('mysql2/promise');
require('dotenv').config();

const prisma = new PrismaClient();

// ------------------------ Helpers ------------------------
async function connectMySQL() {
  return await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    user: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });
}

function safeJSON(str, fallback = null) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

function slugifyKey(name) {
  return (name || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function mapPayStatus(code) {
  // 3=effectué, 1=annulé, 4=rejeté, 2=validé(en cours), sinon pending
  if (code === 3) return 'completed';
  if (code === 1) return 'cancelled';
  if (code === 4) return 'failed';
  if (code === 2) return 'processing';
  return 'pending';
}

// ════════════════════════════════════════════════════════════════════════════
// ✅ NOUVEAU : Mapping correct de is_participated vers status
// ════════════════════════════════════════════════════════════════════════════
function mapParticipatedToStatus(isParticipated) {
  // MySQL:
  // 0 = WAITING (pas commencé)
  // 1 = ACCEPTED (en cours)
  // 2 = REJECTED (abandonné)
  // 4 = ENDED (terminé)

  switch (isParticipated) {
    case 0:
      return 'not_started';   // ✅ CORRIGÉ (était 'in_progress' avant)
    case 1:
      return 'in_progress';
    case 2:
      return 'abandoned';
    case 4:
      return 'completed';
    default:
      return 'not_started';   // Par défaut
  }
}

// ------------------------ Orchestrateur ------------------------
async function run() {
  console.log('🚀 MIGRATION COMPLÈTE V3.1 (CORRIGÉE - MAPPING STATUS)');
  console.log('='.repeat(80));

  const t0 = Date.now();
  try {
    // 1) Référentiels
    console.log('\n🔴 ÉTAPE 1 • Référentiels');
    await migrateCountries();
    await migrateCategories();
    await migrateProfessions();
    await migrateEducationLevels();

    // 2) Utilisateurs
    console.log('\n🔴 ÉTAPE 2 • Utilisateurs');
    await migrateUsers();
    await fixUserPasswords();

    // 3) Sondages + participations
    console.log('\n🔴 ÉTAPE 3 • Sondages & Participations');
    await migrateSurveys();
    await migrateUserSurveys();

    // 4) Analyses IA
    console.log('\n🟠 ÉTAPE 4 • Analyses IA');
    await migrateSurveyAnalyses();

    // 5) Gamification
    console.log('\n🏆 ÉTAPE 5 • Gamification');
    await migrateBadges();
    await migrateUserBadges();

    // 6) Social: Commentaires + Likes
    console.log('\n🟠 ÉTAPE 6 • Social (Commentaires & Likes)');
    await migrateCommentsAll();
    await migrateLikesAll();

    // 7) Paiements
    console.log('\n💰 ÉTAPE 7 • Paiements');
    await migratePaymentMethods();
    await migrateParticipants();
    await migratePaymentsPanelists();

    // 8) Réglages app
    console.log('\n⚙️ ÉTAPE 8 • Réglages');
    await migrateAppSettings();

    // 9) Stats
    await showFinalStats();

    console.log(`\n🎉 MIGRATION V3.1 TERMINÉE EN ${Math.round((Date.now() - t0) / 1000)}s`);
  } catch (e) {
    console.error('\n💥 ERREUR CRITIQUE:', e.message);
    console.error(e.stack);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// ------------------------ Étape 1 : Référentiels ------------------------
async function migrateCountries() {
  console.log('🌍 Pays...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, code, name, short_name, created_at, updated_at
      FROM country WHERE etat = 1 ORDER BY id ASC
    `);

    console.log(`   📊 ${rows.length} pays`);
    for (const r of rows) {
      await prisma.country.upsert({
        where: { legacy_id: r.id },
        update: {
          name: r.name, code: r.code, short_name: r.short_name, is_active: true
        },
        create: {
          legacy_id: r.id, code: r.code, name: r.name, short_name: r.short_name,
          is_active: true,
          created_at: new Date(r.created_at), updated_at: new Date(r.updated_at)
        }
      });
    }
    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

async function migrateCategories() {
  console.log('📂 Catégories (themes)...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, name, created_at, updated_at
      FROM theme WHERE etat = 1 ORDER BY id ASC
    `);
    console.log(`   📊 ${rows.length} catégories`);

    for (const t of rows) {
      const key = slugifyKey(t.name);
      let icon = 'category';
      const name = (t.name || '').toLowerCase();
      if (name.includes('automobile')) icon = 'directions_car';
      else if (name.includes('sant')) icon = 'medical_services';
      else if (name.includes('sport')) icon = 'sports_soccer';
      else if (name.includes('alimentation')) icon = 'restaurant';
      else if (name.includes('entrepren')) icon = 'business_center';
      else if (name.includes('soci')) icon = 'people';
      else if (name.includes('transport')) icon = 'local_shipping';
      else if (name.includes('internet')) icon = 'language';
      else if (name.includes('télé') || name.includes('telecom')) icon = 'router';
      else if (name.includes('éduc') || name.includes('educ')) icon = 'school';
      else if (name.includes('jeu')) icon = 'sports_esports';
      else if (name.includes('profil')) icon = 'account_circle';
      else if (name.includes('sociolog')) icon = 'psychology';
      else if (name.includes('voyage')) icon = 'flight';
      else if (name.includes('histoire')) icon = 'history_edu';
      else if (name.includes('audiovisuel')) icon = 'movie';
      else if (name.includes('musique')) icon = 'music_note';
      else if (name.includes('célébr') || name.includes('celebr')) icon = 'celebration';
      else if (name.includes('loisir')) icon = 'beach_access';
      else if (name.includes('finance')) icon = 'attach_money';
      else if (name.includes('intelligence') || name.includes('artificielle')) icon = 'smart_toy';
      else if (name.includes('panel')) icon = 'dashboard';
      else if (name.includes('divers')) icon = 'widgets';
      else if (name.includes('travail') || name.includes('emploi')) icon = 'work';
      else if (name.includes('jeunes') || name.includes('insertion') || name.includes('étude') || name.includes('etude')) icon = 'school';
      else if (name.includes('politique')) icon = 'how_to_vote';

      const description = `Sondages et enquêtes sur ${t.name}`;
      await prisma.category.upsert({
        where: { legacy_id: t.id },
        update: { name: t.name, description },
        create: {
          legacy_id: t.id,
          key, name: t.name, description, icon,
          is_active: true, sort_order: t.id,
          created_at: new Date(t.created_at), updated_at: new Date(t.updated_at)
        }
      });
    }
    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

async function migrateProfessions() {
  console.log('💼 Professions...');
  const list = [
    { key: 'student', name: 'Étudiant', icon: 'school', category: 'education' },
    { key: 'teacher', name: 'Enseignant', icon: 'person', category: 'education' },
    { key: 'engineer', name: 'Ingénieur', icon: 'engineering', category: 'tech' },
    { key: 'developer', name: 'Développeur', icon: 'code', category: 'tech' },
    { key: 'doctor', name: 'Médecin', icon: 'medical_services', category: 'health' },
    { key: 'nurse', name: 'Infirmier(ère)', icon: 'medical_services', category: 'health' },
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
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    await prisma.profession.upsert({
      where: { key: p.key },
      update: { name: p.name, icon: p.icon, category: p.category, is_active: true, sort_order: i },
      create: { key: p.key, name: p.name, icon: p.icon, category: p.category, is_active: true, sort_order: i }
    });
  }
  console.log('   ✅ OK');
}

async function migrateEducationLevels() {
  console.log('🎓 Niveaux d\'éducation...');
  const list = [
    { key: 'none', name: 'Aucun', level: 0 },
    { key: 'primary', name: 'Primaire', level: 1 },
    { key: 'secondary', name: 'Secondaire', level: 2 },
    { key: 'high_school', name: 'Lycée', level: 3 },
    { key: 'bachelor', name: 'Licence/Bachelor', level: 4 },
    { key: 'master', name: 'Master', level: 5 },
    { key: 'phd', name: 'Doctorat/PhD', level: 6 },
  ];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    await prisma.educationLevel.upsert({
      where: { key: e.key },
      update: { name: e.name, level: e.level, is_active: true, sort_order: i },
      create: { key: e.key, name: e.name, level: e.level, icon: 'school', is_active: true, sort_order: i }
    });
  }
  console.log('   ✅ OK');
}

// ------------------------ Étape 2 : Utilisateurs ------------------------
async function migrateUsers() {
  console.log('👥 Utilisateurs...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, username, email, firstname, lastname, phone,
             country_id, xp, total_mark, created_at, updated_at,
             user_parent_id, referral_code, status
      FROM user
      WHERE status IN (10, 20, 9, 1, 2)
      ORDER BY created_at ASC
    `);
    console.log(`   📊 ${rows.length} utilisateurs`);

    let done = 0;
    for (const u of rows) {
      // pays
      let countryId = null;
      if (u.country_id) {
        const c = await prisma.country.findFirst({ where: { legacy_id: u.country_id } });
        countryId = c?.id || null;
      }
      // parrain
      let parentUserId = null;
      if (u.user_parent_id) {
        const p = await prisma.user.findFirst({ where: { legacy_id: u.user_parent_id }});
        parentUserId = p?.id || null;
      }
      // statut
      let st = 'active';
      if (u.status === 20 || u.status === 2 || u.status === 9) st = 'inactive';

      // ✅ CORRECTION: Pas de multiplication pour total_points et available_points
      await prisma.user.upsert({
        where: { legacy_id: u.id },
        update: {
          firstname: u.firstname, lastname: u.lastname,
          xp: u.xp || 0, level: Math.floor((u.xp||0)/100)+1,
          next_level_xp: (Math.floor((u.xp||0)/100)+1)*100,
          total_points: Math.round(u.total_mark || 0),
          available_points: Math.round(u.total_mark || 0),
          status: st, country_id: countryId, parent_user_id: parentUserId,
          referral_code: u.referral_code,
        },
        create: {
          legacy_id: u.id,
          firstname: u.firstname, lastname: u.lastname,
          email: u.email, phone: u.phone,
          password_hash: 'MIGRATED_PASSWORD',
          xp: u.xp || 0, level: Math.floor((u.xp||0)/100)+1,
          next_level_xp: (Math.floor((u.xp||0)/100)+1)*100,
          total_points: Math.round(u.total_mark || 0),
          available_points: Math.round(u.total_mark || 0),
          country_id: countryId, parent_user_id: parentUserId,
          referral_code: u.referral_code, status: st,
          email_verified: u.status !== 9,
          created_at: new Date(u.created_at * 1000),
          updated_at: new Date(u.updated_at * 1000),
        }
      });
      if (++done % 1000 === 0) console.log(`   📈 ${done}/${rows.length}`);
    }
    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

async function fixUserPasswords() {
  console.log('🔑 Passwords...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, password_hash FROM user
      WHERE password_hash IS NOT NULL AND password_hash <> ''
    `);
    let updated = 0;
    for (const r of rows) {
      const res = await prisma.user.updateMany({
        where: { legacy_id: r.id, password_hash: 'MIGRATED_PASSWORD' },
        data: { password_hash: r.password_hash }
      });
      updated += res.count;
    }
    console.log(`   ✅ ${updated} mot(s) de passe mis à jour`);
  } finally { await cnx.end(); }
}

// ------------------------ Étape 3 : Sondages & Participations ------------------------
async function migrateSurveys() {
  console.log('📋 Sondages...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT s.id, s.name, s.description, s.definition, s.mark, s.type,
             s.average_time, s.id_user_create, s.created_at, s.updated_at,
             s.max_participant, s.start_date, s.end_date, s.is_open,
             s.theme_id
      FROM survey s
      WHERE s.is_surveyjs = 1 AND s.definition IS NOT NULL
      ORDER BY s.created_at ASC
    `);
    console.log(`   📊 ${rows.length} sondages`);

    let done = 0;
    for (const s of rows) {
      const definition = safeJSON(s.definition);
      if (!definition) continue;

      let createdBy = 1;
      if (s.id_user_create) {
        const u = await prisma.user.findFirst({ where: { legacy_id: s.id_user_create }});
        createdBy = u?.id || 1;
      }

      let categoryId = null;
      if (s.theme_id) {
        const cat = await prisma.category.findFirst({ where: { legacy_id: s.theme_id }});
        categoryId = cat?.id || null;
      }

      let status = 'active';
      if (!s.is_open) status = 'paused';
      else if (s.end_date && new Date(s.end_date) < new Date()) status = 'completed';

      // ✅ CORRECTION: Pas de multiplication pour xp_reward et points_reward
      await prisma.survey.upsert({
        where: { legacy_id: s.id },
        update: {
          title: s.name, description: s.description || '', definition,
          status, category_id: categoryId
        },
        create: {
          legacy_id: s.id, title: s.name, description: s.description || '',
          definition, category_id: categoryId,
          max_participants: s.max_participant || 1000,
          xp_reward: Math.round(s.mark || 0),
          points_reward: Math.round(s.mark || 0),
          status,
          published_at: s.start_date ? new Date(s.start_date) : new Date(s.created_at),
          expires_at: s.end_date ? new Date(s.end_date) : null,
          estimated_duration: Math.round(s.average_time || 10),
          created_by: createdBy,
          created_at: new Date(s.created_at),
          updated_at: new Date(s.updated_at),
        }
      });

      if (++done % 100 === 0) console.log(`   📈 ${done}/${rows.length}`);
    }
    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

async function migrateUserSurveys() {
  console.log('🎯 Participations...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT us.id, us.user_id, us.survey_id, us.is_participated,
             us.response_json, us.start_time, us.finished_at,
             us.total_time_spent, us.survey_mark, us.created_at, us.updated_at,
             us.verification_state
      FROM user_survey us
             INNER JOIN survey s ON us.survey_id = s.id
      WHERE us.etat = 1 AND s.is_surveyjs = 1
      ORDER BY us.created_at ASC
    `);
    console.log(`   📊 ${rows.length} participations`);

    // ✅ Stats pour vérification
    const stats = {
      not_started: 0,
      in_progress: 0,
      abandoned: 0,
      completed: 0
    };

    let done = 0;
    for (const r of rows) {
      const user = await prisma.user.findFirst({ where: { legacy_id: r.user_id }});
      const survey = await prisma.survey.findFirst({ where: { legacy_id: r.survey_id }});
      if (!user || !survey) continue;

      // ════════════════════════════════════════════════════════════════════
      // ✅ CORRECTION V3.1 : Utiliser la nouvelle fonction de mapping
      // ════════════════════════════════════════════════════════════════════
      const status = mapParticipatedToStatus(r.is_participated);
      stats[status]++;

      const isValid = r.verification_state === 2 ? false : true;

      let responseData = safeJSON(r.response_json, null);
      if (responseData === null) responseData = {};

      let completionPercent = 0;
      if (status === 'completed') completionPercent = 100;
      else if (status === 'in_progress' && responseData && Object.keys(responseData).length > 0) {
        completionPercent = 50;
      }
      // not_started = 0%

      // ✅ CORRECTION: Pas de multiplication pour xp_awarded et points_awarded
      await prisma.userSurvey.upsert({
        where: { legacy_id: r.id },
        update: {
          status, response_data: responseData, completion_percent: completionPercent, is_valid: isValid
        },
        create: {
          legacy_id: r.id, user_id: user.id, survey_id: survey.id,
          status, response_data: responseData, completion_percent: completionPercent,
          started_at: r.start_time ? new Date(r.start_time) : new Date(r.created_at),
          completed_at: r.finished_at ? new Date(r.finished_at) : null,
          duration_seconds: r.total_time_spent ? Math.round(r.total_time_spent * 60) : null,
          is_valid: isValid,
          quality_score: status === 'completed' ? (isValid ? 1.0 : 0.5) : null,
          validation_notes: !isValid ? 'Migré avec état rejeté' : null,
          xp_awarded: Math.round(r.survey_mark || 0),
          points_awarded: Math.round(r.survey_mark || 0),
        }
      });

      if (++done % 5000 === 0) console.log(`   📈 ${done}/${rows.length}`);
    }

    // ✅ Afficher les stats de mapping
    console.log('   ✅ OK');
    console.log(`   📊 Répartition des status:`);
    console.log(`      ⏳ not_started: ${stats.not_started}`);
    console.log(`      🔄 in_progress: ${stats.in_progress}`);
    console.log(`      ❌ abandoned: ${stats.abandoned}`);
    console.log(`      ✅ completed: ${stats.completed}`);

  } finally { await cnx.end(); }
}

// ------------------------ Étape 4 : Analyses IA ------------------------
async function migrateSurveyAnalyses() {
  console.log('🧠 Analyses IA...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, survey_id, analysis_result, is_validated, created_at,
             like_count, share_count, last_shared_at
      FROM survey_analysis ORDER BY created_at ASC
    `);
    console.log(`   📊 ${rows.length} analyses`);

    for (const a of rows) {
      const survey = await prisma.survey.findFirst({ where: { legacy_id: a.survey_id }});
      if (!survey) continue;

      const title = (a.analysis_result || '').replace(/[^\w\s]/g, ' ').trim().slice(0, 100) || `Analyse du sondage ${survey.title}`;
      await prisma.surveyAnalysis.upsert({
        where: { legacy_id: a.id },
        update: {
          title, content: a.analysis_result, is_published: Boolean(a.is_validated)
        },
        create: {
          legacy_id: a.id, survey_id: survey.id, title, content: a.analysis_result,
          ai_generated: true, is_published: Boolean(a.is_validated),
          view_count: 0, like_count: a.like_count || 0, comment_count: 0,
          share_count: a.share_count || 0,
          popularity_score: (a.like_count || 0) * 2 + (a.share_count || 0) * 3,
          trending_score: 0,
          created_at: new Date(a.created_at),
          updated_at: new Date(a.created_at),
          published_at: a.is_validated ? new Date(a.created_at) : null,
        }
      });
    }
    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

// ------------------------ Étape 5 : Gamification ------------------------
async function migrateBadges() {
  console.log('🏆 Badges...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, name, description, image, actions, xp_required,
             created_at, updated_at, icon
      FROM badge
      ORDER BY xp_required ASC
    `);

    console.log(`   📊 ${rows.length} badges`);

    for (let i = 0; i < rows.length; i++) {
      const b = rows[i];

      // Déterminer une couleur basée sur le niveau
      let color = '#94a3b8'; // gris par défaut
      if (b.xp_required >= 10000) color = '#8b5cf6'; // violet
      else if (b.xp_required >= 5000) color = '#f59e0b'; // orange
      else if (b.xp_required >= 1000) color = '#3b82f6'; // bleu

      // Mapper l'icône si vide
      let icon = b.icon || '';
      if (!icon) {
        const name = (b.name || '').toLowerCase();
        if (name.includes('début')) icon = 'star';
        else if (name.includes('explor')) icon = 'explore';
        else if (name.includes('contribu')) icon = 'volunteer_activism';
        else if (name.includes('expert')) icon = 'workspace_premium';
        else if (name.includes('maître') || name.includes('maitre')) icon = 'military_tech';
        else if (name.includes('légende') || name.includes('legende')) icon = 'emoji_events';
        else icon = 'emoji_events';
      }

      await prisma.badge.upsert({
        where: { legacy_id: b.id },
        update: {
          name: b.name,
          description: b.description,
          icon,
          color,
          xp_required: b.xp_required
        },
        create: {
          legacy_id: b.id,
          name: b.name,
          description: b.description || `Badge ${b.name}`,
          icon,
          color,
          xp_required: b.xp_required,
          criteria: {
            xp_threshold: b.xp_required,
            actions: b.actions || null
          },
          image_url: b.image || null,
          is_active: true,
          sort_order: i,
          created_at: b.created_at ? new Date(b.created_at) : new Date(),
          updated_at: b.updated_at ? new Date(b.updated_at) : new Date(),
        }
      });
    }

    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

async function migrateUserBadges() {
  console.log('🎖️ User Badges...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, user_id, badge_id, unlocked_at
      FROM user_badge
      ORDER BY unlocked_at ASC
    `);

    console.log(`   📊 ${rows.length} attributions`);

    let done = 0, skip = 0;
    for (const ub of rows) {
      const user = await prisma.user.findFirst({ where: { legacy_id: ub.user_id }});
      const badge = await prisma.badge.findFirst({ where: { legacy_id: ub.badge_id }});

      if (!user || !badge) { skip++; continue; }

      // Vérifier si déjà existant
      const exists = await prisma.userBadge.findFirst({
        where: { user_id: user.id, badge_id: badge.id }
      });

      if (exists) { skip++; continue; }

      await prisma.userBadge.create({
        data: {
          user_id: user.id,
          badge_id: badge.id,
          earned_at: ub.unlocked_at ? new Date(ub.unlocked_at) : new Date(),
          progress_data: null,
          is_visible: true
        }
      });

      done++;
    }

    console.log(`   ✅ ${done} créés, ${skip} ignorés`);
  } finally { await cnx.end(); }
}

// ------------------------ Étape 6 : Social ------------------------
async function migrateCommentsAll() {
  console.log('💬 Commentaires (analyses + sondages)...');
  const cnx = await connectMySQL();
  try {
    // A) Commentaires sur ANALYSES
    const [onAnalyses] = await cnx.execute(`
      SELECT c.id, c.survey_analysis_id, c.message, c.id_user_create,
             c.created_at, c.updated_at, c.like_count, c.parent_id
      FROM comment c
      WHERE c.etat = 1
        AND c.survey_analysis_id IS NOT NULL
        AND c.message IS NOT NULL
        AND c.message <> ''
      ORDER BY c.created_at ASC
    `);
    console.log(`   🧠 ${onAnalyses.length} commentaires (analyses)`);

    let doneA = 0, skipA = 0;
    for (const c of onAnalyses) {
      const user = await prisma.user.findFirst({ where: { legacy_id: c.id_user_create }});
      const analysis = await prisma.surveyAnalysis.findFirst({ where: { legacy_id: c.survey_analysis_id }});
      if (!user || !analysis) { skipA++; continue; }

      const exists = await prisma.comment.findFirst({ where: { legacy_id: c.id }});
      if (exists) { skipA++; continue; }

      let parent_id = null;
      if (c.parent_id) {
        const parent = await prisma.comment.findFirst({ where: { legacy_id: c.parent_id }});
        parent_id = parent?.id || null;
      }

      await prisma.comment.create({
        data: {
          legacy_id: c.id, user_id: user.id, content: c.message.trim(),
          target_type: 'survey_analysis',
          target_id: analysis.id,
          parent_id, depth: parent_id ? 1 : 0,
          is_approved: true, is_flagged: false,
          like_count: c.like_count || 0, reply_count: 0,
          created_at: new Date(c.created_at),
          updated_at: new Date(c.updated_at || c.created_at),
        }
      });
      if (++doneA % 200 === 0) console.log(`     📈 analyses: ${doneA}/${onAnalyses.length}`);
    }

    // B) Commentaires sur SONDAGES (via user_survey)
    const [onUserSurvey] = await cnx.execute(`
      SELECT c.id, c.user_survey_id, c.parent_id, c.message, c.like_count,
             c.created_at, c.updated_at, c.id_user_create, us.survey_id AS mysql_survey_id
      FROM comment c
             INNER JOIN user_survey us ON us.id = c.user_survey_id
      WHERE c.etat = 1
        AND c.user_survey_id IS NOT NULL
        AND c.message IS NOT NULL
        AND c.message <> ''
      ORDER BY c.created_at ASC
    `);
    console.log(`   🗳️ ${onUserSurvey.length} commentaires (sondages)`);

    let doneS = 0, skipS = 0;
    for (const c of onUserSurvey) {
      const exists = await prisma.comment.findFirst({ where: { legacy_id: c.id }});
      if (exists) { skipS++; continue; }

      const user = await prisma.user.findFirst({ where: { legacy_id: c.id_user_create }});
      const survey = await prisma.survey.findFirst({ where: { legacy_id: c.mysql_survey_id }});
      if (!user || !survey) { skipS++; continue; }

      let parent_id = null;
      if (c.parent_id) {
        const parent = await prisma.comment.findFirst({ where: { legacy_id: c.parent_id }});
        parent_id = parent?.id || null;
      }

      await prisma.comment.create({
        data: {
          legacy_id: c.id, user_id: user.id, content: c.message.trim(),
          target_type: 'survey',
          target_id: survey.id,
          parent_id, depth: parent_id ? 1 : 0,
          is_approved: true, is_flagged: false,
          like_count: c.like_count || 0, reply_count: 0,
          created_at: new Date(c.created_at),
          updated_at: new Date(c.updated_at || c.created_at),
        }
      });
      if (++doneS % 500 === 0) console.log(`     📈 sondages: ${doneS}/${onUserSurvey.length}`);
    }

    console.log(`   ✅ Commentaires: analyses(${doneA} créés / ${skipA} ignorés) + sondages(${doneS} créés / ${skipS} ignorés)`);
  } finally { await cnx.end(); }
}

async function migrateLikesAll() {
  console.log('👍 Likes (analyses + sondages)...');
  const cnx = await connectMySQL();
  try {
    // 1) Likes sur ANALYSES
    const [aLikes] = await cnx.execute(`
      SELECT la.id, la.user_id, la.analysis_id, la.created_at
      FROM liked_analyses la
             INNER JOIN survey_analysis sa ON la.analysis_id = sa.id
      ORDER BY la.created_at ASC
    `);
    console.log(`   🧠 ${aLikes.length} likes (analyses)`);

    let doneA = 0, skipA = 0;
    for (const l of aLikes) {
      const user = await prisma.user.findFirst({ where: { legacy_id: l.user_id }});
      const analysis = await prisma.surveyAnalysis.findFirst({ where: { legacy_id: l.analysis_id }});
      if (!user || !analysis) { skipA++; continue; }

      const exists = await prisma.like.findFirst({
        where: { user_id: user.id, target_type: 'survey_analysis', target_id: analysis.id }
      });
      if (exists) { skipA++; continue; }

      await prisma.like.create({
        data: {
          user_id: user.id,
          target_type: 'survey_analysis',
          target_id: analysis.id,
          created_at: new Date(l.created_at)
        }
      });
      doneA++;
    }

    // 2) Likes sur SONDAGES (via user_survey.liked = 1)
    const [sLikes] = await cnx.execute(`
      SELECT us.id, us.user_id, us.survey_id, us.created_at
      FROM user_survey us
             INNER JOIN survey s ON s.id = us.survey_id
      WHERE us.etat = 1 AND s.is_surveyjs = 1 AND COALESCE(us.liked,0) = 1
      ORDER BY us.created_at ASC
    `);
    console.log(`   🗳️ ${sLikes.length} likes (sondages)`);

    let doneS = 0, skipS = 0;
    for (const l of sLikes) {
      const user = await prisma.user.findFirst({ where: { legacy_id: l.user_id }});
      const survey = await prisma.survey.findFirst({ where: { legacy_id: l.survey_id }});
      if (!user || !survey) { skipS++; continue; }

      const exists = await prisma.like.findFirst({
        where: { user_id: user.id, target_type: 'survey', target_id: survey.id }
      });
      if (exists) { skipS++; continue; }

      await prisma.like.create({
        data: {
          user_id: user.id,
          target_type: 'survey',
          target_id: survey.id,
          created_at: new Date(l.created_at)
        }
      });
      doneS++;
    }

    console.log(`   ✅ Likes: analyses(${doneA} créés / ${skipA} ignorés) + sondages(${doneS} créés / ${skipS} ignorés)`);
  } finally { await cnx.end(); }
}

// ------------------------ Étape 7 : Paiements ------------------------
async function migratePaymentMethods() {
  console.log('💳 Méthodes de paiement...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, name, country_id, valid_number_prefix, created_at, updated_at
      FROM mobile_money_actor WHERE etat = 1 ORDER BY id ASC
    `);
    console.log(`   📊 ${rows.length} méthodes`);

    for (const m of rows) {
      let country_id = null;
      if (m.country_id) {
        const c = await prisma.country.findFirst({ where: { legacy_id: m.country_id }});
        country_id = c?.id || null;
      }
      let provider = (m.name || '').toLowerCase();
      if (provider.includes('orange')) provider = 'orange_money';
      else if (provider.includes('moov')) provider = 'moov_money';
      else if (provider.includes('tmoney')) provider = 'tmoney';
      else if (provider.includes('mtn')) provider = 'mtn_money';
      else provider = 'mobile_money';

      const config = m.valid_number_prefix
        ? { valid_prefixes: m.valid_number_prefix.split('-').filter(Boolean) }
        : {};

      await prisma.paymentMethod.upsert({
        where: { legacy_id: m.id },
        update: { name: m.name, provider, country_id, config },
        create: {
          legacy_id: m.id, name: m.name, type: 'mobile_money', provider, country_id,
          config, is_active: true, min_amount: 100, max_amount: 50000000, fees: {},
          created_at: new Date(m.created_at), updated_at: new Date(m.updated_at),
        }
      });
    }
    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

async function migrateParticipants() {
  console.log('👤 Participants (paiements)...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, group_id, lastname, firstname, phone, mobile_money_actor_id,
             email, country_id, created_at, updated_at
      FROM participant
      WHERE etat = 1
      ORDER BY created_at ASC
    `);
    console.log(`   📊 ${rows.length} participants`);

    let done = 0, skip = 0;
    for (const p of rows) {
      const exists = await prisma.paymentParticipant.findFirst({ where: { legacy_id: p.id }});
      if (exists) { skip++; continue; }

      let country_id = null;
      if (p.country_id) {
        const c = await prisma.country.findFirst({ where: { legacy_id: p.country_id }});
        country_id = c?.id || null;
      }

      let payment_method_id = null;
      if (p.mobile_money_actor_id) {
        const pm = await prisma.paymentMethod.findFirst({ where: { legacy_id: p.mobile_money_actor_id }});
        payment_method_id = pm?.id || null;
      }

      await prisma.paymentParticipant.create({
        data: {
          legacy_id: p.id,
          firstname: p.firstname,
          lastname: p.lastname,
          phone: p.phone,
          email: p.email,
          country_id,
          payment_method_id,
          metadata: {
            legacy_group_id: p.group_id
          },
          is_active: true,
          created_at: new Date(p.created_at),
          updated_at: new Date(p.updated_at || p.created_at)
        }
      });

      if (++done % 500 === 0) console.log(`   📈 ${done}/${rows.length}`);
    }

    console.log(`   ✅ ${done} créés, ${skip} ignorés`);
  } finally { await cnx.end(); }
}

async function migratePaymentsPanelists() {
  console.log('💰 Paiements (panélistes)...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, reference, amount, mark, date_paiement, mobile_money_actor_id,
             state_paiement, created_at, updated_at, validated_at, canceled_at,
             firstname, lastname, phone, transaction_id, id_user, participant_id
      FROM payment
      WHERE etat = 1
      ORDER BY created_at ASC
    `);
    console.log(`   📊 ${rows.length} paiements`);

    let done = 0, skip = 0;
    for (const p of rows) {
      const exists = await prisma.paymentRequest.findFirst({ where: { legacy_id: p.id }});
      if (exists) { skip++; continue; }

      // Chercher user
      let user_id = null;
      if (p.id_user) {
        const user = await prisma.user.findFirst({ where: { legacy_id: p.id_user }});
        user_id = user?.id || null;
      }

      // Chercher participant si pas d'user
      let participant_id = null;
      if (!user_id && p.participant_id) {
        const participant = await prisma.paymentParticipant.findFirst({ where: { legacy_id: p.participant_id }});
        participant_id = participant?.id || null;
      }

      // Si ni user ni participant, skip
      if (!user_id && !participant_id) { skip++; continue; }

      const pm = await prisma.paymentMethod.findFirst({ where: { legacy_id: p.mobile_money_actor_id }});
      if (!pm) { skip++; continue; }

      const status = mapPayStatus(p.state_paiement);
      const recipient_info = {
        name: `${p.firstname || ''} ${p.lastname || ''}`.trim(),
        phone: p.phone,
        type: user_id ? 'panelist' : 'participant'
      };
      const metadata = {
        legacy_payment_id: p.id,
        transaction_id: p.transaction_id || '',
        mark_equivalent: p.mark || 0,
        payment_type: user_id ? 'panelist' : 'participant'
      };

      await prisma.paymentRequest.create({
        data: {
          legacy_id: p.id,
          user_id,
          participant_id,
          payment_method_id: pm.id,
          amount_requested: Math.round(p.amount || 0),
          amount_final: Math.round(p.amount || 0),
          fees: 0,
          recipient_info,
          reference: p.reference || `PAY_${p.id}`,
          external_ref: p.transaction_id || null,
          status,
          metadata,
          requested_at: new Date(p.created_at),
          processed_at: p.validated_at ? new Date(p.validated_at) : null,
          completed_at: status === 'completed'
            ? (p.validated_at ? new Date(p.validated_at) : new Date(p.updated_at))
            : null,
        }
      });

      if (++done % 250 === 0) console.log(`   📈 ${done}/${rows.length}`);
    }
    console.log(`   ✅ ${done} créés, ${skip} ignorés`);
  } finally { await cnx.end(); }
}

// ------------------------ Étape 8 : Réglages ------------------------
async function migrateAppSettings() {
  console.log('⚙️ Réglages (xp_settings)...');
  const cnx = await connectMySQL();
  try {
    const [rows] = await cnx.execute(`
      SELECT id, action_name, xp_value, description, created_at, updated_at
      FROM xp_settings ORDER BY id ASC
    `);
    console.log(`   📊 ${rows.length} réglages`);

    for (const s of rows) {
      const key = `xp_${(s.action_name || '').toLowerCase()}`;
      await prisma.appSetting.upsert({
        where: { key },
        update: { value: String(s.xp_value), description: s.description || `XP pour ${s.action_name}` },
        create: {
          key, value: String(s.xp_value), type: 'number',
          description: s.description || `XP pour ${s.action_name}`,
          is_public: false,
          created_at: s.created_at ? new Date(s.created_at) : new Date(),
          updated_at: s.updated_at ? new Date(s.updated_at) : new Date(),
        }
      });
    }
    console.log('   ✅ OK');
  } finally { await cnx.end(); }
}

// ------------------------ Stats finales ------------------------
async function showFinalStats() {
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
    // ✅ Stats détaillées par status
    notStartedSurveys: await prisma.userSurvey.count({ where: { status: 'not_started' } }),
    inProgressSurveys: await prisma.userSurvey.count({ where: { status: 'in_progress' } }),
    abandonedSurveys: await prisma.userSurvey.count({ where: { status: 'abandoned' } }),
    completedSurveys: await prisma.userSurvey.count({ where: { status: 'completed' } }),
    surveyAnalyses: await prisma.surveyAnalysis.count(),
    badges: await prisma.badge.count(),
    userBadges: await prisma.userBadge.count(),
    comments: await prisma.comment.count(),
    commentsOnAnalyses: await prisma.comment.count({ where: { target_type: 'survey_analysis' } }),
    commentsOnSurveys: await prisma.comment.count({ where: { target_type: 'survey' } }),
    likes: await prisma.like.count(),
    likesOnAnalyses: await prisma.like.count({ where: { target_type: 'survey_analysis' } }),
    likesOnSurveys: await prisma.like.count({ where: { target_type: 'survey' } }),
    paymentMethods: await prisma.paymentMethod.count(),
    paymentParticipants: await prisma.paymentParticipant.count(),
    paymentRequests: await prisma.paymentRequest.count(),
    appSettings: await prisma.appSetting.count(),
  };

  console.log(`🌍 Référentiels: Pays=${stats.countries} | Catégories=${stats.categories} | Professions=${stats.professions} | Niveaux=${stats.educationLevels}`);
  console.log(`👥 Utilisateurs: ${stats.users} (actifs: ${stats.activeUsers})`);
  console.log(`📋 Sondages: ${stats.surveys}`);
  console.log(`🎯 Participations: ${stats.userSurveys}`);
  console.log(`   ├─ ⏳ not_started: ${stats.notStartedSurveys}`);
  console.log(`   ├─ 🔄 in_progress: ${stats.inProgressSurveys}`);
  console.log(`   ├─ ❌ abandoned: ${stats.abandonedSurveys}`);
  console.log(`   └─ ✅ completed: ${stats.completedSurveys}`);
  console.log(`🧠 Analyses IA: ${stats.surveyAnalyses}`);
  console.log(`🏆 Gamification: Badges=${stats.badges} | Attributions=${stats.userBadges}`);
  console.log(`💬 Commentaires: total=${stats.comments} | analyses=${stats.commentsOnAnalyses} | sondages=${stats.commentsOnSurveys}`);
  console.log(`👍 Likes: total=${stats.likes} | analyses=${stats.likesOnAnalyses} | sondages=${stats.likesOnSurveys}`);
  console.log(`💰 Paiements: méthodes=${stats.paymentMethods} | participants=${stats.paymentParticipants} | demandes=${stats.paymentRequests}`);
  console.log(`⚙️ Réglages: ${stats.appSettings}`);
  console.log('\n✅ MIGRATION V3.1 EFFECTUÉE');
}

// ------------------------ Exécution ------------------------
if (require.main === module) {
  run();
}
