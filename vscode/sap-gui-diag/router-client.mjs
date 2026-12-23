/* The DIAG MCP server's side of VERTEX's DIAG router: finds it by its token file, starts it detached when
   none answers, and asks it one JSON line per request. */
import { connect } from "node:net";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { routerFiles, diagPort, codeVersion, diagRestart } from "./files.mjs";

const HOST = fileURLToPath(new URL("./router-host.mjs", import.meta.url));

function readToken(files) {
  try {
    const v = JSON.parse(readFileSync(files.token, "utf8"));
    return typeof v.token === "string" && typeof v.path === "string" ? v : undefined;
  } catch { return undefined; }
}

function ask(found, req, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const socket = connect(found.path);
    let buf = "";
    const timer = setTimeout(() => { socket.destroy(); reject(new Error("The VERTEX DIAG router did not answer.")); }, timeoutMs);
    socket.on("connect", () => socket.write(JSON.stringify({ ...req, token: found.token }) + "\n"));
    socket.on("data", (d) => { buf += d.toString("utf8"); });
    socket.on("end", () => {
      clearTimeout(timer);
      try { resolve(JSON.parse(buf)); } catch { reject(new Error("The VERTEX DIAG router answered something unreadable.")); }
    });
    socket.on("error", (e) => { clearTimeout(timer); reject(Object.assign(new Error("The VERTEX DIAG router cannot be reached: " + e.message), { unreachable: true })); });
  });
}

/** Asks the router to stay and keeps the connection open: it stays until release(). */
function keep(found, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const socket = connect(found.path);
    const fail = (message) => { clearTimeout(timer); socket.destroy(); reject(new Error(message)); };
    const timer = setTimeout(() => fail("The VERTEX DIAG router did not answer."), timeoutMs);
    let buf = "";
    socket.on("connect", () => socket.write(JSON.stringify({ op: "hold", token: found.token }) + "\n"));
    socket.on("data", (d) => {
      buf += d.toString("utf8");
      if (!buf.includes("\n")) return;
      let r;
      try { r = JSON.parse(buf); } catch { return fail("The VERTEX DIAG router answered something unreadable."); }
      if (!r.ok) return fail(r.error || "The VERTEX DIAG router refused the request.");
      clearTimeout(timer);
      resolve({ status: r, release: () => socket.destroy() });
    });
    socket.on("error", (e) => fail("The VERTEX DIAG router cannot be reached: " + e.message));
    socket.on("close", () => fail("The VERTEX DIAG router closed the connection."));
  });
}

function alive(pid) {
  if (!Number.isInteger(pid)) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function routerClient(env = process.env) {
  const port = diagPort(env.VERTEX_DIAG_PORT);
  const files = routerFiles(port);
  const version = codeVersion();
  const restartAlways = diagRestart(env.VERTEX_DIAG_RESTART);

  /** The running router; starts one when none answers. A router of other code is stopped and replaced; one that SAP
      GUI connections go through only with replace, since stopping it logs them off. */
  async function ensure({ replace = restartAlways } = {}) {
    let found = readToken(files);
    if (found) {
      // A router whose process still runs but does not answer is reported as it is: a second one would only
      // find the port taken.
      if (alive(found.pid)) {
        const r = await ask(found, { op: "status" }, 3000).catch((e) => { throw new Error(`The VERTEX DIAG router on port ${port} (pid ${found.pid}, token file ${files.token}) runs but does not answer: ${e.message}`); });
        if (!r.ok) throw new Error(`The VERTEX DIAG router on port ${port} (pid ${found.pid}) refused status: ${r.error || "no reason given"}.`);
        if (r.version === version) return found;
        const held = (r.connections || []).length;
        if (held && !replace)
          throw Object.assign(new Error(`The VERTEX DIAG router on port ${port} (pid ${found.pid}) runs other code than this VERTEX, and ${held} SAP GUI connection(s) go through it. VERTEX asks to restart it when it starts; to restart it now, log off those SAP GUI sessions or reload the VS Code window and accept.`), { outdated: true, connections: held });
        const stopped = await ask(found, { op: "stop" }, 3000).catch((e) => ({ ok: false, error: e.message }));
        if (!stopped.ok) throw new Error(`The older VERTEX DIAG router on port ${port} (pid ${found.pid}) did not stop: ${stopped.error || "no reason given"}.`);
        for (let i = 0; i < 50 && alive(found.pid); i++) await sleep(100);
        if (alive(found.pid)) throw new Error(`The older VERTEX DIAG router on port ${port} (pid ${found.pid}) was asked to stop but still runs.`);
      }
    }
    let stderr = "";
    let exited;
    const child = spawn(process.execPath, [HOST], { detached: true, stdio: ["ignore", "ignore", "pipe"], windowsHide: true, env: { ...env, ELECTRON_RUN_AS_NODE: "1", VERTEX_DIAG_PORT: String(port) } });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.on("exit", (code) => { exited = code; });
    child.on("error", (e) => { exited = e.message; });
    for (let i = 0; i < 50 && exited === undefined; i++) {
      await sleep(200);
      found = readToken(files);
      if (found && found.pid === child.pid) { child.stderr.destroy(); child.unref(); return found; }
    }
    child.unref();
    // Another client may have started a router at the same moment and taken the port: that one is used. It writes
    // its token file only after it has the port, so it is waited for.
    for (let i = 0; i < 20 && exited !== undefined; i++) {
      found = readToken(files);
      if (found && found.version === version && alive(found.pid)) return found;
      await sleep(100);
    }
    const why = exited !== undefined ? `it exited (${exited})` : "it wrote no token file within 10 s";
    const tail = stderr.trim().split(/\r?\n/).slice(-5).join("\n");
    throw new Error(`The VERTEX DIAG router did not start on port ${port}: ${why}.${tail ? "\n" + tail : ""}\nIts log: ${files.log}. Token file looked for: ${files.token}.`);
  }

  async function request(req, options) {
    const r = await ask(await ensure(options), req);
    if (!r.ok) throw new Error(r.error || "The VERTEX DIAG router refused the request.");
    return r;
  }

  return {
    port, files,
    status: (options) => request({ op: "status" }, options?.replace ? options : undefined),
    /** Starts the router when none runs and keeps it running, without SAP GUI connections too, until release(). */
    hold: async (options) => keep(await ensure(options?.replace ? options : undefined)),
    sessions: async () => (await request({ op: "sessions" })).sessions,
    send: (connection, mode, okcode, field, text) => request({ op: "send", connection, mode, okcode, ...(field !== undefined ? { field, text } : {}) }),
  };
}
