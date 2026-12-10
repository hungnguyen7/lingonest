// The "new version" strip at the top of the popup and the settings page.
import { UPDATE_KEY, ZIP_URL, isNewer } from "./update.js";

export async function showUpdateBanner(before) {
  const { [UPDATE_KEY]: latest } = await chrome.storage.local.get(UPDATE_KEY);
  if (!isNewer(latest, chrome.runtime.getManifest().version)) return;
  const bar = document.createElement("div");
  bar.className = "update-banner";
  bar.setAttribute("role", "status");
  const text = document.createElement("p");
  const b = document.createElement("b");
  b.textContent = `LingoNest ${latest} is available.`;
  text.append(b, " Download it, unzip it over your LingoNest folder, then click ⟳ on LingoNest in the extensions page.");
  const actions = document.createElement("div");
  const button = (label, url, primary) => {
    const el = Object.assign(document.createElement("button"),
      { type: "button", className: `btn sm${primary ? " primary" : ""}`, textContent: label });
    el.addEventListener("click", () => chrome.tabs.create({ url }));
    return el;
  };
  actions.append(button("Download", ZIP_URL, true),
    button("Open extensions page", `chrome://extensions/?id=${chrome.runtime.id}`));
  bar.append(text, actions);
  before.before(bar);
}
