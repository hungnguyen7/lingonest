// Dictionary card, shared by the popup and the in-page panel (classic script).
// Uses the CSS variables both of them define (--text, --accent-soft, ...).
(() => {
  const CSS = `
.lk { display: grid; gap: 12px; }
.lk-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.lk-word { font-size: 22px; font-weight: 700; letter-spacing: -.01em; color: var(--text); }
.lk-ipa { font-size: 14px; color: var(--text-2); font-family: ui-monospace, "SF Mono", Menlo, monospace; }
.lk-speak {
  align-self: center; display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0;
  color: var(--accent-text); background: var(--accent-soft); border: 0; border-radius: 50%; cursor: pointer;
}
.lk-speak:hover { filter: brightness(.95); }
.lk-ctx { padding: 10px 12px; background: var(--accent-soft); border: 1px solid var(--accent-border); border-radius: 10px; }
.lk-ctx-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--accent-text); margin-bottom: 2px; }
.lk-ctx-text { font-size: 15px; font-weight: 600; color: var(--text); }
.lk-senses { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.lk-sense { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; row-gap: 2px; }
.lk-pos {
  grid-row: span 3; align-self: start; margin-top: 3px; padding: 2px 6px;
  font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em;
  color: var(--text-2); background: var(--surface-2); border-radius: 5px;
}
.lk-meaning { font-size: 15px; font-weight: 600; color: var(--text); }
.lk-def { font-size: 13px; color: var(--text-2); }
.lk-ex { font-size: 13px; color: var(--text-2); font-style: italic; }
.lk-ex span { font-style: normal; color: var(--text-3); }
`;

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };

  function speak(word, lang) {
    const u = new SpeechSynthesisUtterance(word);
    u.lang = lang === "en" ? "vi-VN" : "en-US"; // `lang` is the meaning language
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  // data: { word, ipa, in_context, senses: [{pos, meaning, definition, example, example_translation}], lang }
  function render(container, data, { svg, fallbackWord = "" } = {}) {
    container.innerHTML = "";
    const card = el("div", "lk");
    const word = data.word || fallbackWord;

    const head = el("div", "lk-head");
    head.append(el("span", "lk-word", word));
    if (data.ipa) head.append(el("span", "lk-ipa", data.ipa));
    if ("speechSynthesis" in globalThis && svg) {
      const b = el("button", "lk-speak");
      b.type = "button";
      b.title = "Listen";
      b.setAttribute("aria-label", `Pronounce ${word}`);
      b.innerHTML = svg("volume", 15);
      b.addEventListener("click", () => speak(word, data.lang));
      head.append(b);
    }
    card.append(head);

    if (data.in_context) {
      const ctx = el("div", "lk-ctx");
      ctx.append(el("div", "lk-ctx-label", "In this context"), el("div", "lk-ctx-text", data.in_context));
      card.append(ctx);
    }

    const list = el("ul", "lk-senses");
    for (const s of data.senses || []) {
      const li = el("li", "lk-sense");
      li.append(el("span", "lk-pos", s.pos || "—"), el("div", "lk-meaning", s.meaning));
      if (s.definition) li.append(el("div", "lk-def", s.definition));
      if (s.example) {
        const ex = el("div", "lk-ex", `“${s.example}”`);
        if (s.example_translation) ex.append(el("span", "", ` — ${s.example_translation}`));
        li.append(ex);
      }
      list.append(li);
    }
    card.append(list);
    container.append(card);
  }

  // One-line summary for history and copy.
  function summary(data) {
    const first = data.senses?.[0];
    return data.in_context || (first ? first.meaning : "");
  }

  globalThis.LingoLookup = { CSS, render, summary };
})();
