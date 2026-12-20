/* The DIAG MCP server's side of VERTEX's DIAG router: finds it by its token file, starts it detached when
   none answers, and asks it one JSON line per request. */
import { connect } from "node:net";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { routerFiles, diagPort } from "./files.mjs";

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function routerClient(env = process.env) {
  const port = diagPort(env.VERTEX_DIAG_PORT);
  const files = routerFiles(port);

  /** The running router; starts one when none answers. */
  async function ensure() {
    let found = readToken(files);
    if (found) {
      try { if ((await ask(found, { op: "status" }, 3000)).ok) return found; } catch { /* stale token file: start a new router */ }
    }
    const child = spawn(process.execPath, [HOST], { detached: true, stdio: "ignore", windowsHide: true, env: { ...env, ELECTRON_RUN_AS_NODE: "1", VERTEX_DIAG_PORT: String(port) } });
    child.unref();
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      found = readToken(files);
      if (found && found.pid === child.pid) return found;
    }
    throw new Error(`The VERTEX DIAG router did not start on port ${port}; see ${files.log}.`);
  }

  async function request(req) {
    const r = await ask(await ensure(), req);
    if (!r.ok) throw new Error(r.error || "The VERTEX DIAG router refused the request.");
    return r;
  }

  return {
    port, files,
    status: () => request({ op: "status" }),
    sessions: async () => (await request({ op: "sessions" })).sessions,
    send: (connection, mode, okcode, field, text) => request({ op: "send", connection, mode, okcode, ...(field !== undefined ? { field, text } : {}) }),
  };
}
