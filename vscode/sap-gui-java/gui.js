"use strict";
/* SAP GUI for Java screens and the Smart Debugger panel, over the VERTEX bridge. The tools, their arguments and
   answers are those of sap-gui-mcp.exe for SAP GUI for Windows; only the way to SAP GUI differs. Calls use the
   COM-style member names the bridge maps to the Java wrappers. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { folder } = require("./bridge-client");

const ROUND_TRIP_SECONDS = 30;
const COLUMNS = ["STEP", "STACKLEVEL", "LINE", "EVENTTYPE", "EVENTNAME", "PROGRAM", "INCLUDE"];
const scriptName = () => String(process.env.SMD_MCP_SCRIPT || "").trim().toUpperCase() || "Z_SMART_DEBUGGER_MCP";
const windowId = (connection, session) => "/app/con[" + connection + "]/ses[" + session + "]";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const local = id => id.slice(id.indexOf("/wnd[") + 1);
const plain = value => value === null || value === undefined ? "" : typeof value === "string" ? value : typeof value === "object" ? JSON.stringify(value) : String(value);
const truthy = value => ["X", "TRUE", "1"].includes(plain(value).trim().toUpperCase());
const yes = value => value === true || value === "True" || value === "true";

function index(args, name, fallback) {
  if (!Object.hasOwn(args, name)) return fallback;
  const value = args[name];
  if (!Number.isInteger(value) || value < 0) throw new Error("Invalid " + name);
  return value;
}

/* The SAP GUI calls of one server, with the helpers every tool shares. */
function screens(gui) {
  const text = async (target, name) => { try { return plain((await gui.get(target, name))[name]); } catch (_) { return ""; } };
  const find = async (base, id) => { const found = await gui.find(base, id); return found ? found.$id : null; };
  const must = async (base, id, what) => { const found = await find(base, id); if (!found) throw new Error(what || "No SAP GUI control " + id + "."); return found; };
  const busy = target => gui.busy(target);
  // Whether a window is open, asked without touching it: a call on a busy window waits until SAP answers.
  const exists = async id => (await gui.sessions()).some(window => window.id === id);

  /* A press that runs ABAP returns only after SAP stops for the user: wait a round trip, then say so. */
  async function roundTrip(work, what) {
    let timer;
    const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(what + " did not finish in " + ROUND_TRIP_SECONDS
      + " seconds. The program is still running or has stopped in a debugger. Check SAP GUI.")), ROUND_TRIP_SECONDS * 1000); });
    const running = work();
    running.catch(() => { });
    try { return await Promise.race([running, limit]); } finally { clearTimeout(timer); }
  }
  /* Something to wait for in the background: the press that starts a report, a debugger block. */
  function background(work) {
    const task = { done: false, value: undefined, error: null };
    task.promise = (async () => work())().then(value => { task.value = value; }, error => { task.error = error; }).finally(() => { task.done = true; });
    task.result = async () => { await task.promise; if (task.error) throw task.error; return task.value; };
    return task;
  }
  const press = (target, member, ...args) => gui.callWait(0, target, member, ...args);

  async function window(args) {
    if (!Object.hasOwn(args, "connection") || !Object.hasOwn(args, "session")) throw new Error("Give connection and session from sap_sessions.");
    const id = windowId(index(args, "connection", 0), index(args, "session", 0));
    if (!(await exists(id))) throw new Error("No SAP GUI window " + id + ". Call sap_sessions.");
    if (await busy(id)) throw new Error("The window " + id + " is busy: its program is running or has stopped in a debugger.");
    return id;
  }
  const activeWindow = async session => (await text(session, "ActiveWindow.Id")) || session + "/wnd[0]";

  async function scriptTab(session) {
    if (await text(session, "ActiveWindow.Type") !== "GuiMainWindow") throw new Error("Resolve the SAP dialog before starting the script.");
    let tab;
    try { tab = await gui.call(session + "/wnd[0]/usr", "FindByName", "MAIN_TAB_SCRIPT", "GuiTab"); } catch (_) { tab = null; }
    if (!tab || !String(tab.$id).includes(":SAPLSTPDA_CARRIER:")) throw new Error("Expected the SAP ABAP Debugger.");
    return tab.$id;
  }
  const isDebugger = async session => { try { await scriptTab(session); return true; } catch (_) { return false; } };

  async function sessions() {
    const found = [];
    for (const item of await gui.sessions()) {
      {
        const match = String(item.id).match(/\/con\[(\d+)\]\/ses\[(\d+)\]$/);
        if (!match) continue;
        // A suspended window answers busy only. Reading its other properties waits for the debugger.
        if (item.busy) { found.push({ connection: Number(match[1]), session: Number(match[2]), busy: true }); continue; }
        item.$id = item.id;
        const info = await gui.get(item.$id, "Info.SystemName", "Info.Client", "Info.User", "Info.Transaction", "ActiveWindow.Text");
        found.push({ connection: Number(match[1]), session: Number(match[2]), busy: false, debugger: await isDebugger(item.$id),
          system: plain(info["Info.SystemName"]), client: plain(info["Info.Client"]), user: plain(info["Info.User"]),
          transaction: plain(info["Info.Transaction"]), title: plain(info["ActiveWindow.Text"]) });
      }
    }
    return { sessions: found };
  }

  const FIELD_PROPS = ["Id", "Type", "Name", "Text", "Changeable", "Required", "Selected", "Key"];
  async function fields(session) {
    const area = await find(await activeWindow(session), "usr");
    if (!area) return [];
    const result = [], labels = {}, captions = new Map(), listLabels = {};
    let caption = "";
    for (const item of (await gui.walk(area, FIELD_PROPS)).items) {
      const type = plain(item.Type), name = plain(item.Name), id = plain(item.Id);
      if (type === "GuiLabel") {
        caption = plain(item.Text).trim();
        if (name) labels[name] = caption;
        else if (caption) {
          const position = id.match(/^(.*)\/lbl\[\d+,(\d+)\]$/);
          if (position) listLabels[position[1] + "/" + position[2]] = caption;
        }
        continue;
      }
      if (!["GuiTextField", "GuiCTextField", "GuiComboBox", "GuiCheckBox", "GuiRadioButton"].includes(type)) continue;
      const changeable = yes(item.Changeable);
      if (!name && !changeable) continue;
      // Texts of a screen come as read-only fields too. On a selection screen their names start with %_.
      if (type === "GuiTextField" && !changeable) { caption = plain(item.Text).trim(); labels[name] = caption; }
      if (name.startsWith("%_")) continue;
      const field = { id, name: name || local(id), type: type.slice(3), label: "", changeable, required: yes(item.Required) };
      if (type === "GuiCheckBox" || type === "GuiRadioButton") { field.label = plain(item.Text); field.value = yes(item.Selected); }
      else if (type === "GuiComboBox") {
        field.value = plain(item.Key).trim();
        field.options = []; field.keys = {};
        for (const entry of await gui.list(id, "Entries", ["Key", "Value"])) {
          // SAP takes a key only with the blanks it has in the list.
          field.keys[plain(entry.Key).trim()] = plain(entry.Key);
          field.options.push({ key: plain(entry.Key).trim(), text: plain(entry.Value).trim() });
        }
      } else field.value = plain(item.Text).replace(/\s+$/, "");
      result.push(field);
      const inList = !name && id.match(/^(.*)\/\w+\[\d+,(\d+)\]$/);
      captions.set(field, inList && listLabels[inList[1] + "/" + inList[2]] || caption);
      caption = "";
    }
    for (const field of result.filter(f => !f.label)) {
      // A selection screen names the text of P_X and S_X-LOW %_P_X_%_APP_%-TEXT.
      const stem = field.name.replace(/-(LOW|HIGH)$/, "");
      for (const key of [field.name, "%_" + stem + "_%_APP_%-TEXT"]) if (!field.label && labels[key]) field.label = labels[key];
      if (!field.label) field.label = captions.get(field) || "";
    }
    return result;
  }

  // A field of a table control has the same name in every row, so there its id is the name to fill it by.
  function described(list) {
    const counts = {};
    for (const field of list) counts[field.name] = (counts[field.name] || 0) + 1;
    return list.map(field => {
      const shown = { name: counts[field.name] > 1 ? local(field.id) : field.name, type: field.type, label: field.label, value: field.value };
      if (field.required) shown.required = true;
      if (!field.changeable) shown.read_only = true;
      if (field.options) shown.options = field.options;
      return shown;
    });
  }
  const inputFields = async session => described((await fields(session)).filter(f => f.changeable));

  // Input fields and lists that are controls of their own, such as the object name above the tree of SE80.
  async function controlField(id, kind) {
    const values = await gui.get(id, "Text", "PromptText", "Changeable");
    return { id, name: local(id), type: kind, label: kind === "Inputfield" ? plain(values.PromptText) : "", value: plain(values.Text).replace(/\s+$/, ""),
      // SAP pairs the keys of such a list with the wrong texts, so an option cannot be chosen safely.
      changeable: kind === "Inputfield" && yes(values.Changeable) };
  }

  async function fill(session, values) {
    const list = await fields(session);
    if (Object.keys(values).some(key => key.startsWith("wnd["))) {
      for (const item of (await gui.walk(await activeWindow(session), ["Id", "Type", "SubType"])).items)
        if (item.Type === "GuiShell" && item.SubType === "Inputfield") list.push(await controlField(item.Id, "Inputfield"));
    }
    const chosen = [];
    // Everything is checked before anything is written: an ignored name would run another case than the requested one.
    for (const [key, value] of Object.entries(values)) {
      const name = key.toUpperCase(), byId = key.startsWith("wnd[");
      if (!byId && list.filter(f => f.name.toUpperCase() === name).length > 1) throw new Error(key + " is on this screen more than once, as in the rows of a table. Use the id sap_screen shows.");
      const field = byId ? list.find(f => local(f.id) === key) : list.find(f => f.name.toUpperCase() === name) || list.find(f => f.name.toUpperCase() === name + "-LOW");
      if (!field) throw new Error(key + " is not on this screen. Fields: " + list.filter(f => f.changeable).map(f => f.name).join(", ") + ".");
      if (!field.changeable) throw new Error(field.name + " is read-only on this screen.");
      if (value !== null && typeof value === "object") throw new Error(field.name + " takes one value. Use " + name + "-LOW and " + name + "-HIGH for a range.");
      if (field.type === "RadioButton" && !truthy(value)) throw new Error(field.name + " is a radio button. Name the button to choose instead.");
      if (field.type === "ComboBox" && !Object.hasOwn(field.keys, plain(value).trim())) throw new Error(field.name + " has no option \"" + plain(value) + "\". Keys: " + Object.keys(field.keys).map(k => "\"" + k + "\"").join(", ") + ".");
      chosen.push([field, value]);
    }
    for (const [field, value] of chosen) {
      const item = await must(session, local(field.id)), shown = plain(value);
      if (field.type === "RadioButton") await gui.call(item, "Select");
      else if (field.type === "CheckBox") await gui.set(item, "Selected", truthy(value));
      else if (field.type === "ComboBox") await gui.set(item, "Key", field.keys[shown.trim()]);
      else if (field.type === "Inputfield") await gui.set(item, "Text", shown);
      else {
        const limit = Number(await text(item, "MaxLength")) || 0;
        if (limit > 0 && shown.length > limit) throw new Error(field.name + " takes at most " + limit + " characters.");
        await gui.set(item, "Text", shown);
      }
    }
  }

  async function message(session) {
    const bar = await find(session, "wnd[0]/sbar");
    if (!bar) return { type: "", text: "" };
    const values = await gui.get(bar, "MessageType", "Text", "MessageId", "MessageNumber");
    return { type: plain(values.MessageType), text: plain(values.Text), id: plain(values.MessageId).trim(), number: plain(values.MessageNumber) };
  }

  /* The text of a classic list or the rows of an ALV grid. What is cut is said in the last line. */
  async function outputText(session) {
    const MAX_LINES = 400, MAX_ROWS = 200, out = [];
    const window = await activeWindow(session), area = window + "/usr";
    const lines = new Map();
    if (await find(area)) {
      const bar = await gui.get(area, "VerticalScrollbar.Maximum", "VerticalScrollbar.PageSize", "VerticalScrollbar.Position");
      const maximum = Number(bar["VerticalScrollbar.Maximum"]) || 0, page = Math.max(1, Number(bar["VerticalScrollbar.PageSize"]) || 1);
      const start = Number(bar["VerticalScrollbar.Position"]) || 0;
      let position = 0, previous = -1, more = false;
      if (maximum > 0) await gui.set(area, "VerticalScrollbar.Position", 0);
      // SAP GUI for Java reports the whole extent as Maximum, SAP GUI for Windows the last position:
      // the list ends where scrolling stops moving.
      for (let pages = 0; ; pages++) {
        const first = maximum > 0 ? Number(await text(area, "VerticalScrollbar.Position")) || 0 : 0;
        if (first <= previous) break;
        previous = first;
        for (const item of (await gui.walk(area, ["Id", "Text", "Selected"])).items) {
          const at = plain(item.Id).match(/\/(lbl|txt|ctxt|chk)\w*\[(\d+),(\d+)\]$/);
          if (!at) continue;
          const row = first + Number(at[3]), column = Number(at[2]);
          if (!lines.has(row)) lines.set(row, new Map());
          lines.get(row).set(column, at[1] === "chk" ? (yes(item.Selected) ? "[X]" : "[ ]") : plain(item.Text));
        }
        position = first + page;
        if (maximum === 0 || first >= maximum || position >= maximum && page >= maximum) break;
        if (lines.size >= MAX_LINES || pages >= 100) { more = true; break; }
        await gui.set(area, "VerticalScrollbar.Position", Math.min(position, maximum));
      }
      // Back to the page the user or sap_press had scrolled to: list_items are the items of that page.
      if (maximum > 0) await gui.set(area, "VerticalScrollbar.Position", start);
      for (const [, cells] of [...lines].sort((a, b) => a[0] - b[0]).slice(0, MAX_LINES)) {
        let line = "";
        for (const [column, value] of [...cells].sort((a, b) => a[0] - b[0])) line = line.padEnd(column) + value;
        out.push(line.replace(/\s+$/, ""));
      }
      if (lines.size > MAX_LINES || more) out.push("(the list goes on; " + MAX_LINES + " lines shown)");
    }
    for (const item of (await gui.walk(window, ["Id", "Type", "SubType"])).items) {
      if (item.Type !== "GuiShell" || item.SubType !== "GridView") continue;
      const columns = (await gui.call(item.Id, "ColumnOrder") || []).map(plain);
      const counts = await gui.get(item.Id, "RowCount", "VisibleRowCount");
      const rows = Number(counts.RowCount) || 0, visible = Math.max(1, Number(counts.VisibleRowCount) || 1);
      out.push(columns.join(" | "));
      for (let r = 0; r < Math.min(rows, MAX_ROWS); r++) {
        if (r % visible === 0 && rows > visible) await gui.set(item.Id, "FirstVisibleRow", r);
        const cells = [];
        for (const column of columns) cells.push(plain(await gui.call(item.Id, "GetCellValue", r, column)).trim());
        out.push(cells.join(" | "));
      }
      if (rows > MAX_ROWS) out.push("(" + rows + " rows; " + MAX_ROWS + " shown)");
    }
    return out.length ? out.join("\n") + "\n" : "";
  }

  const isListItem = item => item.Type === "GuiLabel" && /\/lbl\[\d+,\d+\]$/.test(plain(item.Id));
  // The texts and icons of a classic list that are on screen now. An icon is named by its tooltip.
  async function listItems(session) {
    const area = await find(await activeWindow(session), "usr");
    if (!area) return [];
    const items = [];
    for (const item of (await gui.walk(area, ["Id", "Type", "Text", "IconName", "Tooltip", "IsHotspot"])).items) {
      if (!isListItem(item)) continue;
      const shownText = plain(item.Text).trim(), icon = plain(item.IconName), tooltip = plain(item.Tooltip).trim();
      if (!shownText && !icon) continue;
      const shown = { id: local(plain(item.Id)), text: shownText };
      if (icon) shown.icon = icon;
      if (tooltip) shown.tooltip = tooltip;
      if (yes(item.IsHotspot)) shown.hotspot = true;
      items.push(shown);
    }
    return items;
  }

  async function menus(bar) {
    const entries = [], depths = [];
    for (const item of (await gui.walk(bar, ["Id", "Text", "Changeable", "ContainerType"])).items) {
      depths.length = item.depth - 1;
      const label = depths.concat(plain(item.Text).trim()).join(" > ");
      depths[item.depth - 1] = plain(item.Text).trim();
      const hasChildren = yes(item.ContainerType) && (await gui.call(item.Id, "Children") || []).length > 0;
      if (!hasChildren && yes(item.Changeable)) entries.push({ id: local(plain(item.Id)), text: label });
    }
    return entries;
  }

  const nodeKeys = async tree => (await gui.call(tree, "NodesCol") || []).map(plain);

  async function screen(session, withMenus) {
    const window = await activeWindow(session);
    const info = await gui.get(session, "Info.SystemName", "Info.Client", "Info.Transaction", "Info.Program", "Info.ScreenNumber");
    const head = await gui.get(window, "Text", "Type");
    const buttons = [], tabs = [], grids = [], trees = [], list = await fields(session);
    for (const item of (await gui.walk(window, ["Id", "Type", "SubType", "Text", "Tooltip", "Changeable"])).items) {
      const type = plain(item.Type), id = local(plain(item.Id));
      if (type === "GuiTab") tabs.push({ id, text: plain(item.Text).trim() });
      if (type === "GuiShell" && item.SubType === "GridView")
        grids.push({ id, rows: Number(await text(item.Id, "RowCount")) || 0, columns: (await gui.call(item.Id, "ColumnOrder") || []).map(plain) });
      if (type === "GuiShell" && item.SubType === "Tree") trees.push({ id, nodes: (await nodeKeys(item.Id)).length });
      if (type === "GuiShell" && (item.SubType === "Inputfield" || item.SubType === "ComboBox")) list.push(await controlField(item.Id, item.SubType));
      if (type !== "GuiButton" || !yes(item.Changeable)) continue;
      buttons.push({ id, text: plain(item.Text).trim(), tooltip: plain(item.Tooltip).trim() });
    }
    const result = { system: plain(info["Info.SystemName"]), client: plain(info["Info.Client"]), transaction: plain(info["Info.Transaction"]),
      program: plain(info["Info.Program"]), screen: plain(info["Info.ScreenNumber"]), title: plain(head.Text),
      dialog: head.Type === "GuiModalWindow", message: await message(session), fields: described(list), buttons, text: await outputText(session) };
    if (tabs.length) result.tabs = tabs;
    if (grids.length) result.grids = grids;
    if (trees.length) result.trees = trees;
    const items = await listItems(session);
    if (items.length) result.list_items = items;
    if (withMenus) {
      const bar = await find(session, "wnd[0]/mbar");
      result.menus = bar ? await menus(bar) : [];
    }
    return result;
  }

  async function grid(session, args) {
    const id = await find(session, plain(args.grid));
    if (!id || await text(id, "SubType") !== "GridView") throw new Error("grid is the id of a grid from sap_screen.");
    return id;
  }
  async function tree(session, args) {
    const id = await find(session, plain(args.tree));
    if (!id || await text(id, "SubType") !== "Tree") throw new Error("tree is the id of a tree from sap_screen.");
    return id;
  }
  // SAP pads the keys with blanks and takes them only so. The tools show them without.
  async function nodeKey(id, node) {
    const key = (await nodeKeys(id)).find(k => k.trim() === plain(node).trim());
    if (key === undefined) throw new Error("The tree has no loaded node " + node + ". Take a key from sap_tree.");
    return key;
  }

  async function gridRows(session, args) {
    const id = await grid(session, args), all = (await gui.call(id, "ColumnOrder") || []).map(plain);
    const columns = Array.isArray(args.columns) ? args.columns.map(plain) : all;
    for (const column of columns) if (!all.includes(column)) throw new Error("The grid has no column " + column + ". Columns: " + all.join(", ") + ".");
    const counts = await gui.get(id, "RowCount", "VisibleRowCount");
    const count = Number(counts.RowCount) || 0, from = index(args, "from_row", 1), limit = index(args, "limit", 100), visible = Math.max(1, Number(counts.VisibleRowCount) || 1);
    if (from < 1 || limit < 1 || limit > 500) throw new Error("from_row starts at 1 and limit is 1 to 500.");
    const rows = [];
    for (let r = from - 1; r < Math.min(count, from - 1 + limit); r++) {
      if ((r - from + 1) % visible === 0 && count > visible) await gui.set(id, "FirstVisibleRow", r);
      const cells = [];
      for (const column of columns) cells.push(plain(await gui.call(id, "GetCellValue", r, column)).trim());
      rows.push(cells);
    }
    return { row_count: count, from_row: from, columns, rows };
  }

  // A folder loads its nodes from SAP when it is expanded for the first time.
  async function treeNodes(session, args) {
    let id = await tree(session, args);
    const node = plain(args.node), key = node ? await nodeKey(id, node) : null;
    const from = index(args, "from_row", 1), limit = index(args, "limit", 100);
    if (from < 1 || limit < 1 || limit > 500) throw new Error("from_row starts at 1 and limit is 1 to 500.");
    if (key !== null && yes(await gui.call(id, "IsFolderExpandable", key)) && !yes(await gui.call(id, "IsFolderExpanded", key))) {
      await roundTrip(() => press(id, "ExpandNode", key), "Expanding the node");
      id = await tree(session, args);
    }
    let keys = await nodeKeys(id);
    const level = async k => Number(await gui.call(id, "GetHierarchyLevel", k)) || 0;
    if (key !== null) {
      const own = await level(key), below = [];
      for (const k of keys.slice(keys.indexOf(key) + 1)) { if (await level(k) <= own) break; below.push(k); }
      keys = below;
    }
    // 0 is a simple tree, 1 a list tree whose items are numbered, 2 a tree with named columns.
    const type = Number(await gui.call(id, "GetTreeType")) || 0;
    const columns = type === 2 ? (await gui.call(id, "GetColumnNames") || []).map(plain) : [];
    const item = async (k, name) => { try { return plain(await gui.call(id, "GetItemText", k, name)).trim(); } catch (_) { return ""; } };
    const nodes = [];
    for (const k of keys.slice(from - 1, from - 1 + limit)) {
      const items = [];
      if (type === 1) for (let i = 1; i <= Number(await gui.call(id, "GetListTreeNodeItemCount", k)); i++) items.push(await item(k, String(i)));
      else for (const column of columns.slice(1)) items.push(await item(k, column));
      const head = type === 1 ? "" : plain(await gui.call(id, "GetNodeTextByKey", k)).trim();
      const shown = { key: k.trim(), level: await level(k), text: [head, ...items].filter(Boolean).join(" | ") };
      if (yes(await gui.call(id, "IsFolderExpandable", k))) shown.expanded = yes(await gui.call(id, "IsFolderExpanded", k));
      nodes.push(shown);
    }
    return { node_count: keys.length, from_row: from, nodes };
  }

  async function screenTool(name, args) {
    const session = await window(args);
    if (name === "sap_fill") {
      if (!args.values || typeof args.values !== "object" || Array.isArray(args.values)) throw new Error("values must map field names to values.");
      await fill(session, args.values);
    }
    if (name === "sap_grid") return gridRows(session, args);
    if (name === "sap_tree") return treeNodes(session, args);
    if (name === "sap_open_node") {
      const id = await tree(session, args), key = await nodeKey(id, args.node);
      await roundTrip(async () => { await gui.call(id, "SelectNode", key); await press(id, "DoubleClickNode", key); }, "Opening the node");
    }
    if (name === "sap_open_row") {
      const id = await grid(session, args), row = index(args, "row", 0), count = Number(await text(id, "RowCount")) || 0;
      const columns = (await gui.call(id, "ColumnOrder") || []).map(plain);
      const column = plain(args.column) || columns[0];
      if (row < 1 || row > count) throw new Error("The grid has rows 1 to " + count + ".");
      if (!columns.includes(column)) throw new Error("The grid has no column " + column + ". Columns: " + columns.join(", ") + ".");
      await roundTrip(async () => {
        await gui.call(id, "SetCurrentCell", row - 1, column);
        await gui.set(id, "SelectedRows", String(row - 1));
        await press(id, "DoubleClickCurrentCell");
      }, "Opening the row");
    }
    if (name === "sap_press") {
      const button = plain(args.button);
      if (!button === !Object.hasOwn(args, "key")) throw new Error("Give either key or button.");
      if (button && !/^wnd\[\d\]\//.test(button)) throw new Error("button is an id from sap_screen, such as wnd[0]/tbar[1]/btn[8].");
      const key = index(args, "key", 0);
      if (!button && ![0, 3, 8, 12].includes(key)) throw new Error("key is 0 Enter, 3 Back, 8 Execute or 12 Cancel.");
      await roundTrip(async () => {
        if (!button) return press(session, "ActiveWindow.SendVKey", key);
        const target = await must(session, button, button + " is not on this screen.");
        const kind = await gui.get(target, "Type", "SubType", "Id");
        if (kind.Type === "GuiShell" && kind.SubType === "Inputfield") return press(target, "Submit");
        // F2 on the focused item is the double-click of a list, and the click of a hotspot.
        if (isListItem(kind)) { await gui.call(target, "SetFocus"); return press(session, "ActiveWindow.SendVKey", 2); }
        if (!["GuiButton", "GuiTab", "GuiMenu"].includes(kind.Type)) throw new Error(button + " is not a button, a tab, a menu entry or a list item.");
        return press(target, kind.Type === "GuiButton" ? "Press" : "Select");
      }, "The press");
    }
    if (name === "sap_transaction") {
      const code = plain(args.code).trim().toUpperCase();
      if (!/^[A-Z0-9_/]{2,30}$/.test(code)) throw new Error("Invalid transaction code.");
      await roundTrip(() => press(session, "StartTransaction", code), "The transaction");
    }
    return screen(session, args.menus === true);
  }

  /* ---------- the Smart Debugger panel ---------- */

  const named = async (parent, name, type) => (await gui.call(parent, "FindByName", name, type)).$id;
  const loaded = async session => (await text(await named(await scriptTab(session), "DYNP_VARS-SCRIPT_ATTR-SCRIPTNAME", "GuiTextField"), "Text")).trim();

  async function notLoaded(session) {
    let said = "";
    for (const field of await fields(session)) if (field.name.startsWith("MESSTXT")) said = (said + " " + field.value).trim();
    return "SAP did not load the debugger script " + scriptName() + (said ? ": " + said + "." : ".")
      + " Recording and debugging need it. If it is not in this SAP system yet, save it there: https://github.com/ysichov/Smart-Debugger#set-up."
      + " If it is saved under another name, set that name in VERTEX in the setting vertex.chat.sapGuiMcpScript."
      + " The program is still stopped in the debugger: close the dialogs and finish it in SAP GUI.";
  }

  async function startScript(session) {
    // Reacquire all controls after every round trip. Never dismiss a save prompt.
    await press(await scriptTab(session), "Select");
    const current = await loaded(session);
    if (current !== "RSTPDA_SCRIPT_TEMPLATE" && current !== scriptName() && current !== "") throw new Error("Another script is open. Preserve it and close it first.");
    if (await text(await named(await scriptTab(session), "BUT_START", "GuiButton"), "IconName") !== "B_EXEC") throw new Error("Script start is unavailable.");
    // Load the database copy, even when the editor has a same-named buffer.
    await press(await named(await scriptTab(session), "BUT_SCRIPT_LOAD", "GuiButton"), "Press");
    const dialog = await gui.get(session, "ActiveWindow.Type", "ActiveWindow.Id");
    if (dialog["ActiveWindow.Type"] !== "GuiModalWindow" || !plain(dialog["ActiveWindow.Id"]).endsWith("/wnd[1]")) throw new Error("Expected the script loader.");
    const loader = plain(dialog["ActiveWindow.Id"]);
    if (!yes(await text(await named(loader, "RADIO_DB", "GuiRadioButton"), "Selected"))) throw new Error("Select Database in the script loader.");
    await gui.set(await named(loader, "TPDA_SCRIPT_KEY-SCRIPTNAME", "GuiCTextField"), "Text", scriptName());
    await press(await must(session, "wnd[1]/tbar[0]/btn[0]"), "Press");
    // SAP says in a dialog of its own that the script does not exist.
    if (await text(session, "ActiveWindow.Type") === "GuiModalWindow" || await loaded(session) !== scriptName()) throw new Error(await notLoaded(session));
    const direct = await named(await scriptTab(session), "RADIO_DIRECT", "GuiRadioButton");
    if (!yes(await text(direct, "Selected"))) await press(direct, "Select");
    const start = await named(await scriptTab(session), "BUT_START", "GuiButton");
    if (await loaded(session) !== scriptName() || !yes(await text(await named(await scriptTab(session), "RADIO_DIRECT", "GuiRadioButton"), "Selected"))
      || await text(start, "IconName") !== "B_EXEC") throw new Error("Script not ready.");
    // Start is asynchronous. Only retry reads, never repeat the button press.
    press(start, "Press").catch(() => { });
  }

  /* The MCP panel: the toolbar marked SMD_MCP_V1 and its two TextEdits, request and snapshot in splitter order.
     SAP GUI for Java puts it under wnd[0]/dialogshell, SAP GUI for Windows under wnd[0]/shellcont. */
  async function visit(session) {
    // SAP GUI for Java rebuilds the panel after a round trip and shows it for a moment with ids such as
    // shellcont[-1]: such a read is repeated.
    // It takes some seconds after the script starts; time while the window is busy does not count.
    for (let attempt = 0; ; attempt++) {
      if (await busy(session)) { attempt--; await sleep(150); continue; }
      try {
        const panel = await visitOnce(session);
        if (!panel.unsettled) return panel;
      } catch (error) { if (attempt >= 70 || /^No SAP GUI object \/app\/con\[\d+\]\/ses\[\d+\]$/.test(error.message)) throw error; }
      if (attempt >= 70) throw new Error("The Smart Debugger panel in " + session + " did not settle.");
      await sleep(150);
    }
  }

  async function visitOnce(session) {
    const panel = { bar: null, edits: [], frames: [], toolbar: false, any: false, unsettled: false };
    for (const item of (await gui.walk(session + "/wnd[0]", ["Id", "Type", "SubType"])).items) {
      if (/\[-1\]/.test(item.Id)) { panel.unsettled = true; continue; }
      if (item.Type !== "GuiShell") continue;
      // A panel of a debugger script sits right under the window, not in the debugger's own tool areas.
      if (item.Id.startsWith(session + "/wnd[0]/shellcont") || item.Id.startsWith(session + "/wnd[0]/dialogshell")) panel.any = true;
      if (item.SubType === "Toolbar") {
        const count = Number(await text(item.Id, "ButtonCount")) || 0, buttons = new Set();
        for (let i = 0; i < count; i++) buttons.add(plain(await gui.call(item.Id, "GetButtonId", i)));
        if (buttons.has("SMD_MCP_V1")) {
          if (panel.bar) throw new Error("Multiple MCP panels");
          panel.bar = item.Id;
          panel.profile = buttons.has("PROFILE");
        }
        panel.toolbar ||= buttons.has("CPYCTX") && buttons.has("EXPCTX");
      }
      if (item.SubType === "TextEdit") panel.edits.push(item.Id);
      if (item.SubType === "GridView") {
        const names = new Set((await gui.call(item.Id, "ColumnOrder") || []).map(plain));
        if (!COLUMNS.every(name => names.has(name))) continue;
        const count = Number(await text(item.Id, "RowCount")) || 0;
        for (let i = 0; i < count; i++) {
          const frame = {};
          for (const name of COLUMNS) frame[name] = await gui.call(item.Id, "GetCellValue", i, name);
          panel.frames.push(frame);
        }
      }
    }
    return panel;
  }

  async function attach(session, id, args) {
    const before = await visit(session);
    if (!before.bar) {
      if (before.any) throw new Error("Another panel is open.");
      await startScript(session);
    }
    for (let attempt = 0; attempt < 50; attempt++) {
      if (!(await busy(session))) {
        const panel = await visit(session);
        if (panel.bar && panel.edits.length === 2) return execute(panel, session, id, args, null);
      }
      await sleep(100);
    }
    throw new Error("No MCP snapshot yet. Check SAP and read smd_state before retrying.");
  }

  async function discover() {
    const debuggers = [], skipped = [];
    let windows = [];
    try { windows = await gui.sessions(); } catch (error) { throw new Error("SAP GUI scripting is unavailable: " + error.message); }
    {
      for (const item of windows) {
        const id = String(item.id);
        try {
          if (item.busy) { skipped.push(id + " busy"); continue; }
          if (!(await find(id, "wnd[0]/usr")) || !(await isDebugger(id))) continue;
          const match = id.match(/\/con\[(\d+)\]\/ses\[(\d+)\]$/);
          if (!match) { skipped.push("Unrecognized debugger session ID"); continue; }
          const info = await gui.get(id, "Info.SystemName", "Info.Client");
          debuggers.push({ connection: Number(match[1]), session: Number(match[2]), id, system: plain(info["Info.SystemName"]),
            client: plain(info["Info.Client"]), title: await text(id + "/wnd[0]", "Text") });
        } catch (_) { skipped.push(id + " unavailable"); }
      }
    }
    return { debuggers, skipped };
  }

  // MCP_PAGE rotates the immutable UTF-8 buffer without advancing ABAP. The first page seen after a reconnect can be any page in the cycle.
  async function assemble(raw, next, protocol = "smd-mcp/1") {
    let state;
    try { state = JSON.parse(String(raw).trim()); } catch (_) { state = null; }
    if (!state || typeof state !== "object") throw new Error("Missing MCP snapshot");
    if (state.PROTOCOL === "smd-page/1") {
      const total = state.TOTAL, revision = state.REVISION;
      let offset = state.OFFSET, received = 0;
      if (!(total > 0) || offset < 0 || offset >= total) throw new Error("Bad page bounds");
      const bytes = Buffer.alloc(total);
      while (true) {
        if (!state || state.PROTOCOL !== "smd-page/1" || state.REVISION !== revision || state.TOTAL !== total || state.OFFSET !== offset) throw new Error("Page sequence changed");
        const chunk = Buffer.from(String(state.PAYLOAD), "base64");
        if (!chunk.length || chunk.length > total - offset || chunk.length > total - received) throw new Error("Invalid page length");
        chunk.copy(bytes, offset);
        received += chunk.length;
        if (received === total) break;
        offset = (offset + chunk.length) % total;
        try { state = JSON.parse(String(await next()).trim()); } catch (_) { state = null; }
      }
      state = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!state || state.REVISION !== revision) throw new Error("Snapshot revision mismatch");
    }
    if (state.PROTOCOL !== protocol) throw new Error("Invalid MCP snapshot");
    return state;
  }

  const readPanel = async (output, bar) => assemble(await gui.read(output, "Text"), async () => {
    await press(bar, "PressButton", "MCP_PAGE");
    return gui.read(output, "Text");
  });

  function saveBlock(id, state, recordingId) {
    const dir = path.join(folder(), "recordings");
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, recordingId + ".jsonl");
    fs.appendFileSync(file, JSON.stringify({ session: id, state }) + "\n", { mode: 0o600 });
    return file;
  }

  async function debuggerClosed(session, previousTitle) {
    try {
      if (await busy(session) || !String(previousTitle || "").trim()) return false;
      const values = await gui.get(session, "ActiveWindow.Type", "ActiveWindow.Text");
      if (values["ActiveWindow.Type"] !== "GuiMainWindow") return false;
      const title = plain(values["ActiveWindow.Text"]);
      if (!title.trim() || title === previousTitle) return false;
      return !(await isDebugger(session));
    } catch (_) { return false; }
  }

  const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  /* A program that writes a classic list waits on it, and the debugger with it, until Back is pressed in the
     program's window. Only windows that ran ABAP when the step began are looked at (running), and only a list is
     left this way: a screen with input fields or a dialog waits for the user. SAP shows a list as SAPMSSY0. */
  async function releaseList(session, running) {
    for (const window of await gui.sessions()) {
      if (window.busy || !running.has(window.id)) continue;
      if (await text(window.id, "ActiveWindow.Type") !== "GuiMainWindow" || await isDebugger(window.id)) continue;
      if ((await inputFields(window.id)).length) continue;
      const list = await outputText(window.id);
      if (!list) continue;
      running.delete(window.id);
      press(window.id + "/wnd[0]", "SendVKey", 3).catch(() => { });
      return { window: window.id, text: list };
    }
    return null;
  }

  async function writeRequest(input, payload) {
    await gui.set(input, "Text", payload);
    if ((await gui.read(input, "Text")).trim() !== payload) throw new Error("Request write failed");
  }

  async function execute(panel, session, id, args, action, options = {}) {
    if (panel.edits.length !== 2) throw new Error("Expected request and snapshot TextEdit controls");
    // The splitter children are ordered by row. Validate the output before any write.
    const [input, output] = panel.edits, bar = panel.bar;
    let state = await readPanel(output, bar);
    if (action === null) return { session: id, state };
    // A profile moves nothing, so it goes to whatever state the panel is in now.
    const revision = action === "PROFILE" ? state.REVISION : index(args, "revision", -1);
    if (revision < 1 || state.REVISION !== revision) throw new Error("Stale snapshot. Read smd_state again.");
    if (state.STATUS !== "stopped" && action !== "SMD_MCP_V1") throw new Error("Debugger is not stopped");
    const hasTarget = ["program", "include", "line"].some(key => Object.hasOwn(args, key));
    if (action === "FLOW" && !Object.hasOwn(state, "FLOW_SUPPORTED")) throw new Error("Update the Smart Debugger script in SAP before recording flow.");
    if (action === "SET_BREAKPOINT" && !Object.hasOwn(state, "BREAKPOINT_SUPPORTED")) throw new Error("Update the Smart Debugger script in SAP before setting a breakpoint.");
    if (action === "PROFILE") {
      if (!panel.profile) throw new Error("Update the Smart Debugger script in SAP before using a recording profile.");
      await writeRequest(input, args.profile === null ? "OFF" : JSON.stringify(args.profile));
    }
    if (["RUN_TO", "F8_STEPS", "SET_BREAKPOINT"].includes(action)) {
      let payload = "";
      const stopOnZExit = args.stop_on_z_exit === true;
      const includeSources = action === "F8_STEPS" && args.include_sources !== false;
      if (stopOnZExit && !Object.hasOwn(state, "Z_EXIT_SUPPORTED")) throw new Error("Update the Smart Debugger script in SAP before tracing to the exit from Z code.");
      if (action === "F8_STEPS" && hasTarget && !Object.hasOwn(state, "TRACE_TARGET_SUPPORTED")) throw new Error("Update the Smart Debugger script in SAP before using a trace target.");
      if (action === "RUN_TO" || action === "SET_BREAKPOINT" || hasTarget) {
        if (!["program", "include", "line"].every(key => Object.hasOwn(args, key))) throw new Error("Expected program, include and line together");
        const program = plain(args.program), include = plain(args.include), line = index(args, "line", 0);
        if (line < 1 || !program.trim() || !include.trim() || program.length > 40 || include.length > 40) throw new Error("Invalid target");
        payload = JSON.stringify({ PROGNAME: program, INCLNAME: include, LINE: line, STOP_ON_Z_EXIT: stopOnZExit, INCLUDE_SOURCES: includeSources });
      } else if (action === "F8_STEPS") payload = JSON.stringify({ STOP_ON_Z_EXIT: stopOnZExit, INCLUDE_SOURCES: includeSources });
      await writeRequest(input, payload);
    }
    const initial = state, title = await text(session, "ActiveWindow.Text");
    try {
      const running = new Set((await gui.sessions()).filter(window => window.busy && window.id !== session).map(window => window.id)), released = [];
      await press(bar, "PressButton", action);
      // SAP GUI for Java returns from the press at once and holds every later call while ABAP runs: wait here.
      for (let waited = 0; await busy(session); waited++) {
        await sleep(200);
        if (options.releaseLists === false || waited < 10 || waited % 5) continue;
        const list = await releaseList(session, running);
        if (list) released.push(list);
      }
      for (let i = 0; i < 50; i++) {
        // SAP may recreate the controls during the round trip.
        state = await readPanel(output, bar);
        if (state.REVISION === revision + 1) {
          if (["F8", "F8_STEPS", "FLOW"].includes(action)) {
            const persistent = GUID.test(String(state.RECORDING_ID || ""));
            const recordingId = persistent ? String(state.RECORDING_ID).toLowerCase() : crypto.randomUUID();
            const info = await gui.get(session, "Info.SystemName", "Info.Client");
            if (action === "FLOW") state.FLOW_BASE = initial.STACK;
            return { session: id, state, ...(released.length ? { program_output: released } : {}), recording: saveBlock(id, state, recordingId), recording_id: persistent ? recordingId : null,
              program: Object.hasOwn(state, "RECORDING_PROGRAM") ? state.RECORDING_PROGRAM : null,
              system: plain(info["Info.SystemName"]), client: plain(info["Info.Client"]), initial_stack: initial.STACK,
              initial_state: { STACK: initial.STACK, SOURCE: initial.SOURCE, SOURCE_START: initial.SOURCE_START } };
          }
          return { session: id, state, ...(released.length ? { program_output: released } : {}) };
        }
        if (state.REVISION !== revision) throw new Error("Unexpected revision. Read smd_state.");
        await sleep(100);
      }
    } catch (error) {
      if (!(await debuggerClosed(session, title))) throw error;
      return { session: id, status: "debugger_closed", final_snapshot_available: false, last_observed_state: state };
    }
    throw new Error("No new revision. Check smd_state before retrying.");
  }

  async function snapshot(args, action, start, options = {}) {
    const id = windowId(index(args, "connection", 0), index(args, "session", 1));
    if (!(await exists(id))) throw new Error("No SAP GUI window " + id);
    if (await busy(id)) throw new Error("Session busy: " + id);
    if (start) return attach(id, id, args);
    const panel = await visit(id);
    if (panel.bar) return execute(panel, id, id, args, action, options);
    if (action !== null) throw new Error("Requires " + scriptName());
    if (!panel.toolbar || !panel.frames.length) throw new Error("No Smart Debugger stack in " + id);
    return { session: id, stack: panel.frames };
  }

  return { startScript, releaseList, gui, text, find, must, busy, exists, roundTrip, background, press, window, activeWindow, scriptTab, isDebugger, sessions, fields, inputFields,
    fill, message, outputText, screen, screenTool, discover, snapshot, visit, execute, assemble, readPanel, panelOf: visit };
}

module.exports = { screens, windowId, index, plain, truthy, yes, local, sleep, scriptName, ROUND_TRIP_SECONDS };
