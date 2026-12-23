"use strict";
/* Reads the session logs for Logs & Cost in a thread of its own. The first read of a large log folder takes the disk
   tens of seconds, and in the extension host it would hold every extension for that long. The thread keeps the files
   it has parsed and the full record of the last report; the page gets the list, and one prompt when it is opened. */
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
  return {
    /** { report, usageRows } of the period and place in `filter`. `catalogs` holds the model labels known to the panel. */
    read: (root, filter, catalogs) => call({ root, filter, catalogs }),
    /** { prompt, context } from the last report read, or null. */
    prompt: key => call({ prompt: key }),
    /** Every read asked for so far ends with an error marked `stopped`; the files it has parsed are kept. */
    stop: () => { Atomics.store(stopped, 0, last); },
    close: () => worker?.terminate(),
  };
}

if (!isMainThread && workerData?.reader === "session-logs") {
  const logs = require("./log-report");
  let prompts = new Map();
  parentPort.on("message", ({ id, root, filter, catalogs, prompt }) => {
    try {
      if (prompt !== undefined) { parentPort.postMessage({ id, value: prompts.get(prompt) || null }); return; }
      const step = () => { if (Atomics.load(workerData.stopped, 0) >= id) throw Object.assign(new Error("Another period was chosen."), { stopped: true }); };
      const full = logs.readSessions(root, { ...filter, step });
      const usageRows = require("./usage-report").readUsage(root, { ...filter, step }).rows;
      const report = logs.listReport(full, catalogs);
      prompts = new Map(full.sessions.flatMap(session => session.prompts.map(item => [item.key, { prompt: item, context: session.context }])));
      parentPort.postMessage({ id, value: { report, usageRows } });
    } catch (error) { parentPort.postMessage({ id, error: error.message, stopped: error.stopped === true }); }
  });
}
module.exports = { reader };
