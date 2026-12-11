// Prepara la base al publicar: migraciones pendientes + demo si la base está vacía.
// Si aún no hay base conectada, avisa y deja que la compilación siga.
import { execSync } from "node:child_process";
import { loadEnv } from "./env";

loadEnv();
// Neon (vía Vercel) agrega DATABASE_URL_UNPOOLED: es la conexión directa, mejor para migrar.
if (!process.env.DATABASE_URL && process.env.POSTGRES_URL) process.env.DATABASE_URL = process.env.POSTGRES_URL;
if (!process.env.DATABASE_ADMIN_URL && process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_ADMIN_URL = process.env.DATABASE_URL_UNPOOLED;
if (!process.env.DATABASE_ADMIN_URL && !process.env.DATABASE_URL) {
  console.warn("⚠ Falta DATABASE_URL: conecta una base (Vercel → Storage → Neon) y vuelve a desplegar. Se omite la preparación de la base.");
  process.exit(0);
}
execSync("tsx scripts/migrate.ts", { stdio: "inherit" });
execSync("tsx scripts/seed.ts", { stdio: "inherit" });
