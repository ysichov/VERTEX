/* VERTEX's DIAG router: a SAProuter on 127.0.0.1 that SAP GUI connects through (SAP Logon entry with
   /H/127.0.0.1/S/<port> in front of its router string). It relays the traffic, reads the screens of every
   session from it, and sends a request for SAP GUI when asked (vendor/sap-ui-automation-diag, diag/inject.js).

   It runs as a process of its own, started detached by the DIAG MCP server (server.js) that needs it, so the
   SAP GUI logons through it outlive the MCP server. One per user and port. The MCP server finds it through
   the token file in %LOCALAPPDATA%\VERTEX\diag and asks it one JSON line per connection on a named pipe:

     { token, op: "status" }
     { token, op: "sessions" }                          the sessions of every connection, as read
     { token, op: "send", connection, mode, okcode, field?, text? }
     { token, op: "hold" }                              answered as status; the router stays while this pipe
                                                        connection is open
     { token, op: "stop" }

   It exits after VERTEX_DIAG_IDLE minutes (default 30) with no SAP GUI connection and no hold, and on stop. Its port is
   VERTEX_DIAG_PORT (default 3296): not the 3298 of sap-ui-automation's own router, so the two do not meet. */
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { startRouter } from "../vendor/sap-ui-automation-diag/sapgui-diag/router.js";
import { DiagDecoder } from "../vendor/sap-ui-automation-diag/diag/decoder.js";
import { RequestKeeper, InjectError } from "../vendor/sap-ui-automation-diag/diag/inject.js";
import { routerFiles, diagPort, codeVersion } from "./files.mjs";

const port = diagPort(process.env.VERTEX_DIAG_PORT);
const version = codeVersion();
const files = routerFiles(port);
const idleMs = Math.max(0, Number(process.env.VERTEX_DIAG_IDLE ?? 30)) * 60_000;
const token = randomBytes(24).toString("hex");
const pipe = process.platform === "win32" ? `\\\\.\\pipe\\vertex-diag-${port}-${randomBytes(6).toString("hex")}` : join(files.dir, `diag-${port}.sock`);
const log = (m) => { try { appendFileSync(files.log, `${new Date().toISOString()} ${m}\n`); } catch { /* the log never stops the relay */ } };

mkdirSync(files.dir, { recursive: true });

/** Open SAP GUI connections, by id. */
const conns = new Map();
/** Pipe connections of the VS Code windows that hold the router. A window that ends, or crashes, closes its own. */
const holders = new Set();
let next = 0;
let idle;
const armIdle = () => {
  if (idle) clearTimeout(idle);
  idle = undefined;
  if (conns.size || holders.size || !idleMs) return;
  idle = setTimeout(() => close(`no SAP GUI connection and no VS Code window for ${idleMs / 60_000} min`), idleMs);
};

function connection(target) {
  const c = { id: next++, target: `${target.host}:${target.service}`, decoder: new DiagDecoder(), keeper: new RequestKeeper(), send: undefined, since: new Date().toISOString() };
  conns.set(c.id, c);
  armIdle();
  log(`connection ${c.id} to ${c.target}`);
  return {
    data(dir, chunk) {
      try { c.keeper.push(dir, chunk); } catch { /* keeping requests never matters to the relay */ }
      try { c.decoder.push(dir, chunk); } catch { /* nor reading screens */ }
    },
    sender(send) { c.send = send; },
    close() {
      conns.delete(c.id);
      c.send = undefined;
      log(`connection ${c.id} closed`);
      armIdle();
    },
  };
}

/** What a session shows, for the MCP server: its window, and the fields by name. */
function describe(c, mode, s) {
  const w = s.windows[s.windows.length - 1] ?? s.windows[0];
  const main = s.windows[0];
  const fields = {};
  for (const e of main?.elements ?? []) if (e.name && e.kind === "field") fields[e.name] = e.text;
  return {
    connection: c.id, session: mode, step: s.step,
    system: s.session.system ?? "", client: s.session.client ?? "", user: s.session.user ?? "", tcode: s.session.tcode ?? "",
    title: main?.title ?? "", program: main?.program ?? "", dynpro: main?.dynpro ?? "",
    popup: s.windows.length > 1 ? { title: w.title, program: w.program, dynpro: w.dynpro } : undefined,
    message: s.message?.text ?? "", fields,
    ready: c.keeper.ready().includes(mode),
    // Whether SAP has answered the session's last request, and when it last sent the session a screen (ms).
    waiting: c.keeper.modes.get(mode)?.waiting ?? false, shown_at: c.keeper.modes.get(mode)?.shownAt ?? 0,
  };
}

function sessions() {
  const out = [];
  for (const c of conns.values()) for (const [mode, s] of c.decoder.screens()) out.push(describe(c, mode, s));
  return out;
}

const status = () => ({ ok: true, pid: process.pid, port, version, connections: [...conns.values()].map((c) => ({ id: c.id, target: c.target, since: c.since })) });

function hold(socket) {
  holders.add(socket);
  armIdle();
  socket.on("close", () => { holders.delete(socket); armIdle(); });
  socket.write(JSON.stringify(status()) + "\n");
}

function answer(socket, r) { socket.end(JSON.stringify(r) + "\n"); }

function handle(socket, req) {
  if (!req || req.token !== token) return answer(socket, { ok: false, error: "Wrong VERTEX DIAG router token." });
  if (req.op === "status") return answer(socket, status());
  if (req.op === "hold") return hold(socket);
  if (req.op === "sessions") return answer(socket, { ok: true, sessions: sessions() });
  if (req.op === "stop") { answer(socket, { ok: true, stopped: true }); setImmediate(() => close("stopped on request")); return; }
  if (req.op === "send") {
    const withField = req.field !== undefined || req.text !== undefined;
    if (!Number.isInteger(req.connection) || !Number.isInteger(req.mode) || typeof req.okcode !== "string" || !req.okcode || (withField && (typeof req.field !== "string" || typeof req.text !== "string")))
      return answer(socket, { ok: false, error: "send needs connection and mode (integers), okcode and, together or not at all, field and text." });
    const c = conns.get(req.connection);
    if (!c) return answer(socket, { ok: false, error: `No SAP GUI connection ${req.connection} through the VERTEX DIAG router.` });
    if (!c.send) return answer(socket, { ok: false, error: `Connection ${req.connection} cannot be sent on.` });
    try {
      const frame = c.keeper.build(req.mode, req.okcode, withField ? { name: req.field, text: req.text } : undefined);
      c.send(frame);
      log(`sent on connection ${c.id}, session ${req.mode}: ${req.okcode}${withField ? ` with ${req.text.length} characters in ${req.field}` : ""}`);
      return answer(socket, { ok: true, sent: frame.length });
    } catch (e) {
      if (e instanceof InjectError) {
        log(`not sent on connection ${c.id}, session ${req.mode}: ${e.message}${e.detail ? "\n" + e.detail : ""}`);
        return answer(socket, { ok: false, error: e.message });
      }
      throw e;
    }
  }
  return answer(socket, { ok: false, error: "Unknown request." });
}

const control = createServer((socket) => {
  let buf = "";
  socket.on("error", () => {});
  socket.on("data", (d) => {
    buf += d.toString("utf8");
    if (buf.length > 1 << 16) return socket.destroy();
    const nl = buf.indexOf("\n");
    if (nl < 0) return;
    let req;
    try { req = JSON.parse(buf.slice(0, nl)); } catch { return answer(socket, { ok: false, error: "Not a request." }); }
    try { handle(socket, req); } catch (e) { answer(socket, { ok: false, error: e.message }); }
  });
});

let relay;
let closing = false;
function close(why) {
  if (closing) return;
  closing = true;
  log(`stopping: ${why}`);
  try { rmSync(files.token, { force: true }); } catch { /* gone already */ }
  control.close();
  relay?.close();
  setTimeout(() => process.exit(0), 500).unref();
}

try {
  relay = await startRouter({ port, host: "127.0.0.1", onConnection: (target) => connection(target), log });
} catch (e) {
  log(`port ${port} could not be opened: ${e.message}`);
  process.stderr.write(`Port ${port} could not be opened: ${e.message}\n`);
  process.exit(1);
}
control.listen(pipe, () => {
  writeFileSync(files.token, JSON.stringify({ token, path: pipe, pid: process.pid, port, version }), { mode: 0o600 });
  log(`listening on 127.0.0.1:${port}, pid ${process.pid}, version ${version}`);
  armIdle();
});
process.on("SIGTERM", () => close("SIGTERM"));
process.on("SIGINT", () => close("SIGINT"));
// The relay outlives a bug in a reading: every logon through it would drop with this process.
process.on("uncaughtException", (e) => log(`error (the relay goes on): ${e.stack || e.message}`));
