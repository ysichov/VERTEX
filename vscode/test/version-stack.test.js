"use strict";
/* Version Stack: which versions the stack shows, what is marked in them, and the page's search for a line. */
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { read, select } = require("../version-stack");
const { html } = require("../code-3d");

const TEXTS = { "00001": "a\nb", "00002": "a\nb\nc", "00003": "  A\n  B\n  C", "00004": "a\nb\ntmp\nc", "00005": "a\nx\nc", "00000": "a\nx\nc" };
const PROG = { object_name: "ZPROG", object_type: "PROG", object_url: "/sap/bc/adt/programs/programs/zprog", include: "main" };
function api(texts = TEXTS) {
  return { revisions: async () => Object.keys(texts).map(id => ({ id, uri: "/" + id, author: "U" + id.at(-1), transport: "K" + id, time: "2025-01-01T10:00:00Z" })),
    revisionSource: async uri => texts[uri.slice(1)],
    query: async sql => ({ values: /trfunction = 'T'/.test(sql) ? [{ TRKORR: "K00004" }] : /e07t/.test(sql) ? [{ TRKORR: "K00002", LANGU: "E", AS4TEXT: "Second" }] : [] }) };
}
const ids = answer => answer.versions.map(v => v.id);

test("equal versions and those of transports of copies are skipped only when asked", async () => {
  const data = await read(api(), PROG, "a\nx\nc", 0, 0);
  assert.deepEqual(ids(await select(data, { identical: true, copies: true })), ["00001", "00002", "00005"]);
  assert.deepEqual(ids(await select(data, { identical: false, copies: true })), ["00001", "00002", "00003", "00005", "active"]);
  assert.deepEqual(ids(await select(data, { identical: false, copies: false })), ["00001", "00002", "00003", "00004", "00005", "active"]);
});

test("changed lines are marked against the version before, and the selection is followed to where it came in", async () => {
  const data = await read(api(), PROG, "a\nx\nc", 1, 2);
  const { versions } = await select(data, { identical: true, copies: true });
  const [first, second, last] = versions;
  assert.equal(second.description, "Second");
  assert.deepEqual([second.added, second.removed, second.picked, second.born], [[2], [], [2], 1]);
  assert.deepEqual([last.added, last.removed, last.picked, last.born, last.line], [[1], [{ at: 1, text: "  B" }], [1, 2], 1, 2]);
  assert.deepEqual([first.picked, first.born], [[], 0]);
});

test("a line marked in one version is followed from there; in a skipped version it is reported lost", async () => {
  const data = await read(api(), PROG, "a\nx\nc", 0, 0);
  const { versions } = await select(data, { identical: true, copies: true, pick: { id: "00002", lines: [1] } });
  assert.deepEqual(versions.map(v => [v.id, v.picked, v.born]), [["00001", [1], 1], ["00002", [1], 0], ["00005", [], 0]]);
  assert.equal((await select(data, { identical: true, copies: true, pick: { id: "00004", lines: [2] } })).lost, true);
});

test("a changed tab stands last as its own version", async () => {
  const data = await read(api(), PROG, "a\nx\nc\nnew", 3, 3);
  const { versions } = await select(data, { identical: true, copies: true });
  assert.deepEqual([versions.at(-1).id, versions.at(-1).picked, versions.at(-1).born], ["tab", [3], 1]);
});

/* The page with a stand-in for the 3D view: the versions it lights and pulls out. */
async function page(versions) {
  const text = html("n", "csp", name => name, "version-stack.html");
  assert.doesNotMatch(text, /\{\{/);
  const script = text.slice(text.lastIndexOf('<script nonce="n">') + 18, text.lastIndexOf("</script>"));
  const elements = new Map(), sent = [], lit = [], pulled = [], views = []; let listen, options, stack, released = 0;
  const element = id => { const on = new Set(id === "only" ? [] : ["on"]); return { setAttribute() {}, classList: { contains: c => on.has(c), toggle(c, to) { const now = to === undefined ? !on.has(c) : to; now ? on.add(c) : on.delete(c); return now; } } }; };
  const view = { setModel() {}, setZoom() {}, release() { released++; }, sync(state) { stack = state.stack; views.push([!!state.fan, stack.length, !!state.glide]); const scan = stack.findIndex(f => f.scan); if (scan >= 0) lit.push(stack[scan].method.m.slice(0, 5)); },
    pullOut(m) { pulled.push([m.m.slice(0, 5), stack.some(f => f.method === m)]); return true; } };
  vm.runInNewContext(script, { console, Set, Map, Promise, Math, String, Number, setTimeout: done => setTimeout(done, 0), matchMedia: () => ({ matches: false }),
    acquireVsCodeApi: () => ({ postMessage: m => sent.push(m) }), vertexClass3d: { mount: (_host, given) => { options = given; return view; } },
    document: { getElementById: id => elements.get(id) || elements.set(id, element(id)).get(id), addEventListener() {} },
    window: { addEventListener: (type, fn) => { if (type === "message") listen = fn; } } });
  const give = list => listen({ data: { kind: "versions", title: "ZPROG", versions: list } });
  give(versions);
  return { views, $: id => elements.get(id), sent, lit, pulled, give, options, front: () => stack.at(-1).method.m.slice(0, 5), stack: () => stack, released: () => released };
}
const later = () => new Promise(resolve => setTimeout(resolve, 150));

test("Blame lights one version after the other into the depth and pulls out those that brought the lines", async () => {
  const data = await read(api({ "00001": "a", "00002": "a\nb", "00003": "a\nb\nc", "00004": "a\nb\nc\nd" }), PROG, "a\nb\nc\nd", 1, 3);
  const { versions } = await select(data, { identical: true, copies: false });
  const p = await page(versions);
  assert.equal(p.front(), "00004");
  p.$("blame").onclick(); await later();
  assert.deepEqual([...new Set(p.lit)].slice(0, 3), ["00004", "00003", "00002"]);
  assert.ok(p.views.every(([fan, length, glide]) => !fan && length === 4 && !glide), "the stack stands still while the light moves");
  assert.deepEqual(p.stack().map(f => [f.method.sub, f.method.right]).slice(-2), [["K00003", ""], ["K00004", "ZPROG"]], "only the newest card names the object");
  assert.deepEqual(p.pulled, [["00004", true], ["00003", true], ["00002", true]]);
  assert.equal(p.front(), "00004", "the stack is whole again after the search");
  assert.match(p.$("status").textContent, /1 line: Version 00004.*\|.*Version 00002/);
  assert.equal(p.stack().filter(f => f.scan).length, 3, "what was found stays lit");
  p.$("reset").onclick();
  assert.equal(p.stack().filter(f => f.scan).length, 0);
});

test("a search deeper than the cards seen glides the stack on and brings it back", async () => {
  const texts = Object.fromEntries(Array.from({ length: 9 }, (_, i) => ["0000" + (i + 1), ["first", ...Array.from({ length: i }, (_, k) => "l" + k)].join("\n")])), now = texts["00009"];
  const p = await page((await select(await read(api(texts), PROG, now, 0, 0), { identical: true, copies: false })).versions);
  p.$("blame").onclick(); await later();
  assert.deepEqual([...new Set(p.lit)].length, 9);
  assert.deepEqual(p.views.filter(([, , glide]) => glide).map(([, length]) => length), [8, 7, 6, 5, 4]);
  assert.deepEqual([p.pulled.map(x => x[0]), p.front()], [["00001"], "00009"]);
});

test("a card shows the difference in its code: deleted lines at their old place, without a number", async () => {
  const data = await read(api({ "00001": "a\nb\nc\nd", "00002": "a\nx\nc" }), PROG, "a\nx\nc", 0, 0); data.picked = [];
  const p = await page((await select(data, { identical: true, copies: true })).versions), { m, source } = p.stack().at(-1).method;
  assert.match(m, /\+1 −2$/);
  assert.deepEqual([...source.lines], ["a", "b", "x", "c", "d"]);
  assert.deepEqual([...source.numbers], [1, undefined, 2, 3, undefined]);
  assert.deepEqual({ ...source.marks }, { 1: "gone", 2: "add", 4: "gone" });
  assert.deepEqual([p.stack().at(-1).line, p.stack().at(-1).look], [0, 2], "the card opens at its first change and lights no line");
  p.options.onCode(p.stack().at(-1).method, undefined);
  assert.match(p.$("status").textContent, /No line of version 00002 stands here/);
  assert.equal(p.sent.length, 1);
});

test("Only diff leaves the changed and marked lines with three around them; the oldest version stays whole", async () => {
  const old = Array.from({ length: 30 }, (_, i) => "l" + (i + 1)), now = old.slice(); now.splice(14, 1, "new"); 
  const data = await read(api({ "00001": old.join("\n"), "00002": now.join("\n") }), PROG, now.join("\n"), 24, 24);
  const p = await page((await select(data, { identical: false, copies: true })).versions), of = i => p.stack().at(i).method, before = of(-1).k;
  p.$("only").onclick();
  assert.deepEqual([...of(-1).source.lines], ["⋯", "l12", "l13", "l14", "l15", "new", "l16", "l17", "l18", "⋯", "l22", "l23", "l24", "l25", "l26", "l27", "l28", "⋯"]);
  assert.deepEqual([...of(-1).source.numbers].slice(3, 7), [14, undefined, 15, 16]);
  assert.deepEqual([{ ...of(-1).source.marks }, [...of(-1).source.picked]], [{ 4: "gone", 5: "add" }, [13]]);
  assert.notEqual(of(-1).k, before);
  assert.equal(of(0).source.lines.length, 30);
  p.$("only").onclick();
  assert.equal(of(-1).source.lines.length, 31);
});

test("a double click marks the line, asks the host and searches when the answer comes; a move ends a search", async () => {
  const data = await read(api(), PROG, "a\nx\nc", 0, 0); data.picked = [];
  const p = await page((await select(data, { identical: true, copies: true })).versions);
  p.$("blame").onclick(); assert.match(p.$("status").textContent, /Click a line of the code first/);
  const front = p.stack().at(-1).method;
  p.options.onCode(front, 3); p.options.onCode(front, 3); p.options.onOpen(front, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(p.sent.at(-1))), { call: "select", identical: true, copies: true, pick: { id: "00005", lines: [2] } });
  assert.equal(p.sent.length, 2, "ready and one question");
  p.give((await select(data, p.sent.at(-1))).versions); await later();
  assert.deepEqual(p.pulled.map(x => x[0]), ["00002"]);
  p.$("blame").onclick(); p.$("older").onclick(); await later();
  assert.equal(p.pulled.length, 1);
  assert.equal(p.front(), "00002");
  p.$("compare").onclick();
  assert.deepEqual({ ...p.sent.at(-1) }, { call: "compare", older: "00001", newer: "00002" });
});
