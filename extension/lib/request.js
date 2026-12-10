// Maps a UI request to the server endpoint and JSON body.
export function buildRequest({ mode, text, target, retry, corrected, lang, tone, style, context }) {
  switch (mode) {
    case "rewrite":
      return { path: "/v1/rewrite", body: style ? { text, style, retry: !!retry }
        : { text, tone: tone || "formal", retry: !!retry } };
    case "lookup":
      return { path: "/v1/lookup", body: { word: text, context: context || "", target: target || "auto" } };
    case "translate":
      return { path: "/v1/translate", body: { text, target: target || "auto", retry: !!retry } };
    case "correct":
      return { path: "/v1/correct", body: { text, retry: !!retry } };
    case "explain":
      return { path: "/v1/explain", body: { text, corrected, lang: lang || "vi" } };
    default:
      throw new Error(`unknown mode: ${mode}`);
  }
}

export const flipLang = (lang) => (lang === "en" ? "vi" : "en");
