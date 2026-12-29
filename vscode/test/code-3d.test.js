"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { units, unitAt, wordAt, session, html } = require("../code-3d");
const { parseSource } = require("../value-origin-linter");
const parsed = (text, objectName = "ZREP", objectType = "PROG") => parseSource({ id: "x", name: objectName, objectName, objectType, text }).source;

const REPORT = ["REPORT zrep.", "DATA gv TYPE i.", "CLASS lcl DEFINITION.", "  PUBLIC SECTION.", "    METHODS: run, stop.", "  PRIVATE SECTION.", "    CLASS-METHODS helper.", "ENDCLASS.",
  "START-OF-SELECTION.", "  PERFORM go.", "* the form", "FORM go.", "  gv = 1.", "ENDFORM.", "CLASS lcl IMPLEMENTATION.", "  METHOD run.", "  ENDMETHOD.", "  METHOD stop.", "  ENDMETHOD.", "  METHOD helper.", "  ENDMETHOD.", "  METHOD zif~do.", "  ENDMETHOD.", "ENDCLASS."].join("\n");

test("Every statement of a source stands on a plate of its own routine", () => {
  const list = units(parsed(REPORT));
  assert.deepEqual(list.map(u => [u.key, u.first, u.last, u.access]), [
    ["ZREP → CODE DECLARATIONS", 1, 2, ""], ["ZREP/LCL → DEFINITION DEFINITION", 3, 8, ""], ["ZREP → EVENT START-OF-SELECTION", 9, 10, ""], ["ZREP → FORM GO", 12, 14, ""],
    ["ZREP/LCL → RUN", 16, 17, "PUBLIC"], ["ZREP/LCL → STOP", 18, 19, "PUBLIC"], ["ZREP/LCL → HELPER", 20, 21, "PRIVATE"], ["ZREP/LCL → ZIF~DO", 22, 23, "PUBLIC"]]);
  assert.equal(list.at(-1).column, 13, "where-used is asked at the method, not at its interface");
  assert.equal(unitAt(list, 13).name, "GO");
  assert.equal(unitAt(list, 11).name, "GO", "a comment above a form belongs to it");
  assert.equal(unitAt(list, 24).name, "ZIF~DO");
});

test("A global class, an interface and a function module name their plates by the object", () => {
  assert.deepEqual(units(parsed("CLASS zcl_a DEFINITION.\nENDCLASS.\nCLASS zcl_a IMPLEMENTATION.\n  METHOD a.\n  ENDMETHOD.\nENDCLASS.", "ZCL_A", "CLAS")).map(u => u.key), ["ZCL_A → DEFINITION DEFINITION", "ZCL_A → A"]);
  assert.deepEqual(units(parsed("INTERFACE zif_a.\n  METHODS a.\nENDINTERFACE.", "ZIF_A", "INTF")).map(u => [u.key, u.last]), [["ZIF_A → INTERFACE DEFINITION", 3]]);
  assert.deepEqual(units(parsed("FUNCTION z_f\n  IMPORTING\n    iv TYPE i.\n  iv = 1.\nENDFUNCTION.", "Z_F", "FUNC")).map(u => [u.key, u.first, u.last]), [["Z_F → FUNCTION Z_F", 1, 5]]);
});

test("The name at a column", () => {
  assert.equal(wordAt("  lo->run( ).", 7), "run");
  assert.equal(wordAt("  <ls>-a = 1.", 4), "<ls>");
  assert.equal(wordAt("  a = 1.", 5), "");
});

test("A source changed after it was read is not followed by its old lines", async () => {
  let text = REPORT; const document = { getText: () => text }, asked = [];
  const answers = session({ describe: () => ({ id: "x", name: "ZREP", type: "PROG" }), text: async () => text, definition: async (...at) => { asked.push(at); return null; } }, async source => parseSource(source));
  const first = await answers.arrive(document, 13);
  assert.equal(first.key, "ZREP → FORM GO"); assert.equal(first.line, 13); assert.equal(first.source.custom, true);
  assert.match((await answers.answer({ call: "go", id: "x", line: 10, column: 10 })).text, /Nothing to open at go/);
  text += "\n* more";
  await assert.rejects(answers.answer({ call: "go", id: "x", line: 10, column: 10 }), /changed after it was read/);
  assert.equal(asked.length, 1);
});

/* The page itself, with a stand-in for the 3D view: what it asks the host and the trail it keeps. */
function page() {
  const text = html("n", "csp", name => name), script = text.slice(text.lastIndexOf('<script nonce="n">') + 18, text.lastIndexOf("</script>"));
  assert.doesNotMatch(text, /\{\{/);
  const elements = new Map(), sent = [], shown = []; let options, listen, ahead = [], links = [];
  const element = () => ({ classList: { set: new Set(), toggle(name, on) { on ? this.set.add(name) : this.set.delete(name); }, contains(name) { return this.set.has(name); } }, style: {}, dataset: {}, children: [], value: "", setAttribute() {}, appendChild(child) { this.children.push(child); }, querySelectorAll() { return this.children.filter(child => child.onclick); } });
  const sandbox = { acquireVsCodeApi: () => ({ postMessage: message => sent.push(message) }), console,
    document: { getElementById: id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); }, createElement: element, addEventListener() {} },
    window: { addEventListener: (name, fn) => { if (name === "message") listen = fn; } },
    vertexClass3d: { mount: (_host, given) => { options = given; return { setModel() {}, sync: state => { ahead = state.ahead.map(level => level.method.m); links = state.stack.concat(state.ahead).map(level => level.from); return shown.push(state.stack.map(level => level.method.m + ":" + level.line)); }, info: () => ({ hidden: 0 }), overview: () => false, setZoom() {} }; } } };
  vm.runInNewContext(script, sandbox);
  return { ahead: () => ahead, links: () => links, sent, shown, elements, give: data => listen({ data }), options: () => options };
}
const source = (id, name, text) => ({ id, name, type: "PROG", custom: true, lines: text.split("\n"), units: units(parsed(text, name)) });

test("Each jump puts a plate in front, back takes it away and forward brings it again", () => {
  const p = page(), first = source("a", "ZREP", REPORT), other = source("b", "ZOTHER", "FORM far.\nENDFORM.");
  assert.deepEqual(p.sent.map(m => m.call), ["ready"]);
  p.give({ kind: "arrive", source: first, key: "ZREP → EVENT START-OF-SELECTION", line: 10 });
  const at = () => Array.from(p.shown.at(-1));
  assert.deepEqual(at(), ["START-OF-SELECTION:10"]);
  const m = p.options(); m.source({ id: "a", unit: first.units[2] });
  p.give({ kind: "arrive", source: other, key: "ZOTHER → FORM FAR", line: 1 });
  assert.deepEqual(at(), ["START-OF-SELECTION:10", "FAR:1"]);
  p.elements.get("back").onclick(); assert.deepEqual(at(), ["START-OF-SELECTION:10"]);
  p.elements.get("forward").onclick(); assert.deepEqual(at(), ["START-OF-SELECTION:10", "FAR:1"]);
  m.onChoose(null, 0); assert.deepEqual(at(), ["START-OF-SELECTION:10"], "a click on a plate behind goes back to it");
  p.give({ kind: "arrive", source: first, key: "ZREP → FORM GO", line: 12 });
  assert.deepEqual(at(), ["START-OF-SELECTION:10", "GO:12"], "a new jump comes after the card in front");
  assert.deepEqual([...p.ahead()], ["FAR"], "what is not closed waits");
  m.onClose(null, 1); assert.deepEqual([at(), [...p.ahead()]], [["START-OF-SELECTION:10", "GO:12"], ["FAR"]], "a card in the middle stays");
  assert.deepEqual([...p.links()], [null, 1, 1], "each card knows the one it was opened from, also when another came between");
  m.onClose(null, 0); assert.deepEqual([at(), [...p.ahead()]], [["GO:12"], ["FAR"]], "the cross takes the first card away and leaves the others");
  m.onClose(null, 0); assert.deepEqual([at(), [...p.ahead()]], [["FAR:1"], []]);
  m.onClose(null, 0); assert.deepEqual(at(), ["FAR:1"], "the last card stays");
  p.give({ kind: "arrive", source: first, key: "ZREP → FORM GO", line: 12 }); p.elements.get("back").onclick();
  p.give({ kind: "arrive", source: first, key: "ZREP → FORM GO", line: 13 }); assert.deepEqual([at(), [...p.ahead()]], [["FAR:1", "GO:13"], []], "a routine has one card");
  p.elements.get("used").onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(p.sent.at(-1))), { call: "whereUsed", id: "a", line: 12, column: 5 });
  p.give({ kind: "said", text: "" }); p.elements.get("versions").onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(p.sent.at(-1))), { call: "versions", id: "a", line: 12 });
});

test("The page asks for a name with its exact place, only on Ctrl+click", () => {
  const p = page(), first = source("a", "ZREP", REPORT);
  p.give({ kind: "arrive", source: first, key: "ZREP → EVENT START-OF-SELECTION", line: 10 });
  const m = { id: "a" };
  p.options().onCode(m, 10, 11, false); assert.equal(p.sent.length, 1);
  p.options().onCode(m, 10, 11, true);
  assert.deepEqual(JSON.parse(JSON.stringify(p.sent.at(-1))), { call: "go", id: "a", line: 10, column: 10 });
  p.give({ kind: "places", name: "go", total: 2, own: 1, skipped: ["ZX"], places: [{ object: "ZREP", line: 10, text: "PERFORM go.", custom: true }, { object: "SAPSTD", line: 5, text: "x", custom: false }] });
  assert.deepEqual(p.elements.get("list").children.map(child => child.textContent), ["Own code · 1", "ZREP · line 10", "SAP standard · 1", "SAPSTD · line 5", "1 more in sources VERTEX does not open: ZX"]);
  p.elements.get("list").children[3].onclick();
  assert.equal(p.sent.at(-1).index, 1);
});

test("Open as Stack is offered without a setting, and its files are shipped", () => {
  const root = path.join(__dirname, ".."), manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  for (const menu of ["editor/context", "commandPalette"]) assert.doesNotMatch(manifest.contributes.menus[menu].find(item => item.command === "vertex.open3d").when, /config\./);
  for (const file of ["extension/pages/code-3d.html", "extension/code-3d.js"]) assert.ok(fs.readFileSync(path.join(root, "package.js"), "utf8").includes('"' + file + '"'));
});
