import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// dist/config/paths.js  ->  project root is two levels up.
// In dev (tsx) it's src/config/paths.ts -> also two levels up.
const here = dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = resolve(here, "..", "..");

export const DATA_DIR = resolve(PROJECT_ROOT, "data");

export const paths = {
  root: PROJECT_ROOT,
  dataDir: DATA_DIR,
  env: resolve(PROJECT_ROOT, ".env"),
  leads: resolve(DATA_DIR, "leads.csv"),
  outreach: resolve(DATA_DIR, "outreach.csv"),
  suppression: resolve(DATA_DIR, "suppression.csv"),
} as const;

export type Paths = typeof paths;
