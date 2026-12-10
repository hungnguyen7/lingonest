// Records the shortcuts video on the landing page: assigning shortcuts in
// chrome://extensions/shortcuts, then using each one on the demo page, with Groq for real.
//   node shortcuts.mjs   →  site/media/shortcuts.mp4 and shortcuts-poster.jpg
//
// Headless Chromium assigns shortcuts but does not fire extension commands when the keys
// are pressed, so on the demo page the script shows the keys and then runs what the
// command runs (background.js run(): inject the content scripts, send lingonest:run).
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const keyFile = process.env.GROQ_KEY_FILE || `${process.env.HOME}/.config/lingonest-demo.key`;
const key = readFileSync(keyFile, "utf8").match(/gsk_[A-Za-z0-9]+/)?.[0];
if (!key) throw new Error(`no Groq key (gsk_...) in ${keyFile}`);
const work = mkdtempSync(join(tmpdir(), "lingonest-shortcuts-"));
const ext = join(work, "ext"), out = join(work, "frames");

// Same throwaway copy as record.mjs: open shadow roots so the script can find the panel.
cpSync(join(repo, "extension"), ext, { recursive: true, filter: (p) => !/node_modules|tests/.test(p) });
for (const f of ["bubble.js", "content.js"]) {
  const p = join(ext, f);
  writeFileSync(p, readFileSync(p, "utf8").replaceAll('mode: "closed"', 'mode: "open"'));
}
// The files background.js injects for a command, read from it so they stay in step.
const runFiles = JSON.parse(readFileSync(join(repo, "extension/background.js"), "utf8")
  .match(/files: (\["ui\/icons\.js"[^\]]*\])/s)[1].replace(/\s+/g, " "));

const page = readFileSync(join(here, "page/index.html"));
const web = createServer((_, res) => { res.setHeader("content-type", "text/html"); res.end(page); }).listen(8240, "127.0.0.1");

const size = { width: 960, height: 600 };
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: true, viewport: size, deviceScaleFactor: 2, colorScheme: "light",
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
await sw.evaluate((k) => chrome.storage.local.set({ llmKey: k }), key);
for (const pg of ctx.pages()) if (pg.url().startsWith("chrome-extension://")) await pg.close();
const p = ctx.pages()[0] ?? await ctx.newPage();

// A fake cursor, and a key cap banner for the keys being pressed.
const overlay = () => {
  if (document.getElementById("demo-cursor")) return;
  const c = document.createElement("div");
  c.id = "demo-cursor";
  // Built without innerHTML: chrome:// pages only accept TrustedHTML.
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
  for (const [a, v] of [["width", 22], ["height", 22], ["viewBox", "0 0 24 24"]]) svg.setAttribute(a, v);
  for (const [a, v] of [["d", "M4 2l15 11-6.5 1.2L16 21l-3 1.3-3.4-6.6L4 20z"], ["fill", "#111"], ["stroke", "#fff"],
    ["stroke-width", "1.5"], ["stroke-linejoin", "round"]]) path.setAttribute(a, v);
  svg.appendChild(path); c.appendChild(svg);
  Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none",
    transform: `translate(${window.__cx ?? 480}px,${window.__cy ?? 300}px)`, transition: "scale .1s", transformOrigin: "4px 2px" });
  document.documentElement.appendChild(c);
  addEventListener("mousemove", (e) => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`; }, true);
  addEventListener("mousedown", () => { c.style.scale = ".85"; }, true);
  addEventListener("mouseup", () => { c.style.scale = "1"; }, true);
  const k = document.createElement("div");
  k.id = "demo-keys";
  Object.assign(k.style, { position: "fixed", left: "50%", bottom: "28px", transform: "translateX(-50%)",
    zIndex: "2147483646", pointerEvents: "none", display: "flex", gap: "8px", alignItems: "center",
    padding: "10px 16px", borderRadius: "14px", background: "rgba(17,24,39,.88)", color: "#fff",
    font: "600 16px system-ui,-apple-system,Segoe UI,Roboto,sans-serif", opacity: "0", transition: "opacity .2s" });
  document.documentElement.appendChild(k);
};
async function showKeys(keys, label) {
  await p.evaluate(overlay);
  await p.evaluate(([keys, label]) => {
    const k = document.getElementById("demo-keys");
    const el = (tag, text, css) => Object.assign(document.createElement(tag), { textContent: text, style: css || "" });
    k.replaceChildren();
    keys.split("+").forEach((t, i) => {
      if (i) k.append(el("span", "+"));
      k.append(el("kbd", t, "font:600 15px system-ui,sans-serif;background:#fff;color:#111;border-radius:7px;padding:4px 10px;box-shadow:0 2px 0 #9ca3af"));
    });
    if (label) k.append(el("span", label, "margin-left:8px;font-weight:500"));
    k.style.opacity = "1";
    clearTimeout(window.__keysTimer);
    window.__keysTimer = setTimeout(() => { k.style.opacity = "0"; }, 1800);
  }, [keys, label]);
}

mkdirSync(out, { recursive: true });
const cdp = await ctx.newCDPSession(p);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  frames.push({ data: f.data, t: f.metadata.timestamp });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
const startCast = () => cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1200, everyNthFrame: 1 });
const wait = (ms) => p.waitForTimeout(ms);
async function moveTo(x, y, steps = 28) { await p.mouse.move(x, y, { steps }); await p.evaluate(([x, y]) => { window.__cx = x; window.__cy = y; }, [x, y]); }
async function clickAt(x, y) { await moveTo(x, y); await wait(150); await p.mouse.down(); await wait(80); await p.mouse.up(); }
async function center(loc) {
  await loc.waitFor({ state: "visible", timeout: 20000 });
  const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2];
}
async function clickLoc(loc) { const [x, y] = await center(loc); await clickAt(x, y); }

// ---- Part 1: assign the shortcuts -------------------------------------------------------
const SHORTCUTS = [
  ["Translate the selected text", "Alt+Shift+T"],
  ["Fix grammar of the selected text", "Alt+Shift+G"],
  ["Look up the selected word", "Alt+Shift+L"],
  ["Translate the selection and replace it in place", "Alt+Shift+R"],
  ["Fix grammar of the selection and replace it in place", "Alt+Shift+F"],
];
await p.goto("chrome://extensions/shortcuts");
await p.locator("cr-shortcut-input").first().waitFor();
await p.evaluate(overlay);
await startCast();
await wait(1200);
for (const [command, keys] of SHORTCUTS) {
  const input = p.locator(`cr-shortcut-input:has(cr-input[aria-label="Shortcut ${command} for LingoNest"])`);
  await input.scrollIntoViewIfNeeded();
  await clickLoc(input.locator("#edit"));
  await wait(400);
  await showKeys(keys);
  await p.keyboard.press(keys);
  await wait(900);
}
const set = await sw.evaluate(() => chrome.commands.getAll());
console.log("shortcuts:", set.filter((c) => c.shortcut).map((c) => `${c.name}=${c.shortcut}`).join(", "));
await wait(1200);

// ---- Part 2: use them on the demo page ---------------------------------------------------
await p.goto("http://127.0.0.1:8240/");
await p.evaluate(overlay);
await wait(800);

const COMMANDS = { translate: ["translate", false], correct: ["correct", false], lookup: ["lookup", false],
  "translate-replace": ["translate", true], "correct-replace": ["correct", true] };
async function press(command, keys, label) {
  await showKeys(keys, label);
  await wait(350);
  const [mode, inplace] = COMMANDS[command];
  await sw.evaluate(async ([mode, inplace, files]) => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, files });
    await chrome.tabs.sendMessage(tab.id, { type: "lingonest:run", mode, inplace }, { frameId: 0 });
  }, [mode, inplace, runFiles]);
}
const panel = p.locator("lingonest-panel");
const resultShown = () => panel.locator('button[title="Try again"]').waitFor({ state: "visible", timeout: 60000 });
async function closePanel() { await clickLoc(panel.locator("button.x")); await wait(600); }
async function selectText(id, start, end) {
  const r = await p.evaluate(([id, start, end]) => {
    const t = document.getElementById(id).firstChild, range = document.createRange();
    range.setStart(t, start ?? 0); range.setEnd(t, end ?? t.length);
    const rs = [...range.getClientRects()]; const a = rs[0], z = rs[rs.length - 1];
    return { x1: a.left + 1, y1: a.top + a.height / 2, x2: z.right - 1, y2: z.top + z.height / 2 };
  }, [id, start, end]);
  await moveTo(r.x1, r.y1, 30); await wait(150);
  await p.mouse.down(); await p.mouse.move(r.x2, r.y2, { steps: 35 }); await p.mouse.up();
  await wait(500);
}
async function selectAllIn(sel) {
  const [x, y] = await center(p.locator(sel));
  await clickAt(x, y); await wait(250);
  await showKeys("Ctrl+A"); await p.keyboard.press("Control+A"); await wait(600);
}

// Translate a paragraph.
await selectText("article");
await press("translate", "Alt+Shift+T", "Dịch");
await resultShown(); await wait(2600);
await closePanel();

// Look up a word.
const article = await p.evaluate(() => document.getElementById("article").textContent);
const w = article.indexOf("payment");
const wr = await p.evaluate(([s, e]) => {
  const t = document.getElementById("article").firstChild, range = document.createRange();
  range.setStart(t, s); range.setEnd(t, e);
  const b = range.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
}, [w, w + "payment".length]);
await moveTo(wr.x, wr.y, 30); await wait(200);
await p.mouse.dblclick(wr.x, wr.y); await wait(600);
await press("lookup", "Alt+Shift+L", "Tra từ");
await panel.locator("text=Translate instead").waitFor({ state: "visible", timeout: 60000 });
await wait(3000);
await closePanel();

// Fix grammar in the email draft, in the panel.
await selectAllIn("#email");
await press("correct", "Alt+Shift+G", "Sửa ngữ pháp");
await resultShown(); await wait(2800);
await closePanel();

// Write Vietnamese in the reply box, translate it in place.
await clickLoc(p.locator("#reply")); await wait(250);
await p.keyboard.type("Dạ em sẽ gửi bản kế hoạch mới cho cả nhóm trước 5 giờ chiều nay ạ.", { delay: 40 });
await wait(400);
await showKeys("Ctrl+A"); await p.keyboard.press("Control+A"); await wait(600);
const before = await p.inputValue("#reply");
await press("translate-replace", "Alt+Shift+R", "Dịch và thay luôn");
await p.waitForFunction((b) => document.getElementById("reply").value !== b, before, { timeout: 60000 });
await wait(2400);

// Fix the email's grammar in place.
await selectAllIn("#email");
const draft = await p.inputValue("#email");
await press("correct-replace", "Alt+Shift+F", "Sửa và thay luôn");
await p.waitForFunction((b) => document.getElementById("email").value !== b, draft, { timeout: 60000 });
await wait(2800);
console.log("reply:", await p.inputValue("#reply"));
console.log("email:", await p.inputValue("#email"));

await cdp.send("Page.stopScreencast");
let list = "";
frames.forEach((f, i) => {
  const name = `f${String(i).padStart(5, "0")}.jpg`;
  writeFileSync(`${out}/${name}`, Buffer.from(f.data, "base64"));
  const d = i + 1 < frames.length ? Math.min(frames[i + 1].t - f.t, 1.5) : 1; // no long gap at the page switch
  list += `file '${name}'\nduration ${d.toFixed(3)}\n`;
});
list += `file 'f${String(frames.length - 1).padStart(5, "0")}.jpg'\n`;
writeFileSync(`${out}/list.txt`, list);
await ctx.close();
web.close();

const media = join(repo, "site/media");
const ff = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a], { cwd: out, stdio: "inherit" });
ff("-f", "concat", "-safe", "0", "-i", "list.txt", "-fps_mode", "cfr", "-r", "30",
  "-vf", "scale=1280:800:flags=lanczos,format=yuv420p", "-an", "-c:v", "libx264", "-crf", "27",
  "-preset", "veryslow", "-movflags", "+faststart", join(media, "shortcuts.mp4"));
ff("-sseof", "-1", "-i", join(media, "shortcuts.mp4"), "-frames:v", "1", "-q:v", "4", join(media, "shortcuts-poster.jpg"));
rmSync(work, { recursive: true, force: true });
console.log(`${frames.length} frames → site/media/shortcuts.mp4`);
