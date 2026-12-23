"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const cloud = require("../term-cloud"), topics = require("../global-topics");

const FIXED = ["file", "class"];
const term = (name, kind = "", note = "", more = {}) => ({ name, kind, note, ...more });
const items = (...lists) => lists.map((terms, index) => ({ conversation: "c" + (index + 1), place: "p", to: index + 1, terms }));
const view = (list, store) => cloud.merged(list, store, cloud.recordedIn(list), FIXED);
const answers = choices => Object.fromEntries(Object.entries(choices).map(([name, choice]) => [name, [].concat(choice)]).map(([name, [choice, confidence = 0.9]]) => [name, { type: "choice", choice, confidence }]));

test("a term is one entry over all conversations, with every note and the number of conversations", () => {
  const list = view(items([term("SE38", "transaction", "Runs it")], [term("se38", "tcode", "Runs the report"), term("Flow", "view")]), cloud.empty());
  assert.deepEqual(list.map(item => [item.name, item.count, item.notes.map(note => note.text), item.group]), [["se38", 2, ["Runs the report", "Runs it"], null], ["Flow", 1, [], null]]);
});

test("only similar names are asked about, and only Jev joins them", () => {
  assert.ok(cloud.similar("VS Code", "VSCODE")); assert.ok(cloud.similar("SAP GUI Scripting", "GUI Scripting")); assert.ok(cloud.similar("VERTEX", "--vertex"));
  assert.ok(!cloud.similar("Session Logs", "Logs")); assert.ok(!cloud.similar("Flow", "Step"));
  const store = cloud.empty(), list = items([term("VS Code"), term("VERTEX")], [term("VSCODE"), term("--vertex", "css variable")], [term("VS Code"), term("VERTEX")]);
  const compare = cloud.toCompare(view(list, store), store), asked = compare.filter(({ near }) => near.length);
  assert.deepEqual(asked.map(({ term, near }) => [term.name, near.map(other => other.name)]), [["--vertex", ["VERTEX"]], ["VSCODE", ["VS Code"]]]);
  assert.deepEqual(Object.keys(cloud.sameRequest(asked).questions.same_as_1.criteria), ["name_1", "none"]);
  assert.equal(cloud.joined(store, asked, answers({ same_as_1: "none", same_as_2: "name_1" })), 1);
  cloud.joined(store, compare.filter(({ near }) => !near.length), {});
  assert.deepEqual(view(list, store).map(item => [item.name, item.also, item.count]), [["VS Code", ["VSCODE"], 3], ["VERTEX", [], 2], ["--vertex", [], 1]]);
  assert.deepEqual(cloud.toCompare(view(list, store), store), [], "nothing is asked twice");
  const unsure = cloud.empty(); cloud.joined(unsure, asked, answers({ same_as_1: ["name_1", 0.6], same_as_2: ["name_1", 0.6] }));
  assert.ok(Object.values(unsure.terms).every(item => item.same === null), "a doubtful pair stays apart");
});

test("a spelling joined by mistake is separated for good and keeps the group", () => {
  const store = { groups: { g: { name: "software", about: "" } }, terms: { "VS CODE": { same: null, group: "g", by: "model" }, VSCODE: { same: "VS CODE" } } };
  cloud.separate(store, "vscode");
  const list = view(items([term("VS Code"), term("vscode")]), store);
  assert.deepEqual(list.map(item => [item.name, item.group]), [["VS Code", "g"], ["vscode", "g"]]);
  assert.deepEqual(cloud.toCompare(list, store), []); assert.throws(() => cloud.separate(store, "vscode"), /of its own already/);
});

test("the model makes groups, reuses those there are and may leave a term without one", () => {
  const store = cloud.empty(), list = items([term("Flow", "view"), term("Commit", "button"), term("a.js", "file"), term("JSONL", "log format"), term("lost")]), batch = view(list, store);
  const n = name => batch.findIndex(item => item.name === name) + 1;
  const result = cloud.learnGroups(store, batch, "Here: " + JSON.stringify({ groups: [{ id: "", name: "ui element", about: "Parts of a window", terms: [n("Flow")] }, { id: "", name: "UI Element", terms: [n("Commit")] }, { id: "file", terms: [n("a.js"), n("Flow"), 99] }, { id: "", name: "empty", terms: [] }], left: [n("JSONL")] }), FIXED);
  assert.deepEqual(result, { sorted: 4, created: 1 }); assert.deepEqual(Object.values(store.groups).map(group => group.name), ["ui element"]);
  const names = Object.fromEntries(view(list, store).map(item => [item.name, store.groups[item.group]?.name || item.group]));
  assert.deepEqual(names, { Flow: "ui element", Commit: "ui element", "a.js": "file", JSONL: null, lost: null });
  assert.deepEqual(cloud.toSort(view(list, store), store).map(item => item.name), ["lost"], "what the model left out is asked again, what it put under left is not");
  assert.throws(() => cloud.learnGroups(store, batch, "no", FIXED), /did not return/);
});

test("a clear kind decides for free; Jev decides when sure; the reader's choice stays", () => {
  const store = { groups: { g: { name: "ui element", about: "" } }, terms: {} }, list = items([..."abc"].map(name => term(name, "view")).concat(term("d", "view"), term("e", "mode"), term("f", "mode")));
  for (const key of ["A", "B", "C"]) cloud.place(store, key, "g", "model");
  const now = view(list, store), at = name => now.find(item => item.name === name);
  assert.equal(cloud.inherited(at("d"), now), "g"); assert.equal(cloud.inherited(at("e"), now), null);
  const batch = [at("e"), at("f")];
  assert.deepEqual(Object.keys(cloud.groupRequest(batch, now, store, FIXED).questions.group_of_1.criteria), ["file", "class", "g", "none"]);
  assert.deepEqual(cloud.sorted(store, batch, answers({ group_of_1: "g", group_of_2: ["g", 0.3] }), FIXED).map(item => item.name), ["f"]);
  cloud.moveTerm(store, "E", null, FIXED); assert.equal(cloud.place(store, "E", "g", "jev"), false);
  assert.equal(view(list, store).find(item => item.name === "e").group, null);
  assert.throws(() => cloud.moveTerm(store, "E", "gone", FIXED), /no longer exists/);
});

test("groups are renamed and merged; those that come from the log stay", () => {
  const store = { groups: { g: { name: "view", about: "" }, h: { name: "button", about: "" } }, terms: { A: { same: null, group: "g", by: "model" } } };
  assert.throws(() => cloud.renameGroup(store, "g", "Button", FIXED), /merge the two/); cloud.renameGroup(store, "g", "screen part", FIXED);
  assert.deepEqual([store.groups.g.name, store.groups.g.nameBy], ["screen part", "user"]);
  cloud.mergeGroup(store, "g", "h", FIXED); assert.equal(store.terms.A.group, "h"); assert.ok(!store.groups.g);
  assert.throws(() => cloud.mergeGroup(store, "file", "h", FIXED), /no longer exists/);
});

test("an object the log recorded has its kind for sure in every conversation and is never asked about", () => {
  const store = cloud.empty(), list = items([term("ZCL_DEMO", "class", "", { recorded: true, open: { object_type: "CLAS", object_name: "ZCL_DEMO" } })], [term("zcl_demo", "thing", "Counts")]), [only, ...rest] = view(list, store);
  assert.deepEqual([only.group, only.count, only.open.object_name, rest.length], ["class", 2, "ZCL_DEMO", 0]);
  assert.deepEqual([cloud.toCompare([only], store), cloud.toSort([only], store)], [[], []]);
});

/* The pass itself, over logs in a temporary folder. */
function logs(t, count) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-term-cloud-"));
  fs.mkdirSync(path.join(root, "claude_compatible")); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const add = n => { const base = { timestamp: new Date(Date.UTC(2026, 10, 1, 10, n)).toISOString(), vertex_operation: "Chat", vertex_conversation: "c" + n };
    fs.writeFileSync(path.join(root, "claude_compatible", "claude_2026110" + n + "_100000.jsonl"), [{ ...base, type: "user", message: { role: "user", content: "Build 0.9." + n } }, { ...base, type: "assistant", message: { id: "m" + n, role: "assistant", model: "m", content: [{ type: "text", text: "Built" }] } }].map(item => JSON.stringify(item)).join("\n") + "\n"); };
  for (let n = 1; n <= count; n++) add(n);
  return { root, add, read: () => topics.collect(path.join(root, "claude_compatible")) };
}
const jsonAfter = prompt => JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2));
test("a pass sorts the terms and renews the title of a grown topic; the next one uses the groups, and nothing done is sent again", async t => {
  const { root, add, read } = logs(t, 3), asked = [], evaluated = [], terms = { 1: ["VSIX", "Flow"], 2: ["V.S.I.X", "Step"], 3: ["VSIX", "Lens"], 4: ["Dialog", "Port"] };
  const ask = async prompt => {
    const data = jsonAfter(prompt);
    if (prompt.includes('{"titles"')) { asked.push("titles"); return JSON.stringify({ titles: data.map(({ id }) => ({ id, title: "Build" })) }); }
    if (prompt.includes('{"groups"')) { asked.push("groups " + data.terms.map(item => item.name).sort()); return JSON.stringify({ groups: [{ id: "", name: "ui element", about: "x", terms: data.terms.filter(item => item.kind === "view").map(item => item.n) }], left: data.terms.filter(item => item.kind !== "view").map(item => item.n) }); }
    asked.push("read"); return JSON.stringify({ conversations: data.map(({ id, questions }) => { const n = questions[0].question.at(-1); return { id, topics: [{ name: questions[0].question, about: "x", questions: [1], terms: terms[n].map(name => ({ name, kind: /V/.test(name) ? "package" : name === "Port" ? "address" : "view", note: "" })) }] }; }) });
  };
  const evaluate = async body => { evaluated.push(Object.keys(body.questions)[0]);
    return { answers: Object.fromEntries(Object.entries(body.questions).map(([name, { criteria }]) => [name, { type: "choice", confidence: 0.9, choice: name.startsWith("same") ? "name_1" : name.startsWith("group") ? "none" : Object.keys(criteria).find(id => id.startsWith("global_")) || (criteria.item_1 ? "item_1" : "new") }])) }; };
  const pass = () => topics.group(root, read(), { ask, evaluate });
  assert.deepEqual(await pass(), { read: 3, missed: 0, linked: 3, created: 1, unclear: 0, titled: 1, sorted: 4, groups: 1, joined: 1 });
  assert.deepEqual(asked, ["read", "titles", "groups Flow,Lens,Step,VSIX"]); assert.deepEqual(evaluated, ["topic_of_1", "same_as_1"]);
  let list = topics.list(read(), topics.load(root));
  assert.deepEqual([list.topics.length, list.topics[0].title, list.upkeep], [1, "Build", { titles: 0, terms: 0 }]);
  assert.deepEqual(list.cloud.terms.map(item => [item.name, item.label, item.also, item.count]), [["VSIX", "other", ["V.S.I.X"], 3], ["Flow", "ui element", [], 1], ["Lens", "ui element", [], 1], ["Step", "ui element", [], 1]]);
  asked.length = evaluated.length = 0; await pass(); assert.deepEqual([asked, evaluated], [[], []]);
  add(4); assert.equal((await pass()).sorted, 2);
  // Dialog has a known kind; Port goes to Jev and, as no group fits, to the model. Four conversations are not twice three.
  assert.deepEqual([asked, evaluated], [["read", "groups Port"], ["topic_of_1", "group_of_1"]]);
  list = topics.list(read(), topics.load(root)); assert.equal(list.cloud.terms.find(item => item.name === "Dialog").label, "ui element");
});

test("a title the reader gave is not renewed, and a file from before the cloud is taken as it is", async t => {
  const { root, read } = logs(t, 3), key = n => read().find(item => item.id === "c" + n).questions[0].key;
  fs.mkdirSync(path.join(root, "memory")); const store = by => fs.writeFileSync(topics.file(root), JSON.stringify({ version: 2, conversations: Object.fromEntries([1, 2, 3].map(n => ["c" + n, { topics: { 1: { name: "Build " + n, about: "x", terms: [term("Flow", "view")] } }, questions: { [key(n)]: "1" } }])),
    topics: { global_1: { title: "Mine", titleBy: by, created: "" } }, links: Object.fromEntries([1, 2, 3].map(n => ["c" + n + "|1", { topic: "global_1", by: "jev" }])) }));
  store("user"); let list = topics.list(read(), topics.load(root));
  assert.deepEqual(list.upkeep, { titles: 0, terms: 1 }); assert.equal(list.topics[0].terms[0].label, "view", "until there are groups the model's kind is shown");
  store("model"); list = topics.list(read(), topics.load(root)); assert.equal(list.upkeep.titles, 1);
});
