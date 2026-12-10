// Styles for the in-page panel (inside a closed shadow root). Same tokens as
// styles/base.css; kept as a classic script so it can be injected with content.js.
globalThis.LingoPanelCSS = `
:host { all: initial; }
.panel {
  --bg: #ffffff; --surface: #fafafa; --surface-2: #f4f4f5; --border: #e4e4e7; --border-strong: #d4d4d8;
  --text: #18181b; --text-2: #52525b; --text-3: #a1a1aa;
  --accent: #0d9488; --accent-hover: #0f766e; --accent-soft: #f0fdfa; --accent-border: #99f6e4;
  --accent-text: #0f766e; --on-accent: #ffffff; --ring: 0 0 0 3px rgba(13,148,136,.25);
  --danger: #dc2626; --danger-soft: #fef2f2; --success: #16a34a;
  --del-bg: #fee2e2; --del-fg: #b91c1c; --ins-bg: #d1fae5; --ins-fg: #047857;

  position: fixed; z-index: 2147483647; width: 440px; max-width: calc(100vw - 16px);
  display: flex; flex-direction: column;
  font: 14px/1.55 "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: var(--text); background: var(--bg);
  border: 1px solid var(--border); border-radius: 14px;
  box-shadow: 0 16px 40px -12px rgba(0,0,0,.25), 0 4px 12px -4px rgba(0,0,0,.08);
  overflow: hidden; -webkit-font-smoothing: antialiased;
  animation: rise .16s cubic-bezier(.2,.8,.2,1);
}
@keyframes rise { from { opacity: 0; transform: translateY(6px) scale(.98); } }
@media (prefers-color-scheme: dark) {
  .panel {
    --bg: #18181b; --surface: #1f1f23; --surface-2: #27272a; --border: #2e2e33; --border-strong: #3f3f46;
    --text: #f4f4f5; --text-2: #a1a1aa; --text-3: #71717a;
    --accent: #2dd4bf; --accent-hover: #5eead4; --accent-soft: rgba(45,212,191,.08);
    --accent-border: rgba(45,212,191,.3); --accent-text: #5eead4; --on-accent: #042f2e;
    --danger: #f87171; --danger-soft: rgba(248,113,113,.1); --success: #4ade80;
    --del-bg: rgba(248,113,113,.16); --del-fg: #fca5a5; --ins-bg: rgba(74,222,128,.14); --ins-fg: #86efac;
    box-shadow: 0 16px 40px -12px rgba(0,0,0,.6);
  }
}
* { box-sizing: border-box; }
svg { flex-shrink: 0; }
[hidden] { display: none !important; }

header {
  display: flex; align-items: center; gap: 8px;
  height: 46px; padding: 0 8px 0 12px; border-bottom: 1px solid var(--border);
}
.tabs { display: flex; gap: 2px; padding: 3px; background: var(--surface-2); border-radius: 9px; }
.tabs button {
  display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px;
  font-family: inherit; font-size: 12.5px; font-weight: 500; line-height: 1;
  color: var(--text-2); background: transparent; border: 0; border-radius: 7px; cursor: pointer;
  transition: background .15s, color .15s, box-shadow .15s;
}
.tabs button:hover { color: var(--text); }
.tabs button[aria-selected="true"] {
  color: var(--text); background: var(--bg); box-shadow: 0 1px 2px rgba(0,0,0,.08), 0 0 0 1px var(--border);
}
.tabs button[aria-selected="true"] svg { color: var(--accent); }
.tabs button:focus-visible { outline: none; box-shadow: var(--ring); }
.subbar {
  display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 4px 12px 0 16px;
}
.logo svg { display: block; border-radius: 5px; }
.title { font-size: 12px; font-weight: 600; color: var(--text-2); text-transform: uppercase; letter-spacing: .04em; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.title .sub { color: var(--text-2); font-weight: 500; }
.chip {
  display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px;
  font-family: inherit; font-size: 12px; font-weight: 500; line-height: 1; color: var(--text-2);
  background: var(--surface-2); border: 0; border-radius: 999px; cursor: pointer;
  transition: background .15s, color .15s;
}
.chip:hover { color: var(--accent-text); background: var(--accent-soft); }
.tone {
  height: 28px; padding: 0 26px 0 10px; appearance: none; cursor: pointer;
  font-family: inherit; font-size: 12.5px; font-weight: 500; color: var(--text);
  background: var(--surface-2) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 7px center;
  border: 0; border-radius: 999px;
}
.tone:hover { color: var(--accent-text); }
.tone:focus-visible { outline: none; box-shadow: var(--ring); }
.badge {
  height: 20px; display: inline-flex; align-items: center; padding: 0 8px;
  font-size: 11px; font-weight: 600; border-radius: 999px;
  color: var(--accent-text); background: var(--accent-soft); border: 1px solid var(--accent-border);
}
.badge.ok { color: var(--success); border-color: transparent; }

.icon-btn {
  display: inline-grid; place-items: center; width: 30px; height: 30px; padding: 0;
  color: var(--text-2); background: transparent; border: 0; border-radius: 7px; cursor: pointer;
  transition: background .15s, color .15s;
}
.icon-btn:hover:not(:disabled) { color: var(--text); background: var(--surface-2); }
.icon-btn.done { color: var(--success); }
.icon-btn:focus-visible, .btn:focus-visible, .chip:focus-visible { outline: none; box-shadow: var(--ring); }

.scroll { max-height: 340px; overflow: auto; }
.body { padding: 6px 16px 14px; font-size: 15px; line-height: 1.6; white-space: pre-wrap; word-wrap: break-word; }
.note { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 13px; color: var(--text-2); }
.note svg { color: var(--success); }
del, ins { border-radius: 3px; padding: 0 1px; }
del { color: var(--del-fg); background: var(--del-bg); text-decoration: line-through; text-decoration-thickness: 1px; }
ins { color: var(--ins-fg); background: var(--ins-bg); text-decoration: none; }

.explain {
  margin: 0 12px 12px; padding: 10px 12px; font-size: 13px; line-height: 1.6; white-space: pre-wrap;
  background: var(--accent-soft); border: 1px solid var(--accent-border); border-radius: 10px;
}
.explain-head { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; font-size: 12px; font-weight: 600; color: var(--accent-text); }

.error-box {
  display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; font-size: 13px;
  color: var(--danger); background: var(--danger-soft); border-radius: 8px;
}
.error-box svg { margin-top: 2px; }

footer {
  display: flex; align-items: center; gap: 4px;
  padding: 8px 8px 8px 10px; border-top: 1px solid var(--border); background: var(--surface);
}
.spacer { flex: 1; }
.btn {
  display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px;
  font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1; color: var(--text);
  background: var(--bg); border: 1px solid var(--border-strong); border-radius: 7px; cursor: pointer;
  transition: background .15s, border-color .15s;
}
.btn:hover:not(:disabled) { background: var(--surface-2); }
.btn:disabled { opacity: .5; cursor: default; }
.btn.ghost { background: transparent; border-color: transparent; color: var(--text-2); }
.btn.ghost:hover:not(:disabled) { color: var(--text); background: var(--surface-2); }
.btn.primary { color: var(--on-accent); background: var(--accent); border-color: var(--accent); margin-left: 4px; }
.btn.primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }

.skeleton { display: grid; gap: 8px; padding: 4px 0; }
.skeleton i {
  display: block; height: 10px; border-radius: 4px;
  background: linear-gradient(90deg, var(--surface-2) 25%, var(--border) 50%, var(--surface-2) 75%);
  background-size: 200% 100%; animation: shimmer 1.2s infinite linear;
}
.skeleton i:nth-child(2) { width: 85%; } .skeleton i:nth-child(3) { width: 60%; }
@keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
.streaming::after {
  content: ""; display: inline-block; width: 2px; height: 1.1em; margin-left: 2px;
  vertical-align: text-bottom; background: var(--accent); animation: blink 1s steps(2, start) infinite;
}
@keyframes blink { to { visibility: hidden; } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;
