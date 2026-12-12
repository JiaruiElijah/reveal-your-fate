import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import qrcode from "./vendor/qrcode.mjs";

const { values } = parseArgs({ options: {
  port: { type: "string", default: "8768" },
  "phone-host": { type: "string" },
  open: { type: "boolean" }
} });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid exhibit port.");
if (values["phone-host"] && !isIPv4(values["phone-host"])) throw new Error("Use a local IPv4 address for --phone-host.");

const root = fileURLToPath(new URL("../", import.meta.url));
const localUrl = `http://127.0.0.1:${port}`;
const localOrigins = new Set([localUrl, `http://localhost:${port}`]);
const imageLimit = 8 * 1024 * 1024;
const storageLimit = 160 * 1024 * 1024;
const twoHours = 2 * 60 * 60 * 1000;
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const images = new Map();
let storedBytes = 0;
const mime = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  woff2: "font/woff2",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg"
};

function phoneAddress() {
  if (values["phone-host"]) return values["phone-host"];
  const addresses = Object.entries(networkInterfaces()).flatMap(([name, entries]) => (
    entries.filter(entry => entry.family === "IPv4" && !entry.internal &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(entry.address))
      .map(entry => ({ name, address: entry.address }))
  ));
  return addresses.find(item => item.address === "192.168.137.1")?.address ??
    addresses.find(item => /wi-fi|wlan/i.test(item.name))?.address ??
    addresses.find(item => /ethernet/i.test(item.name))?.address ?? addresses[0]?.address;
}

function expireImages() {
  const now = Date.now();
  for (const [id, image] of images) {
    if (image.expires <= now) {
      storedBytes -= image.bytes.length;
      images.delete(id);
    }
  }
}
setInterval(expireImages, 60_000).unref();

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    ...headers
  });
  res.end(body);
}

function readerPage(id) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Your reading · Reveal Your Fate</title>
<style>
body{margin:0;background:#181121;color:#f5eeff;font:1rem system-ui,sans-serif}
main{width:min(100% - 24px,620px);margin:0 auto;padding:18px 0}
header{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;margin-bottom:16px}
h1{margin:0;font-size:1.4rem}img{display:block;width:100%;height:auto;border-radius:8px}
a{padding:12px;background:#e2caff;color:#241632;border-radius:6px;font-weight:650;text-decoration:none}
</style>
</head>
<body><main><header><h1>Your reading</h1><a href="/r/${id}.png?download=1" download="reveal-your-fate.png">Save image</a></header>
<img src="/r/${id}.png" alt="Your three tarot cards, interpretations and next step">
</main></body></html>`;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, localUrl);
    const pathname = decodeURIComponent(url.pathname);
    const isLocal = req.socket.remoteAddress === "127.0.0.1";
    const reading = /^\/r\/([A-Za-z0-9_-]{22})(\.png)?$/.exec(pathname);

    if (reading && req.method === "GET") {
      expireImages();
      const [, id, png] = reading;
      const image = images.get(id);
      if (!image) return send(res, 404, "text/plain; charset=utf-8", "This reading is no longer available.");
      if (!png) return send(res, 200, "text/html; charset=utf-8", readerPage(id));
      const attachment = url.searchParams.has("download");
      return send(res, 200, "image/png", image.bytes, {
        "Content-Length": image.bytes.length,
        "Content-Disposition": `${attachment ? "attachment" : "inline"}; filename="reveal-your-fate.png"`
      });
    }

    if (!isLocal) return send(res, 404, "text/plain", "Not found");
    if (pathname === "/api/readings" && req.method === "POST") {
      if (!localOrigins.has(req.headers.origin)) return send(res, 403, "text/plain", "Open the exhibit on this computer.");
      if (req.headers["content-type"] !== "image/png") return send(res, 415, "text/plain", "Expected a PNG.");
      const host = phoneAddress();
      if (!host) return send(res, 503, "text/plain", "Connect the exhibit to Wi-Fi or a hotspot.");
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > imageLimit) return send(res, 413, "text/plain", "Reading image is too large.");
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (!bytes.subarray(0, 8).equals(pngHeader)) return send(res, 415, "text/plain", "Expected a PNG.");
      expireImages();
      if (storedBytes + length > storageLimit) return send(res, 503, "text/plain", "Image storage is full.");
      const id = randomBytes(16).toString("base64url");
      const url = `http://${host}:${port}/r/${id}`;
      const code = qrcode(0, "M");
      code.addData(url);
      code.make();
      images.set(id, { bytes, expires: Date.now() + twoHours });
      storedBytes += length;
      return send(res, 201, "application/json", JSON.stringify({ url, code: code.createDataURL(7, 28) }));
    }

    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      const html = await readFile(join(root, "index.html"), "utf8");
      return send(res, 200, "text/html; charset=utf-8", html.replace("</head>", '<meta name="exhibit-sharing"></head>'));
    }
    if (req.method === "GET" && /^(?:\/(?:assets|vendor)\/[\w./-]+|\/[\w-]+\.(?:js|css))$/.test(pathname)) {
      const file = resolve(root, "." + pathname);
      if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return send(res, 404, "text/plain", "Not found");
      const data = await readFile(file);
      return send(res, 200, mime[file.split(".").at(-1)] ?? "application/octet-stream", data);
    }
    return send(res, 404, "text/plain", "Not found");
  } catch (error) {
    if (res.destroyed) return;
    if (error.code === "ENOENT" || error instanceof URIError) return send(res, 404, "text/plain", "Not found");
    console.error(error);
    return send(res, 500, "text/plain", "Could not open this reading.");
  }
});

server.on("error", (error) => {
  console.error(`Could not start the exhibit: ${error.message}`);
  process.exitCode = 1;
});
server.listen(port, "0.0.0.0", () => {
  console.log(`Exhibit: ${localUrl}`);
  const host = phoneAddress();
  console.log(host ? `Phone network: ${host}:${port}` : "Connect to Wi-Fi or a hotspot before sharing.");
  if (values.open && process.platform === "win32") {
    const browser = spawn("explorer.exe", [localUrl], { stdio: "ignore" });
    browser.on("error", () => console.log(`Open ${localUrl} in a browser.`));
  }
});
