"use strict";
/* The VERTEX side of the SAP GUI for Java bridge. bridge.js runs inside SAP GUI as a global script and answers
   SAP GUI Scripting calls on a loopback port. It is started in a running SAP GUI by loading
   VertexBridgeAgent with SAP GUI's own Java, which plays the script as Scripts > Scripting would.
   The port file and the token are readable by this user only. */
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFileSync, execFile } = require("child_process");

/* A bridge left running from another version of bridge.js is replaced. */
const VERSION = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "bridge.js"))).digest("hex").slice(0, 12);
const folder = () => process.env.SAP_GUI_MCP_HOME || path.join(os.homedir(), "Library", "Application Support", "SAP-GUI-MCP");
const portFile = () => path.join(folder(), "bridge.json");
const tokenFile = () => path.join(folder(), "bridge-token");

function ensureFolder() {
  fs.mkdirSync(folder(), { recursive: true, mode: 0o700 });
  return folder();
}

/* The running SAP GUI for Java: its process id and the Java runtime inside its application bundle. */
function sapGuiProcess(list = () => execFileSync("ps", ["-axo", "pid=,args="], { encoding: "utf8" })) {
  for (const line of list().split("\n")) {
    const match = line.trim().match(/^(\d+)\s+(.*?\.app)\/Contents\/MacOS\/SAPGUI\b/);
    if (match) return { pid: match[1], app: match[2], bin: path.join(match[2], "Contents", "Resources", "jre", "Contents", "Home", "bin") };
  }
  return null;
}

/* One request on its own connection: SAP GUI answers each in a thread of its own, so a call that waits for a busy
   session does not hold up the others. ms 0 waits as long as SAP takes. */
function request(port, token, body, ms) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    let data = "", done = false;
    const finish = (error, value) => { if (done) return; done = true; clearTimeout(timer); socket.destroy(); error ? reject(error) : resolve(value); };
    const timer = ms ? setTimeout(() => finish(Object.assign(new Error("SAP GUI did not answer " + body.op + " " + (body.member || body.path || "") + " within " + Math.round(ms / 1000) + " s."), { code: "TIMEOUT" })), ms) : null;
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(JSON.stringify({ ...body, token }) + "\n"));
    socket.on("data", chunk => {
      data += chunk;
      const end = data.indexOf("\n");
      if (end < 0) return;
      let reply;
      try { reply = JSON.parse(data.slice(0, end)); } catch (error) { return finish(error); }
      reply.error ? finish(new Error(reply.error)) : finish(null, reply.result);
    });
    socket.on("error", error => finish(Object.assign(new Error("The SAP GUI bridge does not answer: " + error.message), { code: error.code })));
    socket.on("close", () => finish(new Error("The SAP GUI bridge closed the connection without an answer.")));
  });
}

function readBridge() {
  try {
    const where = JSON.parse(fs.readFileSync(portFile(), "utf8")), token = fs.readFileSync(tokenFile(), "utf8").trim();
    return Number.isInteger(where.port) && token ? { ...where, token } : null;
  } catch (_) { return null; }
}

async function alive(bridge) {
  if (!bridge) return false;
  try { return (await request(bridge.port, bridge.token, { op: "ping" }, 3000))?.version === VERSION; }
  catch (_) { return false; }
}

/* The agent jar, built once per version of its source with SAP GUI's own compiler. A loaded agent class stays in
   SAP GUI until it quits, so each version gets a class name of its own. */
function agentJar(bin) {
  const source = fs.readFileSync(path.join(__dirname, "VertexBridgeAgent.java"), "utf8");
  const name = "VertexBridgeAgent" + crypto.createHash("sha256").update(source).digest("hex").slice(0, 12);
  const jar = path.join(ensureFolder(), name + ".jar");
  if (fs.existsSync(jar)) return { jar, name };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-agent-"));
  try {
    fs.writeFileSync(path.join(work, name + ".java"), source.replace(/\bVertexBridgeAgent\b/g, name));
    fs.writeFileSync(path.join(work, "manifest.txt"), "Agent-Class: " + name + "\n");
    execFileSync(path.join(bin, "javac"), ["-d", path.join(work, "classes"), path.join(work, name + ".java")], { stdio: "pipe" });
    execFileSync(path.join(bin, "jar"), ["cfm", jar + ".partial", path.join(work, "manifest.txt"), "-C", path.join(work, "classes"), "."], { stdio: "pipe" });
    fs.renameSync(jar + ".partial", jar);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
  return { jar, name };
}

const notRunning = () => "SAP GUI for Java is not running. Start it from /Applications, log on to the system, then ask again.";
const manualStart = file => "Play it once in SAP GUI: Scripts > Scripting, open " + file + " as a global script and press Play. "
  + "Scripting must be enabled in SAP GUI and allowed by the SAP system (sapgui/user_scripting = TRUE).";

/* Starts the bridge in the running SAP GUI and waits for its port file. */
async function startBridge({ processInfo = sapGuiProcess(), waitMs = 20000 } = {}) {
  if (!processInfo) throw new Error(notRunning());
  ensureFolder();
  const token = crypto.randomBytes(24).toString("hex");
  fs.writeFileSync(tokenFile(), token, { mode: 0o600 });
  fs.chmodSync(tokenFile(), 0o600);
  try { fs.unlinkSync(portFile()); } catch (_) { }
  const script = path.join(folder(), "bridge-" + crypto.randomBytes(6).toString("hex") + ".js");
  const head = "var bridgeToken = " + JSON.stringify(token) + ", bridgeFile = " + JSON.stringify(portFile())
    + ", bridgeVersion = " + JSON.stringify(VERSION) + ";\n";
  fs.writeFileSync(script, head + fs.readFileSync(path.join(__dirname, "bridge.js"), "utf8"), { mode: 0o600 });
  let attachError = "";
  try {
    const { jar, name } = agentJar(processInfo.bin);
    await new Promise(resolve => execFile(path.join(processInfo.bin, "java"), ["-cp", jar, name, processInfo.pid, jar, script],
      { timeout: 30000 }, (error, stdout, stderr) => {
        if (!error) return resolve();
        let inside = "";
        try { const trace = fs.readFileSync(script + ".error", "utf8").split("\n");
          inside = trace.filter((line, i) => i === 0 || /^Caused by/.test(line)).join(" "); fs.unlinkSync(script + ".error"); } catch (_) { }
        attachError = (inside || stderr || error.message).trim();
        resolve();
      }));
    if (attachError) throw new Error("VERTEX could not start its bridge in SAP GUI: " + attachError + " " + manualStart(script));
    for (const end = Date.now() + waitMs; Date.now() < end;) {
      const bridge = readBridge();
      if (await alive(bridge)) return bridge;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error("SAP GUI did not start the VERTEX bridge. Check that scripting is enabled under SAP GUI Preferences > Accessibility & Scripting > Scripting. " + manualStart(script));
  } finally {
    // The script holds the token; once the bridge runs it is no longer needed. Kept for a manual start.
    if (!attachError && readBridge()) { try { fs.unlinkSync(script); } catch (_) { } }
  }
}

/* A connection to SAP GUI for Java with COM-style member names: get(path, "Text"), call(path, "FindById", id). */
async function connect(options = {}) {
  let bridge = readBridge();
  if (!(await alive(bridge))) {
    if (bridge) { try { await request(bridge.port, bridge.token, { op: "stop" }, 2000); } catch (_) { } }
    bridge = await startBridge(options);
  }
  const send = (body, ms = 30000) => request(bridge.port, bridge.token, body, ms);
  return {
    send,
    find: (pathId, id) => send({ op: "find", path: pathId, id }),
    get: async (pathId, ...names) => send({ op: "get", path: pathId, names }),
    read: async (pathId, name) => (await send({ op: "get", path: pathId, names: [name] }))[name],
    call: (pathId, member, ...args) => send({ op: "call", path: pathId, member, args }),
    callWait: (ms, pathId, member, ...args) => send({ op: "call", path: pathId, member, args }, ms),
    set: (pathId, member, value) => send({ op: "set", path: pathId, member, value }),
    busy: pathId => send({ op: "busy", path: pathId }, 5000),
    sessions: () => send({ op: "sessions" }, 5000),
    walk: (pathId, names, depth) => send({ op: "walk", path: pathId, names, depth }),
    list: (pathId, member, names, ...args) => send({ op: "list", path: pathId, member, names, args })
  };
}

module.exports = { connect, startBridge, sapGuiProcess, request, VERSION, folder };
