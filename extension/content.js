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
    if (msg?.type !== "lingonest:run") return;
    if (msg.inplace) startInplace(msg.mode);
    else start(msg.mode, msg.tone);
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

  // Some editors apply an insert on their next render, and some ignore it: report
  // whether the content really changed, after giving the editor a moment.
  function changedSince(read, before) {
    return new Promise((resolve) => setTimeout(() => resolve(read() !== before), 60));
  }

  // Fallback for editors that ignore insertText (they keep their own model, e.g. Teams
  // and Outlook web): almost every editor handles paste itself.
  function pasteText(target, text) {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }

  // The outermost contenteditable element around `el` (the editor itself).
  function editingHost(el) {
    let host = el;
    while (host?.parentElement?.isContentEditable) host = host.parentElement;
    return host;
  }

  // Puts back the selection saved by the bubble when the page dropped it meanwhile.
  function restoreSnapshot() {
    const snap = globalThis.__lingonestSnapshot;
    globalThis.__lingonestSnapshot = null;
    if (!snap || Date.now() - snap.at > 5000) return;
    if (snap.field) {
      if (!snap.field.isConnected || snap.start === snap.end) return;
      if (document.activeElement === snap.field && snap.field.selectionStart !== snap.field.selectionEnd) return;
      snap.field.focus({ preventScroll: true });
      snap.field.setSelectionRange(snap.start, snap.end);
      return;
    }
    const sel = getSelection();
    if (!sel || !sel.isCollapsed && sel.rangeCount) return; // still selected
    if (!snap.range.startContainer.isConnected || !snap.range.endContainer.isConnected) return;
    const node = snap.range.commonAncestorContainer;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (el?.isContentEditable) editingHost(el).focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(snap.range);
  }

  function captureSelection() {
    restoreSnapshot();
    const field = textField(document.activeElement);
    if (field && field.selectionStart !== field.selectionEnd) {
      const start = field.selectionStart, end = field.selectionEnd;
      return {
        text: field.value.slice(start, end),
        context: globalThis.LingoWords.extractSentence(field.value, start, end),
        rect: field.getBoundingClientRect(),
        // What the same span holds now (to detect edits made while waiting).
        current: () => (field.isConnected ? field.value.slice(start, end) : null),
        replace(t) {
          const before = field.value;
          field.focus();
          field.setSelectionRange(start, end);
          if (!insertText(t)) {
            field.setRangeText(t, start, end, "end");
            field.dispatchEvent(new Event("input", { bubbles: true }));
          }
          return changedSince(() => field.value, before);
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
      current: () => (range.startContainer.isConnected ? range.toString() : null),
      replace: el?.isContentEditable
        ? async (t) => {
            const host = editingHost(el);
            const before = host.textContent;
            const read = () => host.textContent;
            const select = () => {
              // execCommand only edits the focused editor; focus may have moved while waiting.
              host.focus({ preventScroll: true });
              const s = getSelection();
              s.removeAllRanges();
              s.addRange(range);
            };
            select();
            insertText(t);
            if (await changedSince(read, before)) return true;
            select();
            pasteText(range.startContainer.parentElement || host, t);
            return changedSince(read, before);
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

  // ---------- in-place translate / fix ----------

  let toast = null;

  function startInplace(mode) {
    close();
    closeToast();
    const selection = captureSelection();
    // Not an editable selection: nothing to replace, so show the panel instead.
    if (!selection?.text.trim() || !selection.replace) return start(mode);

    const original = selection.text;
    showToast(selection.rect, "busy", mode === "correct" ? "Checking grammar…" : "Translating…");
    let result = "";
    const port = chrome.runtime.connect({ name: "lingonest" });
    port.onMessage.addListener(async (ev) => {
      if (ev.type === "delta") result += ev.text;
      else if (ev.type === "error") {
        port.disconnect();
        showToast(selection.rect, "error", ev.message);
      } else if (ev.type === "done") {
        port.disconnect();
        const o = globalThis.LingoInplace.inplaceOutcome({
          mode, original, current: selection.current(), result,
        });
        if (o.action === "replace") {
          if (await selection.replace(o.text)) {
            showToast(selection.rect, "ok", `${o.message} · Ctrl+Z to undo`);
          } else {
            showToast(selection.rect, "warn", "This editor did not accept the text", { copy: o.text });
          }
        } else if (o.action === "none") {
          showToast(selection.rect, "ok", o.message);
        } else if (o.action === "conflict") {
          showToast(selection.rect, "warn", o.message, { copy: o.text });
        } else {
          showToast(selection.rect, "error", o.message);
        }
      }
    });
    port.postMessage({ mode, text: original });
  }

  function closeToast() {
    toast?.remove();
    toast = null;
  }

  // kind: busy | ok | warn | error. Busy stays until replaced; others fade out.
  function showToast(rect, kind, message, { copy } = {}) {
    closeToast();
    const host = document.createElement("lingonest-toast");
    const root = host.attachShadow({ mode: "closed" });
    const icon = { busy: '<span class="spin"></span>', ok: svg("check", 14), warn: svg("alert", 14),
      error: svg("alert", 14) }[kind];
    root.innerHTML = `<style>${TOAST_CSS}</style>
      <div class="t ${kind}" role="status">${icon}<span class="m"></span></div>`;
    const box = root.querySelector(".t");
    root.querySelector(".m").textContent = message;
    if (copy) {
      const b = document.createElement("button");
      b.textContent = "Copy result";
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", async () => {
        await navigator.clipboard.writeText(copy);
        b.textContent = "Copied";
      });
      box.appendChild(b);
    }
    if (kind !== "busy") {
      const x = document.createElement("button");
      x.className = "x";
      x.setAttribute("aria-label", "Dismiss");
      x.innerHTML = svg("close", 12);
      x.addEventListener("click", closeToast);
      box.appendChild(x);
    }
    document.documentElement.appendChild(host);
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const w = box.offsetWidth, h = box.offsetHeight;
    const left = Math.max(8, Math.min((rect?.left ?? vw - w) , vw - w - 8));
    const below = (rect?.bottom ?? 8) + 6;
    box.style.left = `${left}px`;
    box.style.top = `${below + h > vh - 8 ? Math.max(8, (rect?.top ?? 8) - h - 6) : below}px`;
    toast = host;
    if (kind !== "busy") {
      const ms = kind === "ok" ? 2500 : 8000;
      setTimeout(() => { if (toast === host) closeToast(); }, ms);
    }
  }

  const TOAST_CSS = `
:host { all: initial; }
.t {
  --bg: #18181b; --fg: #fafafa; --muted: #a1a1aa;
  position: fixed; z-index: 2147483647; display: flex; align-items: center; gap: 8px;
  max-width: 420px; padding: 7px 8px 7px 12px; border-radius: 9px;
  font: 500 13px/1.35 "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--fg); background: var(--bg); box-shadow: 0 8px 24px -8px rgba(0,0,0,.4);
  animation: in .14s cubic-bezier(.2,.8,.2,1);
}
@keyframes in { from { opacity: 0; transform: translateY(4px); } }
.t.ok svg { color: #4ade80; } .t.warn svg { color: #fbbf24; } .t.error svg { color: #f87171; }
.t.busy { padding-right: 12px; }
svg { flex-shrink: 0; display: block; }
.m { min-width: 0; }
button {
  font: inherit; font-size: 12px; cursor: pointer; border: 0; border-radius: 6px;
  color: var(--fg); background: rgba(255,255,255,.12); padding: 4px 8px; white-space: nowrap;
}
button:hover { background: rgba(255,255,255,.2); }
button.x { display: grid; place-items: center; padding: 3px; background: none; color: var(--muted); }
button.x:hover { color: var(--fg); }
.spin {
  width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0;
  border: 2px solid rgba(255,255,255,.25); border-top-color: #2dd4bf; animation: spin .7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .t { animation: none; } .spin { animation-duration: 2s; } }
`;

  // ---------- panel ----------

  const { svg } = globalThis.LingoIcons;
  const { diffWords, countChanges } = globalThis.LingoDiff;
  const flipLang = (lang) => (lang === "en" ? "vi" : "en");
  const { TONES } = globalThis.LingoTones;
  const Styles = globalThis.LingoStyles;
  const NEW_STYLE = "__new__";
  let styles = [];
  const loadStyles = () => chrome.storage.sync.get(null)
    .then((items) => { styles = Styles.fromStorage(items); current?.session.ui?.refillTones(); })
    .catch(() => {});
  // Requests wait for this, so the first panel after injection still sees the styles.
  const stylesReady = loadStyles();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && Object.keys(changes).some((k) => k.startsWith(Styles.PREFIX))) loadStyles();
  });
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
    current.session.runId = (current.session.runId || 0) + 1;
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
    const runId = current.session.runId = (current.session.runId || 0) + 1;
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
    if (req.mode === "rewrite") {
      // Resolve the picker value once styles are loaded; the panel may close meanwhile.
      stylesReady.then(() => {
        if (current?.session.runId === runId) send({ ...req, ...Styles.toRequest(req.tone, styles) });
      });
    } else {
      send(req);
    }
    function send(msg) { request(msg, {
      onMeta(ev) {
        if (ev.target) target = ev.target;
        const title = globalThis.LingoWords.directionTitle(ev.target);
        if (title) ui.setTitle(title);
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
          ui.button("Replace", "replace", async () => {
            close();
            if (!(await selection.replace(result))) {
              showToast(selection.rect, "warn", "This editor did not accept the text", { copy: result });
            }
          }, "primary");
        }
      },
    }); }
  }

  function close() {
    if (!current) return;
    for (const p of current.ports) p.disconnect();
    current.host.remove();
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("pointerdown", onOutside, true);
    current = null;
  }

  function onKey(e) {
    if (e.key === "Escape") close();
  }

  // A click anywhere outside the panel closes it, like a popover. The panel lives
  // in a closed shadow root, so from here the path only shows its host element.
  function onOutside(e) {
    if (current && !e.composedPath().includes(current.host)) close();
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && toast) closeToast(); }, true);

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
    document.addEventListener("pointerdown", onOutside, true);

    const $ = (sel) => root.querySelector(sel);
    const panel = $(".panel"), scroll = $(".scroll"), body = $(".body"), footer = $("footer");
    const title = $(".title"), badge = $(".badge"), chip = $(".chip"), toneSelect = $(".tone");
    const option = (value, label, title) => Object.assign(document.createElement("option"),
      { value, textContent: label, title: title || "" });
    // Presets, then "My styles", then "+ New style…"; keeps the selection if it still exists.
    const fillTones = () => {
      const keep = session.tone; // the real choice; the select may show a fallback
      toneSelect.innerHTML = "";
      for (const t of TONES) toneSelect.appendChild(option(t.id, t.label, t.hint));
      if (styles.length) {
        const group = Object.assign(document.createElement("optgroup"), { label: "My styles" });
        for (const st of styles) group.appendChild(option(Styles.PREFIX + st.id, st.name, st.instruction));
        toneSelect.appendChild(group);
      }
      toneSelect.appendChild(option(NEW_STYLE, "+ New style…"));
      toneSelect.value = keep;
      if (toneSelect.value !== keep) toneSelect.value = "formal";
    };
    fillTones();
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
        const show = (value) => {
          toneSelect.value = value;
          if (toneSelect.value !== value) toneSelect.value = "formal"; // style not loaded yet, or deleted
        };
        show(tone);
        toneSelect.onchange = () => {
          if (toneSelect.value === NEW_STYLE) {
            show(session.tone);
            chrome.runtime.sendMessage({ type: "lingonest:options", hash: "styles" });
            return;
          }
          onChange(toneSelect.value);
        };
        toneSelect.hidden = false;
      },
      refillTones: fillTones,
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
