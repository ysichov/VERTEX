"use strict";
/* Reads the session logs in a thread of its own: for Logs & Cost, the chat's lists of saved conversations and the review. The first read of a large log folder takes the disk
   tens of seconds, and in the extension host it would hold every extension for that long. The thread keeps the files
   it has parsed and the full record of the last report; the page gets the list, and one prompt when it is opened. */
const path = require("path");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

function reader() {
  const stopped = new Int32Array(new SharedArrayBuffer(4)), waiting = new Map();
  let worker = null, last = 0;
  const start = () => {
    const thread = worker = new Worker(__filename, { workerData: { reader: "session-logs", stopped } });
    const fail = error => { if (worker !== thread) return; worker = null; for (const { reject } of waiting.values()) reject(error); waiting.clear(); };
    thread.on("message", ({ id, value, error, stopped }) => {
      const call = waiting.get(id); waiting.delete(id);
      if (!waiting.size) thread.unref();
      if (error) call.reject(Object.assign(new Error(error), { stopped })); else call.resolve(value);
    });
    thread.on("error", fail);
    thread.on("exit", () => fail(new Error("The reader of the session logs stopped.")));
  };
  const call = message => new Promise((resolve, reject) => {
    if (!worker) start();
    waiting.set(++last, { resolve, reject }); worker.ref(); worker.postMessage({ ...message, id: last });
  });
  // The thread knows neither the default log folder nor the files this window is writing: both live here.
  const place = root => { const log = require("./session-log"); return { root: log.resolveRoot(root), currentNames: log.currentFiles(root).map(file => path.basename(file)) }; };
  return {
    /** { report, usageRows } of the period and place in `filter`. `catalogs` holds the model labels known to the panel. */
    read: (root, filter, catalogs) => call({ action: "read", ...place(root), filter, catalogs }),
    /** { prompt, context } from the last report read, or null. */
    prompt: key => call({ action: "prompt", key }),
    /** { configured, items }: the conversations held at `filter.place` in its period, as the chat lists them. */
    conversations: (root, filter) => call({ action: "conversations", ...place(root), filter }),
    /** The questions and answers of the conversation of a session file, to continue it (log-report conversationTurns). */
    turns: (root, session) => call({ action: "turns", ...place(root), session }),
    /** The requests to Jev of a period: [{ id, time, operation, text, decision }]. */
    decisions: (root, filter) => call({ action: "decisions", ...place(root), filter }),
    /** What the user asked for in the topics that changed FILES of FOLDER (review-topic taskForFiles). */
    task: (root, folder, files) => call({ action: "task", ...place(root), folder, files }),
    /** Every read asked for so far ends with an error marked `stopped`; the files it has parsed are kept. */
    stop: () => { Atomics.store(stopped, 0, last); },
    close: () => worker?.terminate(),
  };
}

if (!isMainThread && workerData?.reader === "session-logs") {
  const logs = require("./log-report");
  let prompts = new Map();
  const actions = {
    prompt: ({ key }) => prompts.get(key) || null,
    read({ root, filter, catalogs }) {
      const full = logs.readSessions(root, filter);
      const usageRows = require("./usage-report").readUsage(root, filter).rows;
      const report = logs.listReport(full, catalogs);
      prompts = new Map(full.sessions.flatMap(session => session.prompts.map(item => [item.key, { prompt: item, context: session.context }])));
      return { report, usageRows };
    },
    conversations({ root, filter }) {
      const report = logs.readSessions(root, { ...filter, listOnly: true });
      return { configured: report.configured, items: logs.conversationList(report, filter.place) };
    },
    turns: ({ root, filter, session }) => logs.conversationTurns(logs.readSessions(root, { ...filter, conversationSessionId: session }), session),
    decisions: ({ root, filter }) => logs.readSessions(root, filter).sessions.flatMap(session => session.prompts.filter(prompt => prompt.decision).flatMap(prompt => {
      const { time, operation, text } = prompt;
      return prompt.skillDecisions?.length ? prompt.skillDecisions.map((decision, index) => ({ id: JSON.stringify([session.id, prompt.key, index]), time, operation, text, decision }))
        : [{ id: JSON.stringify([session.id, prompt.key]), time, operation, text, decision: prompt.decision }];
    })),
    task: ({ root, filter, folder, files }) => require("./review-topic").taskForFiles(logs.readSessions(root, filter), folder, files),
  };
  parentPort.on("message", message => {
    const { id, action, currentNames } = message;
    try {
      const step = () => { if (Atomics.load(workerData.stopped, 0) >= id) throw Object.assign(new Error("Another period was chosen."), { stopped: true }); };
      parentPort.postMessage({ id, value: actions[action]({ ...message, filter: { ...message.filter, currentNames, step } }) });
    } catch (error) { parentPort.postMessage({ id, error: error.message, stopped: error.stopped === true }); }
  });
}
// The chat and the review read through one thread, so what one of them parsed serves the other; it rests between reads.
let common = null;
const shared = () => common ||= reader();
module.exports = { reader, shared };
