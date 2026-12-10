// Erkennt eingefügte/getippte Einkaufslisten ("Milch\nBrot\n2x Butter")
// lokal und ohne KI. Wird von der Einkaufsliste (mehrere Posten auf einmal)
// und von Frag Lotti (Liste direkt eintragen) genutzt.
//
// Bewusst ohne Supabase-Import, damit die Logik in Jest isoliert läuft.

export type ShoppingTextCategory = 'diapers' | 'formula' | 'care' | 'food' | 'other';

export interface ShoppingTextItem {
  title: string;
  quantityValue: number | null;
  quantityUnit: string | null;
  category: ShoppingTextCategory;
}

export const MAX_SHOPPING_TEXT_ITEMS = 40;
const MAX_ITEM_LENGTH = 60;
const MAX_ITEM_WORDS = 6;

/** "Einkaufsliste", "Bitte auf die Einkaufsliste setzen", "Add to shopping list", "Lista de la compra" */
const SHOPPING_HEADER_CORE =
  String.raw`(?:bitte\s+)?(?:(?:setz(?:e)?|schreib(?:e)?|pack(?:e)?|füg(?:e)?|trag(?:e)?)\s+(?:das\s+|bitte\s+)?)?(?:(?:auf|zur|in\s+die)\s+(?:die\s+|unsere\s+)?)?(?:add\s+(?:this\s+)?to\s+(?:the\s+|my\s+|our\s+)?)?(?:(?:añade|anota)\s+(?:a\s+)?)?(?:einkaufs(?:liste|zettel)|einkauf|shopping\s*list|grocery\s*list|(?:la\s+)?lista\s+de\s+(?:la\s+)?compras?)(?:\s+(?:setzen|schreiben|packen|hinzufügen|eintragen))?(?:\s+bitte)?`;
/** Kopfzeile als eigene Zeile ("Einkaufsliste" / "Einkaufsliste:") … */
const SHOPPING_HEADER_LINE_RE = new RegExp(String.raw`^${SHOPPING_HEADER_CORE}\s*[:\-–]?\s*$`, 'i');
/** … oder inline mit Trennzeichen ("Einkaufsliste: Milch, Brot"). */
const SHOPPING_HEADER_INLINE_RE = new RegExp(String.raw`^${SHOPPING_HEADER_CORE}\s*[:\-–]\s*`, 'i');

const stripShoppingHeader = (text: string): { body: string; hasHeader: boolean } => {
  const [firstLine, ...rest] = text.split(/\r?\n/);
  if (SHOPPING_HEADER_LINE_RE.test(firstLine.trim())) {
    return { body: rest.join('\n'), hasHeader: true };
  }
  const inline = text.match(SHOPPING_HEADER_INLINE_RE);
  if (inline) return { body: text.slice(inline[0].length), hasHeader: true };
  return { body: text, hasHeader: false };
};

const BULLET_RE = /^\s*(?:[-–—•*·▪◦●○✓✔☐☑□]+|\d{1,2}[.)])\s*/u;
const QUESTION_WORD_RE =
  /^(?:wie|was|wann|warum|wieso|weshalb|welche[rsmn]?|wo|wer|ist|sind|soll(?:te)?|kann|könnte|darf|muss|gibt|how|what|when|why|which|where|who|is|are|should|can|could|do|does|cómo|qué|cuándo|cuál|dónde|por\s+qué|debo|puedo)\b/i;
/** Uhrzeiten/Tracking-Mengen sprechen gegen eine Einkaufsliste ("120 ml um 14:30"). */
const TRACKING_RE = /\b\d{1,2}[:.]\d{2}\b|\b\d{1,2}\s*uhr\b|\bum\s+\d|\b(?:gestillt|getrunken|geschlafen|gewickelt|aufgewacht|eingeschlafen|termin|arzt)\b/i;

const UNIT_ALIASES: Record<string, string> = {
  x: '', '×': '', stk: 'Stück', 'stk.': 'Stück', stück: 'Stück', st: 'Stück',
  packung: 'Packung', packungen: 'Packungen', pck: 'Packung', 'pck.': 'Packung', pack: 'Packung', packs: 'Packungen', pkg: 'Packung',
  dose: 'Dose', dosen: 'Dosen', flasche: 'Flasche', flaschen: 'Flaschen', glas: 'Glas', gläser: 'Gläser',
  becher: 'Becher', beutel: 'Beutel', tüte: 'Tüte', tüten: 'Tüten', bund: 'Bund', netz: 'Netz', kiste: 'Kiste',
  kg: 'kg', g: 'g', gr: 'g', 'gr.': 'g', l: 'l', liter: 'l', ml: 'ml',
};

const QUANTITY_RE = /^(\d+(?:[.,]\d+)?)\s*(x|×|[A-Za-zÄÖÜäöüß]+\.?)?\s+(.+)$/u;

const CATEGORY_KEYWORDS: Array<[ShoppingTextCategory, RegExp]> = [
  ['diapers', /windel|pampers|schwimmwindel|diaper|nappy|pañal/i],
  ['formula', /pre[- ]?nahrung|anfangsmilch|folgemilch|milchpulver|säuglingsmilch|\bpre\b|formula|leche\s+de\s+fórmula/i],
  ['care', /feuchtt[üu]ch|creme|salbe|shampoo|duschgel|seife|zahnpasta|zahnbürste|wattepad|wattestäbchen|sonnencreme|bodylotion|öl\b|wipes|lotion|toilettenpapier|klopapier|taschent[üu]ch|deo|pflaster|toallitas|crema|jabón/i],
  ['food', /k[äa]se|nudel|pasta|fus+il+i|spaghetti|penne|reis|brot|br[öo]tchen|baguette|toast|mehl|zucker|salz|milch|joghurt|quark|sahne|butter|ei(?:er)?\b|wurst|schinken|fleisch|hähnchen|huhn|nugget|fisch|lachs|tomate|gurke|paprika|kartoffel|zwiebel|knoblauch|möhre|karotte|salat|apfel|äpfel|banane|birne|beere|obst|gemüse|pudding|kakao|kakoa|kaffee|tee\b|saft|wasser|limo|cola|bier|wein|müsli|haferflocken|brei|gläschen|keks|kekse|schokolade|chips|nachos|snack|soße|sauce|ketchup|senf|pizza|eis\b|honig|marmelade|nutella|aufschnitt|tofu|bohnen|linsen|mais|frucht|früchte|cracker|zwieback|food|bread|cheese|milk|egg|leche|pan\b|queso/i],
];

export const guessShoppingCategory = (title: string): ShoppingTextCategory => {
  for (const [category, pattern] of CATEGORY_KEYWORDS) {
    if (pattern.test(title)) return category;
  }
  return 'other';
};

const capitalizeFirst = (value: string): string =>
  value.length === 0 ? value : value.charAt(0).toLocaleUpperCase('de-DE') + value.slice(1);

/** Einen Listenpunkt wie "2x Milch", "500 g Mehl" oder "Bananen" zerlegen. */
export const parseShoppingTextItem = (raw: string): ShoppingTextItem | null => {
  const line = raw.replace(BULLET_RE, '').replace(/\s+/g, ' ').replace(/[,;]+$/, '').trim();
  if (!line) return null;

  let quantityValue: number | null = null;
  let quantityUnit: string | null = null;
  let name = line;

  const match = line.match(QUANTITY_RE);
  if (match) {
    const value = Number(match[1].replace(',', '.'));
    const unitToken = match[2]?.toLocaleLowerCase('de-DE');
    if (Number.isFinite(value) && value > 0) {
      if (unitToken === undefined) {
        quantityValue = value;
        name = match[3];
      } else if (unitToken in UNIT_ALIASES) {
        quantityValue = value;
        quantityUnit = UNIT_ALIASES[unitToken] || null;
        name = match[3];
      } else {
        // "3 Eier": das Wort nach der Zahl ist schon das Produkt.
        quantityValue = value;
        name = `${match[2]} ${match[3]}`;
      }
    }
  }

  const title = capitalizeFirst(name.trim()).slice(0, 120);
  if (!title) return null;
  return {
    title,
    quantityValue: quantityValue !== null ? Math.min(Math.round(quantityValue * 100) / 100, 10_000) : null,
    quantityUnit,
    category: guessShoppingCategory(title),
  };
};

const dedupe = (items: ShoppingTextItem[]): ShoppingTextItem[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.title.toLocaleLowerCase('de-DE');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * Text in Einkaufsposten zerlegen — ohne Plausibilitätsprüfung. Für Eingaben,
 * die sicher eine Einkaufsliste sind (z. B. das Feld in der Einkaufsliste).
 * Einzelne Zeilen bleiben unverändert ein Posten (auch mit Kommas darin).
 */
export const splitShoppingText = (text: string): ShoppingTextItem[] => {
  const lines = stripShoppingHeader(text.trim())
    .body.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return dedupe(
    lines
      .map(parseShoppingTextItem)
      .filter((item): item is ShoppingTextItem => item !== null),
  ).slice(0, MAX_SHOPPING_TEXT_ITEMS);
};

const looksLikeListItem = (line: string): boolean => {
  const cleaned = line.replace(BULLET_RE, '').trim();
  if (!cleaned || cleaned.length > MAX_ITEM_LENGTH) return false;
  if (cleaned.split(/\s+/).length > MAX_ITEM_WORDS) return false;
  if (/[?!]/.test(cleaned) || /[.]$/.test(cleaned)) return false;
  if (QUESTION_WORD_RE.test(cleaned) || TRACKING_RE.test(cleaned)) return false;
  return true;
};

/**
 * Erkennt, ob ein Chat-Text eine reine Einkaufsliste ist:
 * - mehrere kurze Zeilen ohne Fragen/Uhrzeiten, oder
 * - "Einkaufsliste: Milch, Brot, Eier" (Kopfzeile + Komma-/Zeilenliste).
 * Gibt null zurück, wenn der Text eher eine Frage oder ein Satz ist.
 */
export const detectShoppingList = (text: string): ShoppingTextItem[] | null => {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const { body, hasHeader } = stripShoppingHeader(trimmed);

  let candidates = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Mit ausdrücklicher Kopfzeile dürfen Posten auch per Komma/"und" getrennt sein.
  if (hasHeader && candidates.length === 1) {
    candidates = candidates[0]
      .split(/\s*(?:,|;|\bund\b|\band\b|\by\b)\s*/i)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  const minItems = hasHeader ? 1 : 2;
  if (candidates.length < minItems) return null;
  if (!candidates.every(looksLikeListItem)) return null;

  const items = dedupe(
    candidates
      .map(parseShoppingTextItem)
      .filter((item): item is ShoppingTextItem => item !== null),
  ).slice(0, MAX_SHOPPING_TEXT_ITEMS);
  return items.length >= minItems ? items : null;
};
