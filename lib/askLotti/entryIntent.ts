// Frag Lotti: entscheidet, ob eine Nachricht eine Frage an Lotti ist oder
// etwas, das eingetragen werden soll (Einkaufsliste, Tracking, Planer).
// Alles landet zuerst in der Bestätigungsansicht — nichts wird blind gespeichert.

import { detectShoppingList, type ShoppingTextItem } from '@/lib/shoppingListText';
import type { VoiceLogParsedEntry } from '@/lib/voiceLog/types';

export type AskLottiEntryRoute =
  | { kind: 'shoppingList'; items: ShoppingTextItem[] }
  | { kind: 'entry' }
  | null;

const QUESTION_START_RE =
  /^(?:hey\s+lotti,?\s*|lotti,?\s*)?(?:wie|was|wann|warum|wieso|weshalb|welche[rsmn]?|wo|wer|ist|sind|soll(?:te)?|kann|könnte|darf|muss|gibt|how|what|when|why|which|where|who|is|are|should|can|could|do|does|cómo|qué|cuándo|cuál|dónde|por\s+qué|debo|puedo)\b/i;

/** Ausdrückliche Bitte, etwas einzutragen — gilt auch ohne Uhrzeit. */
const EXPLICIT_ENTRY_RE =
  /\b(?:trag(?:e)?\b[^?]*\bein|eintragen|einzutragen|notier(?:e|en)?|vermerk(?:e|en)?|speicher(?:e|n)?|hinzufügen|füg(?:e)?\b[^?]*\bhinzu|(?:auf|zur)\s+(?:die\s+|unsere\s+)?einkaufsliste|erinnere?\s+mich|log\s+(?:a|an|the|that)\b|please\s+log|add\s+(?:this\s+)?to\s+(?:the\s+|my\s+)?(?:shopping\s+list|planner|calendar)|remind\s+me|anota|apunta|registra|añade|recuérdame)\b/i;

/** Tracking-Aussage ("120 ml Fläschchen um 14 Uhr") — braucht Zeit oder Menge. */
const TRACKING_WORD_RE =
  /\b(?:gestillt|stillen|getrunken|fläschchen|flasche|geschlafen|eingeschlafen|aufgewacht|schläft|mittagsschlaf|gewickelt|windel|pipi|kacka|stuhlgang|brei|abgepumpt|fed|bottle|nursed|slept|nap|diaper|nappy|biberón|pañal|durmió)\b/i;
const TIME_OR_AMOUNT_RE =
  /\b\d{1,2}[:.]\d{2}\b|\b\d{1,2}\s*uhr\b|\bum\s+\d|\bvor\s+\d+\s*(?:min|std|stunde)|\b(?:gerade|eben|jetzt|vorhin|just\s+now|right\s+now|ahora)\b|\b\d+\s*ml\b|\b(?:von|from|de)\s+\d{1,2}\b/i;

export const classifyAskLottiInput = (text: string): AskLottiEntryRoute => {
  const value = text.trim();
  if (!value) return null;

  const shoppingItems = detectShoppingList(value);
  if (shoppingItems) return { kind: 'shoppingList', items: shoppingItems };

  // Fragen bleiben Fragen — auch wenn sie Tracking-Wörter enthalten.
  const isQuestion = value.includes('?') || value.includes('¿') || QUESTION_START_RE.test(value);
  if (EXPLICIT_ENTRY_RE.test(value) && !value.includes('?')) return { kind: 'entry' };
  if (isQuestion) return null;
  if (TRACKING_WORD_RE.test(value) && TIME_OR_AMOUNT_RE.test(value)) return { kind: 'entry' };
  return null;
};

const pad2 = (value: number) => String(value).padStart(2, '0');
const formatLocal = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

/** Lokal erkannte Liste in die Vorschläge der Bestätigungsansicht übersetzen. */
export const shoppingItemsToEntries = (
  items: ShoppingTextItem[],
  now: Date = new Date(),
): VoiceLogParsedEntry[] => {
  const startLocal = formatLocal(now);
  return items.map((item) => ({
    type: 'shopping',
    start_local: startLocal,
    end_local: null,
    feeding_type: null,
    feeding_type_needs_confirmation: false,
    timer_requested: false,
    feeding_volume_ml: null,
    feeding_side: null,
    diaper_type: null,
    note: null,
    custom_activity_type_id: null,
    custom_name: null,
    custom_emoji: null,
    custom_color: null,
    custom_tracking_mode: null,
    custom_quantity: null,
    custom_unit: null,
    custom_create_type: false,
    custom_log_entry: false,
    shopping_title: item.title,
    shopping_quantity_value: item.quantityValue,
    shopping_quantity_unit: item.quantityUnit,
    shopping_category: item.category,
    planner_kind: null,
    planner_title: null,
    planner_location: null,
    planner_all_day: false,
  }));
};
