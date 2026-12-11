/**
 * A planned rep range as the app writes it: "8–12" (en dash) when the top is higher,
 * otherwise the single count, e.g. "10".
 */
export const repRange = (min: number, max?: number | null) =>
  max != null && max > min ? `${min}–${max}` : String(min);
