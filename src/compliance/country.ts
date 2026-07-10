/**
 * Allowed-country gate. Conservative by design: when an allow-list is set, a
 * lead with unknown/blank country is NOT allowed — we only contact businesses
 * whose country we can confirm. An empty allow-list means "no restriction".
 */
export function isCountryAllowed(country: string | undefined | null, allowed: readonly string[]): boolean {
  if (allowed.length === 0) return true;
  if (!country || !country.trim()) return false;
  return allowed.includes(country.trim().toUpperCase());
}
