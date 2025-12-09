// prisma/seeds/seed-activities.ts
// ================================================================
// SEED - Créer des activités de test pour PANEL et L'ARCHER
// Corrigé pour correspondre au schéma Prisma exact
// ================================================================

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🎮 Seeding activities...');

  // Récupérer les tenants
  const panelTenant = await prisma.tenant.findFirst({
    where: { code: 'panel' },
  });

  const archerTenant = await prisma.tenant.findFirst({
    where: { code: 'larcher' },
  });

  if (!panelTenant) {
    console.error('❌ Tenant PANEL non trouvé');
    return;
  }

  // Récupérer un admin (via role relation)
  const admin = await prisma.user.findFirst({
    where: {
      role: {
        key: 'admin',
      },
    },
  });

  if (!admin) {
    // Fallback: premier utilisateur
    const firstUser = await prisma.user.findFirst();
    if (!firstUser) {
      console.error('❌ Aucun utilisateur trouvé');
      return;
    }
    console.log('⚠️ Utilisation du premier utilisateur comme créateur');
  }

  const creatorId = admin?.id || 1;

  // ================================================================
  // ACTIVITÉS PANEL
  // ================================================================

  // 1. Quiz Culture Générale
  await prisma.activity.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      tenant_id: panelTenant.id,
      created_by: creatorId,
      title: 'Quiz Culture Générale',
      description: 'Testez vos connaissances avec ce quiz de 5 questions !',
      type: 'quiz',
      status: 'active',
      published_at: new Date(),
      points_reward: 50,
      xp_reward: 10,
      content: {
        estimatedDuration: 5,
        tags: ['quiz', 'culture', 'fun'],
        questions: [
          {
            question: 'Quelle est la capitale du Sénégal ?',
            options: [
              { text: 'Saint-Louis', isCorrect: false },
              { text: 'Dakar', isCorrect: true },
              { text: 'Thiès', isCorrect: false },
              { text: 'Ziguinchor', isCorrect: false },
            ],
            points: 10,
          },
          {
            question: 'En quelle année le Sénégal a-t-il obtenu son indépendance ?',
            options: [
              { text: '1958', isCorrect: false },
              { text: '1960', isCorrect: true },
              { text: '1962', isCorrect: false },
              { text: '1955', isCorrect: false },
            ],
            points: 10,
          },
          {
            question: 'Quel est le fleuve le plus long du Sénégal ?',
            options: [
              { text: 'Le Gambie', isCorrect: false },
              { text: 'La Casamance', isCorrect: false },
              { text: 'Le Sénégal', isCorrect: true },
              { text: 'Le Saloum', isCorrect: false },
            ],
            points: 10,
          },
          {
            question: 'Qui a chanté "7 Seconds" avec Neneh Cherry ?',
            options: [
              { text: 'Baaba Maal', isCorrect: false },
              { text: 'Youssou N\'Dour', isCorrect: true },
              { text: 'Ismaël Lô', isCorrect: false },
              { text: 'Wasis Diop', isCorrect: false },
            ],
            points: 10,
          },
          {
            question: 'Quel est le plat national du Sénégal ?',
            options: [
              { text: 'Mafé', isCorrect: false },
              { text: 'Yassa', isCorrect: false },
              { text: 'Thiéboudienne', isCorrect: true },
              { text: 'Thiéré', isCorrect: false },
            ],
            points: 10,
          },
        ],
      },
    },
  });

  // 2. Vote Meilleur Opérateur
  await prisma.activity.upsert({
    where: { id: 2 },
    update: {},
    create: {
      id: 2,
      tenant_id: panelTenant.id,
      created_by: creatorId,
      title: 'Meilleur opérateur mobile 2025',
      description: 'Votez pour votre opérateur mobile préféré au Sénégal !',
      type: 'vote',
      status: 'active',
      published_at: new Date(),
      points_reward: 10,
      xp_reward: 2,
      content: {
        tags: ['vote', 'telecom', 'mobile'],
        options: [
          { text: 'Orange Sénégal' },
          { text: 'Free (Tigo)' },
          { text: 'Expresso' },
          { text: 'Promobile' },
        ],
      },
    },
  });

  // 3. Débat IA
  await prisma.activity.upsert({
    where: { id: 3 },
    update: {},
    create: {
      id: 3,
      tenant_id: panelTenant.id,
      created_by: creatorId,
      title: 'L\'IA va-t-elle remplacer les humains au travail ?',
      description: 'Donnez votre avis sur l\'impact de l\'intelligence artificielle sur l\'emploi.',
      type: 'debate',
      status: 'active',
      published_at: new Date(),
      points_reward: 25,
      xp_reward: 5,
      content: {
        tags: ['débat', 'IA', 'emploi', 'technologie'],
        topic: 'L\'intelligence artificielle va-t-elle remplacer les humains dans la plupart des emplois d\'ici 2040 ?',
        positions: [
          { text: 'Oui, l\'IA remplacera beaucoup d\'emplois' },
          { text: 'Non, l\'IA créera plus d\'emplois qu\'elle n\'en détruira' },
          { text: 'Neutre, cela dépendra des secteurs' },
        ],
      },
    },
  });

  // 4. Quiz Football
  await prisma.activity.upsert({
    where: { id: 4 },
    update: {},
    create: {
      id: 4,
      tenant_id: panelTenant.id,
      created_by: creatorId,
      title: 'Quiz Football Africain',
      description: 'Êtes-vous un vrai fan du football africain ?',
      type: 'quiz',
      status: 'active',
      published_at: new Date(),
      points_reward: 30,
      xp_reward: 6,
      content: {
        tags: ['quiz', 'football', 'sport', 'afrique'],
        questions: [
          {
            question: 'En quelle année le Sénégal a-t-il remporté la CAN ?',
            options: [
              { text: '2019', isCorrect: false },
              { text: '2021', isCorrect: false },
              { text: '2022', isCorrect: true },
              { text: '2023', isCorrect: false },
            ],
            points: 10,
          },
          {
            question: 'Qui est le meilleur buteur de l\'histoire de la sélection sénégalaise ?',
            options: [
              { text: 'El Hadji Diouf', isCorrect: false },
              { text: 'Henri Camara', isCorrect: false },
              { text: 'Sadio Mané', isCorrect: true },
              { text: 'Papiss Cissé', isCorrect: false },
            ],
            points: 10,
          },
          {
            question: 'Quel club Sadio Mané a-t-il rejoint en 2024 ?',
            options: [
              { text: 'Bayern Munich', isCorrect: false },
              { text: 'Al-Nassr', isCorrect: true },
              { text: 'Liverpool', isCorrect: false },
              { text: 'PSG', isCorrect: false },
            ],
            points: 10,
          },
        ],
      },
    },
  });

  // 5. Vote Application Préférée
  await prisma.activity.upsert({
    where: { id: 5 },
    update: {},
    create: {
      id: 5,
      tenant_id: panelTenant.id,
      created_by: creatorId,
      title: 'Application de paiement préférée',
      description: 'Quelle application utilisez-vous le plus pour vos paiements mobiles ?',
      type: 'vote',
      status: 'active',
      published_at: new Date(),
      points_reward: 10,
      xp_reward: 2,
      content: {
        tags: ['vote', 'paiement', 'mobile'],
        options: [
          { text: 'Orange Money' },
          { text: 'Wave' },
          { text: 'Free Money' },
          { text: 'PayDunya' },
          { text: 'Autre' },
        ],
      },
    },
  });

  console.log('✅ 5 activités PANEL créées');

  // ================================================================
  // ACTIVITÉS L'ARCHER (si le tenant existe)
  // ================================================================

  if (archerTenant) {
    // Quiz satisfaction L'ARCHER
    await prisma.activity.upsert({
      where: { id: 10 },
      update: {},
      create: {
        id: 10,
        tenant_id: archerTenant.id,
        created_by: creatorId,
        title: 'Quiz Connaissance L\'ARCHER',
        description: 'Testez vos connaissances sur notre entreprise',
        type: 'quiz',
        status: 'active',
        published_at: new Date(),
        points_reward: 30,
        xp_reward: 6,
        content: {
          tags: ['quiz', 'entreprise'],
          questions: [
            {
              question: 'En quelle année L\'ARCHER a été fondée ?',
              options: [
                { text: '2010', isCorrect: false },
                { text: '2015', isCorrect: true },
                { text: '2018', isCorrect: false },
                { text: '2020', isCorrect: false },
              ],
              points: 10,
            },
            {
              question: 'Quel est le secteur d\'activité principal de L\'ARCHER ?',
              options: [
                { text: 'Études de marché', isCorrect: true },
                { text: 'E-commerce', isCorrect: false },
                { text: 'Immobilier', isCorrect: false },
                { text: 'Restauration', isCorrect: false },
              ],
              points: 10,
            },
          ],
        },
      },
    });

    // Vote amélioration L'ARCHER
    await prisma.activity.upsert({
      where: { id: 11 },
      update: {},
      create: {
        id: 11,
        tenant_id: archerTenant.id,
        created_by: creatorId,
        title: 'Priorité d\'amélioration 2025',
        description: 'Quelle amélioration souhaitez-vous voir en priorité ?',
        type: 'vote',
        status: 'active',
        published_at: new Date(),
        points_reward: 15,
        xp_reward: 3,
        content: {
          tags: ['vote', 'amélioration'],
          options: [
            { text: 'Plus de récompenses' },
            { text: 'Application mobile' },
            { text: 'Plus de sondages' },
            { text: 'Meilleur support client' },
          ],
        },
      },
    });

    console.log('✅ 2 activités L\'ARCHER créées');
  }

  console.log('🎉 Seed activités terminé !');
}

main()
  .catch((e) => {
    console.error('❌ Erreur seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
