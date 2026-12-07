const UNSIGNED_DECIMAL = /^(\d+\.?\d*|\.\d+)$/;

/** A weight or total with at most one decimal, written the way the language does (82,5 / 82.5). */
export function formatWeight(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
}

/** A total lifted: kilograms below a tonne, tonnes from there ("850 kg", "8.4 t"). */
export function formatVolume(kg: number, locale: string): string {
  const rounded = Math.round(kg);
  return rounded >= 1000
    ? `${formatWeight(kg / 1000, locale)} t`
    : `${formatWeight(rounded, locale)} kg`;
}

/**
 * Reads a number typed into a field: `null` for an empty field, `undefined`
 * when the text isn't a valid value. A decimal comma counts as a dot, and
 * negatives, exponents and hex are not valid.
 */
export function parseNumber(
  text: string,
  { integer = false }: { integer?: boolean } = {}
): number | null | undefined {
  const normalized = text.trim().replace(",", ".");
  if (normalized === "") return null;
  if (!UNSIGNED_DECIMAL.test(normalized)) return undefined;

  const value = Number(normalized);
  if (integer && !Number.isInteger(value)) return undefined;
  return value;
}
