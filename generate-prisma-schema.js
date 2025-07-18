const fs = require('fs');
const schema = `
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
`;
fs.writeFileSync('prisma/schema.prisma', schema);
console.log('✅ Schéma Prisma généré !');
