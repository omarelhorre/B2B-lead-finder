/**
 * Opt-out keywords (French + English). A reply containing any of these is
 * treated as a STOP request -> auto-suppress. Kept intentionally broad on the
 * common phrasings people actually use to ask not to be contacted.
 */
const STOP_RE =
  /\b(stop|unsubscribe|d[ée]sabonn\w*|d[ée]sinscri\w*|retirez[- ]?moi|ne plus me contacter|ne plus être contact|arr[êe]tez\w*|remove me|opt[- ]?out)\b/i;

/**
 * True if the reply text asks to stop being contacted. Only the first part of
 * the message is inspected so a long forwarded thread that merely mentions
 * "stop" somewhere doesn't trigger a false positive.
 */
export function detectStop(text: string): boolean {
  if (!text) return false;
  const head = text.normalize("NFC").slice(0, 400);
  return STOP_RE.test(head);
}

/** Strip angle brackets/whitespace so message-ids compare reliably. */
export function normalizeMessageId(id: string): string {
  return id.trim().replace(/^<+/, "").replace(/>+$/, "").trim();
}

/** Normalize a References header (string or array) into a list of ids. */
export function toReferenceList(refs: string | string[] | undefined | null): string[] {
  if (!refs) return [];
  const parts = Array.isArray(refs) ? refs : refs.split(/\s+/);
  return parts.map(normalizeMessageId).filter(Boolean);
}
