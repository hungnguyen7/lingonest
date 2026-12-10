import { HISTORY_KEY } from "./lib/history.js";
import { flipLang, loadSettings } from "./lib/settings.js";
import { showUpdateBanner } from "./lib/update-banner.js";

showUpdateBanner(document.getElementById("work"));

const $ = (id) => document.getElementById(id);
const { svg, hydrate } = globalThis.LingoIcons;
const { diffWords, countChanges } = globalThis.LingoDiff;
const { TONES } = globalThis.LingoTones;
const Styles = globalThis.LingoStyles;
const NEW_STYLE = "__new__";
const { lookupWord } = globalThis.LingoWords;
const Lookup = globalThis.LingoLookup;

const LANG = { en: "English", vi: "Vietnamese" };
const MODE = {
  translate: { run: "Translate", placeholder: "Type or paste text to translate" },
  correct: { run: "Fix grammar", placeholder: "Type or paste English text to check" },
  rewrite: { run: "Rewrite", placeholder: "Type or paste text to rewrite" },
};
const tabOf = (mode) => (mode === "lookup" ? "translate" : mode);
const DRAFT_KEY = "popupDraft";

const state = {
  tab: "translate",
  view: "work",
  port: null,
  maxChars: 5000,
  last: null, // { mode, text, result, target, auto }
  styles: [], // custom rewrite styles
  tone: "formal", // last real picker value, to restore after "+ New style…"
};

// ---------- streaming ----------

function request(msg, { onMeta, onDelta, onDone, onError, onLookup }) {
  const port = chrome.runtime.connect({ name: "lingonest" });
  port.onMessage.addListener((ev) => {
    if (ev.type === "meta") onMeta?.(ev);
    else if (ev.type === "lookup") onLookup?.(ev.data);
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
  $("run").disabled = false;
}

// ---------- views & tabs ----------

function showView(view) {
  state.view = view;
  $("work").hidden = view !== "work";
  $("historyView").hidden = view !== "history";
  $("historyBtn").classList.toggle("active", view === "history");
  if (view === "history") renderHistory();
  else $("input").focus();
}

function setTab(tab) {
  state.tab = tab;
  for (const b of document.querySelectorAll("[data-tab]")) {
    b.setAttribute("aria-selected", String(b.dataset.tab === tab));
  }
  $("langRow").hidden = tab !== "translate";
  $("toneRow").hidden = tab !== "rewrite";
  $("run").textContent = MODE[tab].run;
  $("input").placeholder = MODE[tab].placeholder;
  if (state.last && tabOf(state.last.mode) !== tab) clearOutput();
  updateSource();
  saveDraft();
}

// ---------- run ----------

function clearOutput() {
  cancelRunning();
  state.last = null;
  $("output").hidden = true;
  updateSource();
  updateSwap();
}

function setLoading() {
  const result = $("result");
  result.className = "out-body";
  result.innerHTML = '<div class="skeleton"><i></i><i></i><i></i></div>';
  $("output").hidden = false;
  $("explanation").hidden = true;
  $("actions").hidden = true;
  $("changes").hidden = true;
}

function run({ retry = false, text = $("input").value, target = $("target").value,
  tone = $("tone").value, style } = {}) {
  // A style stored with a history entry wins, so Retry works after the style changed.
  const rw = style ? { style: style.style, styleName: style.styleName } : Styles.toRequest(tone, state.styles);
  const mode = state.tab;
  if (!text.trim()) return $("input").focus();
  if (text.length > state.maxChars) return;
  if (mode === "translate") {
    const word = lookupWord(text);
    if (word) return runLookup(word);
  }
  cancelRunning();
  setLoading();
  $("outLabel").textContent = mode === "translate"
    ? (target === "auto" ? "Translation" : LANG[target])
    : mode === "rewrite" ? `Rewritten · ${Styles.rewriteLabel({ tone, ...rw })}` : "Corrected";
  $("run").disabled = true;

  let out = "", resolved = target;
  const msg = { mode, text, retry };
  if (mode === "translate") msg.target = target;
  if (mode === "rewrite") Object.assign(msg, { tone }, rw);

  state.port = request(msg, {
    onMeta(ev) {
      resolved = ev.target;
      $("outLabel").textContent = LANG[resolved] || resolved;
    },
    onDelta(t) {
      out += t;
      const result = $("result");
      result.classList.add("streaming");
      result.textContent = out;
    },
    onDone() {
      state.port = null;
      $("run").disabled = false;
      showResult({ mode, text, result: out.trim(), target: mode === "translate" ? resolved : undefined,
        tone: mode === "rewrite" ? tone : undefined, auto: target === "auto",
        ...(mode === "rewrite" ? { style: rw.style, styleName: rw.styleName } : {}) });
    },
    onError(ev) {
      state.port = null;
      $("run").disabled = false;
      showError(ev.message, ev.needsSetup);
    },
  });
}

function runLookup(word) {
  cancelRunning();
  setLoading();
  $("outLabel").textContent = "Dictionary";
  $("run").disabled = true;
  let data = null;
  state.port = request({ mode: "lookup", text: word }, {
    onLookup(d) { data = d; },
    onDone() {
      state.port = null;
      $("run").disabled = false;
      if (data) showResult({ mode: "lookup", text: word, result: Lookup.summary(data), data });
    },
    onError(ev) {
      state.port = null;
      $("run").disabled = false;
      showError(ev.message, ev.needsSetup);
    },
  });
}

function showResult(entry) {
  state.last = entry;
  const result = $("result");
  result.className = "out-body";
  $("output").hidden = false;
  $("explanation").hidden = true;
  $("copy").innerHTML = svg("copy");
  $("copy").classList.remove("done");

  const badge = $("changes");
  if (entry.mode === "correct") {
    $("outLabel").textContent = "Corrected";
    const original = entry.text.trim();
    const segments = diffWords(original, entry.result);
    const n = countChanges(segments);
    result.innerHTML = "";
    if (n === 0) {
      result.insertAdjacentHTML("beforeend", `<div class="note">${svg("check", 14)}Looks good, no issues found.</div>`);
    }
    for (const seg of segments) {
      const node = document.createElement(seg.op === "eq" ? "span" : seg.op);
      node.textContent = seg.text;
      result.appendChild(node);
    }
    badge.textContent = n === 0 ? "No issues" : `${n} change${n === 1 ? "" : "s"}`;
    badge.className = n === 0 ? "badge ok" : "badge";
    badge.hidden = false;
    $("explain").hidden = n === 0;
    $("explain").disabled = false;
  } else if (entry.mode === "lookup") {
    $("outLabel").textContent = "Dictionary";
    Lookup.render(result, entry.data, { svg, fallbackWord: entry.text });
    badge.hidden = true;
    $("explain").hidden = true;
  } else if (entry.mode === "rewrite") {
    $("outLabel").textContent = `Rewritten · ${Styles.rewriteLabel(entry)}`;
    result.textContent = entry.result;
    badge.hidden = true;
    $("explain").hidden = true;
  } else {
    $("outLabel").textContent = LANG[entry.target] || "Translation";
    result.textContent = entry.result;
    badge.hidden = true;
    $("explain").hidden = true;
  }
  $("actions").hidden = false;
  updateSource();
  updateSwap();
}

function showError(message, needsSetup) {
  const result = $("result");
  result.className = "out-body";
  result.innerHTML = `<div class="error-box">${svg("alert")}<div></div></div>`;
  result.querySelector(".error-box div").textContent = message;
  if (needsSetup) {
    const b = document.createElement("button");
    b.className = "btn sm";
    b.style.marginTop = "8px";
    b.textContent = "Open settings";
    b.onclick = () => chrome.runtime.openOptionsPage();
    result.querySelector(".error-box div").appendChild(document.createElement("br"));
    result.querySelector(".error-box div").appendChild(b);
  }
  $("actions").hidden = true;
  $("changes").hidden = true;
}

function explain() {
  const last = state.last;
  if (!last) return;
  const box = $("explanation"), text = $("explainText");
  box.hidden = false;
  text.className = "";
  text.innerHTML = '<div class="skeleton"><i></i><i></i></div>';
  $("explain").disabled = true;
  let out = "";
  request({ mode: "explain", text: last.text.trim(), corrected: last.result }, {
    onDelta(t) { out += t; text.className = "streaming"; text.textContent = out; },
    onDone() { text.className = ""; if (!out.trim()) text.textContent = "No explanation returned."; },
    onError(ev) { text.className = ""; text.textContent = ev.message; },
  });
}

// ---------- language bar ----------

function updateSource() {
  const el = $("sourceLang");
  const last = state.last;
  if (last?.mode === "translate" && last.target) {
    const src = LANG[flipLang(last.target)];
    el.innerHTML = last.auto ? `<b></b>&nbsp;· detected` : "<b></b>";
    el.querySelector("b").textContent = src;
  } else {
    const t = $("target").value;
    el.textContent = t === "auto" ? "Detect language" : LANG[flipLang(t)];
  }
}

function updateSwap() {
  const last = state.last;
  $("swap").disabled = !(last?.mode === "translate" && last.target) && $("target").value === "auto";
}

function swap() {
  const last = state.last;
  if (last?.mode === "translate" && last.target) {
    const target = flipLang(last.target);
    $("input").value = last.result;
    $("target").value = target;
    onInput();
    run({ text: last.result, target });
  } else if ($("target").value !== "auto") {
    $("target").value = flipLang($("target").value);
    updateSource();
    saveDraft();
  }
}

// ---------- history ----------

async function renderHistory() {
  const [{ [HISTORY_KEY]: list = [] }, settings] = await Promise.all([
    chrome.storage.local.get(HISTORY_KEY),
    loadSettings(),
  ]);
  $("clearHistory").hidden = list.length === 0;
  $("historyEmpty").hidden = list.length > 0;
  $("historyNote").textContent = settings.historyEnabled
    ? "Your recent translations and corrections will appear here."
    : "History is turned off. You can enable it in Settings.";
  hydrate($("historyEmpty"));

  const ul = $("historyList");
  ul.innerHTML = "";
  for (const entry of list) {
    const li = document.createElement("li");
    li.innerHTML = '<div class="h-meta"><span class="badge"></span><span></span></div>'
      + '<div class="h-text"></div><div class="h-result"></div>';
    li.querySelector(".badge").textContent = {
      translate: `→ ${LANG[entry.target] || entry.target}`,
      correct: "Grammar",
      rewrite: `Rewrite · ${Styles.rewriteLabel(entry)}`,
      lookup: "Dictionary",
    }[entry.mode] || entry.mode;
    li.querySelector(".h-meta span:last-child").textContent = timeAgo(entry.at);
    li.querySelector(".h-text").textContent = entry.text;
    li.querySelector(".h-result").textContent = entry.result;
    li.onclick = () => openEntry(entry);
    ul.appendChild(li);
  }
}

function openEntry(entry) {
  showView("work");
  if (entry.mode === "rewrite" && entry.tone) setTone(entry.tone);
  setTab(tabOf(entry.mode));
  $("input").value = entry.text;
  if (entry.mode === "translate") $("target").value = entry.target || "auto";
  onInput();
  showResult({ ...entry, auto: false });
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString();
}

// ---------- status ----------

async function checkStatus() {
  const info = await chrome.runtime.sendMessage({ type: "lingonest:info" });
  const dot = $("statusDot"), text = $("statusText"), action = $("statusAction");
  if (info?.ok) {
    dot.className = "dot ok";
    text.textContent = `Connected · ${info.model}`;
    action.hidden = true;
    if (info.max_input_chars) { state.maxChars = info.max_input_chars; updateCount(); }
  } else {
    dot.className = "dot err";
    text.textContent = info?.message || "Groq unreachable";
    action.hidden = !info?.needsSetup;
  }
}

// ---------- input & draft ----------

function updateCount() {
  const n = $("input").value.length;
  const count = $("count");
  count.textContent = n ? `${n.toLocaleString()} / ${state.maxChars.toLocaleString()}` : "";
  count.classList.toggle("over", n > state.maxChars);
  $("clear").hidden = n === 0;
  $("run").disabled = Boolean(state.port) || n === 0 || n > state.maxChars;
}

function onInput() {
  updateCount();
  saveDraft();
}

function saveDraft() {
  chrome.storage.session.set({
    [DRAFT_KEY]: { tab: state.tab, text: $("input").value, target: $("target").value,
      tone: $("tone").value },
  });
}

async function restoreDraft() {
  const { [DRAFT_KEY]: d } = await chrome.storage.session.get(DRAFT_KEY);
  if (d) {
    $("input").value = d.text || "";
    $("target").value = d.target || "auto";
    setTone(d.tone || "formal");
    state.tab = MODE[d.tab] ? d.tab : "translate";
  }
  updateToneHint();
  setTab(state.tab);
  updateCount();
  $("input").focus();
}

// ---------- tones ----------

const option = (value, label) => Object.assign(document.createElement("option"), { value, textContent: label });

// Presets, then "My styles", then "+ New style…". Keeps the selection when it still exists.
function fillTones() {
  const select = $("tone"), keep = state.tone;
  select.innerHTML = "";
  for (const t of TONES) select.appendChild(option(t.id, t.label));
  if (state.styles.length) {
    const group = Object.assign(document.createElement("optgroup"), { label: "My styles" });
    for (const s of state.styles) group.appendChild(option(Styles.PREFIX + s.id, s.name));
    select.appendChild(group);
  }
  select.appendChild(option(NEW_STYLE, "+ New style…"));
  setTone(keep);
}

// Selects a tone or style value, falling back to Formal when it no longer exists.
function setTone(value) {
  const select = $("tone");
  select.value = value;
  if (select.value !== value || value === NEW_STYLE) select.value = "formal";
  state.tone = select.value;
  updateToneHint();
}

function updateToneHint() {
  const value = $("tone").value;
  const style = state.styles.find((s) => Styles.PREFIX + s.id === value);
  $("toneHint").textContent = style ? style.instruction : TONES.find((t) => t.id === value)?.hint || "";
  $("toneHint").title = $("toneHint").textContent;
}

async function loadStyles() {
  state.styles = Styles.fromStorage(await chrome.storage.sync.get(null));
  fillTones();
}

// ---------- wiring ----------

document.head.appendChild(Object.assign(document.createElement("style"), { textContent: Lookup.CSS }));
hydrate();
fillTones();
for (const b of document.querySelectorAll("[data-tab]")) {
  b.addEventListener("click", () => { setTab(b.dataset.tab); $("input").focus(); });
}
$("historyBtn").addEventListener("click", () => showView(state.view === "history" ? "work" : "history"));
$("back").addEventListener("click", () => showView("work"));
$("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("statusAction").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("run").addEventListener("click", () => run());
$("retry").addEventListener("click", () => {
  const last = state.last;
  if (!last) return;
  if (last.mode === "lookup") return runLookup(last.text);
  run({ retry: true, text: last.text, target: last.auto ? "auto" : last.target, tone: last.tone,
    style: last.style ? { style: last.style, styleName: last.styleName } : undefined });
});
$("explain").addEventListener("click", explain);
$("swap").addEventListener("click", swap);
$("clear").addEventListener("click", () => {
  $("input").value = "";
  clearOutput();
  onInput();
  $("input").focus();
});
$("copy").addEventListener("click", async () => {
  if (!state.last) return;
  await navigator.clipboard.writeText(state.last.result);
  $("copy").innerHTML = svg("check");
  $("copy").classList.add("done");
});
$("target").addEventListener("change", () => {
  if (state.last) clearOutput();
  updateSource();
  updateSwap();
  saveDraft();
});
$("input").addEventListener("input", onInput);
$("tone").addEventListener("change", () => {
  if ($("tone").value === NEW_STYLE) {
    $("tone").value = state.tone;
    chrome.tabs.create({ url: chrome.runtime.getURL("options.html#styles") });
    return;
  }
  state.tone = $("tone").value;
  updateToneHint();
  if (state.last?.mode === "rewrite") clearOutput();
  saveDraft();
});
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
});
$("clearHistory").addEventListener("click", async () => {
  await chrome.storage.local.remove(HISTORY_KEY);
  renderHistory();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && Object.keys(changes).some((k) => k.startsWith(Styles.PREFIX))) loadStyles();
});
loadStyles().then(restoreDraft);
checkStatus();
