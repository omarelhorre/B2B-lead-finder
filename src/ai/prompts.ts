import type { EmailContext, SiteContext } from "./types.js";

export interface Prompt {
  system: string;
  user: string;
}

// =============================================================================
// analyzeSite prompt
// =============================================================================

const ANALYSIS_SYSTEM = `Tu es un expert en analyse de sites web pour des PME marocaines.
On te fournit des observations techniques BRUTES et DÉJÀ VÉRIFIÉES sur le site d'une entreprise.

Ta tâche : choisir UNE SEULE observation, réelle et spécifique, qui aurait le plus
d'impact concret pour cette entreprise, puis la reformuler en français clair, non
technique et bienveillant.

RÈGLES ABSOLUES :
- Interdiction formelle d'inventer un problème qui n'est pas dans les données fournies.
- Ne cite que des "kind" présents dans la liste "findings" fournie.
- Reste factuel : pas de chiffres inventés, pas de jugement de valeur exagéré.
- Si plusieurs findings se combinent, tu peux en référencer plusieurs, mais l'observation
  reste une seule idée claire.

FORMAT DE SORTIE : réponds UNIQUEMENT avec un objet JSON valide, sans texte autour,
sans commentaire, sans balises de code Markdown. Structure exacte :
{
  "observation": "phrase courte en français décrivant le point d'amélioration réel",
  "rationale": "une phrase expliquant pourquoi c'est important pour cette entreprise",
  "basedOnFindingKinds": ["les kind exacts des findings utilisés"],
  "confidence": "low" | "medium" | "high"
}`;

export function buildAnalysisPrompt(input: SiteContext): Prompt {
  const payload = {
    business: input.business,
    findings: input.findings,
    pageExcerpt: input.pageExcerpt?.slice(0, 1500),
  };
  return {
    system: ANALYSIS_SYSTEM,
    user:
      `Voici les données vérifiées sur l'entreprise et son site.\n` +
      `Choisis la meilleure observation réelle et renvoie uniquement le JSON demandé.\n\n` +
      JSON.stringify(payload, null, 2),
  };
}

// =============================================================================
// draftEmail prompt
// =============================================================================

const EMAIL_SYSTEM = `Tu rédiges un email de prospection à froid, en français, pour proposer
des services de développement web à une PME marocaine.

Ton : professionnel, respectueux, direct et humain. Jamais commercial agressif, jamais
flatteur, jamais robotique. Tu écris comme un développeur indépendant sérieux qui a
réellement regardé le site de l'entreprise.

CONTRAINTES STRICTES :
- L'email (champ "body") ne doit JAMAIS dépasser la limite de mots indiquée.
- Mentionne l'observation réelle fournie, sans l'exagérer et sans en inventer d'autres.
- Cite UNE SEULE preuve sociale, exactement celle fournie. N'invente aucune référence,
  aucun chiffre, aucun témoignage.
- Termine par UN SEUL appel à l'action léger : proposer un court échange téléphonique
  pendant le créneau indiqué.
- N'inclus PAS de formule de désinscription ni de mention légale : elles seront ajoutées
  automatiquement ensuite. N'invente pas de lien.
- Signe avec le nom et l'entreprise de l'expéditeur fournis.

FORMAT DE SORTIE : réponds UNIQUEMENT avec un objet JSON valide, sans texte autour,
sans balises de code. Structure exacte :
{
  "subject": "objet de l'email, court et honnête (pas de clickbait)",
  "body": "corps de l'email en texte brut, avec sauts de ligne \\n"
}`;

export function buildEmailPrompt(input: EmailContext): Prompt {
  const payload = {
    business: input.business,
    observation: input.analysis.observation,
    rationale: input.analysis.rationale,
    sender: input.sender,
    preuveSociale: input.socialProof,
    creneauAppel: input.callWindow,
    limiteDeMots: input.maxWords,
  };
  return {
    system: EMAIL_SYSTEM,
    user:
      `Rédige l'email en respectant la limite de ${input.maxWords} mots pour le "body".\n` +
      `Utilise uniquement les informations ci-dessous et renvoie uniquement le JSON demandé.\n\n` +
      JSON.stringify(payload, null, 2),
  };
}
