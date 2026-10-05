import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });

// In dev the client is cached on globalThis across hot reloads. After a `prisma generate` that adds a
// model, the cached instance is stale (its delegate is undefined), so build a fresh one instead.
const cached = globalForPrisma.prisma as (PrismaClient & { workspaceSettings?: unknown }) | undefined;

export const prisma = cached && cached.workspaceSettings ? cached : new PrismaClient({ adapter });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
