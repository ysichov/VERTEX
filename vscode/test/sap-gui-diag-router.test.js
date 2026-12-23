"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const IDLE_MS = 1500;
let dir, client, oldBase, routerClient;

function running(pid) { try { process.kill(pid, 0); return true; } catch (_) { return false; } }
async function ended(pid, ms) {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(50)) if (!running(pid)) return true;
  return !running(pid);
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-router-"));
  oldBase = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = dir;
  const port = await new Promise(resolve => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => { const p = probe.address().port; probe.close(() => resolve(p)); });
  });
  ({ routerClient } = await import("../sap-gui-diag/router-client.mjs"));
  client = routerClient({ ...process.env, VERTEX_DIAG_PORT: String(port), VERTEX_DIAG_IDLE: String(IDLE_MS / 60000) });
});

after(() => {
  // A failed test may leave the router: its own token file names it.
  try { process.kill(JSON.parse(fs.readFileSync(client.files.token, "utf8")).pid); } catch (_) { /* ended already */ }
  if (oldBase === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = oldBase;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test("the router stays while any window holds it and ends the idle time after the last one lets go", async () => {
  const first = await client.hold();
  const second = await client.hold();
  const { pid } = first.status;
  assert.equal(second.status.pid, pid);
  await sleep(IDLE_MS * 2);
  assert.ok(running(pid), "held by two windows");
  first.release();
  await sleep(IDLE_MS * 2);
  assert.ok(running(pid), "held by one window");
  second.release();
  assert.ok(await ended(pid, IDLE_MS + 5000), "nobody holds it");
});

test("without a hold the router ends after the idle time", async () => {
  const { pid } = await client.status();
  assert.ok(await ended(pid, IDLE_MS + 5000));
});

test("clients that start the router at the same moment all use the one that got the port", async () => {
  const holds = await Promise.all([client.hold(), client.hold(), client.hold()]);
  const { pid } = holds[0].status;
  assert.deepEqual(holds.map(h => h.status.pid), [pid, pid, pid]);
  for (const h of holds) h.release();
  assert.ok(await ended(pid, IDLE_MS + 5000));
});

test("a port taken by another program is still an error", async () => {
  const other = net.createServer();
  await new Promise(resolve => other.listen(0, "127.0.0.1", resolve));
  try {
    const blocked = routerClient({ ...process.env, VERTEX_DIAG_PORT: String(other.address().port) });
    await assert.rejects(blocked.hold(), /did not start on port .*could not be opened/s);
  } finally { await new Promise(resolve => other.close(resolve)); }
});
