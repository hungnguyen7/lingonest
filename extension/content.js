// Injected on demand (context menu / shortcut). Guarded so re-injection is a no-op.
(() => {
  if (globalThis.__lingonestLoaded) return;
  globalThis.__lingonestLoaded = true;

  const TITLES = { translate: "Translate", correct: "Fix grammar" };
  const LANG = { en: "English", vi: "Vietnamese" };
  let current = null; // { host, port }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "lingonest:run") start(msg.mode);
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

  // ---------- panel ----------

  const flipLang = (lang) => (lang === "en" ? "vi" : "en");

  // Streams one request through the background worker.
  function request(msg, { onMeta, onDelta, onDone, onError }) {
    const port = chrome.runtime.connect({ name: "lingonest" });
    current.ports.add(port);
    // Our own disconnect() does not fire onDisconnect here, so untrack explicitly.
    const end = () => { port.disconnect(); current?.ports.delete(port); };
    port.onMessage.addListener((ev) => {
      if (ev.type === "meta") onMeta?.(ev);
      else if (ev.type === "delta") onDelta?.(ev.text);
      else if (ev.type === "done") { onDone?.(); end(); }
      else if (ev.type === "error") { onError?.(ev); end(); }
    });
    port.onDisconnect.addListener(() => current?.ports.delete(port));
    port.postMessage(msg);
    return port;
  }

  function start(mode) {
    close();
    const selection = captureSelection();
    const ui = buildPanel(mode, selection?.rect);
    if (!selection || !selection.text.trim()) {
      ui.showError("Select some text first.");
      return;
    }
    run(ui, selection, { mode, text: selection.text });
  }

  // Runs translate/correct and fills the panel. Called again for retry and flip.
  function run(ui, selection, req) {
    for (const p of current.ports) p.disconnect();
    current.ports.clear();
    ui.reset();
    let result = "", target = req.target;
    request(req, {
      onMeta(ev) {
        target = ev.target;
        ui.setTitle(`${TITLES.translate} → ${LANG[target] || target}`);
      },
      onDelta(text) { result += text; ui.setText(result); },
      onError(ev) { ui.showError(ev.message, ev.needsSetup); },
      onDone() {
        result = result.trim();
        const changed = result !== selection.text.trim();
        if (req.mode === "correct") ui.showDiff(selection.text.trim(), result);
        else ui.setText(result);

        if (req.mode === "translate" && target) {
          ui.setFlip(`⇄ ${LANG[flipLang(target)]}`, () =>
            run(ui, selection, { mode: "translate", text: req.text, target: flipLang(target) }));
        }
        if (req.mode === "correct" && changed) {
          const explain = ui.button("Explain", () => {
            explain.disabled = true;
            const out = ui.explainArea();
            let text = "";
            request({ mode: "explain", text: selection.text.trim(), corrected: result }, {
              onDelta(t) { text += t; out.textContent = text; },
              onDone() { if (!text.trim()) out.textContent = "No explanation returned."; },
              onError(ev) { out.textContent = ev.message; out.className = "explain error"; },
            });
          });
        }
        ui.button("Retry", () => run(ui, selection, { ...req, target, retry: true }));
        const copy = ui.button("Copy", async () => {
          try {
            await navigator.clipboard.writeText(result);
            copy.textContent = "Copied";
          } catch {
            copy.textContent = "Copy failed";
          }
        });
        if (selection.replace) {
          ui.button("Replace", () => { close(); selection.replace(result); }, true);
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

  function buildPanel(mode, rect) {
    const host = document.createElement("lingonest-panel");
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `
      <style>${STYLES}</style>
      <div class="panel" role="dialog" aria-label="LingoNest">
        <header>
          <span class="title"></span>
          <span class="tools">
            <button class="flip" hidden></button>
            <button class="x" title="Close (Esc)" aria-label="Close">×</button>
          </span>
        </header>
        <div class="scroll"><div class="body"></div></div>
        <footer hidden></footer>
      </div>`;
    document.documentElement.appendChild(host);
    current = { host, ports: new Set() };
    document.addEventListener("keydown", onKey, true);

    const panel = root.querySelector(".panel");
    const scroll = root.querySelector(".scroll");
    const body = root.querySelector(".body");
    const footer = root.querySelector("footer");
    const title = root.querySelector(".title");
    const flip = root.querySelector(".flip");
    root.querySelector(".x").addEventListener("click", close);
    // Keep the page selection intact when clicking inside the panel.
    panel.addEventListener("mousedown", (e) => e.preventDefault());
    place(panel, rect);

    const ui = {
      reset() {
        title.textContent = TITLES[mode];
        body.className = "body";
        body.innerHTML = '<span class="muted">Working…</span>';
        footer.innerHTML = "";
        footer.hidden = true;
        flip.hidden = true;
        scroll.querySelector(".explain")?.remove();
      },
      setTitle(t) { title.textContent = t; },
      setText(t) { body.textContent = t; },
      showDiff(original, corrected) { renderDiff(body, original, corrected); },
      setFlip(label, onClick) {
        flip.textContent = label;
        flip.title = "Translate in the other direction";
        flip.onclick = onClick;
        flip.hidden = false;
      },
      button(label, onClick, primary = false) {
        const b = document.createElement("button");
        b.textContent = label;
        if (primary) b.className = "primary";
        b.addEventListener("click", onClick);
        footer.appendChild(b);
        footer.hidden = false;
        return b;
      },
      explainArea() {
        const out = document.createElement("div");
        out.className = "explain";
        out.textContent = "Explaining…";
        scroll.appendChild(out);
        return out;
      },
      showError(message, needsSetup = false) {
        body.innerHTML = "";
        const p = document.createElement("div");
        p.className = "error";
        p.textContent = message;
        body.appendChild(p);
        if (needsSetup) {
          ui.button("Open settings", () => {
            chrome.runtime.sendMessage({ type: "lingonest:options" });
            close();
          }, true);
        }
      },
    };
    ui.reset();
    return ui;
  }

  function renderDiff(body, original, corrected) {
    body.innerHTML = "";
    if (original === corrected) {
      const ok = document.createElement("div");
      ok.className = "muted";
      ok.textContent = "No issues found ✓";
      body.appendChild(ok);
    }
    for (const seg of globalThis.LingoDiff.diffWords(original, corrected)) {
      const el = document.createElement(seg.op === "eq" ? "span" : seg.op);
      el.textContent = seg.text;
      body.appendChild(el);
    }
  }

  function place(panel, rect) {
    const W = 420, M = 8;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let left = rect ? rect.left : vw - W - M;
    let top = rect ? rect.bottom + M : M;
    left = Math.max(M, Math.min(left, vw - W - M));
    if (rect && top + 200 > vh) top = Math.max(M, rect.top - 200 - M);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  const STYLES = `
    :host { all: initial; }
    .panel {
      position: fixed; z-index: 2147483647; width: 420px; max-width: calc(100vw - 16px);
      font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
      color: #1f2328; background: #fff; border: 1px solid #d0d7de; border-radius: 10px;
      box-shadow: 0 8px 24px rgba(0,0,0,.18); overflow: hidden;
    }
    header { display: flex; align-items: center; justify-content: space-between;
      padding: 8px 12px; border-bottom: 1px solid #eaeef2; font-weight: 600; font-size: 13px; }
    .x { border: 0; background: none; font-size: 18px; line-height: 1; cursor: pointer;
      color: inherit; opacity: .6; padding: 0 4px; }
    .x:hover { opacity: 1; }
    .scroll { max-height: 320px; overflow: auto; }
    .body, .explain { padding: 12px; white-space: pre-wrap; word-wrap: break-word; }
    .explain { border-top: 1px dashed #d0d7de; font-size: 13px; }
    .tools { display: flex; align-items: center; gap: 6px; }
    .flip { font: inherit; font-size: 12px; font-weight: 500; padding: 2px 8px; border-radius: 6px;
      border: 1px solid #d0d7de; background: none; color: inherit; cursor: pointer; }
    .flip[hidden] { display: none; }
    footer button:disabled { opacity: .5; cursor: default; }
    .muted { color: #656d76; }
    .error { color: #cf222e; }
    del { background: #ffebe9; color: #82071e; text-decoration: line-through; }
    ins { background: #dafbe1; color: #116329; text-decoration: none; }
    footer { display: flex; justify-content: flex-end; gap: 8px; padding: 8px 12px;
      border-top: 1px solid #eaeef2; }
    footer[hidden] { display: none; }
    footer button { font: inherit; font-size: 13px; padding: 4px 12px; border-radius: 6px;
      border: 1px solid #d0d7de; background: #f6f8fa; color: inherit; cursor: pointer; }
    footer button.primary { background: #1f6feb; border-color: #1f6feb; color: #fff; }
    @media (prefers-color-scheme: dark) {
      .panel { color: #e6edf3; background: #161b22; border-color: #30363d; }
      header, footer { border-color: #21262d; }
      .explain, .flip { border-color: #30363d; }
      .muted { color: #8b949e; }
      .error { color: #ff7b72; }
      del { background: rgba(248,81,73,.2); color: #ffa198; }
      ins { background: rgba(46,160,67,.2); color: #7ee787; }
      footer button { background: #21262d; border-color: #30363d; }
    }
  `;
})();
