import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  // Reads schema.prisma AND every file in prisma/models/
  schema: 'prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Not using env('DATABASE_URL') on purpose: that throws when .env is missing,
    // which breaks `prisma generate` during `npm install`. Generating the client
    // doesn't need a database; migrate/studio will still complain if it's empty.
    url: process.env.DATABASE_URL ?? '',
  },
});
