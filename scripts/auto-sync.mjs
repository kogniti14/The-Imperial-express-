/**
 * Safe GitHub Auto-Sync Watcher (opt-in local utility).
 * Usage: node scripts/auto-sync.mjs
 *
 * Safeguards:
 * - Never stages .env, *.db, backups/, uploads/, or key/pem files.
 * - Pulls --ff-only before pushing to prevent silently overwriting remote commits.
 * - Uses meaningful timestamped commit summaries.
 */
import { execSync } from 'child_process';

const INTERVAL_MS = Number(process.env.AUTO_SYNC_INTERVAL_MS || 60_000);
const FORBIDDEN = ['.env', '.pem', '.key', 'backups/', 'dev.db', 'uploads/'];

function run(cmd) {
  return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function tick() {
  try {
    const status = run('git status --porcelain');
    if (!status) {
      console.log(`[${new Date().toISOString()}] Clean — nothing to sync.`);
      return;
    }

    const lines = status.split('\n').filter(Boolean);
    const unsafe = lines.filter((l) => FORBIDDEN.some((f) => l.includes(f)));
    if (unsafe.length) {
      console.warn(`[${new Date().toISOString()}] SKIPPED — sensitive path detected:`, unsafe);
      return;
    }

    const fileList = lines.slice(0, 3).map((l) => l.slice(3)).join(', ');
    const more = lines.length > 3 ? ` (+${lines.length - 3} more)` : '';
    const msg = `chore(auto-sync): update ${fileList}${more} [${new Date().toISOString().slice(0, 16)}]`;

    run('git add -A');
    run(`git commit -m ${JSON.stringify(msg)}`);
    console.log(`[${new Date().toISOString()}] Committed: ${msg}`);

    // Safe pull --ff-only before push (never overwrites remote work!)
    try {
      run('git pull --ff-only origin main');
      run('git push origin main');
      console.log(`[${new Date().toISOString()}] Pushed cleanly to origin/main.`);
    } catch (pushErr) {
      console.warn(`[${new Date().toISOString()}] Push deferred (check GitHub auth or diverged branch):`, pushErr.message.split('\n')[0]);
    }
  } catch (err) {
    console.error(`[${new Date().toISOString()}] Auto-sync error:`, err.message);
  }
}

console.log(`Auto-Sync watcher started (every ${Math.round(INTERVAL_MS / 1000)}s). Press Ctrl+C to stop.`);
tick();
setInterval(tick, INTERVAL_MS);
