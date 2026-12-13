"use strict";
/* VERTEX: MCP Servers - every server of vertex.chat.mcpServers, laid out as LLM Providers is: a tick switches the
   whole server on or off, and its table opens below with a tick for each tool. Save keeps both in
   vertex.chat.mcpConfig. Beside them: the settings of the server, the version and tool list kept from its last
   start, its toolsets, and Update when npm has a newer version of its package. Nothing is installed or started
   unless the user presses Update or Read tools. */

let openPanel;

/** NAME, when given, is the server whose table is opened: the one picked beside the gear of the VERTEX panel. */
function open(vscode, chatMcp, name) {
  const focus = typeof name === "string" ? name : "";
  // One window only, as with LLM Providers: ticks not saved yet stay where they are.
  if (openPanel) { openPanel.reveal(); if (focus) openPanel.webview.postMessage({ focus }); return openPanel; }
  const panel = vscode.window.createWebviewPanel("vertex.mcpServers", "VERTEX: MCP Servers", vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [] });
  openPanel = panel;
  panel.onDidDispose(() => { if (openPanel === panel) openPanel = undefined; });
  const nonce = require("crypto").randomBytes(24).toString("hex");
  panel.webview.html = html(nonce, focus);
  // A start in progress and its error belong to the server, not to one drawing: every redraw carries them.
  const starting = new Set(), errors = new Map();
  const show = (extra = {}) => panel.webview.postMessage({ servers: chatMcp.overview(), selected: chatMcp.selected(),
    starting: [...starting], errors: Object.fromEntries(errors), ...extra });
  // Another server picked in the VERTEX panel, or the settings edited by hand.
  const changes = vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration("vertex.chat")) void show(); });
  panel.onDidDispose(() => changes.dispose());
  panel.webview.onDidReceiveMessage(async message => {
    if (!message || typeof message !== "object") return;
    // What is kept shows at once; npm is asked again each time the window opens, as Check for updates does.
    if (message.action === "ready") {
      await show({ checking: true });
      await chatMcp.checkUpdates();
      await show({ checked: true });
      return;
    }
    if (message.action === "save") {
      try { await chatMcp.saveSwitches(message.values); await show({ saved: true }); }
      catch (error) { await show({ saveError: error.message }); }
      return;
    }
    const name = String(message.name || "");
    if (message.action === "settings") {
      await vscode.commands.executeCommand("workbench.action.openSettings", chatMcp.settingsQuery(name));
      return;
    }
    if (message.action === "update" || message.action === "refresh") {
      if (starting.has(name)) return;
      starting.add(name); errors.delete(name);
      await show();
      try { await chatMcp[message.action](name); starting.delete(name); await show({ done: name }); }
      catch (error) { starting.delete(name); errors.set(name, error.message); await show(); }
      return;
    }
    if (message.action === "check") {
      await chatMcp.checkUpdates();
      await show({ checked: true });
    }
  });
  return panel;
}

function html(nonce, focus) {
  const fs = require("fs"), path = require("path");
  const controls = require("./vertex-logo").fill(fs.readFileSync(path.join(__dirname, "resources", "vertex-controls.css"), "utf8"));
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
body { font: var(--vscode-font-size) var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 10px 14px; }
button { font: inherit; }
input[type=checkbox] { padding: 0; }
input[type=search] { font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); padding: 3px 6px; }
.server { margin: 0 0 6px; }
.phead { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; padding: 5px 8px; background: var(--vscode-sideBar-background, transparent); border: 1px solid var(--vscode-panel-border); }
.phead .server-name { font-weight: 600; min-width: 150px; }
.phead .grow { flex: 1 1 auto; }
.pbody { margin: 6px 0 12px 22px; }
.server.off .pbody, .server.off .server-name { opacity: .55; }
.row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 6px 0; }
.note { color: var(--vscode-descriptionForeground); }
.error { color: var(--vscode-errorForeground); white-space: pre-wrap; }
.ok { color: var(--vscode-testing-iconPassed, var(--vscode-foreground)); }
.update { color: var(--vscode-editorWarning-foreground, var(--vscode-foreground)); }
p.desc { margin: 6px 0; }
table { border-collapse: collapse; width: 100%; margin: 6px 0; }
th, td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--vscode-panel-border); vertical-align: top; }
th { font-weight: 600; background: var(--vscode-keybindingTable-headerBackground, var(--vscode-editor-background)); }
td.number { text-align: right; font-variant-numeric: tabular-nums; }
td.name { font-family: var(--vscode-editor-font-family); white-space: nowrap; }
.wrap { overflow: auto; max-height: 65vh; }
.wrap thead th { position: sticky; top: 0; }
${controls}
</style></head><body>
<p class="note">A server switched off is left out of the MCP list and is not started; a tool switched off is neither offered to the chat nor run. Versions and tool lists are those of each server's last start in VERTEX.</p>
<div id="list"></div>
<div class="row"><button type="button" class="primary" id="save">Save</button><button type="button" id="check">Check for updates</button><span id="status" class="note" role="status"></span></div>
<script nonce="${nonce}">
const api = acquireVsCodeApi();
const el = (tag, props, children) => { const n = Object.assign(document.createElement(tag), props || {}); (children || []).forEach(c => n.append(c)); return n; };
const $ = id => document.getElementById(id);
let data = null;
/* Per server, what this window holds beyond the saved state: ticks not saved yet, the open table and its filter.
   on and hidden stay null until a tick is changed, so a redraw shows the saved state and keeps the changes. */
const state = {};
const of = name => state[name] || (state[name] = { on: null, hidden: null, expanded: false, filter: "" });
const savedHidden = s => new Set((s.tools || []).filter(t => !t.on).map(t => t.name));
const isOn = s => of(s.name).on ?? s.on;
const hiddenOf = s => of(s.name).hidden || savedHidden(s);
function say(text, kind) { $("status").textContent = text || ""; $("status").className = kind || "note"; }
function button(text, title, action, disabled) {
  const b = el("button", { type: "button", textContent: text, title, disabled: !!disabled });
  b.addEventListener("click", action);
  return b;
}
function countText(s) { return (s.tools.length - s.tools.filter(t => hiddenOf(s).has(t.name)).length) + " of " + s.tools.length + " tools on"; }
function draw() {
  const page = document.scrollingElement, top = page ? page.scrollTop : 0;
  const list = $("list"); list.replaceChildren();
  if (!data.servers.length) { list.append(el("p", { className: "note", textContent: "No MCP server is configured in vertex.chat.mcpServers." })); return; }
  for (const s of data.servers) {
    const own = of(s.name), used = data.selected === s.name, busy = data.starting.includes(s.name);
    const box = el("section", { className: "server" + (isOn(s) ? "" : " off") });
    const head = el("div", { className: "phead" });
    const fold = button(own.expanded ? "▾" : "▸", own.expanded ? "Collapse tools" : "Expand tools", () => { own.expanded = !own.expanded; draw(); });
    fold.setAttribute("aria-expanded", String(own.expanded)); fold.setAttribute("aria-label", "Tools of " + s.name);
    const on = el("input", { type: "checkbox", checked: isOn(s), disabled: used && isOn(s), title: used ? "In use - pick another MCP server in the VERTEX panel first" : "Offer this server" });
    on.setAttribute("aria-label", "Offer " + s.name);
    on.addEventListener("change", () => { own.on = on.checked; say("Not saved yet."); draw(); });
    head.append(fold, on, el("span", { className: "server-name", textContent: s.name }));
    const count = el("span", { className: "note", textContent: s.tools ? countText(s) : "tools not read yet" });
    head.append(count);
    if (used) head.append(el("span", { className: "note", textContent: "· in use" }));
    if (busy) head.append(el("span", { className: "note", textContent: "· starting… (up to two minutes)" }));
    head.append(el("span", { className: "grow" }));
    if (Array.isArray(s.update) && s.update.length) {
      head.append(el("span", { className: "update", textContent: s.update.map(u => u.name + " " + u.latest + " is out (installed " + u.installed + ")").join("; ") }));
      head.append(button("Update", "Use the newer version and read its tool list", () => api.postMessage({ action: "update", name: s.name }), busy || !s.on));
    } else if (s.update && s.update.error) head.append(el("span", { className: "error", textContent: s.update.error }));
    head.append(button(s.tools ? "Read tools again" : "Read tools", s.on ? "Start the server once and keep its version and tool list" : "Switch the server on and save first", () => api.postMessage({ action: "refresh", name: s.name }), busy || !s.on));
    const gear = button("⚙", "Settings of " + s.name, () => api.postMessage({ action: "settings", name: s.name }));
    gear.setAttribute("aria-label", "Settings of " + s.name);
    head.append(gear);
    box.append(head);
    if (data.errors[s.name]) box.append(el("p", { className: "error", textContent: data.errors[s.name] }));
    if (own.expanded) box.append(body(s, own, count));
    list.append(box);
  }
  if (page) page.scrollTop = top;
}
function body(s, own, count) {
  const at = el("div", { className: "pbody" });
  at.append(el("p", { className: "desc" + (s.description ? "" : " note"), textContent: s.description || "No description configured." }));
  const about = [s.version ? "version " + s.version : "", ...s.packages.map(p => p.name + "@" + p.version)].filter(Boolean).join(" · ");
  if (about) at.append(el("p", { className: "note", textContent: about }));
  if (s.toolsets.length) {
    at.append(el("div", { className: "wrap" }, [el("table", {}, [
      el("thead", {}, [el("tr", {}, ["Toolset", "Description", "Tools"].map(text => el("th", { textContent: text })))]),
      el("tbody", {}, s.toolsets.map(t => el("tr", {}, [el("td", { textContent: t.name + (t.always ? " (offered with every server)" : "") }), el("td", { textContent: t.description }), el("td", { textContent: s.tools ? String(t.tools.length) : "—" })])))])]));
  }
  if (!s.tools) { at.append(el("p", { className: "note", textContent: "Press Read tools to list them." })); return at; }
  const rows = [];
  const set = (names, value) => {
    const hidden = new Set(hiddenOf(s));
    names.forEach(name => { if (value) hidden.delete(name); else hidden.add(name); });
    own.hidden = hidden; count.textContent = countText(s); say("Not saved yet.");
    rows.forEach(r => { r.box.checked = !hidden.has(r.tool.name); });
  };
  const shown = () => rows.filter(r => !r.row.hidden).map(r => r.tool.name);
  const filter = el("input", { type: "search", placeholder: "Filter tools", value: own.filter });
  filter.setAttribute("aria-label", "Filter tools of " + s.name);
  const narrow = () => { const text = own.filter.trim().toLowerCase(); rows.forEach(r => { r.row.hidden = !!text && !(r.tool.name + " " + r.tool.description).toLowerCase().includes(text); }); };
  filter.addEventListener("input", () => { own.filter = filter.value; narrow(); });
  at.append(el("div", { className: "row" }, [filter, button("Select all", "Switch on the tools listed", () => set(shown(), true)), button("Clear all", "Switch off the tools listed", () => set(shown(), false))]));
  const tbody = el("tbody");
  for (const t of s.tools) {
    const box = el("input", { type: "checkbox", checked: !hiddenOf(s).has(t.name) });
    box.setAttribute("aria-label", t.name);
    box.addEventListener("change", () => set([t.name], box.checked));
    const row = el("tr", {}, [el("td", { className: "number note", textContent: String(rows.length + 1) }), el("td", {}, [box]), el("td", { className: "name", textContent: t.name }), el("td", { className: t.toolsets.length ? "" : "note", textContent: t.toolsets.join(", ") || "none" }),
      el("td", { textContent: t.readOnly ? "no" : "may" }), el("td", { textContent: t.description })]);
    rows.push({ tool: t, box, row }); tbody.append(row);
  }
  narrow();
  at.append(el("div", { className: "wrap" }, [el("table", {}, [el("thead", {}, [el("tr", {}, ["#", "On", "Tool", "Toolset", "Changes SAP", "Description"].map(text => el("th", { textContent: text })))]), tbody])]));
  return at;
}
function focusServer(name) { of(name).expanded = true; }
if (${JSON.stringify(focus).replace(/</g, "\\u003c")}) focusServer(${JSON.stringify(focus).replace(/</g, "\\u003c")});
window.addEventListener("message", event => {
  const m = event.data || {};
  if (m.focus) { focusServer(m.focus); if (data) draw(); return; }
  if (!m.servers) return;
  data = m;
  if (m.saved) Object.values(state).forEach(own => { own.on = null; own.hidden = null; });
  draw();
  if (m.saved) say("Saved.", "ok");
  else if (m.saveError) say(m.saveError, "error");
  else if (m.checking) say("Checking npm…");
  else if (m.done) say(m.done + ": tool list kept.");
  else if (m.checked && $("status").textContent === "Checking npm…") say("");
  if (m.checking || m.checked) $("check").disabled = !!m.checking;
});
$("check").addEventListener("click", () => { $("check").disabled = true; say("Checking npm…"); api.postMessage({ action: "check" }); });
$("save").addEventListener("click", () => {
  const values = {};
  for (const s of data ? data.servers : []) {
    const own = of(s.name);
    if (own.on === null && !own.hidden) continue;
    // Tools not read yet have no ticks here: what is saved for them stays.
    values[s.name] = { off: !isOn(s), hidden: s.tools ? [...hiddenOf(s)] : null };
  }
  api.postMessage({ action: "save", values });
});
api.postMessage({ action: "ready" });
</script></body></html>`;
}

module.exports = { open };
