// Preset rewrite tones (must match TONE_PROMPTS in lib/prompts.js). Classic script: shared by
// the background worker, the popup and the in-page panel via globalThis.
(() => {
  const TONES = [
    { id: "formal", label: "Formal", hint: "Professional, for work email" },
    { id: "casual", label: "Casual", hint: "Relaxed, like talking to a colleague" },
    { id: "friendly", label: "Friendly", hint: "Warm and positive" },
    { id: "polite", label: "Polite", hint: "Diplomatic and courteous" },
    { id: "concise", label: "Concise", hint: "Shorter, only the key points" },
    { id: "confident", label: "Confident", hint: "Assertive, no hedging" },
    { id: "simple", label: "Simple", hint: "Short sentences, common words" },
    { id: "academic", label: "Academic", hint: "Precise and objective" },
  ];
  const toneLabel = (id) => TONES.find((t) => t.id === id)?.label || id;
  globalThis.LingoTones = { TONES, toneLabel };
})();
