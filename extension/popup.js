import { HISTORY_KEY } from "./lib/history.js";
import { loadSettings } from "./lib/settings.js";
import { flipLang } from "./lib/request.js";

const $ = (id) => document.getElementById(id);
const LANG = { en: "English", vi: "Vietnamese" };
const RUN_LABEL = { translate: "Translate", correct: "Fix grammar" };
const DRAFT_KEY = "popupDraft";

const state = {
  tab: "translate",
  port: null,
  last: null, // { mode, text, result, target }
};

// ---------- streaming ----------

function request(msg, { onMeta, onDelta, onDone, onError }) {
  const port = chrome.runtime.connect({ name: "lingonest" });
  port.onMessage.addListener((ev) => {
    if (ev.type === "meta") onMeta?.(ev);
    else if (ev.type === "delta") onDelta?.(ev.text);
    else if (ev.type === "done") { onDone?.(); port.disconnect(); }
    else if (ev.type === "error") { onError?.(ev); port.disconnect(); }
  });
  port.postMessage(msg);
  return port;
}

function cancelRunning() {
  state.port?.disconnect();
  state.port = null;
}

// ---------- tabs ----------

function setTab(tab) {
  state.tab = tab;
  for (const b of document.querySelectorAll("[data-tab]")) {
    b.setAttribute("aria-selected", String(b.dataset.tab === tab));
  }
  $("work").hidden = tab === "history";
  $("historyView").hidden = tab !== "history";
  if (tab === "history") return renderHistory();
  $("langRow").hidden = tab !== "translate";
  $("run").textContent = RUN_LABEL[tab];
  if (state.last?.mode !== tab) clearOutput();
  saveDraft();
  $("input").focus();
}

// ---------- run ----------

function clearOutput() {
  cancelRunning();
  state.last = null;
  $("output").hidden = true;
  $("explanation").hidden = true;
  $("swap").disabled = true;
}

function run({ retry = false, text = $("input").value, target = $("target").value } = {}) {
  const mode = state.tab;
  if (!text.trim()) return $("input").focus();
  cancelRunning();

  const result = $("result");
  result.className = "box";
  result.innerHTML = '<span class="muted">Working…</span>';
  $("output").hidden = false;
  $("explanation").hidden = true;
  $("actions").hidden = true;
  $("run").disabled = true;

  let out = "", resolved = target;
  const msg = { mode, text, retry };
  if (mode === "translate") msg.target = target;

  state.port = request(msg, {
    onMeta(ev) { resolved = ev.target; },
    onDelta(t) { out += t; result.textContent = out; },
    onDone() {
      out = out.trim();
      showResult({ mode, text, result: out, target: resolved });
      $("run").disabled = false;
      state.port = null;
    },
    onError(ev) {
      showError(ev.message, ev.needsSetup);
      $("run").disabled = false;
      state.port = null;
    },
  });
}

function showResult(entry) {
  state.last = entry;
  const result = $("result");
  result.className = "box";
  $("output").hidden = false;
  $("explanation").hidden = true;
  if (entry.mode === "correct") {
    renderDiff(result, entry.text.trim(), entry.result);
  } else {
    result.textContent = entry.result;
  }
  const changed = entry.result !== entry.text.trim();
  $("explain").hidden = entry.mode !== "correct" || !changed;
  $("explain").disabled = false;
  $("swap").disabled = entry.mode !== "translate" || !entry.target;
  $("swap").title = entry.target
    ? `Translate the result back to ${LANG[flipLang(entry.target)]}` : "";
  $("copy").textContent = "Copy";
  $("actions").hidden = false;
}

function showError(message, needsSetup) {
  const result = $("result");
  result.className = "box error";
  result.textContent = message;
  $("actions").hidden = true;
  if (needsSetup) {
    const b = document.createElement("button");
    b.textContent = "Open settings";
    b.className = "primary";
    b.style.marginLeft = "8px";
    b.onclick = () => chrome.runtime.openOptionsPage();
    result.appendChild(b);
  }
}

function renderDiff(el, original, corrected) {
  el.innerHTML = "";
  if (original === corrected) {
    const ok = document.createElement("div");
    ok.className = "muted";
    ok.textContent = "No issues found ✓";
    el.appendChild(ok);
  }
  for (const seg of globalThis.LingoDiff.diffWords(original, corrected)) {
    const node = document.createElement(seg.op === "eq" ? "span" : seg.op);
    node.textContent = seg.text;
    el.appendChild(node);
  }
}

function explain() {
  const last = state.last;
  if (!last) return;
  const box = $("explanation");
  box.hidden = false;
  box.className = "box explain";
  box.textContent = "Explaining…";
  $("explain").disabled = true;
  let text = "";
  request({ mode: "explain", text: last.text.trim(), corrected: last.result }, {
    onDelta(t) { text += t; box.textContent = text; },
    onDone() { if (!text.trim()) box.textContent = "No explanation returned."; },
    onError(ev) { box.className = "box explain error"; box.textContent = ev.message; },
  });
}

function swap() {
  const last = state.last;
  if (!last?.target) return;
  const target = flipLang(last.target);
  $("input").value = last.result;
  $("target").value = target;
  updateCount();
  saveDraft();
  run({ text: last.result, target });
}

// ---------- history ----------

async function renderHistory() {
  const [{ [HISTORY_KEY]: list = [] }, settings] = await Promise.all([
    chrome.storage.local.get(HISTORY_KEY),
    loadSettings(),
  ]);
  $("historyNote").textContent = settings.historyEnabled
    ? `${list.length} recent item${list.length === 1 ? "" : "s"}`
    : "History is off (turn it on in settings).";
  $("clearHistory").disabled = list.length === 0;

  const ul = $("historyList");
  ul.innerHTML = "";
  for (const entry of list) {
    const li = document.createElement("li");
    const label = entry.mode === "translate"
      ? `Translate → ${LANG[entry.target] || entry.target}` : "Fix grammar";
    li.innerHTML = '<div class="h-meta"></div><div class="h-text"></div><div class="h-result"></div>';
    li.querySelector(".h-meta").textContent = `${label} · ${timeAgo(entry.at)}`;
    li.querySelector(".h-text").textContent = entry.text;
    li.querySelector(".h-result").textContent = entry.result;
    li.title = "Open";
    li.onclick = () => openEntry(entry);
    ul.appendChild(li);
  }
}

function openEntry(entry) {
  setTab(entry.mode);
  $("input").value = entry.text;
  if (entry.mode === "translate") $("target").value = entry.target || "auto";
  updateCount();
  saveDraft();
  showResult(entry);
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString();
}

// ---------- draft ----------

function updateCount() {
  const n = $("input").value.length;
  $("count").textContent = n ? `${n} characters` : "";
}

function saveDraft() {
  chrome.storage.session.set({
    [DRAFT_KEY]: { tab: state.tab === "history" ? "translate" : state.tab,
      text: $("input").value, target: $("target").value },
  });
}

async function restoreDraft() {
  const { [DRAFT_KEY]: d } = await chrome.storage.session.get(DRAFT_KEY);
  if (d) {
    $("input").value = d.text || "";
    $("target").value = d.target || "auto";
    state.tab = d.tab || "translate";
  }
  updateCount();
  setTab(state.tab);
}

// ---------- wiring ----------

for (const b of document.querySelectorAll("[data-tab]")) {
  b.addEventListener("click", () => setTab(b.dataset.tab));
}
$("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("run").addEventListener("click", () => run());
$("retry").addEventListener("click", () => {
  const last = state.last;
  if (last) run({ retry: true, text: last.text, target: last.target || $("target").value });
});
$("explain").addEventListener("click", explain);
$("swap").addEventListener("click", swap);
$("copy").addEventListener("click", async () => {
  if (!state.last) return;
  await navigator.clipboard.writeText(state.last.result);
  $("copy").textContent = "Copied";
});
$("target").addEventListener("change", () => { saveDraft(); if (state.last) clearOutput(); });
$("input").addEventListener("input", () => { updateCount(); saveDraft(); });
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
});
$("clearHistory").addEventListener("click", async () => {
  await chrome.storage.local.remove(HISTORY_KEY);
  renderHistory();
});

restoreDraft();
