#!/usr/bin/env node
/**
 * Renders the social share image (app/opengraph-image.jpg) from the home hero:
 * the final frame of the day hero video behind the hero headline and the
 * header lockup, in the site's own fonts. Next's opengraph-image file
 * convention picks the file up and writes the og:image tags.
 *
 * Run after changing the hero video or headline:
 *   npm run og:image            (writes app/opengraph-image.jpg)
 *   npm run og:image -- out.jpg (writes somewhere else, for a preview)
 *
 * Needs Google Chrome installed (Playwright's "chrome" channel): Chromium
 * builds cannot decode the H.264 hero video.
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "app", "opengraph-image.jpg"));
const ORIGIN = "http://og.local";

// 1200x630 is the size Facebook, LinkedIn and X expect; rendered at 2x so it
// stays sharp on high-density screens.
const WIDTH = 1200;
const HEIGHT = 630;

const TYPES = {
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: "Archivo";
    src: url("/fonts/archivo-latin-wdth-normal.woff2") format("woff2-variations");
    font-weight: 100 900;
    font-stretch: 62% 125%;
  }
  html, body { margin: 0; }
  body {
    position: relative;
    width: ${WIDTH}px;
    height: ${HEIGHT}px;
    overflow: hidden;
    background: #f3eee4;
    color: #17140f;
    font-family: "Archivo", sans-serif;
    font-weight: 700;
    font-stretch: 112%;
    letter-spacing: -0.02em;
  }
  /* Laid out (Chrome skips seeking a display:none video), under the canvas. */
  video,
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  /* Legibility wash from the left, like the carousel's .mw-car__shade, in
     the sky's own cream so the headline reads over the blue field. */
  .wash {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      90deg,
      rgba(245, 240, 232, 0.88) 0%,
      rgba(245, 240, 232, 0.7) 45%,
      rgba(245, 240, 232, 0) 78%
    );
    /* Only behind the text: the lower field keeps the hero's full colour. */
    mask-image: linear-gradient(180deg, #000 0, #000 52%, transparent 74%);
  }
  .brand {
    position: absolute;
    top: 52px;
    left: 64px;
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 30px;
    line-height: 1;
  }
  .brand img { width: 44px; height: 44px; }
  h1 {
    position: absolute;
    top: 150px;
    left: 64px;
    margin: 0;
    font-size: 96px;
    line-height: 0.98;
  }
</style>
</head>
<body>
  <video src="/media/hero/hero-landscape.mp4" muted playsinline preload="auto"></video>
  <canvas width="${WIDTH * 2}" height="${HEIGHT * 2}"></canvas>
  <div class="wash"></div>
  <div class="brand"><img src="/img/brand/dlm-logo--hex-112.png" alt="">Destin L Mincy</div>
  <h1>Hand me the task<br>you keep doing.</h1>
  <script>
    // The final frame, which the hero holds on when the video ends. A paused
    // <video> is not reliably repainted after a seek in headless Chrome, so the
    // seeked frame is drawn onto a canvas instead.
    const video = document.querySelector("video");
    const canvas = document.querySelector("canvas");
    video.addEventListener("loadedmetadata", () => {
      video.currentTime = Math.max(0, video.duration - 0.001);
    });
    video.addEventListener("seeked", () => {
      // object-fit: cover with object-position 60% 50%, the hero's crop
      // (.mh-hero__video).
      const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
      const w = video.videoWidth * scale;
      const h = video.videoHeight * scale;
      const x = (canvas.width - w) * 0.6;
      const y = (canvas.height - h) * 0.5;
      canvas.getContext("2d").drawImage(video, x, y, w, h);
      window.__frameReady = video.currentTime;
    }, { once: true });
  </script>
</body>
</html>`;

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 2,
    });
    page.on("pageerror", (error) => console.error(`page error: ${error.message}`));
    // Serve the template and the site's own public/ files without a server.
    await page.route(`${ORIGIN}/**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
      const file = path.join(PUBLIC, decodeURIComponent(pathname));
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
      const contentType = TYPES[path.extname(file)] || "application/octet-stream";
      // Media is only seekable when byte ranges are served; without them a
      // seek to the last frame silently lands on frame 0.
      const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || "");
      if (!range) return route.fulfill({ path: file, contentType, headers: { "Accept-Ranges": "bytes" } });
      const data = fs.readFileSync(file);
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      return route.fulfill({
        status: 206,
        contentType,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Range": `bytes ${start}-${end}/${data.length}`,
        },
        body: data.subarray(start, end + 1),
      });
    });
    await page.goto(`${ORIGIN}/`);
    const frameTime = await page.waitForFunction(() => window.__frameReady, null, { timeout: 30000 });
    console.log(`hero frame at ${Number(await frameTime.jsonValue()).toFixed(3)}s`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: OUT, type: "jpeg", quality: 86 });
    console.log(`wrote ${path.relative(ROOT, OUT)}`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
