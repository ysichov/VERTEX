"use strict";

/* The search for the cause of a wrong value along its path, led from the chat panel without a model: VERTEX tells what
   to prepare, runs Smart Debugger's search (smd_path) through a SAP GUI server and shows its own explanation, each
   sentence linked to the recorded step it speaks about. What only a person can know - whether a difference is as it
   should be - is asked with buttons. The stops of the search are in the recording VERTEX Smart Debugger shows, and the
   program stays where the search stopped.

   CALL(server, tool, args) is mcp-external's debuggerTool, POST(message) puts a message into the chat panel,
   SHOW({ session_id, step }) opens a recorded step, STEPS(file) is the number of steps in a recording. */

const recorder = require("./diag-recorder");

/** Scripting first: SAP documents it, and it needs no log-on through a router. DIAG where scripting sees no debugger. */
const WAYS = ["scripting", "diag"];

const unitOf = text => (/^unit (.+)$/m.exec(text) || [])[1]?.trim() || "";
const sessionOf = file => /([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.vertex-debug\.json$/i.exec(String(file || ""))?.[1] || "";

function create({ call, post, show, steps }) {
  /* The search in hand: one at a time, as there is one path. asked: the question on screen; only its answer counts. */
  let search = null, asked = 0, busy = false;

  const say = (text, { reasoning = [], ask = null } = {}) => post({ chat: "VERTEX: " + text, reasoning,
    ...(ask ? { ask: { id: ++asked, answers: ask } } : {}) });
  const START_RIGHT = { id: "record", label: "Right run is stopped" }, CANCEL = { id: "cancel", label: "Cancel" };
  const prepareWrong = () => "Now start the program with the case that comes out **wrong** and stop it in the same block, " + search.unit
    + ".\n\nThe search puts variables back and runs calls a second time: what such a call writes to the database or sends is done twice.";
  const WRONG = [{ id: "search", label: "Find the cause" }, { id: "record", label: "Record the right run again" }, CANCEL];

  /* The debugger to work with and the way to it. Every way that sees none says why, and all of that is told when none does. */
  async function find(chosen) {
    const failed = [];
    for (const way of chosen ? [chosen.way] : WAYS) {
      const server = recorder.serverOf(way);
      try {
        const found = await recorder.discover((tool, args) => call(server, tool, args), chosen?.id, way);
        return { way, server, ...found };
      } catch (error) { failed.push(server + ": " + error.message); }
    }
    throw new Error("No debugger to search in.\n\n" + failed.map(reason => "- " + reason).join("\n"));
  }

  async function attach(next, chosen) {
    const found = await find(chosen);
    if (!found.debugger) {
      search.ready = found.ready.map(item => ({ way: found.way, id: item.id }));
      await say("Several debuggers are open. Which one?", { ask: found.ready.map((item, i) => ({ id: next + ":" + i,
        label: [item.system, item.client, item.title].filter(Boolean).join(" ") || item.id })).concat(CANCEL) });
      return null;
    }
    if (next === "search" && found.way !== search.way)
      throw new Error("The right run was recorded through " + recorder.serverOf(search.way) + ", and the debugger that is open now is seen through "
        + found.server + " only. Record the right run through " + found.server + " too.");
    const at = { connection: found.debugger.connection, session: found.debugger.session };
    const { state } = await call(found.server, "smd_start", at);
    return { ...found, at, revision: state.REVISION };
  }

  /* One smd_path command: its explanation goes into the chat, with the steps as VERTEX Smart Debugger counts them. */
  async function walk(target, args) {
    const answer = await call(target.server, "smd_path", { ...target.at, revision: target.revision, ...args });
    if (answer.status === "debugger_closed") throw new Error("The program ended and closed the debugger before the search could answer.");
    if (answer.summary?.replayError) throw new Error("The search ran, but its steps were not saved for replay: " + answer.summary.replayError);
    const { state } = answer, file = answer.summary?.replay, session = sessionOf(file);
    target.revision = state.REVISION;
    // The steps of an answer are numbered from 1; in the recording they follow those recorded before.
    const last = file ? steps(file) : 0, before = last - (state.MCP_TRACE || []).length;
    const reasoning = (state.PATH?.REASONING || []).map(({ STEP, TEXT }) => ({ text: TEXT,
      ...(session && STEP > 0 ? { session_id: session, step: before + STEP } : {}) }));
    if (session && last) await show({ session_id: session, step: last });
    return { answer, state, reasoning };
  }

  async function record(chosen) {
    const target = await attach("record", chosen);
    if (!target) return;
    const { answer, state, reasoning } = await walk(target, { action: "record", path: search.text });
    if (!answer.path_file) return say(state.MESSAGE || "The right run was not recorded.", { reasoning, ask: [START_RIGHT, CANCEL] });
    Object.assign(search, { way: target.way, file: answer.path_file, target: null });
    await say("The right run is recorded, through " + target.server + ".\n\n" + prepareWrong(), { reasoning, ask: WRONG });
  }

  async function find_(chosen) {
    const target = await attach("search", chosen);
    if (!target) return;
    search.target = target;
    await result(await walk(target, { action: "search", path_file: search.file }));
  }

  async function result({ state, reasoning }) {
    if (state.REASON === "path_found" && state.STATUS === "stopped") return say("A difference is found. Is this the cause, or is it as it should be, such as another order number?",
      { reasoning, ask: [{ id: "cause", label: "The cause" }, { id: "next", label: "Expected, go on" }] });
    await say((state.REASON === "path_parted" ? "The two runs went different ways." : state.REASON === "path_nothing" ? "No statement of the path explains the wrong value."
      : state.MESSAGE || "The search stopped: " + state.REASON + ".") + still(state), { reasoning, ask: WRONG });
  }
  const still = state => state.STATUS === "stopped"
    ? "\n\nThe program is still stopped in SAP. You can step back through the recording here and go on in the debugger." : "\n\nThe program has ended; its recording stays here.";

  async function answer(id, value) {
    if (!search || id !== asked || busy) return;
    busy = true;
    try {
      const [what, index] = String(value).split(":");
      const chosen = index === undefined ? null : search.ready?.[Number(index)];
      if (what === "cancel") { search = null; await say("The search is cancelled."); }
      else if (what === "record") await record(chosen);
      else if (what === "search") await find_(chosen);
      else if (what === "next") await result(await walk(search.target, { action: "next" }));
      else if (what === "cause") await say("The cause is found: the program stands right behind it."
        + still({ STATUS: "stopped" }), { ask: WRONG.slice(0, 2).concat({ id: "cancel", label: "Done" }) });
    } catch (error) {
      await say(error.message, { ask: search?.file ? WRONG : [START_RIGHT, CANCEL] });
    } finally { busy = false; }
  }

  /* PATH is { text, statements, left_out } of value-origin-smd. A right run kept for the same path is used again. */
  async function start(variable, path) {
    if (busy) throw new Error("The search is running. Wait for its answer in the chat.");
    const known = search?.file && search.text === path.text ? search : null;
    search = known || { variable, text: path.text, unit: unitOf(path.text) };
    const first = "**Find the cause of " + variable + "**: " + path.statements + " statements can influence it."
      + (path.left_out?.length ? " Not searched, Smart Debugger cannot find them: " + path.left_out.join(", ") + "." : "");
    if (known) return say(first + " The right run is recorded already.\n\n" + prepareWrong(), { ask: WRONG });
    await say(first + "\n\nStart the program with a case that comes out **right** and stop it in " + search.unit
      + ", the block that calculates the value.", { ask: [START_RIGHT, CANCEL] });
  }

  return { start, answer };
}

module.exports = { create, WAYS };
