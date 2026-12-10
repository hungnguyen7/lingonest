import { DEFAULTS, SERVER_KEYS, loadSettings, normalizeServerUrl, originPattern } from "./lib/settings.js";
import { HISTORY_KEY } from "./lib/history.js";

const { svg, hydrate } = globalThis.LingoIcons;
const $ = (id) => document.getElementById(id);
const fields = Object.keys(DEFAULTS);
const COMMAND_LABELS = {
  translate: "Translate selection",
  correct: "Fix grammar of selection",
  lookup: "Look up selected word",
  "translate-replace": "Translate and replace in place",
  "correct-replace": "Fix grammar and replace in place",
};

const read = (k) => {
  const el = $(k);
  return el.type === "checkbox" ? el.checked : el.value.trim();
};
const write = (k, v) => {
  const el = $(k);
  if (el.type === "checkbox") el.checked = v; else el.value = v;
};

function showStatus(kind, icon, html) {
  const box = $("status");
  box.className = `status ${kind}`;
  box.innerHTML = `${svg(icon)}<div>${html}</div>`;
  box.hidden = false;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- load ----------

hydrate();
$("version").textContent = `v${chrome.runtime.getManifest().version}`;

const syncBlocklistRow = () => { $("blocklistRow").hidden = !$("selectionBubble").checked; };
$("selectionBubble").addEventListener("change", syncBlocklistRow);

loadSettings().then((s) => {
  for (const k of fields) write(k, s[k]);
  syncBlocklistRow();
  if (s.cfClientId) $("cfDetails").open = true;
});

chrome.commands.getAll().then((commands) => {
  const ul = $("shortcuts");
  for (const c of commands) {
    if (!COMMAND_LABELS[c.name]) continue;
    const li = document.createElement("li");
    li.innerHTML = "<span></span>";
    li.firstChild.textContent = COMMAND_LABELS[c.name];
    const keys = document.createElement("span");
    if (c.shortcut) {
      keys.className = "keys";
      for (const k of c.shortcut.split("+")) {
        const kbd = document.createElement("kbd");
        kbd.textContent = k;
        keys.appendChild(kbd);
      }
    } else {
      keys.className = "unset";
      keys.textContent = "Not set";
    }
    li.appendChild(keys);
    ul.appendChild(li);
  }
});

// ---------- interactions ----------

function revealToggle(buttonId, inputId, noun) {
  $(buttonId).addEventListener("click", () => {
    const input = $(inputId);
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    $(buttonId).innerHTML = svg(show ? "eyeOff" : "eye");
    $(buttonId).setAttribute("aria-label", `${show ? "Hide" : "Show"} ${noun}`);
  });
}
revealToggle("revealToken", "apiToken", "token");
revealToggle("revealKey", "llmKey", "key");

$("editShortcuts").addEventListener("click", () => {
  // Firefox 137+ has its own page for this; extensions cannot open about:addons themselves.
  if (chrome.commands.openShortcutSettings) return chrome.commands.openShortcutSettings();
  if (/Firefox\//.test(navigator.userAgent)) {
    $("saveNote").textContent = "Open about:addons → ⚙ → Manage Extension Shortcuts.";
    return;
  }
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

$("clearHistory").addEventListener("click", async () => {
  await chrome.storage.local.remove(HISTORY_KEY);
  $("saveNote").textContent = "History cleared.";
});

// Preferences save immediately; server fields save with the button.
const PREFERENCE_KEYS = fields.filter((k) => !SERVER_KEYS.includes(k));

// Keep preferences in sync with changes made elsewhere (popup, the bubble's
// "Don't show on this site"), unless the user is editing that field right now.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const k of PREFERENCE_KEYS) {
    if (changes[k] && document.activeElement !== $(k)) write(k, changes[k].newValue ?? DEFAULTS[k]);
  }
  syncBlocklistRow();
});

for (const k of PREFERENCE_KEYS) {
  $(k).addEventListener("change", async () => {
    await chrome.storage.local.set({ [k]: read(k) });
    $("saveNote").textContent = "Preferences saved.";
  });
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const s = Object.fromEntries(SERVER_KEYS.map((k) => [k, read(k)]));
  if (!s.serverUrl || !s.apiToken) {
    return showStatus("err", "alert", "Enter the server URL and the API token.");
  }
  try {
    s.serverUrl = normalizeServerUrl(s.serverUrl);
  } catch (err) {
    return showStatus("err", "alert", escapeHtml(err.message));
  }

  // Must be called directly in the submit handler (user gesture), before other awaits.
  const granted = await chrome.permissions.request({ origins: [originPattern(s.serverUrl)] });
  if (!granted) {
    return showStatus("err", "alert", "Permission denied: LingoNest needs access to the server URL.");
  }

  await chrome.storage.local.set(s);
  write("serverUrl", s.serverUrl);
  $("save").disabled = true;
  showStatus("busy", "server", "Saved. Testing connection…");

  const info = await chrome.runtime.sendMessage({ type: "lingonest:info" });
  $("save").disabled = false;
  if (info?.ok && info.llm_key_required && !s.llmKey.trim()) {
    showStatus("err", "alert", "<b>Saved, but this server needs your Groq API key.</b> Enter it above and save again.");
  } else if (info?.ok && info.llm_key_ok === false) {
    showStatus("err", "alert", "<b>Saved, but Groq rejected this key.</b> Check the Groq API key.");
  } else if (info?.ok) {
    showStatus("ok", "check",
      `<b>Connected.</b> Model <b>${escapeHtml(info.model)}</b> · server v${escapeHtml(info.version)}`
      + (info.llm_key_ok ? " · Groq key OK" : "")
      + ` · up to ${Number(info.max_input_chars).toLocaleString()} characters`);
  } else {
    showStatus("err", "alert", `<b>Saved, but the connection failed.</b> ${escapeHtml(info?.message || "Unknown error")}`);
  }
});

// ---------- rewrite styles ----------

const Styles = globalThis.LingoStyles;
let styles = [];
let editingId = null; // id being edited, or null for a new style

function renderStyles() {
  const ul = $("styleList");
  ul.innerHTML = "";
  for (const s of styles) {
    const li = document.createElement("li");
    li.innerHTML = '<div><div class="row-title"></div><div class="style-text"></div></div>'
      + '<span class="row-actions"></span>';
    li.querySelector(".row-title").textContent = s.name;
    li.querySelector(".style-text").textContent = s.instruction;
    const actions = li.querySelector(".row-actions");
    const edit = Object.assign(document.createElement("button"),
      { type: "button", className: "btn ghost sm", textContent: "Edit" });
    edit.addEventListener("click", () => openEditor(s));
    const del = Object.assign(document.createElement("button"),
      { type: "button", className: "btn ghost sm danger", innerHTML: svg("trash", 14) });
    del.setAttribute("aria-label", `Delete ${s.name}`);
    del.addEventListener("click", async () => {
      await chrome.storage.sync.remove(Styles.PREFIX + s.id);
      if (editingId === s.id) closeEditor();
    });
    actions.append(edit, del);
    ul.appendChild(li);
  }
  $("stylesEmpty").hidden = styles.length > 0;
}

function updateCount() {
  const n = Styles.chars($("styleInstruction").value.trim());
  $("styleCount").textContent = n;
  $("styleCount").parentElement.style.color = n > Styles.LIMITS.instruction ? "var(--danger)" : "";
}

function openEditor(style = null) {
  editingId = style?.id ?? null;
  $("styleName").value = style?.name ?? "";
  $("styleInstruction").value = style?.instruction ?? "";
  $("styleError").hidden = true;
  $("styleEditor").hidden = false;
  $("styleNew").hidden = true;
  updateCount();
  $("styleName").focus();
}

function closeEditor() {
  editingId = null;
  $("styleEditor").hidden = true;
  $("styleNew").hidden = false;
}

async function saveStyle() {
  const draft = { name: $("styleName").value, instruction: $("styleInstruction").value };
  const error = Styles.validateStyle(draft, styles.length, editingId === null);
  if (error) {
    $("styleError").innerHTML = svg("alert");
    $("styleError").append(error);
    $("styleError").hidden = false;
    return;
  }
  const old = styles.find((s) => s.id === editingId);
  const style = old ? { ...old, name: draft.name.trim(), instruction: draft.instruction.trim() }
    : Styles.newStyle(draft);
  await chrome.storage.sync.set({ [Styles.PREFIX + style.id]: style });
  closeEditor();
  $("saveNote").textContent = "Style saved.";
}

async function loadStyles() {
  styles = Styles.fromStorage(await chrome.storage.sync.get(null));
  renderStyles();
}

$("styleMax").textContent = Styles.LIMITS.instruction;
$("styleNew").addEventListener("click", () => openEditor());
$("styleCancel").addEventListener("click", closeEditor);
$("styleSave").addEventListener("click", saveStyle);
$("styleInstruction").addEventListener("input", updateCount);
// Enter in the name field saves the style instead of submitting the server form.
$("styleName").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); saveStyle(); }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && Object.keys(changes).some((k) => k.startsWith(Styles.PREFIX))) loadStyles();
});
loadStyles().then(() => {
  if (location.hash === "#styles") {
    $("styles").scrollIntoView({ block: "start" });
    openEditor();
  }
});
