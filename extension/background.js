import { buildHeaders, loadSettings, originPattern } from "./lib/settings.js";
import { createSSEParser } from "./lib/sse.js";
import { buildRequest } from "./lib/request.js";
import { HISTORY_KEY, addEntry } from "./lib/history.js";

const MENU = {
  translate: "LingoNest: Translate",
  correct: "LingoNest: Fix grammar",
};

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await chrome.contextMenus.removeAll();
  for (const [id, title] of Object.entries(MENU)) {
    chrome.contextMenus.create({ id, title, contexts: ["selection", "editable"] });
  }
  if (reason === "install") chrome.runtime.openOptionsPage();
});

chrome.contextMenus.onClicked.addListener((info, tab) =>
  run(tab, info.menuItemId, info.frameId ?? 0));
chrome.commands.onCommand.addListener((command, tab) => run(tab, command, 0));

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "lingonest:options") chrome.runtime.openOptionsPage();
  if (msg?.type === "lingonest:info") {
    serverInfo().then(sendResponse);
    return true; // async response
  }
});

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
    if (res.status === 401) return { ok: false, needsSetup: true, message: "Invalid API token" };
    if (!res.ok) return { ok: false, message: `Server error (HTTP ${res.status})` };
    return { ok: true, ...(await res.json()) };
  } catch {
    return { ok: false, message: "Server unreachable" };
  }
}

async function run(tab, mode, frameId) {
  if (!tab?.id || !(mode in MENU)) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [frameId] },
      files: ["ui/icons.js", "ui/panel-styles.js", "lib/diff.js", "content.js"],
    });
    await chrome.tabs.sendMessage(tab.id, { type: "lingonest:run", mode }, { frameId });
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
  if (!res.ok || !res.headers.get("content-type")?.startsWith("text/event-stream")) {
    return send({ type: "error", message: await describeFailure(res) });
  }

  let result = "", target;
  const feed = createSSEParser((ev) => {
    if (ev.type === "meta") target = ev.target;
    if (ev.type === "delta") result += ev.text;
    if (ev.type === "done" && s.historyEnabled && msg.mode !== "explain") {
      saveHistory({ mode: msg.mode, text: msg.text, result: result.trim(), target, at: Date.now() });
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

async function describeFailure(res) {
  if (res.type === "opaqueredirect") {
    return "The server redirected the request. Cloudflare Access is probably on: set the service token in LingoNest settings.";
  }
  switch (res.status) {
    case 401: return "Invalid API token. Check LingoNest settings.";
    case 403: return "Forbidden. Check the Cloudflare Access service token.";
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
