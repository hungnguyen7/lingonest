import { GROQ_ORIGIN, OLD_KEYS, loadSettings } from "./lib/settings.js";
import { GROQ_BASE, MODEL, UNREACHABLE, authHeaders, chatBody, checkKey, createChatStreamParser, groqError } from "./lib/groq.js";
import { UPDATES_URL, UPDATE_KEY, isNewer, latestVersion } from "./lib/update.js";
import { LIMITS, RETRY_TEMPERATURE, TEMPERATURE, buildMessages, parseLookup, resolveTarget } from "./lib/prompts.js";
import { HISTORY_KEY, addEntry, historyEntry } from "./lib/history.js";
import "./lib/tones.js";
import "./lib/styles.js";

const Styles = globalThis.LingoStyles;

const MODES = ["translate", "lookup", "correct", "rewrite"];

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await buildMenus();
  if (reason === "install") chrome.runtime.openOptionsPage();
  // Server URL, token and Cloudflare fields from versions before 0.9; the Groq key stays.
  if (reason === "update") await chrome.storage.local.remove(OLD_KEYS);
  scheduleUpdateCheck();
});

// ---- new release notice (Chrome, Edge, Brave; Firefox updates the add-on itself) ----

const IS_FIREFOX = chrome.runtime.getURL("").startsWith("moz-extension:");
const UPDATE_ALARM = "update-check";

function scheduleUpdateCheck() {
  if (IS_FIREFOX) return;
  chrome.alarms.create(UPDATE_ALARM, { delayInMinutes: 1, periodInMinutes: 12 * 60 });
}
chrome.runtime.onStartup.addListener(() => { scheduleUpdateCheck(); showUpdateBadge(); });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === UPDATE_ALARM) checkForUpdate(); });

async function checkForUpdate() {
  try {
    const res = await fetch(UPDATES_URL, { cache: "no-store" });
    if (!res.ok) return;
    const latest = latestVersion(await res.json());
    if (isNewer(latest, chrome.runtime.getManifest().version)) await chrome.storage.local.set({ [UPDATE_KEY]: latest });
    else await chrome.storage.local.remove(UPDATE_KEY);
  } catch { /* offline or GitHub unreachable: try again next time */ }
  await showUpdateBadge();
}

async function showUpdateBadge() {
  const { [UPDATE_KEY]: latest } = await chrome.storage.local.get(UPDATE_KEY);
  const newer = isNewer(latest, chrome.runtime.getManifest().version); // false once the user has updated
  await chrome.action.setBadgeText({ text: newer ? "new" : "" });
  if (newer) await chrome.action.setBadgeBackgroundColor({ color: "#0d9488" });
}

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

const NO_KEY = { ok: false, needsSetup: true, message: "Enter your Groq API key in LingoNest settings." };
const NO_PERMISSION = { ok: false, needsSetup: true, message: "LingoNest is not allowed to reach api.groq.com. Save the key in settings to allow it." };

// Short connection status for the popup status bar and the options page.
async function serverInfo() {
  const s = await loadSettings();
  if (!s.llmKey.trim()) return NO_KEY;
  if (!(await chrome.permissions.contains({ origins: [GROQ_ORIGIN] }))) return NO_PERMISSION;
  try {
    if (!(await checkKey(s.llmKey.trim()))) return { ok: false, ...groqError(401) };
  } catch (e) {
    return { ok: false, message: e instanceof TypeError || e.name === "TimeoutError" ? UNREACHABLE : e.message };
  }
  return { ok: true, model: MODEL, max_input_chars: LIMITS.input };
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

// The content script opens a port per request; we stream Groq's answer back.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "lingonest") return;
  const ctrl = new AbortController();
  port.onDisconnect.addListener(() => ctrl.abort());
  port.onMessage.addListener((msg) => stream(port, msg, ctrl.signal));
});

// What the panel asked for, as chat messages plus the events to send before the text.
function prepare(msg, s) {
  const text = String(msg.text ?? "");
  if (!text.trim()) throw new Error("Select some text first.");
  if (msg.mode === "lookup") {
    const word = text.trim();
    if (word.length > LIMITS.word) throw new Error(`Select at most ${LIMITS.word} characters to look up a word.`);
    const target = resolveTarget(word, msg.target || "auto");
    return { target, messages: buildMessages("lookup", word, { target, context: msg.context }) };
  }
  if (text.length > LIMITS.input) {
    throw new Error(`The selected text is too long (${text.length.toLocaleString()} characters, at most ${LIMITS.input.toLocaleString()}).`);
  }
  switch (msg.mode) {
    case "translate": {
      const target = resolveTarget(text, msg.target || "auto");
      return { meta: { target }, target, messages: buildMessages("translate", text, { target }) };
    }
    case "correct":
      return { messages: buildMessages("correct", text) };
    case "explain":
      return { messages: buildMessages("explain", text, { target: msg.lang || s.explainLang, corrected: msg.corrected }) };
    case "rewrite": {
      const style = String(msg.style ?? "").trim();
      if ([...style].length > LIMITS.style) throw new Error(`A style can be at most ${LIMITS.style} characters.`);
      const tone = msg.tone || "formal";
      return { meta: style ? null : { tone }, messages: buildMessages("rewrite", text, { tone, style: style || undefined }) };
    }
    default:
      throw new Error(`unknown mode: ${msg.mode}`);
  }
}

function askGroq(key, body, signal) {
  return fetch(`${GROQ_BASE}/chat/completions`, {
    method: "POST", headers: authHeaders(key), body: JSON.stringify(body), signal,
  });
}

const failure = (status) => ({ type: "error", ...groqError(status) });

// msg: { mode, text, target?, retry?, corrected?, lang?, tone?, style?, context? }
async function stream(port, msg, signal) {
  const send = (m) => { try { port.postMessage(m); } catch { /* panel closed */ } };
  const s = await loadSettings();
  const key = s.llmKey.trim();
  if (!key) return send({ type: "error", ...NO_KEY });
  if (!(await chrome.permissions.contains({ origins: [GROQ_ORIGIN] }))) return send({ type: "error", ...NO_PERMISSION });

  let req;
  try {
    req = prepare(msg, s);
  } catch (e) {
    return send({ type: "error", message: e.message });
  }
  const temperature = msg.retry ? RETRY_TEMPERATURE : TEMPERATURE;
  const unreachable = () => { if (!signal.aborted) send({ type: "error", message: UNREACHABLE }); };

  if (msg.mode === "lookup") {
    let data, problem;
    for (let attempt = 0; attempt < 2 && !data; attempt++) { // broken JSON now and then: retry once
      let res;
      try {
        res = await askGroq(key, chatBody(req.messages, { temperature, json: true, stream: false }), signal);
      } catch {
        return unreachable();
      }
      // Groq checks json_object output itself and answers 400 when it is not valid JSON.
      if (!res.ok && res.status !== 400) return send(failure(res.status));
      try {
        data = { ...parseLookup((await res.json()).choices?.[0]?.message?.content ?? ""), lang: req.target };
      } catch (e) {
        problem = e;
      }
    }
    if (!data) return send({ type: "error", message: `Groq returned an invalid dictionary entry (${problem?.message}). Try again.` });
    send({ type: "lookup", data });
    send({ type: "done" });
    if (s.historyEnabled) {
      const first = data.senses[0];
      saveHistory({ mode: "lookup", text: msg.text, result: data.in_context || first?.meaning || "", data, at: Date.now() });
    }
    return;
  }

  let res;
  try {
    res = await askGroq(key, chatBody(req.messages, { temperature }), signal);
  } catch {
    return unreachable();
  }
  if (!res.ok) return send(failure(res.status));
  if (req.meta) send({ type: "meta", ...req.meta });

  let result = "", finished = false;
  const feed = createChatStreamParser((text) => {
    result += text;
    send({ type: "delta", text });
  }, () => { finished = true; });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      feed(value);
    }
  } catch (e) {
    if (signal.aborted) return;
    return send({ type: "error", message: e instanceof TypeError ? `Connection to Groq lost: ${e.message}` : e.message });
  }
  if (!finished && !signal.aborted) return send({ type: "error", message: "Groq's answer was cut off. Try again." });
  if (s.historyEnabled && msg.mode !== "explain") saveHistory(historyEntry(msg, result, req.target));
  send({ type: "done" });
}

async function saveHistory(entry) {
  const { [HISTORY_KEY]: list = [] } = await chrome.storage.local.get(HISTORY_KEY);
  await chrome.storage.local.set({ [HISTORY_KEY]: addEntry(list, entry) });
}
