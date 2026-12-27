# THE IMPERIAL EXPRESS — Safe Database Migration & Zero Data Loss Policy

## Non-Negotiable Production Rules
1. **NEVER** run `prisma db push --force-reset` or `prisma db push --accept-data-loss`.
2. **NEVER** run `DROP TABLE`, `DROP COLUMN`, `TRUNCATE TABLE`, or unapproved mass `DELETE` in production.
3. **NEVER** run demo seed scripts against a live production database with real student/school records.
4. **ALWAYS** run `node scripts/safe-migrate-check.mjs` and `node scripts/backup-db.mjs --trigger=PRE_MIGRATE` before any schema change.
5. **ALWAYS** keep `DATABASE_URL`, `JWT_SECRET`, `BACKUP_ENCRYPTION_KEY`, `UPLOAD_DIR`, and `BACKUP_DIR` outside the deploy folder.

## Recommended Persistent Production Setup (Zero Container Reset Risk)
Hostinger Node.js app containers replace local app files on every GitHub redeploy. Therefore, **production must use one of:**

### Option A (Strongly Recommended): Managed PostgreSQL or Hostinger MySQL
1. Provision a managed PostgreSQL database (Neon / Supabase / RDS) or Hostinger MySQL database.
2. Run:
   ```bash
   node scripts/switch-db-provider.mjs postgresql   # or mysql
   npx prisma generate
   npx prisma migrate deploy
   ```
3. Set `DATABASE_URL` in Hostinger hPanel → Environment Variables.
4. Schedule daily `pg_dump` / `mysqldump` backups stored independently of the app folder.

### Option B (SQLite + Encrypted Off-Site Firebase Cloud Vault)
1. Set these variables in Hostinger hPanel → Environment Variables:
   - `APP_URL=https://theimperialexpress.com`
   - `JWT_SECRET=<stable 32+ char secret — never rotate without re-encrypting vault>`
   - `FIREBASE_DATABASE_URL=https://the-imperial-express-default-rtdb.firebaseio.com`
   - `FIREBASE_SERVICE_ACCOUNT_JSON=<single-line service account JSON>`
   - `BACKUP_DIR=/absolute/persistent/path/backups` *(optional if host provides persistent disk)*
2. Every mutation immediately persists an AES-256-GCM encrypted, SHA-256 verified snapshot of all 37 tables to `/_private_vault/db_snapshot` (+ immutable historical versions under `/_private_vault/history/`).
3. On any empty container boot, `scripts/prepare-hostinger.mjs` and runtime `ensureDatabaseHydratedFromVault()` restore all 37 tables non-destructively (`upsert update: {}`).

## Version-Controlled Migrations (For PostgreSQL / MySQL)
```bash
# Development: create a reversible additive migration
npx prisma migrate dev --name add_new_feature

# Pre-deploy safety check (blocks DROP / TRUNCATE / DELETE)
npm run db:safety-check

# Production: apply additive migrations safely
npx prisma migrate deploy
```

## Recovery Procedure
1. Open **Admin Panel → System Control Center → Data Protection & Recovery**.
2. Review **Data Integrity Monitor** (checks live counts across all 20 modules against the verified baseline).
3. Click **Verify** on the target backup to confirm SHA-256 checksum & SQLite integrity.
4. Click **Restore**, type `RESTORE` to confirm — the system automatically takes a `PRE_RESTORE` safety backup first, verifies checksums, and restores non-destructively.
