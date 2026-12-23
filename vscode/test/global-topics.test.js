"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), Module = require("node:module");
const topics = require("../global-topics");

const line = record => JSON.stringify(record);
const NOTHING = { titled: 0, sorted: 0, groups: 0, joined: 0 };
const FOLDER = { mode: "folder", folder: "c:\\src\\demo" }, SAP = { mode: "sap", system: "A4H", client: "100" };
let minute = 0;
function log(root, name, conversation, context, turns, operation = "Chat") {
  const records = turns.flatMap(([question, answer, topic]) => {
    const base = { timestamp: new Date(Date.UTC(2026, 10, 1, 10, minute++)).toISOString(), vertex_operation: operation, vertex_conversation: conversation, ...(context ? { vertex_context: context } : {}) };
    return [{ ...base, type: "user", message: { role: "user", content: question } },
      ...(topic ? [{ ...base, type: "vertex_topic_routing", report: { status: "routed", topic: { id: topic, label: question, scope: "x" } } }] : []),
      { ...base, type: "assistant", message: { id: name + minute, role: "assistant", model: "m", content: [{ type: "text", text: answer }] } }];
  });
  fs.writeFileSync(path.join(root, "claude_compatible", name + ".jsonl"), records.map(line).join("\n") + "\n");
}
function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-global-topics-"));
  fs.mkdirSync(path.join(root, "claude_compatible"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  log(root, "claude_20261101_100000", "c1", FOLDER, [["Describe the metrics page", "It counts", "topic_0001"], ["and the City view?", "Towers", "topic_0001"], ["Fix the debugger hang", "Done", "topic_0002"]]);
  log(root, "claude_20261102_100000", "c2", FOLDER, [["The metrics page is slow", "Cached"]]);
  log(root, "claude_20261103_100000", "c3", SAP, [["The metrics of ZCL_DEMO", "High"]]);
  log(root, "claude_20261104_100000", "c4", null, [["go on", "ok"]]);
  log(root, "claude_20261105_100000", "c5", FOLDER, [["Generate a commit message", "text"]], "Commit message");
  return root;
}
const read = root => topics.collect(path.join(root, "claude_compatible"));
const links = root => topics.load(root).links;
/* The chat model: one topic for a conversation unless `split` says otherwise; "go on" alone names no subject. */
const conversationsIn = prompt => JSON.parse(prompt.slice(prompt.indexOf("\n\n[") + 2));
/* Requests about titles and groups are answered with nothing; the tests of term-cloud.js answer them. */
const idle = prompt => prompt.includes("{\"titles\"") ? "{\"titles\":[]}" : prompt.includes("{\"groups\"") ? "{\"groups\":[],\"left\":[]}" : "";
const model = (seen = []) => async prompt => { if (idle(prompt)) return idle(prompt); const list = conversationsIn(prompt); seen.push(list);
  return "Here it is: " + JSON.stringify({ conversations: list.map(({ id, questions, topics_found_earlier: earlier }) => {
    const bare = questions.length === 1 && questions[0].question === "go on", parts = new Map();
    if (!bare) for (const q of questions) parts.set(q.part || "", [...(parts.get(q.part || "") || []), q]);
    return { id, unclear: bare ? [1] : [], topics: [...parts.values()].map((list, index) => ({ id: index ? "" : earlier?.[0]?.id || "", name: "About: " + list[0].question, about: "Answer: " + list[0].answer, questions: list.map(q => q.n) })) }; }) }); };
/* Jev, answering by a rule of the test: rule(item, criteria) returns the choice, or [choice, confidence]. */
const jev = (rule, seen = []) => async body => { if (!body.questions.topic_of_1) return { answers: Object.fromEntries(Object.keys(body.questions).map(name => [name, { type: "choice", choice: "none", confidence: 0.9 }])) }; seen.push(body);
  return { answers: Object.fromEntries(Object.entries(body.questions).map(([name, question]) => { const got = [].concat(rule(body.state.items[Number(name.slice(9)) - 1], question.criteria, body.state));
    return [name, { type: "choice", choice: got[0], confidence: got[1] ?? 0.9 }]; })) }; };
const byTitle = part => (_, criteria) => Object.keys(criteria).find(id => id.startsWith("global_") && criteria[id].includes(part));
const pass = (root, rule, options = {}) => topics.group(root, read(root), { ask: model(), evaluate: jev(rule), ...options });

test("the model reads whole conversations; other operations are left out", async t => {
  const root = folder(t), seen = [];
  await pass(root, () => "new", { ask: model(seen) });
  assert.equal(seen.length, 1); assert.equal(seen[0].length, 4, "the commit message is no conversation");
  assert.deepEqual(seen[0][0].questions.map(q => [q.n, q.question, q.answer, q.part]), [[1, "Describe the metrics page", "It counts", "topic_0001"], [2, "and the City view?", "Towers", "topic_0001"], [3, "Fix the debugger hang", "Done", "topic_0002"]]);
  const parts = topics.partsOf(read(root), topics.load(root));
  assert.deepEqual(parts.map(part => [part.key, part.count, part.name]), [["c1|1", 2, "About: Describe the metrics page"], ["c1|2", 1, "About: Fix the debugger hang"], ["c2|1", 1, "About: The metrics page is slow"], ["c3|1", 1, "About: The metrics of ZCL_DEMO"], ["c4|none", 1, ""]]);
});

test("Jev links the named topics across folders and systems; a conversation without a subject never reaches it", async t => {
  const root = folder(t), dir = path.join(root, "claude_compatible"), before = fs.readdirSync(dir).map(name => fs.readFileSync(path.join(dir, name), "utf8")), seen = [];
  const report = await pass(root, item => /slow|ZCL_DEMO/.test(item.name) ? "item_1" : "new", { evaluate: jev(item => /slow|ZCL_DEMO/.test(item.name) ? "item_1" : "new", seen) });
  assert.deepEqual(report, { read: 4, missed: 0, linked: 4, created: 2, unclear: 0, ...NOTHING });
  assert.equal(seen.length, 1); assert.deepEqual(Object.keys(seen[0].state.items[0]), ["n", "name", "about", "question", "artifacts"]); assert.ok(!/go on/.test(JSON.stringify(seen)));
  const list = topics.list(read(root), topics.load(root)), metrics = list.topics.find(topic => topic.title === "About: Describe the metrics page");
  assert.equal(metrics.conversations, 3); assert.equal(metrics.questions, 4);
  assert.deepEqual(metrics.places.sort(), ["folder:c:\\src\\demo", "sap:A4H/100"]);
  assert.deepEqual(list.loose.map(part => part.title), ["go on"]); assert.equal(list.places.reduce((sum, place) => sum + place.waiting, 0), 0);
  assert.deepEqual(fs.readdirSync(dir).map(name => fs.readFileSync(path.join(dir, name), "utf8")), before);
});

test("a later pass reads and links only what is new; a continued conversation keeps its topic", async t => {
  const root = folder(t);
  await pass(root, () => "new");
  log(root, "claude_20261110_100000", "c6", FOLDER, [["Metrics page colours", "Changed"]]);
  log(root, "claude_20261111_100000", "c2", FOLDER, [["still slow", "Faster"]]);
  const asked = [], seen = [], report = await pass(root, null, { ask: model(asked), evaluate: jev(byTitle("Describe the metrics"), seen) });
  assert.deepEqual(asked[0].map(item => [item.questions.map(q => q.question).join(), item.topics_found_earlier?.length || 0]), [["still slow", 1], ["Metrics page colours", 0]]);
  assert.deepEqual(seen.map(body => body.state.items.map(item => item.name)), [["About: Metrics page colours"]]);
  assert.deepEqual(report, { read: 2, missed: 0, linked: 1, created: 0, unclear: 0, ...NOTHING });
  assert.equal(topics.partsOf(read(root), topics.load(root)).find(part => part.key === "c2|1").count, 2);
});

test("a long conversation is read in several steps, each told what was found before", async t => {
  const root = folder(t), seen = [], long = "x".repeat(290);
  log(root, "claude_20261112_100000", "c9", FOLDER, Array.from({ length: 80 }, (_, index) => ["Question " + index + " " + long, "Answer " + long]));
  const planned = topics.plan(read(root), topics.load(root));
  await pass(root, () => "new", { ask: model(seen) });
  assert.equal(seen.length, planned.readings); assert.ok(seen.length >= 2);
  assert.ok(seen.at(-1).at(-1).topics_found_earlier.length === 1);
  assert.equal(topics.partsOf(read(root), topics.load(root)).filter(part => part.conversation === "c9").length, 1);
});

test("questions the model leaves out are counted and read by the next pass, not twice in this one", async t => {
  const root = folder(t), forgetful = async prompt => JSON.stringify({ conversations: conversationsIn(prompt).slice(1).map(({ id, questions }) => ({ id, topics: [{ name: "Named", about: "", questions: questions.map(q => q.n) }] })) });
  const report = await pass(root, () => "new", { ask: forgetful });
  assert.equal(report.missed, 3); assert.equal(topics.plan(read(root), topics.load(root)).conversations, 1);
  assert.equal((await pass(root, () => "new")).read, 1);
});

test("the glossary takes objects from the assistant's own calls, not from search results, request text, failed calls or temporary files", () => {
  const tool = (id, name, input, extra) => ({ type: "tool", name, tool_id: id, text: name + "\n" + JSON.stringify(input, null, 2), ...extra });
  const terms = topics.recorded([{ type: "Referenced objects", objects: [{ object_type: "PROG", object_name: "ID" }] },
    tool("1", "read_sap_method", { object_name: "zcl_demo", object_type: "CLAS", method_name: "run" }), tool("2", "SAPRead", { type: "TABL", name: "ZDEMO" }), tool("3", "SAPRead", { type: "PROG", name: "ZGONE" }),
    { type: "tool result", tool_id: "3", failed: true, text: "404" }, { type: "tool result", tool_id: "2", text: "", objects: [{ object_type: "CLAS", object_name: "ZCL_OTHER" }] },
    tool("4", "sap_transaction", { transaction: "SE24" }), tool("5", "search_sap_objects", { object_type: "CLAS", name: "Z*" }),
    tool("6", "Read", {}, { input: {}, objects: [{ path: "c:\\src\\demo\\a.js", kind: "file" }, { path: path.join(os.tmpdir(), "copy", "b.abap") }] })]);
  assert.deepEqual(terms.map(term => [term.name, term.kind]), [["ZCL_DEMO", "class"], ["ZCL_DEMO->RUN", "method"], ["ZDEMO", "table"], ["SE24", "transaction"], ["C:/src/demo/a.js", "file"]]);
  assert.deepEqual(terms[0].open, { object_type: "CLAS", object_name: "ZCL_DEMO" }); assert.equal(terms[2].open, undefined);
});

test("a topic's glossary joins the model's terms with the recorded ones and counts conversations", async t => {
  const root = folder(t), step = { type: "assistant", timestamp: "2026-11-02T12:00:00Z", vertex_operation: "Chat", vertex_conversation: "c2", vertex_context: FOLDER,
    message: { id: "tool1", role: "assistant", model: "m", content: [{ type: "tool_use", id: "tool1", name: "read_sap_object", input: { object_type: "CLAS", object_name: "ZCL_METRICS" } }, { type: "text", text: "It is in zcl_metrics." }] } };
  fs.appendFileSync(path.join(root, "claude_compatible", "claude_20261102_100000.jsonl"), line(step) + "\n");
  const terms = { c1: [{ name: "SE38", kind: "Transaction", note: "" }, { name: "zcl_metrics", kind: "thing", note: "Counts lines" }], c2: [{ name: "se38", kind: "transaction", note: "Runs the report" }] };
  const ask = async prompt => idle(prompt) || JSON.stringify({ conversations: conversationsIn(prompt).map(({ id, questions }) => ({ id, topics: [{ name: "Metrics", about: "x", terms: terms[id], questions: questions.map(q => q.n) }] })) });
  await pass(root, (_, criteria) => criteria.item_1 ? "item_1" : "new", { ask });
  const [topic] = topics.list(read(root), topics.load(root)).topics;
  assert.deepEqual(topic.terms.map(term => [term.name, term.label, term.notes.map(note => note.text), term.count, term.open]), [["se38", "transaction", ["Runs the report"], 2, undefined],
    ["ZCL_METRICS", "class", ["Counts lines"], 2, { object_type: "CLAS", object_name: "ZCL_METRICS" }]]);
});

test("a file the model names shortly is the recorded file of the same conversation, unless two files fit", async t => {
  const root = folder(t), step = { type: "assistant", timestamp: "2026-11-02T12:00:00Z", vertex_operation: "Chat", vertex_conversation: "c2", vertex_context: FOLDER,
    message: { id: "tool1", role: "assistant", model: "m", content: [...["C:/demo/README.md", "C:/demo/a/x.js", "C:/demo/b/x.js"].map((file, i) => ({ type: "tool_use", id: "t" + i, name: "Read", input: {}, vertex_objects: [{ path: file, kind: "file" }] })), { type: "text", text: "See `README.md` and x.js." }] } };
  fs.appendFileSync(path.join(root, "claude_compatible", "claude_20261102_100000.jsonl"), line(step) + "\n");
  const terms = ["README.md", "x.js"].map(name => ({ name, kind: "file", note: "About " + name }));
  const ask = async prompt => idle(prompt) || JSON.stringify({ conversations: conversationsIn(prompt).map(({ id, questions }) => ({ id, topics: [{ name: "Metrics", about: "x", terms: id === "c2" ? terms : [], questions: questions.map(q => q.n) }] })) });
  await pass(root, (_, criteria) => criteria.item_1 ? "item_1" : "new", { ask });
  const [topic] = topics.list(read(root), topics.load(root)).topics;
  assert.deepEqual(topic.terms.map(term => [term.name, term.notes[0]?.text || "", !!term.open]), [["C:/demo/a/x.js", "", true], ["C:/demo/b/x.js", "", true], ["C:/demo/README.md", "About README.md", true], ["x.js", "About x.js", false]]);
});

test("an object or file the assistant only opened is left out unless a question or an answer names it", t => {
  const root = folder(t), read = (id, name) => ({ type: "tool_use", id, name: "read_sap_object", input: { object_type: "CLAS", object_name: name } });
  const file = (id, name, file) => ({ type: "tool_use", id, name, input: {}, vertex_objects: [{ path: file, kind: "file" }] });
  const step = { type: "assistant", timestamp: "2026-11-02T12:00:00Z", vertex_operation: "Chat", vertex_conversation: "c2", vertex_context: FOLDER, message: { id: "tool1", role: "assistant", model: "m", content: [
    read("1", "ZCL_NAMED"), read("2", "ZCL_NAME"), file("3", "Read", "C:/demo/opened.js"), file("4", "Edit", "C:/demo/changed.js"),
    { type: "tool_use", id: "5", name: "read_sap_method", input: { object_type: "CLAS", object_name: "ZCL_NAMED", method_name: "RUN" } },
    { type: "tool_use", id: "6", name: "read_sap_method", input: { object_type: "CLAS", object_name: "ZCL_NAMED", method_name: "STOP" } }, { type: "text", text: "The fault is in zcl_named=>run." }] } };
  fs.appendFileSync(path.join(root, "claude_compatible", "claude_20261102_100000.jsonl"), line(step) + "\n");
  const objects = topics.collect(path.join(root, "claude_compatible")).find(item => item.id === "c2").questions.flatMap(question => question.objects);
  assert.deepEqual(objects.map(object => object.name), ["ZCL_NAMED", "C:/demo/changed.js", "ZCL_NAMED->RUN"]);
  assert.ok(objects.every(object => !("changed" in object)));
});

test("the tools a conversation called stay out of its glossary and out of the prompt, but not where they were only talked about", async t => {
  const root = folder(t), step = { type: "assistant", timestamp: "2026-11-02T12:00:00Z", vertex_operation: "Chat", vertex_conversation: "c2", vertex_context: FOLDER,
    message: { id: "tool1", role: "assistant", model: "m", content: [{ type: "tool_use", id: "tool1", name: "demo_step", input: { revision: 4 } }] } };
  fs.appendFileSync(path.join(root, "claude_compatible", "claude_20261102_100000.jsonl"), line(step) + "\n");
  const terms = ["Demo_Step", "revision", "SE38"].map(name => ({ name, kind: "tool", note: "" }));
  const ask = async prompt => { if (idle(prompt)) return idle(prompt); assert.doesNotMatch(prompt, /demo_step/); return JSON.stringify({ conversations: conversationsIn(prompt).map(({ id, questions }) => ({ id, topics: [{ name: "Metrics", about: "x", terms, questions: questions.map(q => q.n) }] })) }); };
  await pass(root, (_, criteria) => criteria.item_1 ? "item_1" : "new", { ask });
  const [topic] = topics.list(read(root), topics.load(root)).topics;
  assert.deepEqual(topic.terms.map(term => [term.name, term.count]), [["SE38", 4], ["Demo_Step", 3], ["revision", 3]]);
});

test("grouping one place offers the topics found in the others", async t => {
  const root = folder(t), only = place => item => item.place === place, seen = [];
  await pass(root, () => "new", { only: only("folder:c:\\src\\demo") });
  const report = await pass(root, null, { only: only("sap:A4H/100"), evaluate: jev(byTitle("Describe the metrics"), seen) });
  assert.deepEqual(report, { read: 1, missed: 0, linked: 1, created: 0, unclear: 0, ...NOTHING }); assert.equal(seen[0].state.items.length, 1);
});

/* Jev's recorded answer about eight parts: an own subject, a doubtful one, a bare "test", and five about recording a debug
   session, the first of them doubtful and the last with its votes split between two items of one topic. */
test("doubt about one item does not cost the items that follow it their topic", () => {
  const chosen = [];
  for (const probabilities of [{ new: .96, unclear: .04 }, { item_1: .62, new: .37, unclear: .01 }, { item_1: .01, item_2: .01, unclear: .98 },
    { item_1: .4, item_2: .01, item_3: .08, new: .49, unclear: .02 }, { item_1: .02, item_3: .02, item_4: .93, new: .02, unclear: .01 },
    { item_1: .01, item_3: .01, item_4: .3, item_5: .59, new: .04, unclear: .05 }, { item_4: .02, item_5: .03, item_6: .91, unclear: .04 },
    { item_1: .01, item_3: .01, item_4: .05, item_5: .05, item_6: .38, item_7: .47, new: .01, unclear: .02 }]) {
    const topic = topics.decide({ probabilities }, chosen); chosen.push(topic === "new" ? "topic of " + (chosen.length + 1) : topic);
  }
  assert.deepEqual(chosen, ["topic of 1", "topic of 2", null, ...Array(5).fill("topic of 4")]);
});

test("an even split between known topics, or a doubtful answer, links nothing", async t => {
  assert.equal(topics.decide({ choice: "global_a", confidence: .1, probabilities: { global_a: .4, global_b: .4, new: .1, unclear: .1 } }, []), null);
  assert.equal(topics.decide({ choice: "item_1", confidence: .9 }, ["global_a"]), "global_a");
  assert.equal((await pass(folder(t), () => ["new", 0.3])).unclear, 4);
});

test("the reader's title, merge and move survive the next pass", async t => {
  const root = folder(t);
  await pass(root, () => "new");
  const list = () => topics.list(read(root), topics.load(root)), at = title => list().topics.find(topic => topic.title.includes(title));
  topics.rename(root, at("Describe").id, "Metrics");
  topics.merge(root, at("slow").id, at("Metrics").id);
  assert.equal(at("Metrics").conversations, 2);
  topics.merge(root, at("ZCL_DEMO").id, at("Metrics").id);
  assert.equal(at("Metrics").places.length, 2, "a topic of a SAP system joins one of a folder");
  const part = key => topics.partsOf(read(root), topics.load(root)).find(item => item.key === key);
  topics.move(root, part("c2|1"), null); topics.move(root, part("c4|none"), at("Metrics").id);
  const seen = [], asked = [];
  await pass(root, null, { ask: model(asked), evaluate: jev(() => "new", seen) });
  assert.equal(seen.length + asked.length, 0); assert.equal(at("Metrics").conversations, 3);
  assert.deepEqual(list().loose.map(item => item.conversation), ["c2"]);
});

test("a stopped pass and an unusable answer keep what was decided", async t => {
  const root = folder(t), controller = new AbortController(), asked = [];
  await assert.rejects(pass(root, () => "new", { ask: async () => "sorry" }), /did not return the conversations' topics/);
  await assert.rejects(pass(root, null, { signal: controller.signal, ask: async prompt => { const answer = await model()(prompt); controller.abort(); return answer; } }), /is kept/);
  assert.equal(Object.keys(topics.load(root).conversations).length, 4); assert.equal(Object.keys(links(root)).length, 0);
  assert.equal((await pass(root, () => "new", { ask: model(asked) })).linked, 4); assert.equal(asked.length, 0, "what was read is not sent again");
});

test("an unreadable file stops the work and is not overwritten", t => {
  const root = folder(t), file = topics.file(root);
  fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, "{ broken");
  assert.throws(() => topics.change(root, () => {}), /cannot be read/);
  fs.writeFileSync(file, '{"version":9}');
  assert.throws(() => topics.rename(root, "x", "y"), /unknown format/);
  assert.equal(fs.readFileSync(file, "utf8"), '{"version":9}');
});

/* The window's own handler, with a stand-in for VS Code, Jev and the chat model. */
test("Topics in Logs & Cost asks before it sends, groups, and opens a conversation at its question", async t => {
  const root = folder(t), sent = [], infos = [], errors = [], asked = [], asks = [], original = Module._load;
  let receive, close, consent, on = true, evaluated = 0;
  Module._load = function (request, parent, isMain) {
    if (request === "./review-jev") return { enabled: () => on, connection: async () => ({ provider: "typesafe-api", key: "k", model: "jev" }), estimateTokens: () => 1, paced: (_vscode, _connection, _size, run) => run() };
    if (request === "./ai-accounting") return { begin: () => ({ callbacks: {}, decision() {}, finish() {}, fail() {} }) };
    if (request === "./jev") return { evaluate: async (_provider, _key, _model, state, questions) => { evaluated++; return jev(() => "new")({ state, questions }); } };
    return original.call(this, request, parent, isMain);
  };
  delete require.cache[require.resolve("../log-report")];
  const logs = require("../log-report"), values = { logPath: root, contextMode: "zero" };
  t.after(() => { close?.(); Module._load = original; delete require.cache[require.resolve("../log-report")]; });
  const panel = { visible: true, reveal() {}, webview: { html: "", postMessage: async message => { sent.push(message); return true; }, onDidReceiveMessage: fn => { receive = fn; } }, onDidDispose: fn => { close = fn; } };
  const vscode = { ViewColumn: { One: 1, Beside: -2 }, ProgressLocation: { Notification: 15 }, commands: { executeCommand: async () => {} },
    workspace: { workspaceFolders: [], getConfiguration: () => ({ get: (key, fallback) => values[key] ?? fallback, inspect: () => undefined }) },
    window: { createWebviewPanel: () => panel, showErrorMessage: text => errors.push(text), showInformationMessage: text => infos.push(text),
      showWarningMessage: async (text, options) => { asked.push(text + "\n" + options.detail); return consent; }, showInputBox: async () => "My title",
      withProgress: (_options, run) => run({ report() {} }, { onCancellationRequested() {} }) } };
  logs.open(vscode, { askModel: async (prompt, options) => { asks.push(options.operation); return { answer: await model()(prompt) }; } });
  assert.match(panel.webview.html, /window\.vertexCanGroupTopics = true/);
  const last = action => sent.filter(message => message.action === action).at(-1);
  await receive({ action: "globalTopics" });
  assert.deepEqual(errors, []); assert.equal(last("globalTopics").topics.length, 0);
  await receive({ action: "groupTopics", place: "sap:A4H/100" });
  assert.equal(evaluated, 0, "nothing is sent without consent"); assert.match(asked[0], /reads 1 conversation [\s\S]*in 1 call\.[\s\S]*jev of typesafe-api[\s\S]*logs are not changed/);
  consent = "Group topics";
  await receive({ action: "groupTopics", place: "sap:A4H/100" });
  assert.equal(evaluated, 1); assert.deepEqual(asks, ["Conversation topics"]);
  const topic = last("globalTopics").topics[0];
  assert.equal(topic.title, "About: The metrics of ZCL_DEMO"); assert.match(infos.at(-1), /1 linked, 1 new topic, 0 left/);
  await receive({ action: "renameTopic", id: topic.id });
  assert.equal(last("globalTopics").topics[0].title, "My title");
  await receive({ action: "openTopicPart", key: topic.parts[0].key });
  const opened = last("openConversation");
  assert.equal(opened.id, "claude_20261103_100000"); assert.equal(opened.placeKey, "sap:A4H/100"); assert.equal(opened.promptKey, "claude_20261103_100000:0"); assert.match(opened.date, /^2026-11-0\d$/);
  on = false;
  await receive({ action: "groupTopics", place: "" });
  assert.match(errors.at(-1), /switched off/); assert.ok(last("globalTopicsIdle"));
});

test("Eclipse, which shares the page, has no Topics button", () => {
  const page = fs.readFileSync(path.join(__dirname, "../../org.vertex.abap.ui/resources/log-report.html"), "utf8");
  assert.match(page, /id="view-topics"[^>]* hidden>/);
  assert.match(page, /"view-topics"\)\.hidden = !window\.vertexCanGroupTopics/);
});
