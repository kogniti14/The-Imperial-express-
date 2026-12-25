/**
 * Switches Prisma datasource provider cleanly between sqlite, postgresql, and mysql.
 * Usage: node scripts/switch-db-provider.mjs postgresql
 */
import fs from 'fs';
import path from 'path';

const target = (process.argv[2] || '').toLowerCase();
if (!['sqlite', 'postgresql', 'mysql'].includes(target)) {
  console.error('Usage: node scripts/switch-db-provider.mjs <sqlite|postgresql|mysql>');
  process.exit(1);
}

const schemaPath = path.join(process.cwd(), 'prisma', 'schema.prisma');
let content = fs.readFileSync(schemaPath, 'utf8');
content = content.replace(/provider\s*=\s*"(sqlite|postgresql|mysql)"/, `provider = "${target}"`);
fs.writeFileSync(schemaPath, content, 'utf8');
console.log(`Updated prisma/schema.prisma datasource provider -> "${target}"`);
console.log('Next: set DATABASE_URL in .env / Hostinger Environment Variables and run: npx prisma generate && npx prisma db push');
