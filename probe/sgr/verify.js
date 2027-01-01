"use strict";
// Checks the answers of the hard tasks by running the code of the commit in tasks.json, not by reading it.
//   node verify.js
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process"), { EventEmitter } = require("events");
const { commit, tasks } = JSON.parse(fs.readFileSync(path.join(__dirname, "tasks.json"), "utf8"));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-sgr-verify-"));
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: __dirname, encoding: "utf8" }).trim();
execFileSync("git", ["archive", "-o", path.join(dir, "src.tar"), commit, "vscode", "org.vertex.abap.ui/resources"], { cwd: root });
execFileSync("tar", ["-xf", "src.tar"], { cwd: dir });
const load = name => require(path.join(dir, "vscode", name)), router = load("orchestrator-plan.js");
const read = { name: "read", annotations: { readOnlyHint: true } }, edit = { name: "edit" };
const tools = [read, edit, { name: "SAPRead", inputSchema: { type: "object", properties: { type: { type: "string" } } } }, { name: "run_sap_select" }];
async function session(spec) {
  const made = router.createSession({ vscode: {}, task: "x", context: {}, tools, schemas: [], options: { managed: true }, choose: async () => ({ tools, permissions: { write: true, execute: true } }) });
  await made.start("x", { id: 1, ...spec });
  let ran = 0;
  return { guard: made.guard, ran: () => ran, call: (name, args, result) => made.run(name, args, async () => { ran++; if (result instanceof Error) throw result; return result; }).catch(() => {}) };
}
const direct = { direct: true }, bad = () => new Error("ordinary failure"), refused = () => new Error("Invalid arguments for read: x"), yes = value => value ? "yes" : "no";
let n = 0; const fresh = () => ({ n: n++ });
async function staged(verify) {
  let runs = 0;
  const plan = { goal: "g", stages: [{ id: 1, task: "t", depends_on: [], completion_checks: ["c"], operation: "read" }] };
  await router.runPlanned({ plan, verify, session: { start: async () => {}, recover: async () => {}, guard: () => ({ reason: null }) },
    execute: async () => { runs++; return { plan: { stage_id: 1, stage_status: "complete", evidence: ["e"], remaining: [], answer: "a" } }; } });
  return runs;
}
async function webAsks(text, mode) {
  let asked = false; load("review-jev.js").connection = async () => { asked = true; return null; };
  await load("web-intent.js").decide({}, text, { context: { mode } });
  return yes(asked);
}
async function cliArgs(assistant, extra) {
  let args;
  const spawn = (_command, given) => { args = given; const child = Object.assign(new EventEmitter(), { stdin: { on() {}, write() {}, end() {} }, stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} }); setImmediate(() => child.emit("close", 1)); return child; };
  await load("assistant.js").ask({ assistant, executable: "x", spawn, prompt: "p", instructions: "i", schema: { type: "object" }, tools: [], url: "http://127.0.0.1:1/mcp", token: "t", timeout: 5000, ...extra }).catch(error => { if (!args) throw error; });
  return args;
}
const checks = {
  "cached-between-failures": async () => { const s = await session(direct); await s.call("read", { a: 1 }, "A"); await s.call("read", fresh(), bad()); await s.call("read", fresh(), bad()); await s.call("read", { a: 1 }, "A"); await s.call("read", fresh(), bad()); return yes(s.guard().reason); },
  "success-between-failures": async () => { const s = await session(direct); for (const r of [bad(), bad(), "new", bad(), bad()]) await s.call("read", fresh(), r); return yes(s.guard().reason); },
  "stage-repeats": async () => { const s = await session({ operation: "read" }); for (let i = 0; i < 4; i++) await s.call("read", { a: 1 }, "A"); for (let i = 0; i < 3; i++) await s.call("read", fresh(), "B" + i); return s.ran(); },
  "failed-write-cache": async () => { const s = await session(direct); await s.call("read", { a: 1 }, "A"); await s.call("edit", {}, { success: false }); await s.call("read", { a: 1 }, "A"); await s.call("read", { a: 1 }, "A"); return s.ran() - 1; },
  "failure-shapes": async () => { const s = await session(direct); for (const r of [{ success: true, code: 4 }, "Not found: ZFOO", { code: 4 }]) await s.call("read", fresh(), r); return s.guard().failures; },
  "cache-exceptions": async () => { const s = await session(direct); for (let i = 0; i < 2; i++) await s.call("SAPRead", { type: "SYNTAX", name: "Z" }, "ok"); for (let i = 0; i < 2; i++) await s.call("run_sap_select", { q: "x" }, "rows"); return s.ran(); },
  "items-array": () => JSON.parse(load("tool-result.js").bound({ items: Array.from({ length: 150 }, (_, i) => "s" + i) })).items.length,
  "json-in-string": () => (JSON.parse(load("tool-result.js").bound(JSON.stringify({ objects: Array.from({ length: 130 }, (_, i) => "s" + i) }))).match(/"s\d+"/g) || []).length,
  "both-transports": () => webAsks("show my transports", "both"),
  "both-class": () => webAsks("what does ZCL_ABC_DEF do", "both"),
  "verify-throws": () => staged(async () => { throw new Error("no answer"); }),
  "verify-fails": () => staged(async () => ({ status: "failed", checks: [] })),
  "staged-no-confidence": async () => { load("ai-accounting.js").begin = () => ({ callbacks: {}, decision() {}, selection() {}, finish() {}, fail() {} });
    load("jev.js").evaluate = async () => ({ model: "m", usage: {}, answers: { execution_mode: { type: "choice", choice: "staged" }, tool_0: { type: "choice", choice: "include" } } });
    return (await router.select({}, "t", {}, [{ name: "x" }], { decideMode: true, connection: { provider: "typesafe-api", model: "m", key: "k" } })).executionMode; },
  "dependency-answer": async () => { let got; const stage = (id, depends_on) => ({ id, task: "t", depends_on, completion_checks: ["c"], operation: "read" });
    await router.runPlanned({ plan: { goal: "g", stages: [stage(1, []), stage(2, [1])] }, session: { start: async () => {}, advance: async () => {} },
      execute: async (s, context) => { if (s.id === 2) got = context.previous_reports[0].answer.length; return { plan: { stage_id: s.id, stage_status: "complete", evidence: ["e"], remaining: [], answer: "x".repeat(5000) } }; } }); return got; },
  "folder-websearch": async () => { const args = await cliArgs("claude", { workDir: dir, approveUrl: "http://127.0.0.1:1/approve", nativeWebSearch: true }); return yes(args[args.indexOf("--tools") + 1].includes("WebSearch")); },
  "structured-cache": async () => { let body; require("https").request = () => { throw new Error("nothing is sent"); }; await load("anthropic.js").ask({ apiKey: "k", model: "m", prompt: "p", instructions: "i", schema: { type: "object", properties: {} }, tools: [{ name: "x", description: "", inputSchema: { type: "object", properties: {} } }], structuredResult: true,
      onApiRequest: sent => { body = sent.request; } }).catch(() => {}); return yes("cache_control" in body); },
  "luna-effort": async () => (await cliArgs("codex", { model: "gpt-6-luna", effort: "minimal" })).find(arg => /^model_reasoning_effort=/.test(arg)).split("=")[1],
  "argument-reset": async () => { const s = await session(direct); for (let i = 0; i < 5; i++) await s.call("read", fresh(), refused()); await s.call("read", fresh(), "new"); for (let i = 0; i < 4; i++) await s.call("read", fresh(), refused()); let more = 0; while (!s.guard().reason && more < 20) { more++; await s.call("read", fresh(), refused()); } return more; },
  "mixed-failures": async () => { const s = await session(direct); for (const r of [bad(), bad(), refused(), bad()]) await s.call("read", fresh(), r); return yes(s.guard().reason); }
};
(async () => {
  let wrong = 0;
  for (const task of tasks.filter(task => task.level === "hard")) {
    if (!checks[task.id]) { console.log("not run   " + task.id + " (" + task.answer + "): read the code"); continue; }
    let got; try { got = String(await checks[task.id]()); } catch (error) { got = "ERROR " + error.stack.split("\n").slice(0, 3).join(" "); }
    if (got !== task.answer) wrong++;
    console.log((got === task.answer ? "confirmed " : "DIFFERENT ") + task.id + ": " + got + (got === task.answer ? "" : ", tasks.json says " + task.answer));
  }
  fs.rmSync(dir, { recursive: true, force: true }); process.exitCode = wrong ? 1 : 0;
})();
