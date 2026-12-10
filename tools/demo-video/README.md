# Demo video

Records the video on the landing page (`site/media/demo.mp4` and its poster) with the real
extension calling Groq on a demo page, and retakes `site/images/settings-key.png` and
`popup.png`. Re-run it after the panel's look changes.

Needs: Node 20+, `ffmpeg`, and a file holding your Groq key (`gsk_...`), by default
`~/.config/lingonest-demo.key` (or set `GROQ_KEY_FILE`).

```bash
cd tools/demo-video
npm install
npx playwright-core install chromium   # once
node record.mjs
```

It takes about a minute and makes 5 requests to Groq. The scenes and their timing are in
`record.mjs`; the page is `page/index.html`. Groq words its answers a little differently
each time: check the video before committing it.

## Shortcuts video

`node shortcuts.mjs` records `site/media/shortcuts.mp4` and its poster: assigning the five
shortcuts in `chrome://extensions/shortcuts`, then using each one on the demo page (about
a minute, 5 requests to Groq).

Headless Chromium saves shortcuts but does not fire extension commands when their keys are
pressed. On the demo page the script therefore shows the keys on screen and runs what the
command runs (`run()` in `background.js`: inject the content scripts, send
`lingonest:run`), so the panel and the in-place replacement are the real extension and
real Groq answers.
