"use strict";

/* A recording made from VERTEX Smart Debugger through the SAP GUI DIAG server, without a model: VERTEX itself sends the
   profile and the blocks. CALL(tool, args) is the server's debugger tool as mcp-external's debuggerTool answers it: the
   server's answer with the Smart Debugger state, and the summary of a recorded block (its replay file among it). */

const SERVER = "SAP GUI DIAG";
/** How each kind of run records a block. */
const MODES = {
  F8: { tool: "smd_step", action: "F8" },
  F8_STEPS: { tool: "smd_step", action: "F8_STEPS" },
  FLOW: { tool: "flow" }
};
/** A block stopped by these reasons is not the end of the run: the next one goes on. */
const GO_ON = ["limit", "volume"];

/* The debugger to record in: the one session of the DIAG router that shows the ABAP Debugger with Z_SMART_DEBUGGER_DIAG
   loaded, or the one the reader chose. Anything else is said, not guessed. */
async function discover(call, chosen) {
  const { debuggers = [] } = await call("smd_discover", {});
  if (!debuggers.length) throw new Error("No ABAP Debugger was found in SAP GUI connections through the VERTEX DIAG router. "
    + "Log on through the router, start the program in the debugger and load Z_SMART_DEBUGGER_DIAG in the Script Wrapper.");
  const ready = debuggers.filter(item => item.script_loaded);
  if (chosen) {
    const found = debuggers.find(item => item.id === chosen);
    if (!found) throw new Error("The chosen debugger " + chosen + " is no longer open.");
    if (!found.script_loaded) throw new Error("Z_SMART_DEBUGGER_DIAG is not loaded in the Script Wrapper of " + chosen + ".");
    if (found.popup) throw new Error("A popup is open in debugger " + chosen + ": " + found.popup + ". Close it in SAP GUI first.");
    return { debugger: found, debuggers };
  }
  if (!ready.length) throw new Error("Z_SMART_DEBUGGER_DIAG is not loaded in the Script Wrapper of the open debugger. "
    + "Load it there: Desktop, New Tool, Special Tools, Script Wrapper, Load.");
  return { debugger: ready.length === 1 ? ready[0] : null, debuggers };
}

/* One run: attach, set the profile (null switches it off, undefined leaves it as it is), then record blocks of MODE
   until something other than a block limit stops them, the program ends, or STOPPED() says so between two blocks.
   PROGRESS(event) hears every block. The answer is how the run ended and the replay it went into; a failure carries
   the replay the blocks before it went into, as REPLAY of the error. */
async function record(call, { connection, session, mode, profile }, { progress = () => {}, stopped = () => false } = {}) {
  const how = MODES[mode];
  if (!how) throw new Error("Unknown recording mode " + mode + ".");
  const at = { connection, session };
  let blocks = 0, positions = 0, replay = null;
  try {
    return await blocksOf();
  } catch (error) { throw Object.assign(error, { replay, blocks }); }

  async function blocksOf() {
    let state = (await call("smd_start", at)).state;
    if (profile !== undefined) state = (await call("smd_profile", { ...at, profile })).state;
    // An older script takes the profile and leaves out what it does not know: the events would be recorded unasked.
    if (profile?.skip_events?.length && !String(state.PROFILE || "").includes("events passed"))
      throw new Error("The Z_SMART_DEBUGGER_DIAG loaded in the debugger cannot leave events out of a recording. Load its current version from the Smart-Debugger repository.");
    for (;;) {
      if (state.STATUS !== "stopped") return { status: state.STATUS, reason: state.REASON, message: state.MESSAGE, blocks, positions, replay };
      if (stopped()) return { status: "stopped", reason: "stopped", blocks, positions, replay };
      const answer = await call(how.tool, { ...at, revision: state.REVISION, ...(how.action ? { action: how.action } : {}) });
      state = answer.state;
      blocks++;
      positions += mode === "FLOW" ? (state.FLOW_CHANGES || []).length : (state.MCP_TRACE || []).length;
      if (answer.summary?.replayError) throw new Error("The block was recorded but not saved for replay: " + answer.summary.replayError);
      replay = answer.summary?.replay || replay;
      progress({ blocks, positions, status: state.STATUS, reason: state.REASON, message: state.MESSAGE, replay });
      if (state.STATUS === "stopped" && !GO_ON.includes(state.REASON))
        return { status: state.STATUS, reason: state.REASON, message: state.MESSAGE, blocks, positions, replay };
    }
  }
}

module.exports = { SERVER, MODES, discover, record };
