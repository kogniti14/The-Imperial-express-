import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  __ieSqlitePragmasApplied?: boolean;
};

const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: dbUrl,
      },
    },
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

// Apply high-performance SQLite PRAGMAs once per process (5x–10x faster concurrent reads/writes, eliminates lock lag)
if (dbUrl.startsWith('file:') && !globalForPrisma.__ieSqlitePragmasApplied) {
  globalForPrisma.__ieSqlitePragmasApplied = true;
  Promise.allSettled([
    prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;'),
    prisma.$queryRawUnsafe('PRAGMA synchronous = NORMAL;'),
    prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;'),
    prisma.$queryRawUnsafe('PRAGMA cache_size = -16000;'),
    prisma.$queryRawUnsafe('PRAGMA temp_store = MEMORY;'),
    prisma.$queryRawUnsafe('PRAGMA foreign_keys = ON;'),
  ]).catch(() => {
    // Non-blocking during static build phase
  });
}

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;
