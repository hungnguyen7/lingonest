// Injected on demand (context menu / shortcut). Guarded so re-injection is a no-op.
(() => {
  if (globalThis.__lingonestLoaded) return;
  globalThis.__lingonestLoaded = true;

  // Sub-bar label per mode; tabs group "lookup" under Translate.
  const TITLES = { translate: "Translation", correct: "Grammar check", rewrite: "Tone", lookup: "Dictionary" };
  const tabOf = (mode) => (mode === "lookup" ? "translate" : mode);
  const LANG = { en: "English", vi: "Vietnamese" };
  let current = null; // { host, port }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "lingonest:run") start(msg.mode, msg.tone);
  });

  // ---------- selection capture & replacement ----------

  function textField(el) {
    if (!el) return null;
    if (el.tagName === "TEXTAREA") return el;
    if (el.tagName === "INPUT" && /^(text|search|email|url|)$/i.test(el.type)) return el;
    return null;
  }

  function insertText(text) {
    // execCommand keeps undo history and works with React/Gmail/Slack editors.
    return document.execCommand("insertText", false, text);
  }

  function captureSelection() {
    const field = textField(document.activeElement);
    if (field && field.selectionStart !== field.selectionEnd) {
      const start = field.selectionStart, end = field.selectionEnd;
      return {
        text: field.value.slice(start, end),
        context: globalThis.LingoWords.extractSentence(field.value, start, end),
        rect: field.getBoundingClientRect(),
        replace(t) {
          field.focus();
          field.setSelectionRange(start, end);
          if (!insertText(t)) {
            field.setRangeText(t, start, end, "end");
            field.dispatchEvent(new Event("input", { bubbles: true }));
          }
        },
      };
    }

    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0).cloneRange();
    const node = range.commonAncestorContainer;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return {
      text: sel.toString(),
      context: sentenceAround(range, el),
      rect: range.getBoundingClientRect(),
      replace: el?.isContentEditable
        ? (t) => {
            const s = getSelection();
            s.removeAllRanges();
            s.addRange(range);
            insertText(t);
          }
        : null,
    };
  }

  // The sentence containing a DOM selection, for context-aware lookups.
  function sentenceAround(range, el) {
    const block = el?.closest("p, li, td, th, dd, blockquote, h1, h2, h3, h4, h5, h6, pre, div") || el;
    if (!block) return "";
    try {
      const before = document.createRange();
      before.selectNodeContents(block);
      before.setEnd(range.startContainer, range.startOffset);
      const start = before.toString().length;
      const end = start + range.toString().length;
      return globalThis.LingoWords.extractSentence(block.textContent, start, end);
    } catch {
      return "";
    }
  }

  // ---------- panel ----------

  const { svg } = globalThis.LingoIcons;
  const { diffWords, countChanges } = globalThis.LingoDiff;
  const flipLang = (lang) => (lang === "en" ? "vi" : "en");
  const { TONES, toneLabel } = globalThis.LingoTones;
  const { lookupWord } = globalThis.LingoWords;
  const SKELETON = '<div class="skeleton"><i></i><i></i><i></i></div>';

  // Streams one request through the background worker.
  function request(msg, { onMeta, onDelta, onDone, onError, onLookup }) {
    const port = chrome.runtime.connect({ name: "lingonest" });
    current.ports.add(port);
    // Our own disconnect() does not fire onDisconnect here, so untrack explicitly.
    const end = () => { port.disconnect(); current?.ports.delete(port); };
    port.onMessage.addListener((ev) => {
      if (ev.type === "meta") onMeta?.(ev);
      else if (ev.type === "lookup") onLookup?.(ev.data);
      else if (ev.type === "delta") onDelta?.(ev.text);
      else if (ev.type === "done") { onDone?.(); end(); }
      else if (ev.type === "error") { onError?.(ev); end(); }
    });
    port.onDisconnect.addListener(() => current?.ports.delete(port));
    port.postMessage(msg);
    return port;
  }

  function start(mode, tone) {
    close();
    const selection = captureSelection();
    // A single word gets a dictionary card; a sentence sent to "look up" is translated.
    const word = selection ? lookupWord(selection.text) : null;
    const session = { selection, word, tone: tone || "formal", ui: null };
    // Tabs in the panel switch mode on the same selection.
    session.go = (m) => {
      if (m === "translate" && word) return runLookup(session.ui, selection, word);
      if (m === "lookup" && !word) m = "translate";
      if (m === "lookup") return runLookup(session.ui, selection, word);
      run(session.ui, selection, { mode: m, text: selection.text,
        tone: m === "rewrite" ? session.tone : undefined });
    };
    session.ui = buildPanel(tabOf(mode), selection?.rect, session);
    if (!selection || !selection.text.trim()) {
      session.ui.showError("Select some text first.");
      return;
    }
    session.go(mode);
  }

  function runLookup(ui, selection, word) {
    for (const p of current.ports) p.disconnect();
    current.ports.clear();
    ui.reset("lookup");
    let data = null;
    request({ mode: "lookup", text: word, context: selection.context }, {
      onLookup(d) { data = d; ui.showLookup(d, word); },
      onError(ev) { ui.showError(ev.message, ev.needsSetup); },
      onDone() {
        if (!data) return;
        ui.spacer();
        ui.button("Translate instead", "translate", () =>
          run(ui, selection, { mode: "translate", text: selection.text }), "ghost");
        const copy = ui.iconButton("copy", "Copy meaning", async () => {
          await navigator.clipboard.writeText(globalThis.LingoLookup.summary(data));
          copy.innerHTML = svg("check");
          copy.classList.add("done");
        });
      },
    });
  }

  // Runs translate/correct and fills the panel. Called again for retry and flip.
  function run(ui, selection, req) {
    for (const p of current.ports) p.disconnect();
    current.ports.clear();
    ui.reset(req.mode);
    if (req.mode === "rewrite") {
      ui.setToneSelect(req.tone, (tone) => {
        current.session.tone = tone;
        run(ui, selection, { ...req, tone, retry: false });
      });
    }
    let result = "", target = req.target;
    request(req, {
      onMeta(ev) {
        target = ev.target;
        ui.setTitle(`${LANG[flipLang(target)]} → ${LANG[target] || target}`);
      },
      onDelta(text) { result += text; ui.stream(result); },
      onError(ev) { ui.showError(ev.message, ev.needsSetup); },
      onDone() {
        result = result.trim();
        const original = selection.text.trim();
        let changes = 0;
        if (req.mode === "correct") changes = ui.showDiff(original, result);
        else ui.setText(result);

        if (req.mode === "translate" && target) {
          ui.setChip(svg("swap", 13), LANG[flipLang(target)], () =>
            run(ui, selection, { mode: "translate", text: req.text, target: flipLang(target) }));
        }
        if (req.mode === "correct" && changes > 0) {
          const explain = ui.button("Explain", "bulb", () => {
            explain.disabled = true;
            const out = ui.explainArea();
            let text = "";
            request({ mode: "explain", text: original, corrected: result }, {
              onDelta(t) { text += t; out.className = "streaming"; out.textContent = text; },
              onDone() { out.className = ""; if (!text.trim()) out.textContent = "No explanation returned."; },
              onError(ev) { out.className = ""; out.textContent = ev.message; },
            });
          }, "ghost");
        }
        ui.spacer();
        ui.iconButton("retry", "Try again", () => run(ui, selection, { ...req, target, retry: true }));
        const copy = ui.iconButton("copy", "Copy", async () => {
          try {
            await navigator.clipboard.writeText(result);
            copy.innerHTML = svg("check");
            copy.classList.add("done");
          } catch {
            copy.title = "Copy failed";
          }
        });
        if (selection.replace) {
          ui.button("Replace", "replace", () => { close(); selection.replace(result); }, "primary");
        }
      },
    });
  }

  function close() {
    if (!current) return;
    for (const p of current.ports) p.disconnect();
    current.host.remove();
    document.removeEventListener("keydown", onKey, true);
    current = null;
  }

  function onKey(e) {
    if (e.key === "Escape") close();
  }

  function buildPanel(tab, rect, session) {
    const host = document.createElement("lingonest-panel");
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `
      <style>${globalThis.LingoPanelCSS}${globalThis.LingoLookup.CSS}</style>
      <div class="panel" role="dialog" aria-label="LingoNest">
        <header>
          <span class="logo">${svg("logo", 20)}</span>
          <nav class="tabs" role="tablist" aria-label="Mode">
            <button role="tab" data-tab="translate">${svg("translate", 14)}Translate</button>
            <button role="tab" data-tab="correct">${svg("spell", 14)}Grammar</button>
            <button role="tab" data-tab="rewrite">${svg("pen", 14)}Rewrite</button>
          </nav>
          <span class="spacer"></span>
          <button class="icon-btn x" title="Close (Esc)" aria-label="Close">${svg("close")}</button>
        </header>
        <div class="subbar">
          <span class="title"></span>
          <button class="chip" hidden></button>
          <select class="tone" aria-label="Tone" hidden></select>
          <span class="spacer"></span>
          <span class="badge" hidden></span>
        </div>
        <div class="scroll"><div class="body"></div></div>
        <footer hidden></footer>
      </div>`;
    document.documentElement.appendChild(host);
    current = { host, ports: new Set(), session };
    document.addEventListener("keydown", onKey, true);

    const $ = (sel) => root.querySelector(sel);
    const panel = $(".panel"), scroll = $(".scroll"), body = $(".body"), footer = $("footer");
    const title = $(".title"), badge = $(".badge"), chip = $(".chip"), toneSelect = $(".tone");
    for (const t of TONES) {
      const o = document.createElement("option");
      o.value = t.id;
      o.textContent = t.label;
      o.title = t.hint;
      toneSelect.appendChild(o);
    }
    $(".x").addEventListener("click", close);
    const tabs = [...root.querySelectorAll("[data-tab]")];
    for (const b of tabs) {
      b.addEventListener("click", () => {
        if (b.getAttribute("aria-selected") !== "true" && session.selection?.text.trim()) session.go(b.dataset.tab);
      });
    }
    // Keep the page selection intact when clicking inside the panel; a <select>
    // still needs its mousedown to open.
    panel.addEventListener("mousedown", (e) => {
      if (!e.target.closest("select")) e.preventDefault();
    });
    place(panel, rect);

    const add = (el) => { footer.appendChild(el); footer.hidden = false; return el; };

    const ui = {
      reset(m) {
        for (const b of tabs) b.setAttribute("aria-selected", String(b.dataset.tab === tabOf(m)));
        ui.setTitle(TITLES[m]);
        body.className = "body";
        body.innerHTML = SKELETON;
        footer.innerHTML = "";
        footer.hidden = true;
        chip.hidden = true;
        badge.hidden = true;
        toneSelect.hidden = true;
        scroll.querySelector(".explain")?.remove();
      },
      setTitle(main, sub = "") {
        title.innerHTML = "<span></span> <span class=\"sub\"></span>";
        title.firstChild.textContent = main;
        title.lastChild.textContent = sub;
      },
      stream(t) { body.className = "body streaming"; body.textContent = t; },
      setText(t) { body.className = "body"; body.textContent = t; },
      showDiff(original, corrected) {
        const segments = diffWords(original, corrected);
        const n = countChanges(segments);
        body.className = "body";
        body.innerHTML = n === 0 ? `<div class="note">${svg("check", 14)}Looks good, no issues found.</div>` : "";
        for (const seg of segments) {
          const el = document.createElement(seg.op === "eq" ? "span" : seg.op);
          el.textContent = seg.text;
          body.appendChild(el);
        }
        badge.textContent = n === 0 ? "No issues" : `${n} change${n === 1 ? "" : "s"}`;
        badge.className = n === 0 ? "badge ok" : "badge";
        badge.hidden = false;
        return n;
      },
      setToneSelect(tone, onChange) {
        toneSelect.value = tone;
        toneSelect.onchange = () => onChange(toneSelect.value);
        toneSelect.hidden = false;
      },
      showLookup(data, word) {
        body.className = "body";
        globalThis.LingoLookup.render(body, data, { svg, fallbackWord: word });
      },
      setChip(iconHtml, label, onClick) {
        chip.innerHTML = iconHtml;
        chip.append(label);
        chip.title = "Translate in the other direction";
        chip.onclick = onClick;
        chip.hidden = false;
      },
      button(label, icon, onClick, variant = "") {
        const b = document.createElement("button");
        b.className = `btn ${variant}`.trim();
        b.innerHTML = svg(icon, 15);
        b.append(label);
        b.addEventListener("click", onClick);
        return add(b);
      },
      iconButton(icon, label, onClick) {
        const b = document.createElement("button");
        b.className = "icon-btn";
        b.title = label;
        b.setAttribute("aria-label", label);
        b.innerHTML = svg(icon);
        b.addEventListener("click", onClick);
        return add(b);
      },
      spacer() { add(Object.assign(document.createElement("span"), { className: "spacer" })); },
      explainArea() {
        const box = document.createElement("div");
        box.className = "explain";
        box.innerHTML = `<div class="explain-head">${svg("bulb", 14)}Why these changes</div><div>${SKELETON}</div>`;
        scroll.appendChild(box);
        box.scrollIntoView({ block: "nearest", behavior: "smooth" });
        return box.lastElementChild;
      },
      showError(message, needsSetup = false) {
        body.className = "body";
        body.innerHTML = `<div class="error-box">${svg("alert")}<div></div></div>`;
        body.querySelector(".error-box div").textContent = message;
        if (needsSetup) {
          ui.spacer();
          ui.button("Open settings", "settings", () => {
            chrome.runtime.sendMessage({ type: "lingonest:options" });
            close();
          }, "primary");
        }
      },
    };
    ui.reset(tab);
    return ui;
  }

  function place(panel, rect) {
    const W = 440, M = 8, H = 240;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let left = rect ? rect.left : vw - W - M;
    let top = rect ? rect.bottom + M : M;
    left = Math.max(M, Math.min(left, vw - W - M));
    if (rect && top + H > vh) top = Math.max(M, rect.top - H - M);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }
})();
