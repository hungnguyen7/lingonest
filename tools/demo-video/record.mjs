// Records the landing page demo video: Chrome with the extension, the demo page, a local
// LingoNest server that calls Groq for real. See README.md in this folder.
//   node record.mjs   →  server/site/media/demo.mp4 and demo-poster.jpg
import { chromium } from "playwright-core";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const keyFile = process.env.GROQ_KEY_FILE || `${process.env.HOME}/.config/lingonest-demo.key`;
const key = readFileSync(keyFile, "utf8").match(/gsk_[A-Za-z0-9]+/)?.[0];
if (!key) throw new Error(`no Groq key (gsk_...) in ${keyFile}`);
const work = mkdtempSync(join(tmpdir(), "lingonest-demo-"));
const ext = join(work, "ext"), out = join(work, "frames");

// The extension, with open shadow roots so the script can find the panel's buttons.
// It looks the same; only this throwaway copy is changed.
cpSync(join(repo, "extension"), ext, { recursive: true, filter: (p) => !/node_modules|tests/.test(p) });
for (const f of ["bubble.js", "content.js"]) {
  const p = join(ext, f);
  writeFileSync(p, readFileSync(p, "utf8").replaceAll('mode: "closed"', 'mode: "open"'));
}

// The demo page, and a LingoNest server on Groq whose key comes from the extension.
const page = readFileSync(join(here, "page/index.html"));
const web = createServer((_, res) => { res.setHeader("content-type", "text/html"); res.end(page); }).listen(8240, "127.0.0.1");
const python = join(repo, "server/.venv/bin/python");
const server = spawn(python, ["-m", "uvicorn", "app.main:build_from_env", "--factory", "--host", "127.0.0.1", "--port", "8234"], {
  cwd: join(repo, "server"), stdio: "ignore",
  env: { ...process.env, API_TOKEN: "demotok", LLM_BASE_URL: "https://api.groq.com/openai/v1",
    LLM_MODEL: "openai/gpt-oss-120b", LLM_KEY_FROM_CLIENT: "true" },
});
for (let i = 0; ; i++) {
  try { if ((await fetch("http://127.0.0.1:8234/health")).ok) break; } catch {}
  if (i > 50) throw new Error("the local server did not start (server/.venv missing?)");
  await new Promise((r) => setTimeout(r, 200));
}
const size = { width: 960, height: 600 };
// Full Chromium: the default headless shell cannot load extensions.
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: true, viewport: size, deviceScaleFactor: 2, colorScheme: "light",
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
const id = sw.url().split("/")[2];
const o = await ctx.newPage();
await o.goto(`chrome-extension://${id}/options.html`);
await o.fill("#serverUrl", "http://127.0.0.1:8234");
await o.fill("#apiToken", "demotok");
await o.fill("#llmKey", key);
await o.click("#save");
await o.waitForFunction(() => !document.querySelector("#status").className.includes("busy"), null, { timeout: 20000 });
console.log("settings:", (await o.textContent("#status")).trim().slice(0, 80));
await o.close();
for (const pg of ctx.pages()) if (pg.url().startsWith("chrome-extension://")) await pg.close();

const p = await ctx.newPage();
await p.addInitScript(() => {
  addEventListener("DOMContentLoaded", () => {
    const c = document.createElement("div");
    c.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.3-3.4-6.6L4 20z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
    Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none",
      transform: "translate(480px,300px)", transition: "scale .1s", transformOrigin: "4px 2px" });
    document.documentElement.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`; }, true);
    addEventListener("mousedown", () => { c.style.scale = ".85"; }, true);
    addEventListener("mouseup", () => { c.style.scale = "1"; }, true);
  });
});
await p.goto("http://127.0.0.1:8240/");
// Record CDP screencast frames at device resolution (Playwright's recorder uses CSS pixels).
mkdirSync(out, { recursive: true });
const cdp = await ctx.newCDPSession(p);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  frames.push({ data: f.data, t: f.metadata.timestamp });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1200, everyNthFrame: 1 });
const wait = (ms) => p.waitForTimeout(ms);
let pos = { x: 480, y: 300 };
async function moveTo(x, y, steps = 28) { await p.mouse.move(x, y, { steps }); pos = { x, y }; }
async function clickAt(x, y) { await moveTo(x, y); await wait(150); await p.mouse.down(); await wait(80); await p.mouse.up(); }
async function center(sel) {
  const l = p.locator(sel).first(); await l.waitFor({ state: "visible", timeout: 20000 });
  const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2];
}
async function clickSel(sel) { const [x, y] = await center(sel); await clickAt(x, y); }
const done = () => p.locator('lingonest-panel button[title="Try again"]').waitFor({ state: "visible", timeout: 60000 });

await wait(1200);
// Scene 1: translate a paragraph.
const r = await p.evaluate(() => {
  const t = document.getElementById("article").firstChild, range = document.createRange();
  range.setStart(t, 0); range.setEnd(t, t.length);
  const rs = [...range.getClientRects()]; const a = rs[0], z = rs[rs.length - 1];
  return { x1: a.left + 1, y1: a.top + a.height / 2, x2: z.right - 1, y2: z.top + z.height / 2 };
});
await moveTo(r.x1, r.y1, 35); await wait(200);
await p.mouse.down(); await p.mouse.move(r.x2, r.y2, { steps: 45 }); await p.mouse.up();
await wait(700);
await clickSel("lingonest-bubble button.logo");
await done(); await wait(3000);
await clickSel("lingonest-panel button.x"); await wait(700);

// Scene 2: write Vietnamese, replace it with English in place.
await clickSel("#reply"); await wait(300);
await p.keyboard.type("Dạ em sẽ cập nhật lại kế hoạch và gửi cho cả nhóm trước 5 giờ chiều nay ạ.", { delay: 45 });
await wait(500);
const [rx, ry] = await center("#reply");
await moveTo(rx - 150, ry - 18); await p.mouse.click(rx - 150, ry - 18, { clickCount: 3 });
await wait(700);
await clickSel("lingonest-bubble button.logo");
await done(); await wait(1800);
await clickSel("lingonest-panel button.btn.primary"); await wait(2500);

// Scene 3: fix grammar in the email draft.
const [ex, ey] = await center("#email");
await moveTo(ex - 120, ey - 20); await p.mouse.click(ex - 120, ey - 20, { clickCount: 3 });
await wait(700);
await clickSel("lingonest-bubble button.logo");
await wait(900);
await clickSel('lingonest-panel button[data-tab="correct"]');
await done(); await wait(3200);
await clickSel("lingonest-panel button.btn.primary"); await wait(2800);

await cdp.send("Page.stopScreencast");
// ffmpeg concat list: each frame lasts until the next one.
let list = "";
frames.forEach((f, i) => {
  const name = `f${String(i).padStart(5, "0")}.jpg`;
  writeFileSync(`${out}/${name}`, Buffer.from(f.data, "base64"));
  const d = i + 1 < frames.length ? frames[i + 1].t - f.t : 1;
  list += `file '${name}'\nduration ${d.toFixed(3)}\n`;
});
list += `file 'f${String(frames.length - 1).padStart(5, "0")}.jpg'\n`;
writeFileSync(`${out}/list.txt`, list);
await ctx.close();
server.kill(); web.close();

const media = join(repo, "server/site/media");
const ff = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a], { cwd: out, stdio: "inherit" });
ff("-f", "concat", "-safe", "0", "-i", "list.txt", "-fps_mode", "cfr", "-r", "30",
  "-vf", "scale=1280:800:flags=lanczos,format=yuv420p", "-an", "-c:v", "libx264", "-crf", "27",
  "-preset", "veryslow", "-movflags", "+faststart", join(media, "demo.mp4"));
ff("-ss", "7.5", "-i", join(media, "demo.mp4"), "-frames:v", "1", "-q:v", "4", join(media, "demo-poster.jpg"));
rmSync(work, { recursive: true, force: true });
console.log(`${frames.length} frames, ${(frames.at(-1).t - frames[0].t).toFixed(1)} s → server/site/media/demo.mp4`);
