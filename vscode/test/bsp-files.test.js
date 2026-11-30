"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const bsp = require("../bsp-files");
const feed = (app, children) => '<atom:feed xmlns:atom="http://www.w3.org/2005/Atom">'
  + children.map(([type, path]) => '<atom:entry><atom:category term="' + type + '"/><atom:title>' + app + '/' + path + '</atom:title></atom:entry>').join('')
  + '</atom:feed>';
test("BSP resources can be listed, read and searched by UI text", async () => {
  const calls = [];
  const files = { "": feed("GRC_RM_RISK", [["folder", "i18n"], ["file", "manifest.json"]]),
    i18n: feed("GRC_RM_RISK", [["file", "i18n/i18n.properties"]]),
    "manifest.json": '{"sap.app":{"title":"{{appTitle}}"}}',
    "i18n/i18n.properties": 'appTitle=Manage Risks\nlabelRiskType=Risk Type\n' };
  const api = { ui5Resource: async (app, path) => { calls.push([app, path]); return files[path]; } };
  assert.deepEqual((await bsp.list(api, { app: "GRC_RM_RISK" })).entries.map(x => x.path), ["i18n", "manifest.json"]);
  assert.equal((await bsp.read(api, { app: "GRC_RM_RISK", path: "i18n/i18n.properties" })).content.split('\n')[1], "labelRiskType=Risk Type");
  const found = await bsp.search(api, { app: "GRC_RM_RISK", query: "Risk Type" });
  assert.deepEqual(found.hits, [{ path: "i18n/i18n.properties", line: 2, text: "labelRiskType=Risk Type" }]);
  assert.equal(found.filesScanned, 2);
  await assert.rejects(bsp.read(api, { app: "GRC_RM_RISK", path: "../secret.txt" }), /Invalid BSP/);
});
test("BSP read caps oversized pages and continues without gaps", async () => {
  const source = "a".repeat(60000) + "b".repeat(50000);
  const api = { ui5Resource: async () => source };
  const first = await bsp.read(api, { app: "GRC_RM_RISK", path: "manifest.json", limit: 100000 });
  assert.equal(first.content.length, 60000);
  assert.equal(first.nextStart, 60000);
  const second = await bsp.read(api, { app: "GRC_RM_RISK", path: "manifest.json", start: first.nextStart, limit: 100000 });
  assert.equal(first.content + second.content, source);
  assert.equal(second.nextStart, null);
  await assert.rejects(bsp.read(api, { app: "GRC_RM_RISK", path: "manifest.json", limit: 0 }), /positive integer/);
});

test("search all scans nested, generated and large resources beyond the MCP search limit", async () => {
  const app = "GRC_RM_RISK", children = Array.from({ length: 205 }, (_, i) => ["file", `file${i}.txt`]);
  const files = { "": feed(app, [...children, ["folder", "localService"], ["file", "Component-preload.js"], ["file", "image.png"], ["file", "broken.js"]]),
    localService: feed(app, [["file", "localService/metadata.xml"]]),
    "Component-preload.js": "x".repeat(500001) + " target here", "localService/metadata.xml": "<label>Target</label>" };
  const api = { ui5Resource: async (_app, path) => {
    if (path === "broken.js") throw Error("not authorized");
    if (path.startsWith("file")) return path === "file204.txt" ? "first\nTARGET" : "nothing";
    if (path === "image.png") throw Error("binary file must not be read");
    return files[path];
  } };
  const result = await bsp.searchAll(api, { app, query: "target" });
  assert.equal(result.filesScanned, 208);
  assert.deepEqual(result.hits.map(h => [h.path, h.line]), [["file204.txt", 2], ["Component-preload.js", 1], ["localService/metadata.xml", 1]]);
  assert.match(result.hits[1].text, /target here/);
  assert.equal(result.binary, 1); assert.equal(result.skipped[0].path, "broken.js"); assert.equal(result.truncated, false);
});

test("search is restricted to selected files and folders, including overlapping selections only once", async () => {
  const app = "GRC_RM_RISK", seen = [];
  const files = { i18n: feed(app, [["file", "i18n/i18n.properties"], ["folder", "i18n/nested"]]),
    "i18n/nested": feed(app, [["file", "i18n/nested/extra.txt"]]),
    "i18n/i18n.properties": "title=Risk", "i18n/nested/extra.txt": "Risk", "view/Main.xml": "Risk" };
  const api = { ui5Resource: async (_app, path) => { seen.push(path); if (!(path in files)) throw Error("unexpected " + path); return files[path]; } };
  const result = await bsp.searchAll(api, { app, query: "Risk", paths: [
    { path: "i18n", type: "folder" }, { path: "i18n/i18n.properties", type: "file" }
  ] });
  assert.deepEqual(result.hits.map(hit => hit.path), ["i18n/i18n.properties", "i18n/nested/extra.txt"]);
  assert.equal(seen.filter(path => path === "i18n/i18n.properties").length, 1);
  assert.ok(!seen.includes("view/Main.xml"));
  await assert.rejects(bsp.searchAll(api, { app, query: "Risk", paths: [] }), /Select at least/);
  await assert.rejects(bsp.searchAll(api, { app, query: "Risk", paths: [{ path: "../other", type: "folder" }] }), /Invalid BSP/);
});
