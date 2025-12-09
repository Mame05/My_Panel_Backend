// prisma/seeds/seed-news-articles.ts
// ================================================================
// SEED NEWS ARTICLES - Articles de test pour PANEL et L'ARCHER
// ================================================================

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seedNewsArticles() {
  console.log('📰 Création des articles de test...\n');

  try {
    // Récupérer les tenants
    const panelTenant = await prisma.tenant.findUnique({ where: { code: 'panel' } });
    const larcherTenant = await prisma.tenant.findUnique({ where: { code: 'larcher' } });

    if (!panelTenant) {
      throw new Error('Tenant PANEL non trouvé. Exécutez d\'abord le seed du tenant.');
    }

    // Récupérer un admin pour created_by (ou utiliser ID 1 par défaut)
    const admin = await prisma.user.findFirst({
      where: { role: { key: 'super_admin' } },
    });
    const adminId = admin?.id || 1;

    // ========================================
    // ARTICLES PANEL
    // ========================================
    const panelArticles = [
      {
        title: 'Bienvenue sur la nouvelle plateforme PANEL !',
        slug: 'bienvenue-nouvelle-plateforme-panel',
        excerpt: 'Découvrez les nouvelles fonctionnalités de notre plateforme de sondages.',
        content: `
          <h2>Une nouvelle expérience utilisateur</h2>
          <p>Nous sommes ravis de vous présenter la nouvelle version de PANEL, entièrement repensée pour vous offrir une meilleure expérience.</p>

          <h3>Nouveautés</h3>
          <ul>
            <li>Interface plus moderne et intuitive</li>
            <li>Système de badges et récompenses amélioré</li>
            <li>Paiements plus rapides</li>
            <li>Nouveaux types de sondages</li>
          </ul>

          <p>Participez à nos sondages et gagnez des récompenses !</p>
        `,
        category: 'annonce',
        tags: ['nouveau', 'plateforme', 'fonctionnalités'],
        featured: true,
        status: 'published',
      },
      {
        title: 'Comment maximiser vos gains sur PANEL',
        slug: 'maximiser-gains-panel',
        excerpt: '5 astuces pour gagner plus de points en participant à nos sondages.',
        content: `
          <h2>5 astuces pour gagner plus</h2>

          <h3>1. Complétez votre profil à 100%</h3>
          <p>Un profil complet vous donne accès à plus de sondages ciblés et mieux rémunérés.</p>

          <h3>2. Connectez-vous régulièrement</h3>
          <p>Les sondages ont des places limitées. Soyez parmi les premiers !</p>

          <h3>3. Répondez honnêtement</h3>
          <p>La qualité de vos réponses influence votre score et les sondages proposés.</p>

          <h3>4. Parrainez vos amis</h3>
          <p>Gagnez des bonus pour chaque ami inscrit via votre lien.</p>

          <h3>5. Participez aux activités bonus</h3>
          <p>Quiz, votes et débats offrent des points supplémentaires.</p>
        `,
        category: 'conseils',
        tags: ['astuces', 'gains', 'points'],
        featured: false,
        status: 'published',
      },
      {
        title: 'Résultats du sondage : Habitudes de consommation 2025',
        slug: 'resultats-sondage-consommation-2025',
        excerpt: 'Découvrez ce que pensent les Sénégalais de leurs habitudes d\'achat.',
        content: `
          <h2>Les tendances de consommation au Sénégal</h2>

          <p>Notre dernier sondage sur les habitudes de consommation a révélé des insights intéressants.</p>

          <h3>Principaux résultats</h3>
          <ul>
            <li><strong>78%</strong> des répondants font leurs courses au marché traditionnel</li>
            <li><strong>45%</strong> utilisent le paiement mobile au moins une fois par semaine</li>
            <li><strong>62%</strong> préfèrent les produits locaux aux importations</li>
          </ul>

          <p>Merci à tous les participants pour leur contribution !</p>
        `,
        category: 'résultats',
        tags: ['sondage', 'consommation', 'résultats'],
        featured: true,
        status: 'published',
      },
      {
        title: 'Nouveau : Sondages sur les transports urbains',
        slug: 'nouveau-sondages-transports-urbains',
        excerpt: 'Participez à notre nouvelle série de sondages sur la mobilité à Dakar.',
        content: `
          <h2>Votre avis sur les transports à Dakar</h2>

          <p>Nous lançons une série de sondages en partenariat avec les autorités de transport.</p>

          <h3>Thèmes abordés</h3>
          <ul>
            <li>Utilisation du BRT</li>
            <li>Qualité des transports en commun</li>
            <li>Attentes pour le futur métro</li>
          </ul>

          <p><strong>Récompense :</strong> 200 points par sondage complété !</p>
        `,
        category: 'annonce',
        tags: ['nouveau', 'transport', 'dakar'],
        featured: false,
        status: 'published',
      },
    ];

    for (const article of panelArticles) {
      await prisma.newsArticle.upsert({
        where: {
          tenant_id_slug: {
            tenant_id: panelTenant.id,
            slug: article.slug,
          },
        },
        update: {},
        create: {
          tenant_id: panelTenant.id,
          created_by: adminId,
          ...article,
          published_at: article.status === 'published' ? new Date() : null,
        },
      });
    }

    console.log(`✅ ${panelArticles.length} articles créés pour PANEL`);

    // ========================================
    // ARTICLES L'ARCHER (si le tenant existe)
    // ========================================
    if (larcherTenant) {
      const larcherArticles = [
        {
          title: "Bienvenue chez L'ARCHER Sondages",
          slug: 'bienvenue-larcher-sondages',
          excerpt: "Découvrez notre plateforme exclusive de sondages d'entreprise.",
          content: `
            <h2>Bienvenue dans notre espace de sondages</h2>

            <p>L'ARCHER Sondages vous permet de participer à des études exclusives et de gagner des récompenses.</p>

            <h3>Comment ça marche ?</h3>
            <ol>
              <li>Consultez les sondages disponibles</li>
              <li>Participez et donnez votre avis</li>
              <li>Gagnez des points convertibles</li>
            </ol>

            <p>Votre opinion compte !</p>
          `,
          category: 'annonce',
          tags: ['bienvenue', 'inscription'],
          featured: true,
          status: 'published',
        },
        {
          title: 'Enquête satisfaction client Q1 2025',
          slug: 'enquete-satisfaction-q1-2025',
          excerpt: 'Participez à notre enquête trimestrielle et gagnez 300 points.',
          content: `
            <h2>Votre avis nous intéresse</h2>

            <p>Dans le cadre de notre démarche qualité, nous lançons notre enquête de satisfaction trimestrielle.</p>

            <p><strong>Durée estimée :</strong> 10 minutes</p>
            <p><strong>Récompense :</strong> 300 points</p>

            <p>Merci de votre participation !</p>
          `,
          category: 'sondage',
          tags: ['satisfaction', 'enquête', 'points'],
          featured: false,
          status: 'published',
        },
      ];

      for (const article of larcherArticles) {
        await prisma.newsArticle.upsert({
          where: {
            tenant_id_slug: {
              tenant_id: larcherTenant.id,
              slug: article.slug,
            },
          },
          update: {},
          create: {
            tenant_id: larcherTenant.id,
            created_by: adminId,
            ...article,
            published_at: article.status === 'published' ? new Date() : null,
          },
        });
      }

      console.log(`✅ ${larcherArticles.length} articles créés pour L'ARCHER`);
    }

    // ========================================
    // RÉSUMÉ
    // ========================================
    console.log('\n========================================');
    console.log('🎉 SEED NEWS ARTICLES TERMINÉ !');
    console.log('========================================');
    console.log('\nArticles créés :');
    console.log(`  - PANEL: ${panelArticles.length} articles`);
    if (larcherTenant) {
      console.log(`  - L'ARCHER: 2 articles`);
    }
    console.log('\n');

  } catch (error) {
    console.error('❌ Erreur lors du seed des articles:', error);
    throw error;
  }
}

// ========================================
// EXÉCUTION
// ========================================
seedNewsArticles()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
