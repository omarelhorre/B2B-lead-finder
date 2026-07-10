import type { Sender } from "../ai/types.js";

export interface TemplateVars {
  businessName: string;
  observation: string;
  sender: Sender;
  socialProof: string;
  callWindow: string;
}

/** Subject line for the deterministic fallback (honest, no clickbait). */
export function renderSubject(vars: TemplateVars): string {
  return `Une remarque sur le site de ${vars.businessName}`;
}

/**
 * Deterministic French body used when the AI is unavailable or violates the
 * constraints. Intentionally short (well under 120 words) and honest: it states
 * the real observation and cites only the provided (real) social proof.
 */
export function renderBody(vars: TemplateVars): string {
  return [
    "Bonjour,",
    "",
    `En parcourant le site de ${vars.businessName}, j'ai remarqué un point précis : ${lowerFirst(vars.observation)}`,
    "",
    `Je suis ${vars.sender.name}, développeur web indépendant. ${vars.socialProof}. ` +
      "Je peux vous aider à corriger ce point rapidement et proprement.",
    "",
    `Si le sujet vous intéresse, seriez-vous disponible pour un court échange téléphonique (${vars.callWindow}) ?`,
    "",
    "Bien cordialement,",
    vars.sender.name,
    vars.sender.company,
  ].join("\n");
}

/**
 * Mandatory compliance footer, appended by code to EVERY email (never produced
 * by the AI). Identifies the sender, states the reason for contact, and gives a
 * working opt-out (reply STOP). Paired with a List-Unsubscribe header at send time.
 */
export function renderComplianceFooter(sender: Sender): string {
  const contactLine = sender.phone ? `${sender.email} · ${sender.phone}` : sender.email;
  return [
    "—",
    `${sender.name} · ${sender.company}`,
    contactLine,
    "Vous recevez ce message car votre entreprise est présente publiquement en ligne. " +
      "Pour ne plus être contacté, répondez simplement « STOP » à cet email.",
  ].join("\n");
}

/** Assemble the final plain-text body: message + blank line + compliance footer. */
export function withFooter(body: string, sender: Sender): string {
  return `${body.trim()}\n\n${renderComplianceFooter(sender)}\n`;
}

function lowerFirst(s: string): string {
  const t = s.trim();
  return t ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}
