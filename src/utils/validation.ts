/* Lightweight validators/normalizers used across extraction & compliance. */

// Pragmatic email regex — good enough for extraction/validation, not RFC-perfect.
const EMAIL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

/** Lowercase + trim. Returns null if the result isn't a valid email. */
export function normalizeEmail(value: string): string | null {
  const e = value.trim().toLowerCase();
  return isValidEmail(e) ? e : null;
}

/** The domain part of an email, lowercased, or null. */
export function emailDomain(value: string): string | null {
  const e = normalizeEmail(value);
  if (!e) return null;
  const at = e.lastIndexOf("@");
  return at === -1 ? null : e.slice(at + 1);
}

/** Parse to a URL, defaulting to https:// when no scheme is present. */
export function toUrl(value: string): URL | null {
  const raw = value.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u;
  } catch {
    return null;
  }
}

/** Registrable-ish hostname without leading "www." Lowercased. */
export function siteDomain(value: string): string | null {
  const u = toUrl(value);
  if (!u) return null;
  return u.hostname.toLowerCase().replace(/^www\./, "");
}

/** Role-based mailboxes are preferred contacts for B2B outreach. */
const ROLE_LOCALPARTS = new Set([
  "contact",
  "info",
  "commercial",
  "hello",
  "bonjour",
  "sales",
  "vente",
  "ventes",
]);

export function isRoleAddress(email: string): boolean {
  const e = normalizeEmail(email);
  if (!e) return false;
  return ROLE_LOCALPARTS.has(e.slice(0, e.indexOf("@")));
}
