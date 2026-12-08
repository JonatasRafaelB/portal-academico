// Loads .env so the Prisma CLI (migrate, generate, ...) can resolve DATABASE_URL.
require('dotenv/config');
const { defineConfig } = require('prisma/config');

module.exports = defineConfig({
  datasource: {
    url: process.env.DATABASE_URL ?? 'postgresql://escolar:escolar_password@127.0.0.1:5432/escolar_db',
  },
  schema: 'prisma/schema.prisma',
});
