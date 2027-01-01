"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { create } = require("../path-search");

const ID = "48647647-1234-4567-8901-123456789abc", FILE = "C:/runs/" + ID + ".vertex-debug.json";
const PATH = { text: "smd-path/1\r\nvalue LV_SUM\r\nunit ZCL_ORDER!PRICE\r\nvars LV_SUM\r\nline 3 | a = b.\r\n", statements: 7, left_out: [] };

/* The SAP GUI servers in miniature. WALKS: the answers of smd_path one after another; SEEN: the debuggers each server lists. */
function host({ walks = [], seen = { "GUI<->ABAP Script": [{ id: "s", connection: 0, session: 2, system: "A4H", client: "100", title: "Debugger" }] }, recorded = 0 } = {}) {
  const calls = [], posts = [], shown = [];
  let revision = 1, steps = recorded;
  const search = create({
    call: async (server, tool, args) => {
      calls.push([server, tool, args]);
      if (tool === "smd_discover") {
        if (!seen[server]) throw new Error("not there");
        return { debuggers: seen[server] };
      }
      if (tool === "smd_start") return { state: { REVISION: revision } };
      const walk = walks.shift();
      if (walk instanceof Error) throw walk;
      steps += walk.trace || 0;
      return { ...(walk.file ? { path_file: walk.file } : {}), summary: { replay: FILE },
        state: { REVISION: ++revision, STATUS: walk.status || "stopped", REASON: walk.reason, MESSAGE: walk.message || "", MCP_TRACE: Array(walk.trace || 0).fill({}),
          PATH: { REASONING: walk.reasoning || [] } } };
    },
    post: async message => { posts.push(message); }, show: async step => { shown.push(step); }, steps: () => steps });
  const press = label => { const { id, answers } = posts.at(-1).ask, found = answers.find(a => a.label === label); assert.ok(found, label + " is not among " + answers.map(a => a.label)); return search.answer(id, found.id); };
  return { search, calls, posts, shown, press, tools: () => calls.filter(c => c[1] === "smd_path").map(c => c[2].action) };
}

test("the search is led in the chat: right run, wrong run, a difference that is expected, and the cause", async () => {
  const h = host({ walks: [{ reason: "path_recorded", file: "p.txt", trace: 5, reasoning: [{ STEP: 5, TEXT: "kept" }] },
    { reason: "path_found", trace: 2, reasoning: [{ STEP: 0, TEXT: "I look" }, { STEP: 2, TEXT: "LV_A differs" }] },
    { reason: "path_found", trace: 4, reasoning: [{ STEP: 4, TEXT: "LV_B differs" }] }] });
  await h.search.start("LV_SUM", PATH);
  assert.match(h.posts[0].chat, /7 statements[\s\S]*ZCL_ORDER!PRICE/);
  assert.deepEqual(h.tools(), [], "nothing runs before the person says the program is stopped");
  await h.press("Right run is stopped");
  assert.match(h.posts.at(-1).chat, /through GUI<->ABAP Script[\s\S]*wrong[\s\S]*done twice/);
  await h.press("Find the cause");
  // The recording already holds 5 steps: step 2 of this answer is step 7 there.
  assert.deepEqual(h.posts.at(-1).reasoning, [{ text: "I look" }, { text: "LV_A differs", session_id: ID, step: 7 }]);
  assert.deepEqual(h.shown.at(-1), { session_id: ID, step: 7 });
  await h.press("Expected, go on");
  assert.equal(h.posts.at(-1).reasoning[0].step, 11);
  await h.press("The cause");
  assert.match(h.posts.at(-1).chat, /cause is found[\s\S]*go on in the debugger/);
  assert.deepEqual(h.tools(), ["record", "search", "next"]);
  assert.equal(h.calls.filter(c => c[1] === "smd_path").at(1)[2].path_file, "p.txt");
});

test("scripting is taken first, DIAG where scripting sees no debugger, and both reasons are told when neither does", async () => {
  const diag = [{ id: "d", connection: 1, session: 3, script_loaded: true }];
  const through = async seen => { const h = host({ seen, walks: [{ reason: "path_recorded", file: "p", trace: 1 }] }); await h.search.start("LV_SUM", PATH); await h.press("Right run is stopped"); return h; };
  assert.equal((await through({ "GUI<->ABAP Script": [{ id: "s", connection: 0, session: 2 }], "SAP GUI DIAG": diag })).calls.at(-1)[0], "GUI<->ABAP Script");
  assert.equal((await through({ "GUI<->ABAP Script": [], "SAP GUI DIAG": diag })).calls.at(-1)[0], "SAP GUI DIAG");
  const none = await through({});
  assert.match(none.posts.at(-1).chat, /GUI<->ABAP Script: not there[\s\S]*SAP GUI DIAG: not there/);
  assert.deepEqual(none.tools(), []);
});

test("a right run of one way is not searched with through the other", async () => {
  const seen = { "GUI<->ABAP Script": [{ id: "s", connection: 0, session: 2 }], "SAP GUI DIAG": [{ id: "d", connection: 1, session: 3, script_loaded: true }] };
  const h = host({ seen, walks: [{ reason: "path_recorded", file: "p", trace: 1 }] });
  await h.search.start("LV_SUM", PATH);
  await h.press("Right run is stopped");
  seen["GUI<->ABAP Script"] = [];
  await h.press("Find the cause");
  assert.match(h.posts.at(-1).chat, /Record the right run through SAP GUI DIAG too/);
  assert.deepEqual(h.tools(), ["record"]);
});

test("several debuggers are asked about, an old button does nothing, and a failure leaves the question open", async () => {
  const two = [{ id: "a", connection: 0, session: 2, system: "A4H", client: "100", title: "One" }, { id: "b", connection: 0, session: 3, system: "A4H", client: "100", title: "Two" }];
  const h = host({ seen: { "GUI<->ABAP Script": two }, walks: [new Error("Stale snapshot."), { reason: "path_recorded", file: "p", trace: 1 }] });
  await h.search.start("LV_SUM", PATH);
  const first = h.posts.at(-1).ask;
  await h.press("Right run is stopped");
  assert.match(h.posts.at(-1).chat, /Which one/);
  const posts = h.posts.length;
  await h.search.answer(first.id, "record");
  assert.equal(h.posts.length, posts);
  await h.press("A4H 100 Two");
  assert.equal(h.calls.at(-1)[2].session, 3);
  assert.match(h.posts.at(-1).chat, /Stale snapshot/);
  await h.press("Right run is stopped");
  await h.press("A4H 100 One");
  assert.match(h.posts.at(-1).chat, /right run is recorded/);
});

test("the right run is kept for the same path and not for another one", async () => {
  const h = host({ walks: [{ reason: "path_recorded", file: "p", trace: 1 }] });
  await h.search.start("LV_SUM", PATH);
  await h.press("Right run is stopped");
  await h.search.start("LV_SUM", PATH);
  assert.match(h.posts.at(-1).chat, /recorded already/);
  await h.search.start("LV_X", { ...PATH, text: PATH.text.replace("LV_SUM", "LV_X") });
  assert.deepEqual(h.posts.at(-1).ask.answers.map(a => a.id), ["record", "cancel"]);
});

test("no explanation on the path and an ended program are said as they are", async () => {
  const h = host({ walks: [{ reason: "path_recorded", file: "p", trace: 1 }, { reason: "path_nothing", status: "ended", trace: 3 }] });
  await h.search.start("LV_SUM", PATH);
  await h.press("Right run is stopped");
  await h.press("Find the cause");
  assert.match(h.posts.at(-1).chat, /No statement of the path explains[\s\S]*has ended/);
});
