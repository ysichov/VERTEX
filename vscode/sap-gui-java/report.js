"use strict";
/* Report runs in SAP GUI for Java: a report is started from SE38 in a window this server opens for itself, filled,
   run under the Smart Debugger script and recorded to its end. The run file has the format of sap-gui-mcp.exe
   (sap-gui-run/1), so VERTEX replays it the same way. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { folder } = require("./bridge-client");
const { windowId, index, plain, yes, sleep, scriptName, ROUND_TRIP_SECONDS } = require("./gui");

const NO_PROGRESS_SECONDS = 130;
const EDITOR_PROGRAM = "wnd[0]/usr/ctxtRS38M-PROGRAMM";
const EDITOR = "wnd[0]/usr/cntlEDITOR/shellcont/shell";

const str = (map, key) => map && map[key] !== undefined && map[key] !== null ? String(map[key]) : "";
const flag = (map, key) => ["X", "True", "true"].includes(str(map, key));
const int = value => Number.parseInt(value, 10) || 0;
const runFolder = () => path.join(folder(), "runs");

/* Joins the F8 blocks of one run into numbered steps. Every block renumbers its calls and repeats the values it
   first meets, so a call is followed by its stack level and a value is kept only where it differs from the last one.
   The first stop of a block carries no call number: 0 until the next stop in the same call tells it. */
class Recording {
  constructor() { this.stack = []; this.steps = []; this.truncated = false; this.position = null; this.calls = 0; this.block = 0; }

  start(state) {
    this.position = (state.STACK || [])[0] || null;
    if (!this.position) throw new Error("The debugger shows no ABAP stack.");
  }

  static byStep(state, key) {
    const result = new Map();
    for (const item of state[key] || []) {
      const step = int(item.STEP);
      if (!result.has(step)) result.set(step, []);
      result.get(step).push(item);
    }
    return result;
  }

  add(state) {
    if (!Object.hasOwn(state, "INITIAL_VALUES")) throw new Error(scriptName() + " in this system is older than this server. Install the current version.");
    this.block++;
    if (flag(state, "HISTORY_TRUNCATED")) this.truncated = true;
    const initial = Recording.byStep(state, "INITIAL_VALUES"), changes = Recording.byStep(state, "CHANGES"), tables = Recording.byStep(state, "TABLES");
    const trace = state.MCP_TRACE || [];
    for (let i = 0; i <= trace.length; i++) {
      const stop = i === 0 ? this.position : trace[i - 1];
      // The first stop of a later block is the last one of the block before.
      const repeated = i === 0 && this.steps.length > 0;
      const frame = this.enter(stop, i === 0 ? 0 : int(stop.ACTIVATION));
      const step = repeated ? this.steps[this.steps.length - 1] : { step: this.steps.length + 1, call: frame.call, level: int(stop.STACKLEVEL),
        program: str(stop, "PROGRAM"), include: str(stop, "INCLUDE"), line: int(stop.LINE), event: str(stop, "EVENTNAME"), event_type: str(stop, "EVENTTYPE"), changes: [] };
      if (!repeated) this.steps.push(step);
      for (const item of initial.get(i) || []) Recording.scalar(frame, step.changes, str(item, "NAME"), str(item, "VALUE"), null);
      for (const item of changes.get(i) || []) Recording.scalar(frame, step.changes, str(item, "NAME"), str(item, "NEW_VALUE"), item.LOCATION);
      for (const item of tables.get(i) || []) Recording.table(frame, step.changes, item);
    }
    if (trace.length) this.position = trace[trace.length - 1];
  }

  enter(stop, activation) {
    const level = int(stop.STACKLEVEL), where = str(stop, "PROGRAM") + "|" + str(stop, "EVENTTYPE") + "|" + str(stop, "EVENTNAME");
    while (this.stack.length && this.stack[this.stack.length - 1].level > level) this.stack.pop();
    const top = this.stack[this.stack.length - 1];
    if (top && top.level === level && top.where === where && (top.block < this.block || top.activation === 0 || top.activation === activation)) {
      top.block = this.block;
      top.activation = activation;
      return top;
    }
    if (top && top.level === level) this.stack.pop();
    const frame = { level, block: this.block, activation, call: ++this.calls, where, values: new Map(), tables: new Map() };
    this.stack.push(frame);
    return frame;
  }

  static scalar(frame, list, name, value, by) {
    const known = frame.values.has(name), old = known ? frame.values.get(name) : "";
    frame.values.set(name, value);
    if (known ? old === value : value === "") return;
    const change = { name, value };
    if (known) change.old = old;
    if (by) { change.by_include = str(by, "INCLUDE"); change.by_line = int(by.LINE); }
    list.push(change);
  }

  static table(frame, list, item) {
    const name = str(item, "NAME"), added = (item.ROWS_JSON || []).map(String);
    const known = frame.tables.has(name), rows = known ? frame.tables.get(name) : [];
    let from = 1, deleted = known ? rows.length : 0;
    if (flag(item, "IS_DELTA")) {
      if (!known) throw new Error("The recording changes rows of " + name + " that it never showed.");
      from = int(item.DELTA_FROM);
      deleted = int(item.DELTA_DEL);
    }
    const updated = flag(item, "IS_DELTA") ? rows.slice(0, from - 1).concat(added, rows.slice(from - 1 + deleted)) : added;
    frame.tables.set(name, updated);
    if (known ? rows.length === updated.length && rows.every((row, i) => row === updated[i]) : updated.length === 0) return;
    list.push({ name, from, deleted, rows: added.map(Recording.row), count: updated.length });
  }

  // A row arrives as {"FIELD": value} with names relative to it, an elementary line as its value alone. A field that is a
  // table holds the array of its rows; what could not be read is {"#ISSUE": why}. The cells with names, types and flags
  // that the Smart Debugger script wrote before are refused, not read: that script records one step per block.
  static row(json) {
    const row = JSON.parse(json);
    if (Array.isArray(row)) throw new Error("The table rows come in the format of an older Smart Debugger script. Pull the current Z_SMART_DEBUGGER_DIAG from abapGit.");
    return Recording.cell(row);
  }

  static cell(value) {
    if (Array.isArray(value)) return value.map(Recording.cell);
    if (!value || typeof value !== "object") return value;
    if (Object.prototype.hasOwnProperty.call(value, "#ISSUE")) return "<" + value["#ISSUE"] + ">";
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, Recording.cell(item)]));
  }
}

function saveRun(run) {
  fs.mkdirSync(runFolder(), { recursive: true, mode: 0o700 });
  const file = path.join(runFolder(), run.run_id + ".json");
  fs.writeFileSync(file + ".partial", JSON.stringify(run), { mode: 0o600 });
  fs.renameSync(file + ".partial", file);
  return file;
}

function loadRun(args) {
  const id = str(args, "run_id").toLowerCase();
  if (!/^[0-9a-f-]{8,36}$/.test(id)) throw new Error("run_id is the one sap_run_report returned, or its first 8 characters.");
  let files = [];
  try { files = fs.readdirSync(runFolder()).filter(name => name.startsWith(id) && name.endsWith(".json")); } catch (_) { }
  if (files.length !== 1) throw new Error(files.length === 0 ? "No run " + id + "." : "Several runs start with " + id + ".");
  return JSON.parse(fs.readFileSync(path.join(runFolder(), files[0]), "utf8"));
}

const short = value => { const text = typeof value === "string" ? value : JSON.stringify(value); return text.length <= 300 ? text : text.slice(0, 300) + "...(" + text.length + " characters)"; };

function source(args) {
  const run = loadRun(args), sources = run.sources;
  if (!sources || typeof sources !== "object") throw new Error("This run was recorded without sources. Read them through ADT, or run again with sources.");
  const include = str(args, "include").trim().toUpperCase();
  if (!Object.hasOwn(sources, include)) throw new Error("The run did not go through " + include + ". Includes: " + Object.keys(sources).join(", ") + ".");
  const lines = sources[include];
  if (!lines.length) throw new Error("SAP did not let the debugger read " + include + ".");
  const from = index(args, "from_line", 1), to = Math.min(lines.length, index(args, "to_line", lines.length));
  let text = "";
  for (let i = Math.max(1, from); i <= to; i++) text += i + ": " + lines[i - 1] + "\n";
  return text;
}

function history(args) {
  const run = loadRun(args), steps = run.steps;
  const from = index(args, "from_step", 1), limit = index(args, "limit", 200), line = index(args, "line", 0);
  if (from < 1 || limit < 1 || limit > 1000) throw new Error("from_step starts at 1 and limit is 1 to 1000.");
  const variable = str(args, "variable").trim().toUpperCase(), where = str(args, "object").trim().toUpperCase();
  const out = ["run " + run.run_id + " " + run.program + " " + run.system + "/" + run.client + " " + JSON.stringify(run.selection) + ", " + steps.length + " steps"
    + (run.complete ? "" : ", INCOMPLETE: " + str(run, "reason")),
    "#step c<call> l<stack level> program event include:line, then the values that differ at that stop. A stop stands before its line runs; 'by' is the line that made the change."];
  let shown = 0, next = 0;
  for (let i = from - 1; i < steps.length; i++) {
    const step = steps[i];
    const changes = step.changes.filter(c => !variable || c.name === variable || String(c.name).startsWith(variable + "-"));
    if (variable && !changes.length) continue;
    if (line > 0 && step.line !== line) continue;
    if (where && !str(step, "program").startsWith(where) && !str(step, "include").startsWith(where) && step.event !== where) continue;
    if (shown++ === limit) { next = i + 1; break; }
    out.push("#" + step.step + " c" + step.call + " l" + step.level + " " + str(step, "program").replace(/=+[CP]?=*$/, "").replace(/=+$/, "") + " " + step.event + " " + step.include + ":" + step.line);
    for (const change of changes) {
      if (change.rows) {
        out.push("  " + change.name + ": " + change.count + " rows; from row " + change.from + " deleted " + change.deleted + ", inserted " + change.rows.length);
        for (const row of change.rows.slice(0, 20)) out.push("    " + short(row));
        if (change.rows.length > 20) out.push("    (" + (change.rows.length - 20) + " more inserted rows are not shown)");
        continue;
      }
      out.push("  " + change.name + ": " + (Object.hasOwn(change, "old") ? "'" + short(change.old) + "' -> " : "") + "'" + short(change.value) + "'"
        + (Object.hasOwn(change, "by_line") ? "  by " + change.by_include + ":" + change.by_line : ""));
    }
  }
  if (next > 0) out.push("next from_step: " + next);
  return out.join("\n") + "\n";
}

/* sap_run_report and the windows it keeps. */
function reports(screens) {
  const { gui, text, find, must, busy, exists, roundTrip, background, press, fields, inputFields, fill, message, outputText, isDebugger, snapshot, visit, assemble } = screens;
  // Runs happen in one window of their own, so nothing the user has open is left or overwritten.
  // It stays open between runs: SAP GUI can hang when one window opens while another is still closing.
  const ownWindows = new Map();
  const number = window => int(String(window).match(/\/ses\[(\d+)\]$/)[1]);

  async function openNumbers(connection, except) {
    const numbers = new Set();
    for (const window of await gui.sessions()) {
      const match = window.id.match(/^\/app\/con\[(\d+)\]\/ses\[(\d+)\]$/);
      if (match && Number(match[1]) === connection && Number(match[2]) !== except) numbers.add(Number(match[2]));
    }
    return numbers;
  }

  async function ownWindow(connection) {
    const kept = ownWindows.get(connection);
    if (kept) {
      // After a new logon the same number can belong to a window of the user: SAP's own session id tells.
      if (await exists(kept.id) && await busy(kept.id)) throw new Error("The previous report in " + kept.id + " is still running or has stopped in a debugger. Finish it in SAP GUI first.");
      if (await exists(kept.id) && await text(kept.id, "Info.SystemSessionId") === kept.systemSession) {
        if (await busy(kept.id)) throw new Error("The previous report in " + kept.id + " is still running or has stopped in a debugger. Finish it in SAP GUI first.");
        // Anywhere else the user has taken the window over or still has to answer the last report.
        if (await find(kept.id, EDITOR_PROGRAM)) return kept.id;
      }
      ownWindows.delete(connection);
    }
    if (!(await gui.sessions()).some(window => window.id.startsWith("/app/con[" + connection + "]/"))) throw new Error("No SAP GUI connection " + connection + ". Log on in SAP GUI, then call sap_sessions.");
    const before = await openNumbers(connection, -1);
    let from = null;
    for (const n of before) {
      const id = windowId(connection, n);
      if (await busy(id) || await isDebugger(id)) continue;
      from = id;
      break;
    }
    if (!from) throw new Error("Every SAP GUI window of this connection is busy or is a debugger. Leave one window free.");
    await roundTrip(() => press(from, "CreateSession"), "Opening a window");
    for (let i = 0; i < 100; i++) {
      const added = [...await openNumbers(connection, -1)].filter(n => !before.has(n));
      if (added.length) {
        const id = windowId(connection, added[0]);
        if (!(await busy(id))) { ownWindows.set(connection, { id, systemSession: await text(id, "Info.SystemSessionId") }); return id; }
      }
      await sleep(100);
    }
    throw new Error("SAP GUI opened no new window. " + (await message(from)).text);
  }

  async function openEditorScreen(window, program) {
    await roundTrip(() => press(window, "StartTransaction", "SE38"), "SE38");
    const field = await find(window, EDITOR_PROGRAM);
    if (!field) throw new Error("SE38 did not open. " + (await message(window)).text);
    await gui.set(field, "Text", program);
  }

  /* The breakpoint button is a toggle: message ED 056 says it was set, ED 208 that it was deleted. */
  async function setBreakpoint(window, line, wanted) {
    for (let attempt = 0; attempt < 2; attempt++) {
      await gui.call(await must(window, EDITOR), "SetSelectionPosInLine", line, 0);
      await press(await must(window, "wnd[0]/tbar[1]/btn[48]"), "Press");
      const said = await message(window), code = said.id + said.number;
      if (code !== "ED056" && code !== "ED208") throw new Error("No breakpoint on line " + line + ": " + said.text);
      if ((code === "ED056") === wanted) return attempt === 0;
    }
    throw new Error("The breakpoint on line " + line + " could not be " + (wanted ? "set" : "deleted") + ".");
  }

  // Returns the lines whose breakpoints were not there before, which are the ones to delete afterwards.
  async function breakpoints(window, program, lines, wanted) {
    const changed = [];
    await openEditorScreen(window, program);
    await roundTrip(() => press(window + "/wnd[0]", "SendVKey", 7), "Opening the report in SE38");
    if (!(await find(window, EDITOR))) throw new Error("SE38 did not show the source of " + program + ". " + (await message(window)).text);
    const count = int(await gui.call(await must(window, EDITOR), "GetLineCount"));
    for (const line of lines) {
      if (line < 1 || line > count) throw new Error(program + " has " + count + " lines, not line " + line + ".");
      if (await setBreakpoint(window, line, wanted)) changed.push(line);
    }
    return changed;
  }

  const atSelection = async (window, program) => await text(window, "Info.Program") === program
    && await text(window, "ActiveWindow.Type") === "GuiMainWindow" && !!(await find(window, "wnd[0]/tbar[1]/btn[8]"));

  async function openSelection(window, program) {
    await openEditorScreen(window, program);
    await roundTrip(() => press(window + "/wnd[0]", "SendVKey", 8), "Opening the selection screen of " + program);
    if (await atSelection(window, program)) return;
    const said = await message(window);
    if (await text(window, "Info.Program") === "SAPLWBABAP") throw new Error("SE38 did not start " + program + ". " + said.text);
    throw new Error(program + " showed no selection screen. SE38 started it at once, unrecorded. The screen now: "
      + await text(window, "ActiveWindow.Text") + "\n" + await outputText(window));
  }

  async function panelState(connection, debuggerNumber, action, revision) {
    const args = { connection, session: debuggerNumber };
    if (action !== "START") { args.action = action; args.revision = revision; }
    // The run's own loop leaves the report's lists and keeps their text.
    return (await snapshot(args, action === "START" ? null : action, action === "START", { releaseLists: false })).state;
  }

  async function openPanel(connection, debuggerNumber) {
    const panel = await visit(windowId(connection, debuggerNumber));
    if (!panel.bar || panel.edits.length !== 2) throw new Error("The Smart Debugger panel is not open.");
    return panel;
  }

  // For a system without ADT: the script reads the includes the run went through. The debuggee is over by then.
  async function readSources(connection, debuggerNumber, revision, steps) {
    const includes = [...new Set(steps.map(s => str(s, "include")))];
    const work = async () => {
      let panel = await openPanel(connection, debuggerNumber);
      await gui.set(panel.edits[0], "Text", JSON.stringify(includes));
      await press(panel.bar, "PressButton", "MCP_SOURCE");
      for (let i = 0; i < 50; i++) {
        panel = await openPanel(connection, debuggerNumber);
        const raw = await gui.read(panel.edits[1], "Text");
        let head = null;
        try { head = JSON.parse(String(raw).trim()); } catch (_) { }
        if (head && int(head.REVISION) === revision + 1)
          return assemble(raw, async () => {
            const current = await openPanel(connection, debuggerNumber);
            await press(current.bar, "PressButton", "MCP_PAGE");
            return gui.read((await openPanel(connection, debuggerNumber)).edits[1], "Text");
          }, "smd-source/1");
        await sleep(100);
      }
      throw new Error("Smart Debugger returned no sources. Install the current " + scriptName() + ".");
    };
    let read;
    try { read = await roundTrip(work, "Reading the sources"); }
    catch (error) { throw new Error(/did not finish/.test(error.message) ? "Reading the sources took longer than " + ROUND_TRIP_SECONDS + " seconds." : error.message); }
    const found = {};
    for (const item of read.SOURCES || []) found[str(item, "INCLUDE")] = item.LINES;
    return found;
  }

  async function closeDebugger(connection, debuggerNumber) {
    const id = windowId(connection, debuggerNumber);
    // SAP GUI for Java can ignore a close pressed right after the program ended: it is pressed again while the window stays.
    for (let i = 0; i < 150; i++) {
      if (!(await exists(id))) return;
      if (i % 30 === 0 && !(await busy(id))) openPanel(connection, debuggerNumber).then(panel => press(panel.bar, "PressButton", "MCP_CLOSE")).catch(() => { });
      await sleep(100);
    }
    throw new Error("The debugger window " + id + " did not close. Close it in SAP GUI.");
  }

  // Back to the first screen of SE38, where ownWindow expects the window for the next run.
  async function leaveReport(window) {
    if (!(await exists(window)) || await busy(window)) return;
    // The answer of the run matters more. A window that stays elsewhere is not used again.
    try { await roundTrip(() => press(window, "StartTransaction", "SE38"), "SE38"); } catch (_) { }
  }

  // The client has gone. Windows the user works in or a report still runs in stay open.
  async function closeOwnWindows() {
    for (const [connection, kept] of ownWindows) {
      try {
        if (!(await exists(kept.id)) || await busy(kept.id) || await text(kept.id, "Info.SystemSessionId") !== kept.systemSession || !(await find(kept.id, EDITOR_PROGRAM))) continue;
        await roundTrip(() => press("/app/con[" + connection + "]", "CloseSession", kept.id), "Closing the window");
      } catch (_) { /* Nobody is left to tell, and SAP GUI may have been closed before. */ }
    }
  }

  async function runReport(args, notifyProgress) {
    const program = str(args, "program").trim().toUpperCase();
    if (!/^[A-Z0-9_/]{1,40}$/.test(program)) throw new Error("program must be the exact name of a report.");
    const selection = Object.hasOwn(args, "selection") ? args.selection : {};
    if (!selection || typeof selection !== "object" || Array.isArray(selection)) throw new Error("selection must map field names to values.");
    const lines = Array.isArray(args.breakpoints) ? [...new Set(args.breakpoints.map(int))] : [];
    const sources = args.sources === true;
    const connection = index(args, "connection", 0);
    if (!Object.hasOwn(args, "connection") && (await gui.call("/app", "Children") || []).length > 1)
      throw new Error("Several SAP systems are open. Call sap_sessions and give connection.");
    const window = await ownWindow(connection);
    let answer;
    try { answer = await inWindow(window, connection, program, args, selection, lines, sources, notifyProgress); }
    catch (error) {
      if (await exists(window) && !(await busy(window))) await leaveReport(window);
      throw error;
    }
    // A report that still runs or waits for an answer keeps its window for the user.
    if (!answer || answer.status === "finished" || answer.status === "selection_error") await leaveReport(window);
    return answer;
  }

  async function inWindow(window, connection, program, args, selection, lines, sources, notifyProgress) {
    if (args.screen_only === true) {
      await openSelection(window, program);
      return { status: "selection_screen", program, title: await text(window, "ActiveWindow.Text"), fields: await inputFields(window) };
    }
    const own = lines.length ? await breakpoints(window, program, lines, true) : [];
    try { return await recorded(window, connection, program, selection, lines, sources, notifyProgress); }
    finally {
      if (own.length && await exists(window) && !(await busy(window))) await breakpoints(window, program, own, false);
    }
  }

  async function recorded(window, connection, program, selection, lines, sources, notifyProgress) {
    let waitingForSelection = lines.length > 0 && Object.keys(selection).length === 0;
    if (!waitingForSelection) await openSelection(window, program);
    if (!waitingForSelection) await fill(window, selection);
    const info = await gui.get(window, "Info.SystemName", "Info.Client");
    const chosen = async () => Object.fromEntries((await fields(window)).filter(f => f.changeable).map(f => [f.name, f.value]));
    const run = { format: "sap-gui-run/1", run_id: crypto.randomUUID(), created: new Date().toISOString(),
      system: plain(info["Info.SystemName"]), client: plain(info["Info.Client"]), program, selection: waitingForSelection ? {} : await chosen() };
    if (!lines.length) await roundTrip(async () => {
      await gui.set(await must(window, "wnd[0]/tbar[0]/okcd"), "Text", "/h");
      await press(window + "/wnd[0]", "SendVKey", 0);
    }, "Switching on debugging");

    const started = Date.now();
    let progressAt = Date.now(), notifiedAt = Date.now();
    const ownNumber = number(window);
    let debuggerNumber = -1, revision = 0;
    const before = await openNumbers(connection, ownNumber);
    const recorder = new Recording();
    let output = "", status = null, reason = "", shownText = "", complete = true, leaving = false;
    let step = null, press8 = background(() => press(window + "/wnd[0]", "SendVKey", 8));
    let idle = 0, blocks = 0;
    const notify = text => { notifiedAt = Date.now(); if (notifyProgress) notifyProgress(text); };
    const stepTask = () => background(() => panelState(connection, debuggerNumber, "F8", revision));
    const finish = async state => {
      if (sources) run.sources = await readSources(connection, debuggerNumber, int(state.REVISION), recorder.steps);
      await closeDebugger(connection, debuggerNumber);
    };
    notify("Report started. Waiting for the ABAP debugger.");

    while (status === null) {
      await sleep(100);
      if (Date.now() - notifiedAt >= 10000)
        notify(debuggerNumber < 0 ? "Waiting for the ABAP debugger." : blocks === 0 ? "Waiting for the first trace block."
          : "Waiting for the next trace block. Last block received " + Math.floor((Date.now() - progressAt) / 1000) + " seconds ago.");
      if (Date.now() - progressAt > NO_PROGRESS_SECONDS * 1000 && (!step || !step.done)) {
        status = "running"; complete = false;
        reason = "No debugger progress for " + NO_PROGRESS_SECONDS + " seconds. Check SAP GUI before continuing.";
        break;
      }
      if (debuggerNumber < 0) {
        for (const n of await openNumbers(connection, ownNumber)) {
          if (before.has(n)) continue;
          const opened = windowId(connection, n);
          if (await busy(opened) || !(await isDebugger(opened))) continue;
          debuggerNumber = n;
        }
        if (debuggerNumber >= 0) {
          const start = await panelState(connection, debuggerNumber, "START", 0);
          recorder.start(start);
          notify("ABAP debugger attached. Waiting for the first trace block.");
          progressAt = Date.now();
          revision = int(start.REVISION);
          step = stepTask();
          idle = 0;
          continue;
        }
      }
      if (step && step.done) {
        const state = await step.result();
        revision = int(state.REVISION);
        reason = str(state, "REASON");
        recorder.add(state);
        notify("Trace block " + (++blocks) + " received. Recorded steps: " + recorder.steps.length + ".");
        idle = 0;
        if (str(state, "STATUS") === "ended") { step = null; await finish(state); status = "finished"; reason = ""; break; }
        if (str(state, "STATUS") !== "stopped") throw new Error("Smart Debugger stopped with an error: " + str(state, "MESSAGE"));
        // Each completed block renews the wait budget, regardless of total run time.
        progressAt = Date.now();
        step = stepTask();
        continue;
      }
      // While ABAP runs or waits in the debugger the window is busy. Two free looks in a row mean SAP waits for the user.
      if (!(await exists(window))) { status = "window_closed"; complete = false; break; }
      if (await busy(window)) { idle = 0; leaving = false; continue; }
      if (++idle < 3 || debuggerNumber < 0 && idle < 15) continue;
      if (leaving && !press8.done) continue;
      idle = 0;
      leaving = false;

      const dialog = await text(window, "ActiveWindow.Type") === "GuiModalWindow";
      const shown = await text(window, "Info.Program");
      const selecting = !dialog && await atSelection(window, program);
      if (waitingForSelection && debuggerNumber < 0 && !step) {
        // The first F8 either opens the selection screen or starts the report directly.
        if (!press8.done) continue;
        await press8.result();
        waitingForSelection = false;
        if (selecting) {
          run.selection = await chosen();
          press8 = background(() => press(window + "/wnd[0]", "SendVKey", 8));
          progressAt = Date.now();
          continue;
        }
      }
      // SE38 again: the program ended without returning to its selection screen.
      if (selecting || !dialog && shown === "SAPLWBABAP") {
        const said = await message(window);
        const refused = selecting && !output && (said.type === "E" || said.type === "A");
        if (refused) { status = "selection_error"; reason = said.text; }
        if (!step) { if (!refused) status = "finished"; break; }
        // The recording is still open on the selection screen. Leaving the report ends it.
        press8 = background(() => press(window, "StartTransaction", "SE38"));
        const last = await Promise.race([step.result(), sleep(ROUND_TRIP_SECONDS * 1000).then(() => null)]);
        if (!last) throw new Error("The debugger did not end with the report.");
        recorder.add(last);
        if (str(last, "STATUS") === "ended") await finish(last);
        step = null;
        if (!refused) { status = "finished"; reason = ""; }
        break;
      }
      const shownOutput = dialog ? "" : await outputText(window);
      // A classic list holds the debugger until Back: the list is kept and the report is left.
      // The same list after Back means the program keeps it, so going back again would not end.
      if (!dialog && !(await inputFields(window)).length && shownOutput && shownOutput !== shownText) {
        output += shownOutput;
        shownText = shownOutput;
        progressAt = Date.now();
        if (!step) { status = "finished"; break; }
        press8 = background(() => press(window + "/wnd[0]", "SendVKey", 3));
        leaving = true;
        continue;
      }
      status = !step && !dialog ? "finished" : "needs_input";
      output += await text(window, "ActiveWindow.Text") + "\n" + await outputText(window);
      if (status === "needs_input") {
        complete = false;
        reason = "The report waits for an answer on this screen. Answer it in SAP GUI; what follows is not recorded.";
      }
    }

    if (status === "finished" && !output && await exists(window) && !(await busy(window))
      && !(await atSelection(window, program)) && await text(window, "Info.Program") !== "SAPLWBABAP")
      // A short dump ends the run on a screen of its own.
      output += await text(window, "ActiveWindow.Text") + "\n" + await outputText(window);
    if (debuggerNumber < 0 && !lines.length && status === "finished")
      // SAP never stopped, and /h would stop whatever runs next in this window.
      await roundTrip(async () => {
        await gui.set(await must(window, "wnd[0]/tbar[0]/okcd"), "Text", "/hx");
        await press(window + "/wnd[0]", "SendVKey", 0);
      }, "Switching off debugging");
    run.status = status;
    if (reason) run.reason = reason;
    run.output = output;
    run.duration_ms = Date.now() - started;
    if (!recorder.steps.length) {
      run.recorded_steps = 0;
      run.note = lines.length ? "Nothing was recorded: the program reached none of the breakpoints." : "Nothing was recorded: SAP did not open the debugger for this program.";
      return run;
    }
    run.complete = complete;
    run.values_truncated = recorder.truncated;
    run.steps = recorder.steps;
    run.file = saveRun(run);
    delete run.steps;
    delete run.sources;
    run.recorded_steps = recorder.steps.length;
    return run;
  }

  return { runReport, closeOwnWindows };
}

module.exports = { reports, history, source, Recording, runFolder };
