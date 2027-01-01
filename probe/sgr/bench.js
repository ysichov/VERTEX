"use strict";
// Developer probe, not part of the product: does a reasoning schema before every action (Schema-Guided Reasoning)
// make an agent better? Both variants run the same loop, tools, prompt and model; only the schema of a step differs:
//   plain - the action alone, as a tool call is;
//   sgr   - facts, what is missing, plan and "completed" first, then the action.
// The tasks are read-only questions about a frozen commit of vscode/, each with one exact answer.
// The model is reached through "claude -p" without tools, so no key is needed. codex exec was tried and dropped: gpt-6-luna
// makes tool calls of its own inside one step (code mode), which hides the work the bench is to count.
// "turns" above the number of steps, or "disorder" above 0, mean that a run was not clean.
//
//   node bench.js [--model haiku] [--runs 1] [--level hard|easy|all] [--tasks id,id] [--variant plain|sgr] [--parallel 4] [--steps 14] [--out file.jsonl]
const fs = require("fs"), os = require("os"), path = require("path");
const { spawn, execFileSync } = require("child_process");
const option = (name, value) => { const at = process.argv.indexOf("--" + name); return at < 0 ? value : process.argv[at + 1]; };
const { commit, tasks } = JSON.parse(fs.readFileSync(path.join(__dirname, "tasks.json"), "utf8"));
const model = option("model", "haiku"), maxSteps = Number(option("steps", 14));
const level = option("level", "hard"), variants = option("variant", "plain,sgr").split(",");
const wanted = option("tasks", "").split(",").filter(Boolean);
const work = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-sgr-")), empty = path.join(work, "empty");
fs.mkdirSync(empty);
const out = option("out", path.join(work, "runs.jsonl"));

// The sources of the commit in memory: product code only, without tests and documents that tell the answers.
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: __dirname, encoding: "utf8" }).trim();
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
const files = new Map(git("ls-tree", "--name-only", commit, "vscode/").split("\n").filter(name => name.endsWith(".js"))
  .map(name => [name.slice(7), git("show", commit + ":" + name).split(/\r?\n/)]));

const clip = (text, size) => text.length > size ? text.slice(0, size) + " [cut]" : text;
function act(action) {
  if (action.tool === "list") return [...files].map(([name, lines]) => name + " " + lines.length).join("\n");
  if (action.tool === "grep") {
    let pattern; try { pattern = new RegExp(action.pattern, "i"); } catch (error) { return "Error: " + error.message; }
    if (!action.pattern) return "Error: pattern is empty";
    if (action.path && !files.has(action.path)) return "Error: no file " + action.path;
    const hits = [];
    for (const [name, lines] of files) if (!action.path || action.path === name) lines.forEach((line, i) => { if (pattern.test(line)) hits.push(name + ":" + (i + 1) + ": " + clip(line.trim(), 300)); });
    return hits.length ? hits.slice(0, 40).join("\n") + (hits.length > 40 ? "\n[40 of " + hits.length + " shown]" : "") : "No matches";
  }
  const lines = files.get(action.path);
  if (!lines) return "Error: no file " + action.path;
  const from = Math.max(1, action.line);
  return lines.slice(from - 1, from + 59).map((line, i) => (from + i) + "\t" + clip(line, 900)).join("\n") || "Error: the file has " + lines.length + " lines";
}

const text = { type: "string" }, list = { type: "array", items: text };
const object = properties => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const action = object({ tool: { type: "string", enum: ["list", "grep", "read", "answer"] }, path: text, pattern: text, line: { type: "integer" }, answer: text });
const schemas = { plain: object({ action }),
  sgr: object({ confirmed_facts: list, still_unknown: list, plan_next_steps: list, task_completed: { type: "boolean" }, action }) };
const RULES = "You answer a question about the JavaScript sources of a VS Code extension by reading them. Each reply is one step with one action in its action field.\n"
  + "You have no tools of your own and need none: the program that reads your reply carries the action out and sends you its result with the next step. Every action below works.\n"
  + "Actions: list (all files with their line counts), grep (pattern: a regular expression; path: one file, or empty for all), read (path, line: 60 lines from there), answer (answer: only the value asked for, one word or number, no explanation). Leave the fields an action does not use empty or 0.\n"
  + "Answer from the code you have read, not from a guess. You have " + maxSteps + " steps.";
const GUIDE = "\nFill the fields in order: confirmed_facts - what the results so far prove, with file and line; still_unknown - what the answer still depends on; plan_next_steps - at most five, only the first is done now; task_completed - true only when nothing is unknown; then the action.";

// The CLI must be the real program: a .cmd launcher would need the shell, which breaks a JSON argument.
const claude = option("claude", execFileSync(process.platform === "win32" ? "where" : "which", ["claude"], { encoding: "utf8" }).split(/\r?\n/).find(file => process.platform !== "win32" || /\.exe$/i.test(file)));
if (!claude) throw new Error("Claude Code was not found; pass --claude with the full path of the program.");
function ask(schema, system, prompt) {
  return new Promise((resolve, reject) => {
    const args = ["-p", "--model", model, "--output-format", "json", "--json-schema", JSON.stringify(schema), "--tools", "", "--strict-mcp-config",
      "--no-session-persistence", "--system-prompt", system];
    // Hidden thinking would do the work of the schema in both variants, so it is asked off; "reasoning" shows what is left of it.
    const env = { ...process.env, MAX_THINKING_TOKENS: "0" }; delete env.ANTHROPIC_BASE_URL; delete env.CLAUDECODE;
    const child = spawn(claude, args, { cwd: empty, env, windowsHide: true });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => child.kill(), 120000);
    child.stdout.on("data", data => stdout += data); child.stderr.on("data", data => stderr += data);
    child.on("error", reject);
    child.on("close", () => {
      clearTimeout(timer);
      let reply; try { reply = JSON.parse(stdout); } catch (_) { return reject(new Error("claude: " + clip(stdout + stderr, 400))); }
      if (reply.is_error || !reply.structured_output) return reject(new Error("claude: " + clip(String(reply.result || reply.subtype), 400)));
      resolve({ step: reply.structured_output, usage: reply.usage, cost: reply.total_cost_usd || 0, turns: reply.usage.iterations?.length || reply.num_turns });
    });
    child.stdin.end(prompt);
  });
}

async function run(task, variant, number) {
  const result = { task: task.id, variant, run: number, model, steps: 0, turns: 0, disorder: 0, repeats: 0, errors: 0, cost: 0, input: 0, cached: 0, output: 0, reasoning: 0, answer: null, expected: task.answer, trace: [] };
  const started = Date.now(), seen = new Set(); let history = "";
  try {
    while (result.steps < maxSteps) {
      const { step, usage, cost, turns } = await ask(schemas[variant], RULES + (variant === "sgr" ? GUIDE : ""), "Question: " + task.question + history + "\n\nStep " + (result.steps + 1) + ":");
      result.steps++; result.turns += turns; result.cost += cost; result.output += usage.output_tokens; result.reasoning += usage.output_tokens_details?.thinking_tokens || 0;
      result.cached += usage.cache_read_input_tokens || 0; result.input += usage.input_tokens + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
      if (Object.keys(step).join() !== Object.keys(schemas[variant].properties).join()) result.disorder++;
      result.trace.push(step);
      if (step.action.tool === "answer") { result.answer = step.action.answer; break; }
      const key = JSON.stringify(step.action); if (seen.has(key)) result.repeats++; seen.add(key);
      const reply = act(step.action); if (/^Error:/.test(reply)) result.errors++;
      history += "\n\nStep " + result.steps + ": " + JSON.stringify(step) + "\nResult:\n" + clip(reply, 9000);
    }
  } catch (error) { result.failed = error.message; }
  result.seconds = Math.round((Date.now() - started) / 1000);
  // An explanation after the value does not make it wrong.
  result.correct = (/^[\w-]+/.exec(String(result.answer ?? "").trim().toLowerCase()) || [""])[0] === task.answer;
  fs.appendFileSync(out, JSON.stringify(result) + "\n");
  console.log([task.id, variant, "#" + number, result.failed ? "FAILED " + result.failed : (result.correct ? "ok " : "WRONG ") + result.answer, result.steps + " steps", result.seconds + " s"].join("  "));
  return result;
}

(async () => {
  const queue = [];
  for (let number = 1; number <= Number(option("runs", 1)); number++)
    for (const task of tasks) if (wanted.length ? wanted.includes(task.id) : level === "all" || task.level === level) for (const variant of variants) queue.push([task, variant, number]);
  const results = [];
  await Promise.all(Array.from({ length: Number(option("parallel", 4)) }, async () => { for (let next; (next = queue.shift());) results.push(await run(...next)); }));
  for (const variant of variants) {
    const all = results.filter(r => r.variant === variant), rows = all.filter(r => !r.failed), mean = key => rows.length ? Math.round(10 * rows.reduce((sum, r) => sum + r[key], 0) / rows.length) / 10 : 0;
    console.log("\n" + variant + ": correct " + rows.filter(r => r.correct).length + " of " + rows.length + (all.length > rows.length ? ", " + (all.length - rows.length) + " failed and not counted" : "")
      + "\n  mean per task: steps " + mean("steps") + ", turns " + mean("turns") + ", disorder " + mean("disorder") + ", repeats " + mean("repeats") + ", errors " + mean("errors") + ", input " + mean("input") + " (cached " + mean("cached") + "), output " + mean("output") + ", hidden reasoning " + mean("reasoning") + ", seconds " + mean("seconds")
      + "\n  list price of all runs: $" + all.reduce((sum, r) => sum + r.cost, 0).toFixed(3));
  }
  console.log("\nRuns: " + out);
})();
