import { existsSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import * as p from "@clack/prompts";
import type { CommandContext } from "../index.js";
import { paths } from "../config/paths.js";
import { isValidEmail } from "../utils/validation.js";

export default {
  summary: "Interactive setup wizard (.env + data files)",
  async run(_ctx: CommandContext): Promise<void> {
    p.intro("B2B Lead Finder — configuration");

    if (existsSync(paths.env)) {
      const overwrite = await ask(p.confirm({ message: ".env existe déjà. L'écraser ?", initialValue: false }));
      if (!overwrite) {
        p.cancel("Configuration inchangée.");
        return;
      }
    }

    const env: Record<string, string> = {};

    // --- Identity ------------------------------------------------------------
    env.SENDER_NAME = await ask(p.text({ message: "Votre nom (expéditeur)", placeholder: "Omar El Horre" }));
    env.SENDER_EMAIL = await ask(
      p.text({ message: "Votre email d'envoi", validate: (v) => (isValidEmail(v) ? undefined : "Email invalide") }),
    );
    env.SENDER_COMPANY = await ask(p.text({ message: "Nom affiché de votre activité", placeholder: "Omar El Horre — Développement Web" }));
    env.SENDER_PHONE = await ask(p.text({ message: "Téléphone (optionnel)", placeholder: "+212 6 …", defaultValue: "" }));

    // --- SMTP ----------------------------------------------------------------
    env.SMTP_HOST = await ask(p.text({ message: "SMTP host", defaultValue: "127.0.0.1", initialValue: "127.0.0.1" }));
    env.SMTP_PORT = await ask(p.text({ message: "SMTP port", defaultValue: "587", initialValue: "587", validate: numeric }));
    env.SMTP_SECURE = String(await ask(p.confirm({ message: "SMTP en TLS direct (port 465) ?", initialValue: false })));
    env.SMTP_USER = await ask(p.text({ message: "SMTP user (vide si relais local)", defaultValue: "" }));
    if (env.SMTP_USER) env.SMTP_PASS = await ask(p.password({ message: "SMTP password" }));

    // --- AI provider ---------------------------------------------------------
    const provider = await ask(
      p.select({
        message: "Backend IA",
        options: [
          { value: "claude-code", label: "Claude Code CLI (aucune clé requise)" },
          { value: "openai", label: "OpenAI (clé API requise)" },
        ],
        initialValue: "claude-code",
      }),
    );
    env.AI_PROVIDER = provider;
    if (provider === "openai") {
      env.OPENAI_API_KEY = await ask(p.password({ message: "Clé API OpenAI" }));
      env.AI_MODEL = await ask(p.text({ message: "Modèle OpenAI", defaultValue: "gpt-4o-mini", initialValue: "gpt-4o-mini" }));
    }

    // --- Compliance & content -----------------------------------------------
    env.ALLOWED_COUNTRIES = await ask(p.text({ message: "Pays autorisés (codes ISO, séparés par des virgules)", defaultValue: "MA", initialValue: "MA" }));
    env.DAILY_CAP = await ask(p.text({ message: "Plafond quotidien d'envois", defaultValue: "20", initialValue: "20", validate: numeric }));
    env.SENDER_SOCIAL_PROOF = await ask(
      p.text({
        message: "Preuve sociale RÉELLE citée dans les emails",
        defaultValue: "j'ai récemment développé la plateforme AQLUMA et plusieurs sites pour des indépendants",
        initialValue: "j'ai récemment développé la plateforme AQLUMA et plusieurs sites pour des indépendants",
      }),
    );
    env.CALL_WINDOW = await ask(p.text({ message: "Créneau d'appel proposé", defaultValue: "9h–midi", initialValue: "9h–midi" }));

    // --- Telegram (optional) -------------------------------------------------
    if (await ask(p.confirm({ message: "Activer les notifications Telegram ?", initialValue: false }))) {
      env.TELEGRAM_BOT_TOKEN = await ask(p.password({ message: "Token du bot Telegram" }));
      env.TELEGRAM_CHAT_ID = await ask(p.text({ message: "Chat ID Telegram" }));
    }

    // --- IMAP (optional) -----------------------------------------------------
    if (await ask(p.confirm({ message: "Activer la détection de réponses (IMAP) ?", initialValue: false }))) {
      env.IMAP_HOST = await ask(p.text({ message: "IMAP host" }));
      env.IMAP_PORT = await ask(p.text({ message: "IMAP port", defaultValue: "993", initialValue: "993", validate: numeric }));
      env.IMAP_USER = await ask(p.text({ message: "IMAP user" }));
      env.IMAP_PASS = await ask(p.password({ message: "IMAP password" }));
    }

    // --- Write files ---------------------------------------------------------
    writeFileSync(paths.env, toEnvFile(env), "utf8");
    mkdirSync(paths.dataDir, { recursive: true });
    const exampleLeads = `${paths.dataDir}/leads.example.csv`;
    if (!existsSync(paths.leads) && existsSync(exampleLeads)) copyFileSync(exampleLeads, paths.leads);

    p.note(
      [
        "1. Éditez data/leads.csv (business_name, website, country, city, niche)",
        "2. Test sans envoi : b2b run --dry-run",
        "3. Envoi réel : b2b run",
        "4. Suivi : b2b status",
      ].join("\n"),
      "Prochaines étapes",
    );
    p.outro(`Configuration écrite dans ${paths.env}`);
  },
} as const;

/** Await a clack prompt and abort cleanly on cancel. */
async function ask<T>(promise: Promise<T | symbol>): Promise<T> {
  const value = await promise;
  if (p.isCancel(value)) {
    p.cancel("Configuration annulée.");
    process.exit(0);
  }
  return value as T;
}

function numeric(v: string): string | undefined {
  return /^\d+$/.test(v.trim()) ? undefined : "Entrez un nombre";
}

/** Serialize the collected values to a .env file, double-quoting each value. */
function toEnvFile(env: Record<string, string>): string {
  const esc = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const lines = Object.entries(env)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${esc(v)}`);
  return lines.join("\n") + "\n";
}
