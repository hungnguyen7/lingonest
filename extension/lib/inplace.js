// Decides what to do with an in-place translate/fix result (classic script).
(() => {
  // original: text selected when the request started; current: what is selected
  // now (null if the selection is gone); result: model output.
  function inplaceOutcome({ mode, original, current, result }) {
    const out = (result || "").trim();
    if (!out) return { action: "error", message: "The model returned nothing" };
    if (current !== original) return { action: "conflict", text: out, message: "Text changed, not replaced" };

    // Keep the selection's leading/trailing whitespace (double-click selects a trailing space).
    const lead = original.match(/^\s*/)[0], trail = original.match(/\s*$/)[0];
    const text = lead + out + trail;
    if (mode === "correct") {
      const n = globalThis.LingoDiff.countChanges(globalThis.LingoDiff.diffWords(original.trim(), out));
      if (n === 0) return { action: "none", message: "No issues found" };
      return { action: "replace", text, message: `Fixed ${n} issue${n === 1 ? "" : "s"}` };
    }
    return { action: "replace", text, message: "Translated" };
  }

  globalThis.LingoInplace = { inplaceOutcome };
})();
