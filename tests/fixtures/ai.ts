import type { EmailContext, SiteAnalysis, SiteContext } from "../../src/ai/types.js";

export const sampleSiteContext: SiteContext = {
  business: {
    name: "Boulangerie Atlas",
    website: "https://boulangerie-atlas.ma",
    country: "MA",
    city: "Casablanca",
    niche: "boulangerie",
  },
  findings: [
    {
      kind: "no-https",
      detail: "Le site est servi en HTTP non sécurisé.",
      severity: "high",
      evidence: "http://boulangerie-atlas.ma",
    },
    {
      kind: "missing-viewport",
      detail: "Aucune balise meta viewport : rendu mobile dégradé.",
      severity: "medium",
    },
  ],
};

/** A valid, grounded analysis (references only kinds present above). */
export const sampleAnalysis: SiteAnalysis = {
  observation: "Votre site n'est pas encore servi en HTTPS.",
  rationale: "Les navigateurs affichent un avertissement « non sécurisé » qui fait fuir des clients.",
  basedOnFindingKinds: ["no-https"],
  confidence: "high",
};

export const sampleAnalysisJson: string = JSON.stringify(sampleAnalysis);

export const sampleEmailContext: EmailContext = {
  business: sampleSiteContext.business,
  analysis: sampleAnalysis,
  sender: {
    name: "Omar El Horre",
    company: "Omar El Horre — Développement Web",
    email: "contact@omar.example",
    phone: "+212 6 00 00 00 00",
  },
  socialProof: "j'ai récemment développé la plateforme AQLUMA et plusieurs sites pour des indépendants",
  callWindow: "9h–midi",
  maxWords: 120,
};

export const sampleEmail = {
  subject: "Une remarque sur le site de Boulangerie Atlas",
  body:
    "Bonjour,\n\nEn regardant le site de Boulangerie Atlas, j'ai remarqué qu'il n'est pas encore " +
    "en HTTPS — les navigateurs affichent alors un avertissement qui peut inquiéter vos clients.\n\n" +
    "Je suis développeur web indépendant ; j'ai récemment réalisé la plateforme AQLUMA et plusieurs " +
    "sites pour des indépendants. Je peux corriger ce point rapidement.\n\n" +
    "Seriez-vous disponible pour un court échange téléphonique (9h–midi) ?\n\n" +
    "Cordialement,\nOmar El Horre\nOmar El Horre — Développement Web",
} as const;

export const sampleEmailJson: string = JSON.stringify(sampleEmail);

/** True when a prompt/input belongs to the analyzeSite flow (vs draftEmail). */
export function isAnalysisPrompt(text: string): boolean {
  return text.includes("analyse de sites web") || text.includes('"findings"') || text.includes("basedOnFindingKinds");
}
