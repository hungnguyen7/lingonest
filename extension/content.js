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

  function start(mode) {
    close();
    const selection = captureSelection();
    const ui = buildPanel(mode, selection?.rect);
    if (!selection || !selection.text.trim()) {
      ui.showError("Select some text first.");
      return;
    }

    const port = chrome.runtime.connect({ name: "lingonest" });
    current.port = port;
    let result = "";

    port.onMessage.addListener((ev) => {
      if (ev.type === "meta" && ev.target) {
        ui.setTitle(`${TITLES.translate} → ${LANG[ev.target] || ev.target}`);
      } else if (ev.type === "delta") {
        result += ev.text;
        ui.setText(result);
      } else if (ev.type === "done") {
        result = result.trim();
        ui.finish(mode, selection, result);
        port.disconnect();
      } else if (ev.type === "error") {
        ui.showError(ev.message, ev.needsSetup);
        port.disconnect();
      }
    });
    port.onDisconnect.addListener(() => {
      if (current?.port === port) current.port = null;
    });
    port.postMessage({ mode, text: selection.text });
  }

  function close() {
    if (!current) return;
    current.port?.disconnect();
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
          <button class="x" title="Close (Esc)" aria-label="Close">×</button>
        </header>
        <div class="body"><span class="muted">Working…</span></div>
        <footer hidden></footer>
      </div>`;
    document.documentElement.appendChild(host);
    current = { host, port: null };
    document.addEventListener("keydown", onKey, true);

    const panel = root.querySelector(".panel");
    const body = root.querySelector(".body");
    const footer = root.querySelector("footer");
    const title = root.querySelector(".title");
    title.textContent = TITLES[mode];
    root.querySelector(".x").addEventListener("click", close);
    // Keep the page selection intact when clicking inside the panel.
    panel.addEventListener("mousedown", (e) => e.preventDefault());

    place(panel, rect);

    const button = (label, onClick, primary = false) => {
      const b = document.createElement("button");
      b.textContent = label;
      if (primary) b.className = "primary";
      b.addEventListener("click", onClick);
      footer.appendChild(b);
      footer.hidden = false;
      return b;
    };

    return {
      setTitle(t) { title.textContent = t; },
      setText(t) { body.textContent = t; },
      showError(message, needsSetup = false) {
        body.innerHTML = "";
        const p = document.createElement("div");
        p.className = "error";
        p.textContent = message;
        body.appendChild(p);
        if (needsSetup) {
          button("Open settings", () => {
            chrome.runtime.sendMessage({ type: "lingonest:options" });
            close();
          }, true);
        }
      },
      finish(mode, selection, result) {
        if (mode === "correct") {
          renderDiff(body, selection.text.trim(), result);
        } else {
          body.textContent = result;
        }
        const copy = button("Copy", async () => {
          try {
            await navigator.clipboard.writeText(result);
            copy.textContent = "Copied";
          } catch {
            copy.textContent = "Copy failed";
          }
        });
        if (selection.replace) {
          button("Replace", () => {
            close();
            selection.replace(result);
          }, true);
        }
      },
    };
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
    .body { padding: 12px; max-height: 300px; overflow: auto; white-space: pre-wrap;
      word-wrap: break-word; }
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
      .muted { color: #8b949e; }
      .error { color: #ff7b72; }
      del { background: rgba(248,81,73,.2); color: #ffa198; }
      ins { background: rgba(46,160,67,.2); color: #7ee787; }
      footer button { background: #21262d; border-color: #30363d; }
    }
  `;
})();
