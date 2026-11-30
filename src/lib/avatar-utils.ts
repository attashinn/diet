/**
 * Normalize a name string for avatar rendering.
 *
 * - Unicode NFC normalize (so visually identical names hash/render the same).
 * - Strip zero-width / BOM / bidi control characters that often sneak in
 *   from copy-paste (U+200B–U+200F, U+202A–U+202E, U+2060, U+FEFF).
 * - Replace any whitespace (including non-breaking and Unicode spaces)
 *   with a single ASCII space.
 * - Trim leading/trailing whitespace.
 * Returns an empty string when the input is falsy or has no visible content.
 */
export function normalizeName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .normalize("NFC")
    // Strip zero-width and bidi control characters
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "")
    // Collapse any Unicode whitespace run into a single ASCII space
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * Generate up to 2 uppercase initials from a name.
 *
 * Rules:
 * - Input is normalized first (NFC, trimmed, whitespace collapsed,
 *   zero-width chars stripped) so all pages produce identical fallbacks.
 * - Hyphenated names are treated as separate words:
 *   'রহিম-আলম' → 'রআ', 'Anne-Marie' → 'AM'.
 * - Punctuation (dots, brackets, commas, slashes, etc.) is ignored and used
 *   only as a word separator; the first Unicode letter of each remaining
 *   word becomes an initial: 'Md. Rahim' → 'MR', 'Rahim (Jr.)' → 'RJ',
 *   'A.K.M. Karim' → 'AK'.
 * - Handles Unicode (Latin, Bengali, etc.).
 */
export function getInitials(name: string | null | undefined): string {
  const normalized = normalizeName(name);
  if (!normalized) return "U";

  // Treat hyphens/dashes and any non-letter, non-mark character as word
  // separators. \p{L} = any Unicode letter, \p{M} = combining marks
  // (important for Bengali conjuncts).
  const segments = normalized
    .split(/[^\p{L}\p{M}]+/u)
    .filter((s) => s.length > 0);

  const initials: string[] = [];
  for (const segment of segments) {
    const match = segment.match(/\p{L}/u);
    if (match) {
      initials.push(match[0]);
      if (initials.length >= 2) break;
    }
  }

  return initials.length > 0 ? initials.join("").toUpperCase() : "U";
}

/**
 * Generate a consistent HSL background color and contrasting text color
 * from an input string (e.g. a user's name or email).
 *
 * The input is normalized so trivial differences ("  Rahim ", "Rahim",
 * "Rahim\u200B") all hash to the same color.
 */
export function getAvatarColor(str: string | null | undefined): { background: string; text: string } {
  const normalized = normalizeName(str);
  if (!normalized) {
    return { background: "hsl(215, 20%, 65%)", text: "#ffffff" };
  }

  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = normalized.charCodeAt(i) + ((hash << 5) - hash);
  }

  const hue = Math.abs(hash % 360);
  const saturation = 55 + (Math.abs(hash) % 15); // 55% - 69%
  const lightness = 42 + (Math.abs(hash) % 12);  // 42% - 53%

  const background = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
  // White text works well for this lightness range
  const text = "#ffffff";

  return { background, text };
}
