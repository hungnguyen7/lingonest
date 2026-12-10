import { DEFAULTS, buildHeaders, loadSettings, normalizeServerUrl, originPattern } from "./lib/settings.js";

const form = document.getElementById("form");
const status = document.getElementById("status");
const fields = Object.keys(DEFAULTS);

const show = (text, cls = "") => { status.textContent = text; status.className = cls; };

const read = (k) => {
  const el = document.getElementById(k);
  return el.type === "checkbox" ? el.checked : el.value.trim();
};
const write = (k, v) => {
  const el = document.getElementById(k);
  if (el.type === "checkbox") el.checked = v; else el.value = v;
};

loadSettings().then((s) => {
  for (const k of fields) write(k, s[k]);
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const s = Object.fromEntries(fields.map((k) => [k, read(k)]));
  try {
    s.serverUrl = normalizeServerUrl(s.serverUrl);
  } catch (err) {
    return show(err.message, "err");
  }

  // Must be called directly in the click handler (user gesture), before other awaits.
  const granted = await chrome.permissions.request({ origins: [originPattern(s.serverUrl)] });
  if (!granted) return show("Permission denied: LingoNest needs access to the server URL.", "err");

  await chrome.storage.local.set(s);
  document.getElementById("serverUrl").value = s.serverUrl;
  show("Saved. Testing connection…");

  try {
    const res = await fetch(`${s.serverUrl}/v1/info`, { headers: buildHeaders(s), redirect: "manual" });
    if (res.type === "opaqueredirect") throw new Error("Redirected: Cloudflare Access is probably on, set the service token.");
    if (res.status === 401) throw new Error("Invalid API token.");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    show(`Connected ✓\nModel: ${info.model} · Server v${info.version} · Max ${info.max_input_chars} chars`, "ok");
  } catch (err) {
    show(`Saved, but the connection test failed: ${err.message}`, "err");
  }
});
