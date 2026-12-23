"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const page = () => fs.readFileSync(path.join(__dirname, "../../org.vertex.abap.ui/resources/log-report.html"), "utf8");

function logs(t, days) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-log-reader-")), folder = path.join(root, "claude_compatible");
  fs.mkdirSync(folder); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  days.forEach((day, index) => { const file = path.join(folder, "claude_" + day.replaceAll("-", "") + "_100000_" + index + ".jsonl"), base = { timestamp: day + "T10:00:00Z", vertex_operation: "Chat", vertex_conversation: "c" + index, vertex_context: { mode: "folder", folder: "c:\\demo" } };
    fs.writeFileSync(file, JSON.stringify({ ...base, type: "user", message: { role: "user", content: "Question " + index } }) + "\n"
      + JSON.stringify({ ...base, type: "assistant", message: { id: "a" + index, role: "assistant", model: "m", content: [{ type: "text", text: "Answer " + index }] } }) + "\n");
    const time = new Date(day + "T10:00:00Z"); fs.utimesSync(file, time, time); });
  return root;
}

test("the thread gives the list, and a prompt's full record with its place when asked", async t => {
  const root = logs(t, ["2026-11-01", "2026-11-05"]), reader = require("../log-reader").reader(); t.after(() => reader.close());
  const { report, usageRows } = await reader.read(root, { from: "", to: "", currentNames: [] }, new Map());
  assert.equal(report.sessions.length, 2); assert.ok(Array.isArray(usageRows));
  const listed = report.sessions[0].prompts[0];
  assert.equal(listed.details, undefined, "the list stays light");
  const { prompt, context } = await reader.prompt(listed.key);
  assert.ok(prompt.details.some(detail => detail.text === "Answer 1")); assert.equal(context.folder, "c:\\demo");
  assert.equal(await reader.prompt("gone"), null);
  assert.equal((await reader.read(root, { from: "2026-11-05", to: "2026-11-05", currentNames: [] }, new Map())).report.sessions.length, 1);
});

test("a stopped read ends as stopped and the next one answers", async t => {
  const root = logs(t, ["2026-11-01", "2026-11-05"]), reader = require("../log-reader").reader(); t.after(() => reader.close());
  const first = reader.read(root, { from: "", to: "" }, new Map()); reader.stop();
  const second = reader.read(root, { from: "2026-11-01", to: "2026-11-01" }, new Map());
  await assert.rejects(first, error => error.stopped === true);
  assert.equal((await second).report.sessions.length, 1);
});

test("a period chosen during a read is the only one answered, after a loading notice", async t => {
  const root = logs(t, ["2026-11-01", "2026-11-05"]), posted = [], waiting = []; let receive, close;
  const panel = { visible: true, reveal() {}, onDidDispose: fn => { close = fn; }, webview: { html: "", onDidReceiveMessage: fn => { receive = fn; }, postMessage: async message => { posted.push(message); for (const check of waiting) check(); return true; } } };
  const real = fs.readFileSync; fs.readFileSync = (file, ...args) => real.call(fs, /[\\/]vscode[\\/]resources[\\/]log-report\.html$/.test(String(file)) ? path.join(__dirname, "../../org.vertex.abap.ui/resources/log-report.html") : file, ...args);
  t.after(() => { close?.(); fs.readFileSync = real; });
  require("../log-report").open({ ViewColumn: { One: 1, Beside: -2 }, commands: {}, window: { createWebviewPanel: () => panel },
    workspace: { workspaceFolders: [], getConfiguration: () => ({ get: (key, fallback) => ({ logPath: root, contextMode: "zero" })[key] ?? fallback, inspect: () => undefined }) } }, { openSessionPlace: "folder:c:\\demo" });
  const data = () => posted.filter(message => message.action === "data");
  const arrived = new Promise(resolve => waiting.push(() => { if (data().length) resolve(); }));
  void receive({ action: "dateRange", from: "", to: "" });
  await new Promise(resolve => setImmediate(resolve));
  void receive({ action: "dateRange", from: "2026-11-01", to: "2026-11-01" });
  await arrived;
  assert.equal(posted[0].action, "loading");
  assert.deepEqual(data().map(message => message.report.sessions.length), [1]);
  assert.equal(posted.filter(message => message.action === "error").length, 0);
});

test("the page turns the shared VERTEX logo while it waits, and may show it", () => {
  assert.match(page(), /<div id="loading" class="muted vertex-busy" role="status" hidden>/);
  assert.match(page(), /Content-Security-Policy"[^>]*img-src data:/);
});
