/** Uppercases the first letter and leaves the rest as it is. */
export const capitalize = (text: string) =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

/**
 * Lower case, without accents and without surrounding spaces. The ñ is kept as
 * a letter of its own (swapped for a private-use character while the accents
 * come off), because "pino" and "piño" are different words.
 */
const fold = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/ñ/g, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

/** Whether the text contains what was typed, ignoring capitals and accents. Typing nothing matches everything. */
export const matchesSearch = (text: string, query: string) => fold(text).includes(fold(query));

/** Up to two capital letters from a name, e.g. "ana lopez" -> "AL". */
export const getInitials = (name: string) =>
  name
    .replace(/^@/, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
