// Prompts and the small amount of logic around them: which language to translate into,
// and reading the dictionary JSON. Used by the background worker and by tools/eval.
// (Ported word for word from the former LingoNest server.)

export const LANGUAGES = { en: "English", vi: "Vietnamese" };

export const LIMITS = { input: 5000, word: 64, context: 1000, style: 300 };
export const TEMPERATURE = 0.2;
export const RETRY_TEMPERATURE = 0.7; // retries ask for a different wording

const VI_CHARS = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/;

// Preset tones (see lib/tones.js for their labels).
export const TONE_PROMPTS = {
  formal: "formal and professional, suitable for work email",
  casual: "casual and relaxed, like talking to a colleague",
  friendly: "warm, friendly and positive",
  polite: "more polite and diplomatic",
  concise: "shorter and more concise, removing filler while keeping every key point",
  confident: "confident and assertive, removing hedging and unnecessary apologies",
  simple: "simple and easy to understand, with short sentences and common words",
  academic: "academic: precise, objective and well structured",
};

const CORRECT_SYSTEM =
  "You are an English proofreader. Fix grammar, spelling and punctuation errors " +
  "in the user's text. Keep the original meaning, style, tone and wording as much " +
  "as possible: do not rephrase sentences that are already correct. Preserve " +
  "formatting and line breaks. If the text has no errors, return it unchanged. " +
  "Output only the corrected text, with no explanations or quotes.";

const CORRECT_EXAMPLES = [
  ["she don't know where is the office", "She doesn't know where the office is."],
  ["Thanks for your reply, I will check it tomorrow.", "Thanks for your reply, I will check it tomorrow."],
];

/** "vi" if the text has Vietnamese diacritics, else "en". */
export function detectLang(text) {
  return VI_CHARS.test(String(text).normalize("NFC").toLowerCase()) ? "vi" : "en";
}

export function resolveTarget(text, target = "auto") {
  if (target !== "auto") return target;
  return detectLang(text) === "vi" ? "en" : "vi";
}

function translateSystem(target) {
  const lang = LANGUAGES[target];
  return `You are a professional translator. Translate the user's text into ${lang}. ` +
    "Output only the translation, with no explanations, notes or quotes. " +
    "Preserve the meaning, tone, formatting and line breaks. Keep names, code " +
    `and URLs unchanged. Respond only in ${lang}.`;
}

function explainSystem(langCode) {
  const lang = LANGUAGES[langCode];
  return "You are a friendly English teacher. The user gives an original English text " +
    "and its corrected version. Explain each correction briefly as a bullet list, " +
    "one line per change, in the format `wrong → right: reason`. Skip parts that " +
    "did not change. If nothing changed, say the text is already correct. " +
    `Write the explanations in ${lang}.`;
}

function rewriteSystem(tone, style) {
  let task;
  if (style) task = `Rewrite the user's text in this style: ${style}\n`;
  else if (TONE_PROMPTS[tone]) task = `Rewrite the user's text to be ${TONE_PROMPTS[tone]}. `;
  else throw new Error(`unknown tone: ${tone}`);
  return `You are an expert editor. ${task}` +
    "Keep the original meaning and write in the same language as the text. " +
    "Fix any grammar mistakes. Preserve names, numbers, links and line breaks. " +
    "Output only the rewritten text, with no explanations or quotes.";
}

function lookupSystem(langCode) {
  const lang = LANGUAGES[langCode];
  return "You are a bilingual English-Vietnamese dictionary. Reply with ONLY a JSON object " +
    "of this shape, no markdown:\n" +
    '{"word": string, "ipa": string, "in_context": string, "senses": ' +
    '[{"pos": string, "meaning": string, "definition": string, ' +
    '"example": string, "example_translation": string}]}\n' +
    `- meaning: a short ${lang} equivalent.\n` +
    `- definition: one short explanation in ${lang}.\n` +
    "- pos: part of speech in English (noun, verb, adjective, ...).\n" +
    "- example: a short natural sentence in the word's own language; " +
    `example_translation: its ${lang} translation.\n` +
    "- ipa: IPA pronunciation for English words, otherwise an empty string.\n" +
    `- in_context: the meaning of the word in the given context, in ${lang}; ` +
    "an empty string if no context is given.\n" +
    "Give 1 to 3 senses, most common first.";
}

/**
 * Chat messages for one request. target: output language for translate, explanation
 * language for explain, meaning language for lookup.
 */
export function buildMessages(mode, text, { target, corrected, tone, style, context } = {}) {
  let messages;
  switch (mode) {
    case "rewrite":
      messages = [{ role: "system", content: rewriteSystem(tone, style) }];
      break;
    case "lookup": {
      const ctx = String(context ?? "").trim().slice(0, LIMITS.context);
      text = `Word: ${text}` + (ctx ? `\nContext: ${ctx}` : "");
      messages = [{ role: "system", content: lookupSystem(target) }];
      break;
    }
    case "explain":
      text = `Original:\n${text}\n\nCorrected:\n${corrected}`;
      messages = [{ role: "system", content: explainSystem(target) }];
      break;
    case "translate":
      messages = [{ role: "system", content: translateSystem(target) }];
      break;
    case "correct":
      messages = [{ role: "system", content: CORRECT_SYSTEM }];
      for (const [wrong, right] of CORRECT_EXAMPLES) {
        messages.push({ role: "user", content: wrong }, { role: "assistant", content: right });
      }
      break;
    default:
      throw new Error(`unknown mode: ${mode}`);
  }
  messages.push({ role: "user", content: text });
  return messages;
}

// ---- dictionary JSON ----------------------------------------------------------------------

const MAX_SENSES = 3;
const SENSE_FIELDS = ["pos", "meaning", "definition", "example", "example_translation"];
const str = (v) => (typeof v === "string" ? v.trim() : "");

/** The dictionary entry in the model's output, normalised. Throws when there is none. */
export function parseLookup(raw) {
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in model output");
  let data;
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch (e) {
    throw new Error(`invalid JSON: ${e.message}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("JSON is not an object");
  const senses = [];
  for (const s of Array.isArray(data.senses) ? data.senses : []) {
    if (!s || typeof s !== "object") continue;
    const sense = Object.fromEntries(SENSE_FIELDS.map((f) => [f, str(s[f])]));
    if (sense.meaning) senses.push(sense);
  }
  if (!senses.length) throw new Error("no senses in lookup");
  return { word: str(data.word), ipa: str(data.ipa), in_context: str(data.in_context), senses: senses.slice(0, MAX_SENSES) };
}
