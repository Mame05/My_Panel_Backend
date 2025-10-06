import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testConnection() {
  console.log('🔍 Test de connexion...\n');

  try {
    // Compter les pays
    const countryCount = await prisma.country.count();
    console.log(`📊 Nombre de pays dans la base: ${countryCount}`);

    // Lister les pays
    const countries = await prisma.country.findMany({
      select: { id: true, code: true, name: true }
    });

    console.log('\n📋 Pays trouvés:');
    countries.forEach(c => {
      console.log(`   - ${c.name} (${c.code}) - ID: ${c.id}`);
    });

    // Tester la recherche par code
    console.log('\n🔎 Test recherche par code SN:');
    const senegal = await prisma.country.findFirst({
      where: { code: 'SN' }
    });
    console.log(senegal ? `   ✅ Trouvé: ${senegal.name}` : '   ❌ Non trouvé');

  } catch (error) {
    console.error('❌ Erreur:', error);
  } finally {
    await prisma.$disconnect();
  }
}

testConnection();