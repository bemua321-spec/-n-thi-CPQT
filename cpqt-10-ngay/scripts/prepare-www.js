const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "www");

const copyItems = [
  "index.html",
  "styles.css",
  "app.js",
  "motion-engine.js",
  "pixel-bg.js",
  "manifest.webmanifest",
  "data",
  "assets",
  "audio"
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const item of copyItems) {
  const src = path.join(root, item);
  const dst = path.join(outDir, item);
  if (fs.existsSync(src)) {
    fs.cpSync(src, dst, { recursive: true });
  }
}

console.log("Prepared www/ bundle for Capacitor iOS:", outDir);
