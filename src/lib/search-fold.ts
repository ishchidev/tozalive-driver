// Script-insensitive search matching: a query typed in Uzbek Cyrillic finds
// Latin data (and the other way round), ignoring case and apostrophe variants.
// MIRROR of backend/packages/contracts/src/utils/search-fold.ts and
// admin/lib/searchFold.ts — keep in sync.

const CYR_TO_LAT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "'", ь: "", ы: "i", э: "e", ю: "yu", я: "ya",
  ў: "o'", қ: "q", ғ: "g'", ҳ: "h",
};

const APOSTROPHES = /[ʻʼ‘’'`´ʹ]/g;
const O_APOSTROPHE = /o[ʻʼ‘’'`´ʹ]/g;

/**
 * Comparison key: Latin, lower case, no apostrophes, single spaces. Pairs that
 * Cyrillic typists swap are levelled too: х/ҳ (x/h), к/қ (k/q), е/ye — so
 * "махалла", "маҳалла" and "mahalla" share one key.
 */
export function searchFold(input: unknown): string {
  return finishFold(toLatin(input));
}

/** Key for a query that has "у" where the name has "ў": o' → u ("шурчи" ↔ "Sho‘rchi"). */
function looseFold(input: unknown): string {
  return finishFold(toLatin(input).replace(O_APOSTROPHE, "u"));
}

function toLatin(input: unknown): string {
  let latin = "";
  for (const ch of String(input ?? "").toLowerCase().normalize("NFC")) {
    latin += CYR_TO_LAT[ch] ?? NEW_LATIN[ch] ?? ch;
  }
  return latin;
}

// The new Uzbek Latin alphabet folded to the old spelling: "yashil" ↔ "Yaşil".
const NEW_LATIN: Record<string, string> = { ş: "sh", ç: "ch", ō: "o'", ḡ: "g'", ğ: "g'" };

function finishFold(latin: string): string {
  return latin
    .replace(APOSTROPHES, "")
    .replace(/ye/g, "e")
    .replace(/x/g, "h")
    .replace(/q/g, "k")
    .replace(/\s+/g, " ")
    .trim();
}

// On number plates a Cyrillic letter stands in for its Latin look-alike
// (В↔B, Р↔P…), which transliteration would turn into another letter (В→v).
const LOOKALIKE: Record<string, string> = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x",
};

function plateFold(input: string): string {
  let out = "";
  for (const ch of input.toLowerCase()) out += LOOKALIKE[ch] ?? ch;
  return out.replace(/[\s/\-_.]+/g, "");
}

/** Is `query` inside `haystack` — ignoring script, case and apostrophes. */
export function searchMatches(haystack: unknown, query: unknown): boolean {
  const q = searchFold(query);
  if (!q) return true;
  const text = String(haystack ?? "");
  if (searchFold(text).includes(q)) return true;
  if (looseFold(text).includes(looseFold(query))) return true;
  const raw = String(query ?? "");
  return /\d/.test(raw) && plateFold(text).includes(plateFold(raw));
}

/** `searchMatches` over several fields of one row. */
export function searchMatchesAny(fields: ReadonlyArray<unknown>, query: unknown): boolean {
  if (!searchFold(query)) return true;
  return fields.some((f) => f != null && f !== "" && searchMatches(f, query));
}
