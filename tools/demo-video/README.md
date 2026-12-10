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
