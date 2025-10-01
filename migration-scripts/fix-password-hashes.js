// scripts/fix-password-hashes.js
const { PrismaClient } = require('@prisma/client');
const mysql = require('mysql2/promise');
require('dotenv').config();

const prisma = new PrismaClient();

async function main() {
  const mysqlConn = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    user: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });

  const [rows] = await mysqlConn.execute(`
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
      console.error('❌ legacy_id', r.id, e.message);
    }
  }

  console.log(`✅ Passwords mis à jour: ${updated}`);
  await mysqlConn.end();
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
