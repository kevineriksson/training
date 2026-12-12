/**
 * Parses a typed bodyweight in kg. iPhones on a European locale offer "," as the decimal key,
 * which Number() rejects, so both separators are accepted. Returns null for anything that
 * isn't a plausible adult bodyweight.
 */
export function parseWeight(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed < 30 || parsed > 300) return null;
  return Math.round(parsed * 10) / 10;
}
