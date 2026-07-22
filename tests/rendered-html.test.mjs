import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("production build contains the POS route and metadata", async () => {
  const assetsUrl = new URL("dist/client/assets/", root);
  const files = await readdir(assetsUrl);
  const posAsset = files.find((file) => file.startsWith("LlposApp-") && file.endsWith(".js"));
  assert.ok(posAsset, "POS client bundle was not produced");
  const [server, pos] = await Promise.all([
    readFile(new URL("dist/server/index.js", root), "utf8"),
    readFile(new URL(posAsset, assetsUrl), "utf8"),
  ]);
  assert.match(server, /SMPOS · AK Ghor/);
  assert.match(server, /manifest\.webmanifest/);
  assert.match(pos, /Opening SMPOS/);
  assert.match(pos, /Customer display/);
});

test("production build contains the station-aware customer display", async () => {
  const assetsUrl = new URL("dist/client/assets/", root);
  const files = await readdir(assetsUrl);
  const displayAsset = files.find((file) => file.startsWith("DisplayApp-") && file.endsWith(".js"));
  assert.ok(displayAsset, "Display client bundle was not produced");
  const display = await readFile(new URL(displayAsset, assetsUrl), "utf8");
  assert.match(display, /Connecting display/);
  assert.match(display, /Payment received/);
  assert.match(display, /confirm the exact total/);
  assert.match(display, /Zelle processing fee/);
  assert.match(display, /Scan to pay/);
});

test("includes the durable state schema and offline worker", async () => {
  const [schema, worker, hosting] = await Promise.all([
    readFile(new URL("db/schema.ts", root), "utf8"),
    readFile(new URL("public/sw.js", root), "utf8"),
    readFile(new URL(".openai/hosting.json", root), "utf8"),
  ]);
  assert.match(schema, /llpos_state/);
  assert.match(worker, /smpos-shell-v2/);
  assert.equal(JSON.parse(hosting).d1, "DB");
});
