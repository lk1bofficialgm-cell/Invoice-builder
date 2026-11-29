// Runs during every build: creates/updates the database tables so nobody has
// to run commands by hand. Uses the direct (unpooled) connection when the host
// provides one, as Neon on Vercel does.
import { execSync } from "node:child_process";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
if (!url) {
  console.warn("⚠️  No DATABASE_URL set — skipping database setup. Connect a Postgres database and redeploy.");
  process.exit(0);
}
// Never drops data: without --accept-data-loss, Prisma refuses destructive changes.
execSync("npx prisma db push --skip-generate", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
