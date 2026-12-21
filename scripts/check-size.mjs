import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const MAX_ENTRY_GZIP_BYTES = 125 * 1024;
const assetsDir = "dist/assets";
const files = readdirSync(assetsDir);
const entry = files.find((f) => /^index-.*\.js$/.test(f));
if (!entry) {
  console.error("No entry JS chunk (index-*.js) found in dist/assets");
  process.exit(1);
}

const raw = readFileSync(`${assetsDir}/${entry}`);
const gz = gzipSync(raw);
const peer = files.find((f) => /^bundler-.*\.js$|^peerjs-.*\.js$/i.test(f));

console.log(`entry JS: ${entry} — ${(raw.length / 1024).toFixed(2)} kB raw, ${(gz.length / 1024).toFixed(2)} kB gzip (budget ${(MAX_ENTRY_GZIP_BYTES / 1024).toFixed(0)} kB gzip)`);
if (peer) {
  const peerRaw = readFileSync(`${assetsDir}/${peer}`);
  const peerGz = gzipSync(peerRaw);
  console.log(`lazy peer chunk: ${peer} — ${(peerRaw.length / 1024).toFixed(2)} kB raw, ${(peerGz.length / 1024).toFixed(2)} kB gzip`);
}

if (gz.length > MAX_ENTRY_GZIP_BYTES) {
  console.error(`Entry JS gzip size (${gz.length} B) exceeds budget (${MAX_ENTRY_GZIP_BYTES} B)`);
  process.exit(1);
}
