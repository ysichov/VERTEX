/**
 * Controls (ALV grid, tree, text editor...): what the server's calls to the
 * control framework of SAP GUI say about them.
 *
 * The server sends its calls in one RFC, OLE_FLUSH_CALL, as an automation
 * queue in four tables:
 *
 *   VERBS      object (4, index of a variable), name, kind: C call a method, S set a property, G get one
 *   PARAMS     verb (4), type, parameter name ("#1", "_RESULT"...), index of its variable
 *   VARS       name (32), nine digits, "O" for an object, then the value
 *   RFC_QUEUE  the data provider's tables: each row a part of an inner RFC
 *              call, DP_PUT_CLIENT_TABLE or DP_PUT_CLIENT_TABLE45A, with a
 *              URL (DESURL), the layout of a table (FORMAT: field name,
 *              offset, length, type) and its rows (DATAASC). A row starts
 *              with a 24-character id, "SAPGUI" padded to 32, an 8-digit
 *              message number and a 4-byte part number; the parts of a
 *              message are joined in order. A document instead of a table
 *              (an HTML page: TYPE "text", SUBTYPE "html") comes whole in
 *              the parameter DATASTR, an image (SUBTYPE "gif") as bytes in
 *              DATABIN.
 *
 * A control is made with CreateControl(shell id, class, style, parent shell)
 * and tied to a place on the screen with LinkContainer(shell id, container
 * name). The object a later verb acts on is the variable that held the
 * result of the verb that made it; in a later call it is a handle ("O15"),
 * which SAP GUI gave in its answer to the call that made the control.
 *
 * A control can also belong to a dynpro instead of a container:
 * LinkControl(shell id, program, screen number). The control-based value
 * help (F4) does that: the server opens a popup with an empty dynpro
 * (title "MCX_DUMMY_POPUP") and makes one control of class SAP.TABControl.1
 * that draws the whole dialog itself. Its caption comes with
 * createTab(caption, page), its columns with setResultTableCols (a table of
 * FIELDNAME and SCRTEXT) and all its hits at once with createResultDialog (a
 * table with one field per column). It is read as a grid.
 *
 * A toolbar control (SAP.Toolbar.1) gets its buttons one by one with
 * AddButton(function code, icon, enabled 1/0, type, text, quick info,
 * checked): type 0 a button, 1 and 2 a button with a menu, 3 a separator;
 * DeleteButton(function code) takes one away (MMBE: 10 added, 2 deleted).
 * An HTML control (SAP.HTMLControl.1) shows a document with
 * ShowData(document name): the name is the end of the URL of a document of
 * the same call, which may be a frameset of other documents. A tree's open
 * folders come as a table of node keys given to its ExpandedKeys:
 * AssignProperty2(table, "data", tree handle, "ExpandedKeys").
 */
import { Budget, OVER, OVER_BYTES } from "./budget.js";
import { parseRfc } from "./rfc.js";
import { clean, decode, keep } from "./text.js";
const QUEUE_HEAD = 68;
/** Verbs of the value help control that carry what it shows. */
const HIT_LIST = new Set(["createTab", "setResultTableCols", "createResultDialog"]);
function kindOf(type) {
    const t = type.toLowerCase();
    if (t.includes("gridview") || t.includes("tabcontrol"))
        return "grid";
    if (t.includes("tree"))
        return "tree";
    if (t.includes("textedit"))
        return "text";
    if (t.includes("toolbar"))
        return "toolbar";
    if (t.includes("html"))
        return "html";
    if (t.includes("picture") || t.includes("imagectrl"))
        return "picture";
    if (t.includes("splitter"))
        return "splitter";
    if (t.includes("container") || t.includes("docking"))
        return "container";
    return "other";
}
/** The inner calls of the RFC_QUEUE table, parts joined by message number. */
function queueCalls(queue, budget) {
    if (!queue)
        return [];
    const messages = new Map();
    for (const row of queue.rows) {
        if (row.length <= QUEUE_HEAD)
            continue;
        const number = row.toString("latin1", 56, 64);
        let parts = messages.get(number);
        if (!parts) {
            parts = [];
            messages.set(number, parts);
        }
        parts.push(row.subarray(QUEUE_HEAD));
    }
    return [...messages.values()].map((parts) => parseRfc(Buffer.concat(parts), budget));
}
/**
 * A data provider table decoded with its FORMAT: offset, length (uint32 little-endian at 64 and 68) and type (at 76) per field.
 * Its cells (rows times fields) are taken from `budget`; when they would go over, the result is the note to make instead.
 */
function dataTable(call, utf8, budget) {
    const url = clean(decode(call.params.get("DESURL") ?? Buffer.alloc(0), false)).trim();
    const format = call.tables.get("FORMAT");
    const data = call.tables.get("DATAASC");
    if (url && !format)
        return dataDocument(call, url, utf8, budget);
    if (!url || !format || !data)
        return undefined;
    const fields = format.rows
        .filter((r) => r.length >= 77)
        .map((r) => {
        const length = r.readUInt32LE(68);
        const type = String.fromCharCode(r[76] ?? 0x43);
        return { name: r.toString("latin1", 30, 60).trim(), offset: r.readUInt32LE(64), length, number: (type === "I" && length === 4) || (type === "s" && length === 2), type };
    });
    // Fields may overlap: a few rows of FORMAT and of DATAASC could ask for billions of cells.
    if (!budget.take(fields.length * data.rows.length))
        return `data provider table of ${data.rows.length} rows and ${fields.length} fields not read: ${OVER}`;
    // And each cell is a text of its own: many fields over one long row would make that row again for each.
    let bytes = 0;
    for (const r of data.rows)
        for (const f of fields)
            if (!f.number && f.offset + f.length <= r.length)
                bytes += f.length;
    if (!budget.unpack(bytes))
        return `data provider table of ${data.rows.length} rows and ${fields.length} fields not read: its cells are ${OVER_BYTES}`;
    const rows = data.rows.map((r) => {
        const row = {};
        for (const f of fields) {
            if (f.offset + f.length > r.length)
                continue;
            if (f.type === "I" && f.length === 4)
                row[f.name] = r.readInt32LE(f.offset);
            else if (f.type === "s" && f.length === 2)
                row[f.name] = r.readInt16LE(f.offset);
            else
                row[f.name] = clean(decode(r.subarray(f.offset, f.offset + f.length), utf8));
        }
        return row;
    });
    return { url, fields: fields.map((f) => f.name), rows };
}
/** The most characters of a document read (an HTML page): SAP's help pages are about 15,000. */
const MAX_DOCUMENT = 65_536;
/**
 * A document without a layout: its text whole in DATASTR, or (not seen yet) in the lines of DATAASC, joined; an
 * image's bytes in DATABIN are known and not read. Its characters are taken from `budget`.
 */
function dataDocument(call, url, utf8, budget) {
    const str = call.params.get("DATASTR");
    const lines = call.tables.get("DATAASC")?.rows ?? [];
    if (str === undefined && !lines.length)
        return call.tables.has("DATABIN") ? { url } : undefined;
    const bytes = str ?? Buffer.concat(lines);
    const n = Math.min(bytes.length, MAX_DOCUMENT);
    if (!budget.unpack(n))
        return `document of ${bytes.length} bytes not read: ${OVER_BYTES}`;
    return { url, text: keep(clean(decode(bytes.subarray(0, n), utf8)), MAX_DOCUMENT) };
}
const str = (v) => (v === undefined ? "" : String(v));
const num = (v) => (typeof v === "number" ? v : Number(v) || 0);
/** The verbs of a call with their parameters resolved. */
function verbsOf(call, utf8) {
    const vars = (call.tables.get("VARS")?.rows ?? []).map((r) => ({ isObject: r[41] === 0x4f, value: clean(decode(r.subarray(42), utf8)) }));
    const verbs = (call.tables.get("VERBS")?.rows ?? []).map((r) => {
        const s = decode(r, false);
        return { object: Number(s.slice(0, 10)) || 0, name: s.slice(10, 52).trim(), kind: s.slice(52, 53), params: [], result: 0 };
    });
    for (const r of call.tables.get("PARAMS")?.rows ?? []) {
        const s = decode(r, false);
        const verb = verbs[(Number(s.slice(0, 4)) || 0) - 1];
        if (!verb)
            continue;
        const name = s.slice(8, 40).trim();
        const at = Number(s.slice(40)) || 0;
        const v = vars[at - 1];
        if (name.startsWith("_RESULT"))
            verb.result = at;
        else
            verb.params.push({ name, at, value: v?.value ?? "", isObject: v?.isObject ?? false });
    }
    // The object of a verb: a result of this call, or a handle from an earlier one.
    for (const verb of verbs) {
        const v = vars[verb.object - 1];
        if (v?.isObject && /^\d+$/.test(v.value))
            verb.params.unshift({ name: "_OBJECT", at: verb.object, value: v.value, isObject: true });
    }
    return verbs;
}
export class Controls {
    note;
    controls = new Map();
    /** Handles SAP GUI gave to control objects, to their shell ids. */
    handles = new Map();
    /** Verbs of the last call that made controls, until SAP GUI answers with their handles: verb number to shell id. */
    pending = new Map();
    /**
     * The value help controls and the grids, in the order they were made, as pairs of shell id and the number it was
     * made as (madeAs): the last one still held is the one there is (latest). Numbers only, so a control dropped is
     * not kept by them (nor weighed with the mode); those dropped are passed over then.
     */
    lastMade = { tabs: [], grids: [] };
    /** How many controls were made, and the number each held one was made as. */
    made = 0;
    madeAs = new WeakMap();
    constructor(note) {
        this.note = note;
    }
    /**
     * A call of the server to SAP GUI. Returns true when it changed a control. What it makes, and the rows it
     * gives to grids, trees and texts, are taken from `budget`.
     */
    serverCall(call, utf8, revision, internalMode, budget = new Budget()) {
        if (call.function !== "OLE_FLUSH_CALL")
            return false;
        const tables = new Map();
        const documents = [];
        for (const inner of queueCalls(call.tables.get("RFC_QUEUE"), budget)) {
            for (const t of inner.tables.values())
                if (t.problem)
                    this.note(`table ${t.name} of ${inner.function || "a data provider call"}: ${t.problem}`);
            if (inner.problem)
                this.note(`${inner.function || "data provider call"}: ${inner.problem}`);
            const t = dataTable(inner, utf8, budget);
            if (typeof t === "string")
                this.note(t);
            else if (t && "rows" in t)
                tables.set(t.url, t);
            else if (t)
                documents.push(t);
            else if (inner.function)
                this.note(`data provider call ${inner.function}`);
        }
        const verbs = verbsOf(call, utf8);
        /** Result variable of a verb of this call, to the shell id of the control it made. */
        const made = new Map();
        /** Data provider objects (grid): by the variable that holds them. */
        const providers = new Map();
        const assigned = [];
        this.pending = new Map();
        let lastUrl = "";
        let current;
        let changed = false;
        const resolve = (verb) => {
            const shell = made.get(verb.object) ?? (verb.params[0]?.name === "_OBJECT" ? this.handles.get(verb.params[0].value) : undefined);
            return shell === undefined ? undefined : this.controls.get(shell);
        };
        verbs.forEach((verb, index) => {
            const p = verb.params.filter((x) => x.name !== "_OBJECT");
            const arg = (n) => p[n]?.value ?? "";
            if (verb.name === "CreateControl" || verb.name === "CreateControl2") {
                const id = Number(arg(0));
                if (!id)
                    return;
                const type = keep(arg(1));
                const parent = made.get(p[3]?.at ?? -1) ?? (Number(arg(3)) || undefined);
                // A shell id is SAP GUI's while its control lives: one made again means the old control, and what hung in it, is gone.
                if (this.controls.has(id))
                    this.dropTree(id, budget);
                const c = { id, type, kind: kindOf(type), touched: revision, ...(parent !== undefined ? { parent } : {}), ...(internalMode !== undefined ? { internalMode } : {}) };
                if (c.kind === "grid")
                    c.grid = { columns: [], cells: new Map(), totalRows: 0 };
                if (c.kind === "tree")
                    c.tree = { nodes: new Map(), order: [], expanded: new Set(), allExpanded: false, headers: [] };
                this.controls.set(id, c);
                this.madeAs.set(c, ++this.made);
                if (/tabcontrol/i.test(type))
                    this.remember(this.lastMade.tabs, c);
                if (c.grid)
                    this.remember(this.lastMade.grids, c);
                if (verb.result)
                    made.set(verb.result, id);
                this.pending.set(index + 1, id);
                current = c;
                changed = true;
                return;
            }
            if (verb.name === "LinkContainer") {
                const c = this.controls.get(Number(arg(0)));
                if (c)
                    c.container = keep(arg(1));
                return;
            }
            if (verb.name === "LinkControl") {
                const c = this.controls.get(Number(arg(0)));
                if (c)
                    c.dynpro = { program: keep(arg(1).trim()), number: Number(arg(2)) || 0 };
                return;
            }
            if (HIT_LIST.has(verb.name)) {
                // The value help control: by its handle, else the one there is.
                const c = resolve(verb) ?? this.latest(this.lastMade.tabs);
                if (c?.grid)
                    changed = this.hitList(c, verb.name, arg, tables.get(lastUrl), revision, budget) || changed;
                return;
            }
            if (verb.name === "DestroyControl" || verb.name === "DeleteControl") {
                // What hangs in it goes with it.
                const id = Number(arg(0));
                if (this.controls.has(id)) {
                    this.dropTree(id, budget);
                    changed = true;
                }
                return;
            }
            if (verb.name === "SetDataFromUrl") {
                lastUrl = p.map((x) => x.value).find((x) => x.startsWith("SAPR3://")) ?? lastUrl;
                return;
            }
            if (verb.name === "Handle" && verb.kind === "S") {
                providers.set(verb.object, { handle: Number(arg(0)), urls: new Set(), lineCount: 0 });
                return;
            }
            if (verb.name === "LineCount" && verb.kind === "S") {
                const dp = providers.get(verb.object);
                if (dp)
                    dp.lineCount = Number(arg(0)) || 0;
                return;
            }
            if (verb.name === "InsertPacket") {
                const dp = providers.get(verb.object);
                if (dp) {
                    // A packet inserted again goes last: its cells are written once, where it was inserted last.
                    dp.urls.delete(lastUrl);
                    dp.urls.add(lastUrl);
                }
                else
                    this.loosePacket(this.latest(this.lastMade.grids), tables.get(lastUrl), revision, budget);
                return;
            }
            if (verb.name === "AssignDataObjToShell") {
                assigned.push({ handle: Number(arg(0)), shell: Number(arg(1)) });
                return;
            }
            if (verb.name === "AssignProperty2") {
                const property = arg(3);
                const lastAssigned = assigned[assigned.length - 1];
                if (arg(1) === "r3TableAutoObj") {
                    // A table given to a control as a whole: the grid's field catalog.
                    const target = this.controls.get(made.get(p[2]?.at ?? -1) ?? -1) ?? current;
                    if (target?.grid && property === "InfoTable")
                        changed = this.gridColumns(target, tables.get(lastUrl), revision, budget) || changed;
                }
                else if (property === "ExpandedKeys") {
                    // A tree's open folders, as a table of node keys: the tree by its handle (or the variable that made it).
                    const tree = this.controls.get(made.get(p[2]?.at ?? -1) ?? this.handles.get(arg(2).trim()) ?? -1);
                    if (tree?.tree)
                        changed = this.expandedKeys(tree, tables.get(lastUrl), revision, budget) || changed;
                }
                else if (lastAssigned && lastAssigned.property === undefined)
                    lastAssigned.property = property;
                return;
            }
            const own = resolve(verb);
            // What a verb on a control returns (a container of a splitter, the headers of a tree) stands for that control.
            if (own && verb.result && !made.has(verb.result))
                made.set(verb.result, own.id);
            if (own)
                current = own;
            const target = own ?? (verb.kind !== "C" || /Table|Expand|Node/.test(verb.name) ? current : undefined);
            if (!target)
                return;
            if (target.tree)
                changed = this.treeVerb(target, verb, arg, tables.get(lastUrl), revision, budget) || changed;
            else if (target.grid) {
                if (verb.name === "DeleteAllCells") {
                    target.grid.cells.clear();
                    target.touched = revision;
                    changed = true;
                }
            }
            else if (target.kind === "text")
                changed = this.textVerb(target, verb, arg, tables.get(lastUrl), revision, budget) || changed;
            else if (own && target.kind === "toolbar")
                changed = this.toolbarVerb(target, verb, arg, revision, budget) || changed;
            else if (own && target.kind === "html" && /^Show(Data|Url)$/i.test(verb.name))
                changed = this.showDocument(target, arg(0), documents, revision) || changed;
        });
        // The provider of a handle: the first one given it.
        const byHandle = new Map();
        for (const dp of providers.values())
            if (!byHandle.has(dp.handle))
                byHandle.set(dp.handle, dp);
        // The same assignment again goes last: its tables are written once, where it was made last.
        const once = new Map();
        for (const a of assigned) {
            const key = `${a.handle} ${a.shell} ${a.property}`;
            once.delete(key);
            once.set(key, a);
        }
        for (const a of once.values()) {
            const c = this.controls.get(a.shell);
            const dp = byHandle.get(a.handle);
            if (!c?.grid || !dp)
                continue;
            if (a.property === "DataTableOnDemand") {
                for (const url of dp.urls)
                    changed = this.gridCells(c, tables.get(url), revision, budget) || changed;
            }
            else if (a.property === "RowIDNumericOnDemand") {
                c.grid.totalRows = dp.lineCount;
                c.touched = revision;
            }
        }
        return changed;
    }
    /** The control held under shell `id` if it is the one made as `n`. */
    heldAs(id, n) {
        const c = this.controls.get(id);
        return c && this.madeAs.get(c) === n ? c : undefined;
    }
    /** The last control of `made` still held: those dropped since are let go on the way. */
    latest(made) {
        while (made.length >= 2) {
            const c = this.heldAs(made[made.length - 2], made[made.length - 1]);
            if (c)
                return c;
            made.length -= 2;
        }
        return undefined;
    }
    /** Adds a control made to `made`; when most there were dropped, those go (each visited once for every one added). */
    remember(made, c) {
        made.push(c.id, this.madeAs.get(c));
        if (made.length > 2 * (2 * this.controls.size + 64)) {
            let to = 0;
            for (let at = 0; at < made.length; at += 2) {
                if (!this.heldAs(made[at], made[at + 1]))
                    continue;
                made[to++] = made[at];
                made[to++] = made[at + 1];
            }
            made.length = to;
        }
    }
    /**
     * What the next screen given out makes anew of the controls, in parts (budget.ts heft): for each grid row an
     * object and an array of a slot per column, for each tree node an object and one for its items.
     */
    ahead() {
        let n = 0;
        for (const c of this.controls.values()) {
            if (c.grid)
                n += c.grid.cells.size * (1.5 + c.grid.columns.length / 8);
            if (c.tree)
                n += 3 * c.tree.nodes.size;
        }
        return n;
    }
    /**
     * Drops the oldest half of the rows of the grids that hold the most (the heaviest, and those at least half
     * as heavy): SAP sends the rows of a long grid as it is scrolled, and they would stay. Returns what to note
     * and about the parts dropped (as heft and ahead count them), or undefined when no grid holds two rows.
     */
    shed() {
        const grids = [];
        let most = 0;
        for (const c of this.controls.values()) {
            const g = c.grid;
            if (!g || g.cells.size < 2)
                continue;
            const w = g.cells.size * (1 + g.columns.length);
            grids.push({ c, cells: g.cells, w });
            most = Math.max(most, w);
        }
        const heavy = grids.filter((x) => 2 * x.w >= most);
        if (!heavy.length)
            return undefined;
        let parts = 0;
        for (const { c, cells } of heavy) {
            const columns = c.grid?.columns.length ?? 0;
            let drop = Math.floor(cells.size / 2);
            for (const [id, row] of cells) {
                if (drop-- <= 0)
                    break;
                parts += 3 + row.size / 2 + columns / 8;
                for (const text of row.values())
                    if (text)
                        parts += 0.25 + text.length / 64;
                cells.delete(id);
            }
        }
        const which = heavy.length === 1 ? `grid ${heavy[0]?.c.id}: its` : `${heavy.length} grids: their`;
        return { what: `${which} oldest rows dropped, more than one connection may hold: scroll back to them or refresh to have SAP send them again`, parts };
    }
    /** SAP GUI's answer to the last call: the handles of the objects the call made. */
    clientAnswer(call) {
        if (!this.pending.size)
            return;
        const vars = call.tables.get("VARS")?.rows ?? [];
        // Each variable read once, however many results name it.
        const read = new Map();
        for (const r of call.tables.get("PARAMS")?.rows ?? []) {
            const s = decode(r, false);
            if (!s.slice(8, 40).trim().startsWith("_RESULT"))
                continue;
            const shell = this.pending.get(Number(s.slice(0, 4)) || 0);
            const at = (Number(s.slice(40)) || 0) - 1;
            const v = vars[at];
            if (shell === undefined || !v || v[41] !== 0x4f)
                continue;
            let handle = read.get(at);
            if (handle === undefined) {
                handle = keep(clean(decode(v.subarray(42), false)).trim());
                read.set(at, handle);
            }
            if (handle)
                this.handles.set(handle, shell);
        }
        this.pending = new Map();
    }
    /** The value help control: caption, columns (FIELDNAME, SCRTEXT) and hits (one field per column, all rows at once). */
    hitList(c, verb, arg, t, revision, budget) {
        if (!c.grid)
            return false;
        if (verb === "createTab")
            c.title = keep(arg(0).trim());
        else if (verb === "setResultTableCols" && t) {
            if (!this.rows(budget, t, `the columns of value help ${c.id}`))
                return false;
            c.grid.columns = t.rows.map((r, i) => {
                const title = keep(str(r.SCRTEXT).trim());
                return { name: keep(str(r.FIELDNAME).trim()), title, titles: title ? [title] : [], tooltip: "", width: 0, position: i };
            });
        }
        else if (verb === "createResultDialog" && t) {
            c.grid.cells.clear();
            // Columns the control was not told about (a hit list without setResultTableCols) are the fields of the table.
            if (!c.grid.columns.length)
                c.grid.columns = t.fields.map((name, i) => ({ name, title: name, titles: [name], tooltip: "", width: 0, position: i }));
            const columns = c.grid.columns;
            // The columns may have come with an earlier call: rows times columns is counted here.
            if (!budget.take(t.rows.length * columns.length)) {
                this.note(`hit list of ${t.rows.length} rows and ${columns.length} columns not read: ${OVER}`);
                return false;
            }
            t.rows.forEach((r, i) => {
                c.grid?.cells.set(i + 1, new Map(columns.map((col) => [col.position + 1, keep(str(r[col.name]).trim())])));
            });
            c.grid.totalRows = t.rows.length;
        }
        else
            return false;
        c.touched = revision;
        return true;
    }
    /**
     * Takes the rows of a table given to a control from `budget`, but for the first time (its cells were taken when it was read):
     * false, with a note, when they are not left. One table given to many controls would otherwise write its rows to each for nothing.
     */
    rows(budget, t, what) {
        if (!t.given) {
            t.given = true;
            return true;
        }
        if (budget.take(t.rows.length))
            return true;
        this.note(`${what}: ${t.rows.length} rows not read: ${OVER}`);
        return false;
    }
    /** Forgets a control and every control that hangs in it. Looking for those visits every control: taken from `budget`. */
    dropTree(id, budget) {
        this.controls.delete(id);
        if (!budget.take(this.controls.size))
            return this.note(`controls in control ${id} not dropped: ${OVER}`);
        const children = new Map();
        for (const c of this.controls.values()) {
            if (c.parent === undefined)
                continue;
            const list = children.get(c.parent);
            if (list)
                list.push(c.id);
            else
                children.set(c.parent, [c.id]);
        }
        const gone = [id];
        for (let at = gone.pop(); at !== undefined; at = gone.pop())
            for (const child of children.get(at) ?? [])
                if (this.controls.delete(child))
                    gone.push(child);
    }
    /** The server ended an internal mode: SAP GUI frees the controls made in it. Returns true when one was dropped. Visits every control: taken from `budget`. */
    endMode(internalMode, budget = new Budget()) {
        if (!budget.take(this.controls.size)) {
            this.note(`controls of internal mode ${internalMode} not dropped: ${OVER}`);
            return false;
        }
        let changed = false;
        for (const [id, c] of this.controls) {
            if (c.internalMode !== internalMode)
                continue;
            this.controls.delete(id);
            changed = true;
        }
        return changed;
    }
    /** Forgets the controls of a dynpro that was on the screen and is not any more (a closed value help). `on` says whether a dynpro is on show. */
    dropClosed(on) {
        for (const [id, c] of this.controls) {
            if (!c.dynpro)
                continue;
            const open = on(c.dynpro.program, c.dynpro.number);
            if (open)
                c.shown = true;
            else if (c.shown)
                this.controls.delete(id);
        }
    }
    /** A packet for a data provider made in an earlier call: more rows of the one grid there is (the grid made last). */
    loosePacket(grid, t, revision, budget) {
        if (!t)
            return;
        if (grid && t.fields.length >= 13 && t.rows.length && typeof t.rows[0]?.["4"] === "string")
            this.gridCells(grid, t, revision, budget);
    }
    /** The grid's field catalog. Its fields have numbers for names: 1 column name, 3 position, 4 long text, 5 width, 15 to 17 header texts. */
    gridColumns(c, t, revision, budget) {
        if (!c.grid || !t || !this.rows(budget, t, `the columns of grid ${c.id}`))
            return false;
        c.grid.columns = t.rows.map((r, i) => {
            const long = keep(str(r["4"]).trim());
            const titles = [long, keep(str(r["17"]).trim()), keep(str(r["15"]).trim()), keep(str(r["16"]).trim())].filter(Boolean);
            return { name: keep(str(r["1"]).trim()), title: long || titles[0] || "", titles: [...new Set(titles)], tooltip: keep(str(r["9"]).trim()) || long, width: num(r["5"]), position: num(r["3"]) ? num(r["3"]) - 1 : i };
        });
        c.touched = revision;
        return true;
    }
    /** Cells of a grid: field 1 the column position (-1 the row header), 2 the row, 4 the text. */
    gridCells(c, t, revision, budget) {
        if (!c.grid || !t || !this.rows(budget, t, `the cells of grid ${c.id}`))
            return false;
        for (const r of t.rows) {
            const col = num(r["1"]);
            const row = num(r["2"]);
            if (col < 1 || row < 1)
                continue;
            let cells = c.grid.cells.get(row);
            if (!cells) {
                cells = new Map();
                c.grid.cells.set(row, cells);
            }
            cells.set(col, keep(str(r["4"]).trim()));
        }
        c.touched = revision;
        return t.rows.length > 0;
    }
    treeVerb(c, verb, arg, t, revision, budget) {
        const tree = c.tree;
        if (!tree)
            return false;
        const name = verb.name;
        if (/R3Table|ItemTable|NodeTable|NodesTable/.test(name) && verb.kind === "C") {
            if (!t || !this.rows(budget, t, `the nodes of tree ${c.id}`))
                return false;
            const isItems = t.fields.includes("ITEM_NAME");
            for (const r of t.rows) {
                const key = str(r.NODE_KEY);
                if (!key)
                    continue;
                if (isItems) {
                    const node = tree.nodes.get(key);
                    if (!node)
                        continue;
                    const text = keep(str(r.TEXT).trim());
                    node.items.set(keep(str(r.ITEM_NAME)), text);
                    if (!node.text)
                        node.text = text;
                }
                else {
                    const old = tree.nodes.get(key);
                    const own = old?.key ?? keep(key);
                    if (!old)
                        tree.order.push(own);
                    tree.nodes.set(own, { key: own, relative: keep(str(r.RELATKEY)), relation: num(r.RELATSHIP), folder: str(r.ISFOLDER) === "X", hidden: str(r.HIDDEN) === "X", disabled: str(r.DISABLED) === "X", text: keep(str(r.TEXT).trim()), items: old?.items ?? new Map() });
                }
            }
            c.touched = revision;
            return true;
        }
        if (/DeleteAll|RemoveAll/.test(name)) {
            tree.nodes.clear();
            tree.order = [];
            tree.expanded.clear();
            tree.allExpanded = false;
        }
        else if (/Delete.*Node|Remove.*Node/.test(name)) {
            // Visits every node: taken from the budget.
            if (!budget.take(tree.order.length)) {
                this.note(`tree ${c.id}: a node not deleted: ${OVER}`);
                return false;
            }
            tree.nodes.delete(arg(0));
            tree.order = tree.order.filter((k) => k !== arg(0));
        }
        else if (/ExpandAll/.test(name))
            tree.allExpanded = true;
        else if (/Collapse.*All/.test(name)) {
            tree.allExpanded = false;
            tree.expanded.clear();
        }
        else if (/Expand/.test(name) && verb.kind === "C")
            tree.expanded.add(keep(arg(0)));
        else if (/Collapse/.test(name) && verb.kind === "C")
            tree.expanded.delete(arg(0));
        else if (name === "ABAPSelNodeKey" && verb.kind === "S")
            tree.selected = keep(arg(0));
        else if (name === "Heading" && verb.kind === "S")
            tree.headers.push(keep(arg(0).trim()));
        else
            return false;
        c.touched = revision;
        return true;
    }
    /** A tree's open folders as a whole (ExpandedKeys): the keys of a table with one field. */
    expandedKeys(c, t, revision, budget) {
        const tree = c.tree;
        if (!tree || !t || t.fields.length !== 1 || !this.rows(budget, t, `the open folders of tree ${c.id}`))
            return false;
        const field = t.fields[0];
        tree.expanded.clear();
        // A key as the node table has it (NODE_KEY "          1"), or as sent here, without the padding SAP adds.
        const keys = new Map();
        for (const k of tree.nodes.keys())
            keys.set(k.trim(), k);
        for (const r of t.rows) {
            const k = str(r[field]);
            tree.expanded.add(keys.get(k.trim()) ?? keep(k));
        }
        c.touched = revision;
        return true;
    }
    /** A toolbar control's buttons: added, deleted, all deleted. */
    toolbarVerb(c, verb, arg, revision, budget) {
        if (verb.kind !== "C")
            return false;
        const buttons = (c.buttons ??= []);
        if (verb.name === "AddButton") {
            if (!budget.take(1)) {
                this.note(`toolbar ${c.id}: a button not read: ${OVER}`);
                return false;
            }
            const fcode = keep(arg(0).trim());
            const type = Number(arg(3)) || 0;
            // A separator is drawn as a line: nothing to press.
            if (type === 3)
                return false;
            const at = buttons.findIndex((b) => b.fcode === fcode && fcode !== "");
            const b = { fcode, text: keep(arg(4).trim()), tooltip: keep(arg(5).trim()), icon: keep(arg(1).trim()), enabled: arg(2).trim() !== "0", ...(type === 1 || type === 2 ? { menu: true } : {}), ...(arg(6).trim() === "1" ? { checked: true } : {}) };
            if (at >= 0)
                buttons[at] = b;
            else
                buttons.push(b);
        }
        else if (verb.name === "DeleteButton") {
            const at = buttons.findIndex((b) => b.fcode === arg(0).trim());
            if (at < 0)
                return false;
            buttons.splice(at, 1);
        }
        else if (verb.name === "DeleteAllButtons")
            buttons.length = 0;
        else
            return false;
        c.touched = revision;
        return true;
    }
    /** An HTML control shows a document of the call by its name, the end of its URL; a frameset shows its frames. */
    showDocument(c, name, documents, revision) {
        const find = (n) => {
            const want = n.trim().toLowerCase();
            return want ? documents.find((d) => d.url.toLowerCase() === want || d.url.toLowerCase().endsWith(`/${want}`)) : undefined;
        };
        const parts = [];
        const seen = new Set();
        const show = (d, depth) => {
            if (!d || d.text === undefined || seen.has(d) || depth > 3)
                return;
            seen.add(d);
            const frames = [...d.text.matchAll(/<i?frame\b[^>]*?\ssrc\s*=\s*["']?([^"'\s>]+)/gi)].map((m) => m[1] ?? "");
            const text = htmlText(d.text);
            if (text)
                parts.push(text);
            for (const f of frames)
                show(find(f.replace(/^.*\//, "")), depth + 1);
        };
        const doc = find(name.replace(/^.*\//, ""));
        if (!doc)
            return false;
        show(doc, 0);
        c.text = keep(parts.join("\n"), MAX_DOCUMENT);
        c.touched = revision;
        return true;
    }
    textVerb(c, verb, arg, t, revision, budget) {
        // A text is copied to be kept (text.ts keep): its length is taken from the budget.
        const text = (s) => {
            if (budget.unpack(s.length)) {
                c.text = keep(s, Number.POSITIVE_INFINITY);
                return true;
            }
            this.note(`text editor ${c.id}: a text of ${s.length} characters not read: ${OVER_BYTES}`);
            return false;
        };
        if (verb.kind === "S" && verb.name === "TextStream") {
            if (!text(arg(0)))
                return false;
        }
        else if (verb.kind === "S" && verb.name === "ReadOnly")
            c.readOnly = arg(0) === "1";
        else if (verb.kind === "C" && /Table/.test(verb.name) && t) {
            // A longer text comes as a table of lines: the first character field of each row.
            if (!this.rows(budget, t, `the lines of text editor ${c.id}`) || !text(t.rows.map((r) => str(Object.values(r).find((x) => typeof x === "string"))).join("\n")))
                return false;
            this.note(`text editor filled by ${verb.name}: read as lines of a table, unverified`);
        }
        else
            return false;
        c.touched = revision;
        return true;
    }
    /** The controls as the screen model has them. */
    snapshot() {
        return [...this.controls.values()].map((c) => {
            const out = { id: c.id, kind: c.kind, type: c.type, ...(c.parent !== undefined ? { parent: c.parent } : {}) };
            const container = this.containerOf(c);
            if (container)
                out.container = container;
            if (c.dynpro)
                out.dynpro = { ...c.dynpro };
            if (c.title)
                out.title = c.title;
            if (c.grid) {
                const columns = [...c.grid.columns].sort((a, b) => a.position - b.position);
                const ids = [...c.grid.cells.keys()].sort((a, b) => a - b);
                out.grid = { columns, rows: ids.map((id) => ({ index: id - 1, cells: columns.map((col) => c.grid?.cells.get(id)?.get(col.position + 1) ?? "") })), totalRows: Math.max(c.grid.totalRows, ids.length) };
            }
            if (c.tree)
                out.tree = { headers: c.tree.headers.filter(Boolean), nodes: treeNodes(c.tree), ...(c.tree.selected ? { selected: c.tree.selected } : {}) };
            if (c.buttons)
                out.buttons = c.buttons.map((b) => ({ ...b }));
            if (c.text !== undefined)
                out.text = c.text;
            if (c.readOnly !== undefined)
                out.readOnly = c.readOnly;
            return out;
        });
    }
    /** The custom container a control hangs in: its own, or its nearest ancestor's. */
    containerOf(c) {
        let at = c;
        for (let i = 0; at && i < 20; i++) {
            if (at.container)
                return at.container;
            at = at.parent === undefined ? undefined : this.controls.get(at.parent);
        }
        return undefined;
    }
}
/** Relations of a node to the node it names (seen: 3 puts "Favorites" before the SAP menu, 6 appends a child; the others from SAP's tree model). */
const RELATION = { FIRST_SIBLING: 1, LAST_SIBLING: 2, PREV_SIBLING: 3, FIRST_CHILD: 4, NEXT_SIBLING: 5, LAST_CHILD: 6 };
/**
 * The nodes in display order with their depth. The children of a node are a linked list, so that a node is
 * put before or after another at once: a tree of many nodes under one parent takes as long as its nodes.
 */
function treeNodes(tree) {
    const first = new Map();
    const last = new Map();
    const next = new Map();
    const prev = new Map();
    const parentOf = new Map();
    const count = new Map();
    /** Puts `key` among the children of `parent` after `at`, or first when `at` is undefined. */
    const put = (parent, at, key) => {
        const following = at === undefined ? first.get(parent) : next.get(at);
        if (at === undefined)
            first.set(parent, key);
        else {
            next.set(at, key);
            prev.set(key, at);
        }
        if (following === undefined)
            last.set(parent, key);
        else {
            next.set(key, following);
            prev.set(following, key);
        }
        count.set(parent, (count.get(parent) ?? 0) + 1);
    };
    for (const key of tree.order) {
        const n = tree.nodes.get(key);
        if (!n || parentOf.has(key))
            continue;
        const relative = n.relative && tree.nodes.has(n.relative) ? n.relative : "";
        const child = relative === "" || n.relation === RELATION.FIRST_CHILD || n.relation === RELATION.LAST_CHILD || n.relation === 0;
        // A sibling is put next to its relative when that one is already among its parent's children.
        const placed = relative !== "" && parentOf.has(relative);
        const parent = child ? relative : (parentOf.get(relative) ?? "");
        parentOf.set(key, parent);
        if (child && n.relation === RELATION.FIRST_CHILD)
            put(parent, undefined, key);
        else if (child)
            put(parent, last.get(parent), key);
        else if (n.relation === RELATION.FIRST_SIBLING)
            put(parent, undefined, key);
        else if (n.relation === RELATION.NEXT_SIBLING && placed)
            put(parent, relative, key);
        else if (n.relation === RELATION.PREV_SIBLING && placed)
            put(parent, prev.get(relative), key);
        else
            put(parent, last.get(parent), key);
    }
    const out = [];
    // Depth first, without recursion: a chain of many nodes is as deep.
    const stack = [{ at: first.get(""), parent: "" }];
    while (stack.length && out.length <= tree.nodes.size) {
        const top = stack[stack.length - 1];
        const key = top.at;
        if (key === undefined) {
            stack.pop();
            continue;
        }
        top.at = next.get(key);
        const n = tree.nodes.get(key);
        if (!n)
            continue;
        const kids = count.get(key) ?? 0;
        out.push({ key, parent: top.parent, depth: stack.length - 1, text: n.text, items: Object.fromEntries(n.items), folder: n.folder || kids > 0, expanded: kids > 0 && (tree.allExpanded || tree.expanded.has(key)), hidden: n.hidden, disabled: n.disabled });
        stack.push({ at: first.get(key), parent: key });
    }
    return out;
}
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/**
 * The text an HTML page shows: without its head, scripts, styles, comments and tags; a block (paragraph, line
 * break, list item, table row) on a line of its own, blanks within a line as one.
 */
export function htmlText(html) {
    // Until nothing changes: a tag put together by removing another (<scr<script></script>ipt>) goes too.
    let bare = html;
    for (let before = ""; before !== bare;) {
        before = bare;
        bare = bare
            .replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, " ")
            .replace(/<![\s\S]*?>/g, " ")
            .replace(/<(br|p|div|li|tr|h\d|ul|ol|dir|table|frame)\b[^>]*>/gi, "\n")
            .replace(/<\/?(td|th)\b[^>]*>/gi, " ")
            .replace(/<[^>]*>/g, "");
    }
    return bare
        .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (e[0] === "#") {
            const n = e[1] === "x" || e[1] === "X" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
            return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
        }
        return ENTITIES[e.toLowerCase()] ?? m;
    })
        .split("\n")
        .map((l) => l.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("\n");
}
