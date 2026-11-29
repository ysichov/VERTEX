"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "../../org.vertex.abap.ui/resources/metrics.html"), "utf8");
const fit = html.slice(html.indexOf("function fitDiagram(widthOnly)"), html.indexOf("/* ---- colours ----"));

test("a long Logic diagram initially fits width; explicit Fit still fits height", () => {
  const svg = { classList: { contains: () => false }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 600, bottom: 6000, width: 600, height: 6000 }) };
  const pane = { clientWidth: 800, clientHeight: 500, scrollLeft: 0, scrollTop: 0, getBoundingClientRect: () => ({ left: 0, top: 0 }), querySelectorAll: () => [svg] };
  const scales = [], context = { document: { getElementById: () => pane }, natural: { w: 600, h: 6000 }, fitQueued: false,
    fitWidthOnly: false, fitted: false, fittedFor: null, setZoom: value => scales.push(value), requestAnimationFrame: fn => fn() };
  vm.createContext(context); vm.runInContext(fit, context);
  context.fitDiagram(true);
  assert.equal(scales.at(-1), 1);
  pane.clientWidth = 700;
  context.paneResized();
  assert.equal(scales.at(-1), 1);
  context.fitDiagram();
  assert.equal(scales.at(-1), 480 / 6000);
  assert.match(html, /fitDiagram\(mode === "scheme"\)/);
});
