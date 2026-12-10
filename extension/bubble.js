// Selection bubble: a small LingoNest button next to selected text. Runs on every
// page, so it stays tiny; the full panel (content.js) is injected only on click.
(() => {
  if (globalThis.__lingonestBubble) return;
  globalThis.__lingonestBubble = true;

  const { shouldShow, addToBlocklist, keyboardPoint } = globalThis.LingoBubbleRules;
  const { lookupWord } = globalThis.LingoWords;
  const { svg } = globalThis.LingoIcons;
  const KEYS = ["selectionBubble", "bubbleBlocklist"];

  const settings = { selectionBubble: true, bubbleBlocklist: "" };
  let host = null; // current bubble element

  const alive = () => Boolean(chrome.runtime?.id); // false after the extension reloads

  chrome.storage.local.get(KEYS).then((v) => Object.assign(settings, v)).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const k of KEYS) if (changes[k]) settings[k] = changes[k].newValue ?? (k === "selectionBubble");
    if (!settings.selectionBubble) hide();
  });

  // ---------- selection ----------

  function textField(el) {
    if (!el) return null;
    if (el.tagName === "TEXTAREA") return el;
    if (el.tagName === "INPUT" && /^(text|search|email|url|)$/i.test(el.type)) return el;
    return null;
  }

  function selectedText() {
    const field = textField(document.activeElement);
    if (field) return field.value.slice(field.selectionStart, field.selectionEnd);
    if (document.activeElement?.type === "password") return "";
    return getSelection()?.toString() || "";
  }

  function selectionEndPoint() {
    const field = textField(document.activeElement);
    const sel = getSelection();
    return keyboardPoint({
      fieldRect: field ? field.getBoundingClientRect() : null,
      rangeRects: !field && sel?.rangeCount ? [...sel.getRangeAt(0).getClientRects()] : [],
    });
  }

  // Some editors (e.g. ChatGPT's) collapse the selection right after the click, before
  // the panel loads. Save it now; content.js (same isolated world) restores it.
  function snapshotSelection() {
    const field = textField(document.activeElement);
    const sel = getSelection();
    let snap = null;
    if (field) snap = { field, start: field.selectionStart, end: field.selectionEnd };
    else if (sel?.rangeCount && !sel.isCollapsed) snap = { range: sel.getRangeAt(0).cloneRange() };
    globalThis.__lingonestSnapshot = snap && { ...snap, at: Date.now() };
  }

  const fromOurUi = (e) => e.composedPath().some((n) =>
    n === host || n?.tagName === "LINGONEST-PANEL");

  function maybeShow(point) {
    if (!alive()) return teardown();
    const text = selectedText();
    if (!point || !shouldShow({
      enabled: settings.selectionBubble !== false, text,
      hostname: location.hostname, blocklist: settings.bubbleBlocklist,
    })) return hide();
    show(point, text);
  }

  // ---------- bubble ----------

  function show(point, text) {
    hide();
    host = document.createElement("lingonest-bubble");
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `
      <style>${CSS}</style>
      <div class="wrap">
        <button class="logo" title="${lookupWord(text) ? "Look up with LingoNest" : "Translate with LingoNest"}"
          aria-label="LingoNest">${svg("logo", 20)}</button>
        <button class="hide" title="Don't show on this site" aria-label="Don't show on this site">${svg("close", 10)}</button>
      </div>`;
    const wrap = root.querySelector(".wrap");
    // Keep the page selection (and input focus) when clicking the bubble.
    wrap.addEventListener("mousedown", (e) => { e.preventDefault(); snapshotSelection(); });
    // One click opens the panel straight away; its tabs switch to other modes.
    root.querySelector(".logo").addEventListener("click", () => act("translate"));
    root.querySelector(".hide").addEventListener("click", hideOnThisSite);
    document.documentElement.appendChild(host);
    place(wrap, point);
  }

  function place(el, { x, y }) {
    const M = 8;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const w = el.offsetWidth || 32, h = el.offsetHeight || 32;
    el.style.left = `${Math.max(M, Math.min(x + 6, vw - w - M))}px`;
    el.style.top = `${y + 8 + h > vh - M ? Math.max(M, y - h - 28) : y + 8}px`;
  }

  function hide() {
    host?.remove();
    host = null;
  }

  function act(mode) {
    hide();
    try {
      chrome.runtime.sendMessage({ type: "lingonest:bubble", mode });
    } catch {
      teardown(); // extension was reloaded: this page needs a refresh
    }
  }

  async function hideOnThisSite() {
    hide();
    settings.bubbleBlocklist = addToBlocklist(settings.bubbleBlocklist, location.hostname);
    try {
      await chrome.storage.local.set({ bubbleBlocklist: settings.bubbleBlocklist });
    } catch {
      teardown();
    }
  }

  // ---------- events ----------

  const onMouseUp = (e) => {
    if (e.button !== 0 || fromOurUi(e)) return;
    const point = { x: e.clientX, y: e.clientY };
    setTimeout(() => maybeShow(point), 10); // let the selection settle
  };
  const onKeyUp = (e) => {
    if (e.key === "Escape") return hide();
    if (fromOurUi(e) || !(e.shiftKey || e.key === "Shift")) return;
    maybeShow(selectionEndPoint());
  };
  const onMouseDown = (e) => { if (!fromOurUi(e)) hide(); };
  const onSelectionChange = () => { if (host && !selectedText().trim()) hide(); };

  document.addEventListener("mouseup", onMouseUp, true);
  document.addEventListener("keyup", onKeyUp, true);
  document.addEventListener("mousedown", onMouseDown, true);
  document.addEventListener("selectionchange", onSelectionChange);
  addEventListener("scroll", hide, { capture: true, passive: true });
  addEventListener("resize", hide, { passive: true });

  function teardown() {
    hide();
    document.removeEventListener("mouseup", onMouseUp, true);
    document.removeEventListener("keyup", onKeyUp, true);
    document.removeEventListener("mousedown", onMouseDown, true);
    document.removeEventListener("selectionchange", onSelectionChange);
    removeEventListener("scroll", hide, { capture: true });
    removeEventListener("resize", hide);
  }

  const CSS = `
:host { all: initial; }
.wrap {
  --bg: #fff; --text: #18181b; --text-2: #52525b; --border: #e4e4e7; --hover: #f4f4f5;
  --accent: #0d9488; --accent-text: #0f766e; --accent-soft: #f0fdfa;
  position: fixed; z-index: 2147483647;
  font: 500 13px/1 "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
  animation: pop .14s cubic-bezier(.2,.8,.2,1);
}
@media (prefers-color-scheme: dark) {
  .wrap { --bg: #18181b; --text: #f4f4f5; --text-2: #a1a1aa; --border: #3f3f46; --hover: #27272a;
    --accent: #2dd4bf; --accent-text: #5eead4; --accent-soft: rgba(45,212,191,.1); }
}
@keyframes pop { from { opacity: 0; transform: scale(.85); } }
[hidden] { display: none !important; }
button { font: inherit; cursor: pointer; border: 0; }
svg { flex-shrink: 0; display: block; }
.logo {
  display: grid; place-items: center; width: 32px; height: 32px; padding: 0;
  background: var(--bg); border-radius: 10px;
  box-shadow: 0 4px 14px -4px rgba(0,0,0,.3), 0 0 0 1px var(--border);
  transition: transform .12s;
}
.logo:hover { transform: scale(1.08); }
.logo svg { border-radius: 6px; }
.hide {
  position: absolute; top: -6px; right: -6px; display: grid; place-items: center;
  width: 16px; height: 16px; padding: 0; color: var(--text-2);
  background: var(--bg); border-radius: 50%; box-shadow: 0 0 0 1px var(--border), 0 1px 3px rgba(0,0,0,.2);
  opacity: 0; transition: opacity .12s;
}
.wrap:hover .hide, .hide:focus-visible { opacity: 1; }
.hide:hover { color: var(--text); }
@media (prefers-reduced-motion: reduce) { .wrap, .logo { animation: none; transition: none; } }
`;
})();
