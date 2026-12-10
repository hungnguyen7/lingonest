import { buildHeaders, describeAuthFailure, loadSettings, originPattern } from "./lib/settings.js";
import { createSSEParser } from "./lib/sse.js";
import { buildRequest } from "./lib/request.js";
import { HISTORY_KEY, addEntry, historyEntry } from "./lib/history.js";
import "./lib/tones.js";
import "./lib/styles.js";

const Styles = globalThis.LingoStyles;

const MODES = ["translate", "lookup", "correct", "rewrite"];

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await buildMenus();
  if (reason === "install") chrome.runtime.openOptionsPage();
});

// Rebuild the menu when styles change, so the Rewrite submenu lists them.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && Object.keys(changes).some((k) => k.startsWith(Styles.PREFIX))) buildMenus();
});

let building = Promise.resolve();
function buildMenus() {
  // Serialized: two quick changes must not interleave removeAll and create.
  building = building.then(createMenus, createMenus);
  return building;
}

async function createMenus() {
  const styles = Styles.fromStorage(await chrome.storage.sync.get(null));
  await chrome.contextMenus.removeAll();
  const contexts = ["selection", "editable"];
  chrome.contextMenus.create({ id: "root", title: "LingoNest", contexts });
  chrome.contextMenus.create({ id: "translate", parentId: "root", title: "Translate", contexts });
  chrome.contextMenus.create({ id: "lookup", parentId: "root", title: "Look up “%s”", contexts: ["selection"] });
  chrome.contextMenus.create({ id: "correct", parentId: "root", title: "Fix grammar", contexts });
  chrome.contextMenus.create({ id: "rewrite", parentId: "root", title: "Rewrite", contexts });
  chrome.contextMenus.create({ id: "inplace-sep", parentId: "root", type: "separator", contexts: ["editable"] });
  chrome.contextMenus.create({ id: "inplace:translate", parentId: "root", title: "Translate and replace", contexts: ["editable"] });
  chrome.contextMenus.create({ id: "inplace:correct", parentId: "root", title: "Fix grammar and replace", contexts: ["editable"] });
  for (const item of Styles.rewriteMenu(styles)) {
    chrome.contextMenus.create({ ...item, parentId: "rewrite", contexts });
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const { kind, arg } = Styles.parseMenuId(info.menuItemId);
  if (kind === "inplace") return run(tab, arg, info.frameId ?? 0, { inplace: true });
  run(tab, kind, info.frameId ?? 0, { tone: arg }); // e.g. "rewrite:formal", "rewrite:style:<id>"
});

// Shortcuts that replace the selection without opening the panel.
const INPLACE_COMMANDS = { "translate-replace": "translate", "correct-replace": "correct" };
chrome.commands.onCommand.addListener((command, tab) => {
  if (INPLACE_COMMANDS[command]) return run(tab, INPLACE_COMMANDS[command], 0, { inplace: true });
  run(tab, command, 0, {});
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "lingonest:options") {
    if (msg.hash) chrome.tabs.create({ url: chrome.runtime.getURL(`options.html#${msg.hash}`) });
    else chrome.runtime.openOptionsPage();
  }
  if (msg?.type === "lingonest:bubble" && _sender.tab) {
    run(_sender.tab, msg.mode, _sender.frameId ?? 0, { tone: msg.tone });
  }
  if (msg?.type === "lingonest:info") {
    serverInfo().then(sendResponse);
    return true; // async response
  }
});

// 403 never comes from the LingoNest server itself.
const BLOCKED = "Blocked before reaching the server (HTTP 403): a company proxy, or Cloudflare (check the Access service token).";

// Short connection status for the popup status bar and the options page.
async function serverInfo() {
  const s = await loadSettings();
  if (!s.serverUrl || !s.apiToken) return { ok: false, needsSetup: true, message: "Not set up yet" };
  if (!(await chrome.permissions.contains({ origins: [originPattern(s.serverUrl)] }))) {
    return { ok: false, needsSetup: true, message: "Permission to reach the server is missing" };
  }
  try {
    const res = await fetch(`${s.serverUrl}/v1/info`, {
      headers: buildHeaders(s), redirect: "manual", signal: AbortSignal.timeout(6000),
    });
    if (res.type === "opaqueredirect") return { ok: false, message: "Blocked by Cloudflare Access" };
    if (res.status === 401) {
      return { ok: false, needsSetup: true, message: describeAuthFailure(await errorDetail(res)) };
    }
    if (res.status === 403) return { ok: false, message: BLOCKED };
    if (!res.ok) return { ok: false, message: `Server error (HTTP ${res.status})` };
    return { ok: true, ...(await res.json()) };
  } catch {
    return { ok: false, message: "Server unreachable" };
  }
}

async function run(tab, mode, frameId, { tone, inplace = false } = {}) {
  if (!tab?.id || !MODES.includes(mode)) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [frameId] },
      files: ["ui/icons.js", "ui/panel-styles.js", "ui/lookup-card.js",
        "lib/diff.js", "lib/tones.js", "lib/styles.js", "lib/words.js", "lib/inplace.js", "content.js"],
    });
    await chrome.tabs.sendMessage(tab.id, { type: "lingonest:run", mode, tone, inplace }, { frameId });
  } catch (e) {
    // chrome:// pages, the Web Store, PDF viewer, etc. do not allow scripts.
    console.warn("LingoNest cannot run on this page:", e.message);
  }
}

// The content script opens a port per request; we stream server events back.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "lingonest") return;
  const ctrl = new AbortController();
  port.onDisconnect.addListener(() => ctrl.abort());
  port.onMessage.addListener((msg) => stream(port, msg, ctrl.signal));
});

// msg: { mode, text, target?, retry?, corrected?, lang? }
async function stream(port, msg, signal) {
  const send = (m) => { try { port.postMessage(m); } catch { /* panel closed */ } };
  const s = await loadSettings();
  if (!s.serverUrl || !s.apiToken) {
    return send({ type: "error", message: "LingoNest is not set up yet.", needsSetup: true });
  }
  if (!(await chrome.permissions.contains({ origins: [originPattern(s.serverUrl)] }))) {
    return send({ type: "error", message: "Permission to reach the server is missing.", needsSetup: true });
  }

  let path, body;
  try {
    ({ path, body } = buildRequest({ ...msg, lang: msg.lang || s.explainLang }));
  } catch (e) {
    return send({ type: "error", message: e.message });
  }
  let res;
  try {
    res = await fetch(`${s.serverUrl}${path}`, {
      method: "POST",
      headers: buildHeaders(s),
      body: JSON.stringify(body),
      redirect: "manual",
      signal,
    });
  } catch (e) {
    if (!signal.aborted) send({ type: "error", message: `Cannot reach the server: ${e.message}` });
    return;
  }
  if (msg.mode === "lookup") {
    if (!res.ok) return send({ type: "error", message: await describeFailure(res), needsSetup: res.status === 401 });
    let data;
    try {
      data = await res.json();
    } catch {
      return send({ type: "error", message: "The server returned an invalid dictionary entry." });
    }
    send({ type: "lookup", data });
    send({ type: "done" });
    if (s.historyEnabled) {
      const first = data.senses?.[0];
      saveHistory({ mode: "lookup", text: msg.text, result: data.in_context || first?.meaning || "",
        data, at: Date.now() });
    }
    return;
  }
  if (!res.ok || !res.headers.get("content-type")?.startsWith("text/event-stream")) {
    return send({ type: "error", message: await describeFailure(res), needsSetup: res.status === 401 });
  }

  let result = "", target;
  const feed = createSSEParser((ev) => {
    if (ev.type === "meta") target = ev.target;
    if (ev.type === "delta") result += ev.text;
    if (ev.type === "error" && /LLM API key rejected/.test(ev.message)) {
      ev = { ...ev, message: describeAuthFailure(ev.message), needsSetup: true };
    }
    if (ev.type === "done" && s.historyEnabled && msg.mode !== "explain") {
      saveHistory(historyEntry(msg, result, target));
    }
    send(ev);
  });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      feed(value);
    }
  } catch (e) {
    if (!signal.aborted) send({ type: "error", message: `Connection lost: ${e.message}` });
  }
}

async function saveHistory(entry) {
  const { [HISTORY_KEY]: list = [] } = await chrome.storage.local.get(HISTORY_KEY);
  await chrome.storage.local.set({ [HISTORY_KEY]: addEntry(list, entry) });
}

async function errorDetail(res) {
  try { return (await res.json())?.detail; } catch { return undefined; }
}

async function describeFailure(res) {
  if (res.type === "opaqueredirect") {
    return "The server redirected the request. Cloudflare Access is probably on: set the service token in LingoNest settings.";
  }
  switch (res.status) {
    case 401: return describeAuthFailure(await errorDetail(res));
    case 403: return BLOCKED;
    case 413: return "The selected text is too long.";
    case 502: case 503: case 504: case 524:
      return `The server or model is unavailable (HTTP ${res.status}).`;
  }
  try {
    const data = await res.json();
    if (data?.detail) return `Server error: ${JSON.stringify(data.detail)}`;
  } catch { /* not JSON */ }
  return `Unexpected response from the server (HTTP ${res.status}).`;
}
