const { createReadStream, existsSync, mkdirSync, statSync } = require("node:fs");
const { createServer } = require("node:http");
const { extname, join, normalize } = require("node:path");
require("module").Module._initPaths();
const { chromium } = require("playwright");

const root = process.cwd();
const port = 4185;
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function createStaticServer() {
  return createServer((request, response) => {
    const url = new URL(request.url || "/", `http://${request.headers.host}`);
    const relativePath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const filePath = normalize(join(root, relativePath));
    if (!filePath.startsWith(root) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "content-type": mime[extname(filePath)] || "application/octet-stream" });
    createReadStream(filePath).pipe(response);
  });
}

(async () => {
  const server = createStaticServer();
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const messages = [];
  page.on("console", (message) => {
    if (message.type() === "error") messages.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => messages.push(`pageerror: ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.getByText("转换").click();
  const manualText = await page.locator("#manualResult").innerText();
  if (!manualText.includes("309049.536") || !manualText.includes("3431318.844")) {
    throw new Error(`manual conversion mismatch: ${manualText}`);
  }

  mkdirSync(join(root, "output", "qa"), { recursive: true });
  await page.screenshot({ path: join(root, "output", "qa", "desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.screenshot({ path: join(root, "output", "qa", "mobile.png"), fullPage: true });
  await browser.close();
  server.close();

  const blockingMessages = messages.filter((message) => !message.includes("cdn.sheetjs.com"));
  if (blockingMessages.length) {
    throw new Error(blockingMessages.join("\n"));
  }
  console.log(JSON.stringify({ ok: true, manualText, screenshots: ["output/qa/desktop.png", "output/qa/mobile.png"] }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
