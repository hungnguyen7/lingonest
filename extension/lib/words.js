// Word detection for dictionary lookups. Classic script (content script + popup).
(() => {
  const EDGE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
  const MAX_WORDS = 3, MAX_CHARS = 40, MAX_SENTENCE = 300;

  // Returns the cleaned word/short phrase if `text` should get a dictionary card.
  function lookupWord(text) {
    const word = text.trim().replace(EDGE, "");
    if (!word || word.length > MAX_CHARS) return null;
    if (/[.!?;:,]/.test(word)) return null;
    if (word.split(/\s+/).length > MAX_WORDS) return null;
    if (!/\p{L}/u.test(word)) return null;
    return word;
  }

  // The sentence of `text` containing [start, end), capped around the selection.
  function extractSentence(text, start, end) {
    let s = start;
    while (s > 0 && !/[.!?\n]/.test(text[s - 1])) s--;
    let e = end;
    while (e < text.length && !/[.!?\n]/.test(text[e])) e++;
    if (e < text.length && text[e] !== "\n") e++; // keep the closing punctuation
    if (e - s > MAX_SENTENCE) {
      const half = Math.floor((MAX_SENTENCE - (end - start)) / 2);
      s = Math.max(s, start - half);
      e = Math.min(e, s + MAX_SENTENCE);
    }
    return text.slice(s, e).replace(/\s+/g, " ").trim();
  }

  // Panel title for a translation: "English → Vietnamese". Null when the request named no
  // target language (rewrite only reports its tone).
  const LANG = { en: "English", vi: "Vietnamese" };
  function directionTitle(target) {
    if (!LANG[target]) return null;
    return `${LANG[target === "en" ? "vi" : "en"]} → ${LANG[target]}`;
  }

  globalThis.LingoWords = { lookupWord, extractSentence, directionTitle };
})();
