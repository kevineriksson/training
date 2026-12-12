/**
 * Timestamped `pg_dump` of the database into data/backups/, keeping the most recent few.
 *
 * A managed Postgres provider takes its own snapshots, but those live with the provider — this
 * puts a copy somewhere you control, which is the one that matters when an account lapses or a
 * migration goes wrong.
 *
 * Requires the postgres client tools (`brew install libpq` on macOS).
 */
import fs from "fs";
import path from "path";
import { spawn } from "child_process";

const BACKUP_DIR = path.join(process.cwd(), "data", "backups");
const RETAIN = 14;

function runPgDump(url: string, target: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // -Fc is the compressed custom format, restorable with pg_restore.
    const child = spawn("pg_dump", ["-Fc", "--no-owner", "--no-acl", "-f", target, url], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        reject(new Error("pg_dump not found. Install the Postgres client tools (macOS: brew install libpq)."));
        return;
      }
      reject(error);
    });
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`pg_dump exited with code ${code}.`))));
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set.");
    process.exitCode = 1;
    return;
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(BACKUP_DIR, `minmax-${stamp}.dump`);

  await runPgDump(url, target);

  const size = (fs.statSync(target).size / 1024).toFixed(0);
  console.log(`Backed up to ${path.relative(process.cwd(), target)} (${size} KB).`);

  const backups = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith("minmax-") && f.endsWith(".dump"))
    .sort()
    .reverse();

  for (const stale of backups.slice(RETAIN)) {
    fs.unlinkSync(path.join(BACKUP_DIR, stale));
    console.log(`Pruned old backup ${stale}.`);
  }
  console.log(`${Math.min(backups.length, RETAIN)} backup(s) retained.`);
  console.log(`Restore with: pg_restore --clean --no-owner -d "$DATABASE_URL" ${path.basename(target)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
