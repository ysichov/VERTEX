/**
 * DiagDecoder: SAP GUI's traffic with the application server, read into
 * screens.
 *
 * Feed it the raw bytes of one TCP connection, per direction, as they pass.
 * It splits them into NI frames, decompresses and parses the DIAG messages,
 * follows the RFC calls the server makes to SAP GUI's control framework,
 * and keeps the state of every session ("mode") of the connection. After
 * each server message that ends a dialog step it gives the screen of that
 * mode as a DiagScreen.
 *
 * It only reads. It never throws on what it does not know: unknown items
 * and broken pieces are counted in `notes`, and the screen they were met on
 * lists them in `unread`, so that the agent knows part of it was not read.
 *
 * Damaged traffic: when bytes are lost or garbled, the NI framer drops them
 * and starts again at the next frame (see NiFramer). The RFC pieces being
 * joined are then dropped too, since a piece may be missing, and the next
 * screen of every mode says that traffic was lost before it (`damaged`). So
 * does a message that breaks off or does not decompress, and a frame the
 * next one does not follow. Later screens are read as usual, and stay
 * marked while they show what SAP does not send again because SAP GUI already
 * holds it: a control on show at the loss and not touched since, a control
 * area left empty, menus and keys not sent since. Memory stays bounded:
 * frames, RFC pieces being joined and the list of notes all have a limit,
 * and so has what one message may unpack and make (Budget, budget.ts) and
 * what the modes hold together, screens given out included (MAX_HELD).
 *
 * How a dialog step looks on the wire (byte 5 of the message header: 1 = the
 * server is done and waits, 2 = more follows without an answer):
 *
 * - a small screen: one message with the items of the screen;
 * - calls to the control framework: a message with an RFC item that waits
 *   for an answer, answered by SAP GUI, any number of times before the
 *   screen;
 * - a large screen: the items travel inside an RFC call,
 *   GUICORE_BLOB_DIAG_PARSER, cut into parts (each acknowledged by SAP GUI
 *   with an empty part, the last one sent as a call without answer),
 *   followed by an empty message that ends the step.
 */
import { Budget, heft, MAX_OBJECTS } from "./budget.js";
import { ClassicState } from "./classic.js";
import { Controls } from "./controls.js";
import { parseRfc } from "./rfc.js";
import { clean, decode, keep } from "./text.js";
import { hasId, ID, NiFramer, parseItems, parseMessage } from "./wire.js";
/**
 * Sub-ids of the RFC items, from the order of the exchanges in the captures:
 * every server item with sub-id 00 names a function and is followed by SAP
 * GUI's item 01, which names none; a server item 04 is answered by an empty
 * 04 from SAP GUI and followed by more 04 or by a 06, and only the parts
 * joined name the function; a 06 alone (a progress indicator) is never
 * answered. Long answers from SAP GUI come in 04 parts the same way, the
 * last one an 01.
 */
const RFC_PART = {
    /** A call that waits for SAP GUI's answer. */
    call: 0x00,
    /** SAP GUI's answer to a call. */
    answer: 0x01,
    /** A part of a long call, more follows. */
    part: 0x04,
    /** A call without answer, or the last part of a long call. */
    last: 0x06,
};
/** The most RFC bytes joined from pieces, all modes and directions together (the largest call in the captures is far below). */
const MAX_PIECES = 32 << 20;
/**
 * The most the modes of a connection hold together, in parts of about 64 bytes as Mode.weight counts them
 * (budget.ts heft): their state, the screens they gave out, their notes. What one message makes is bounded
 * (Budget), but much of it stays (elements until the window is sent anew, grid rows and tree nodes while the
 * control lives, a screen until the next), and columns sent in one message multiply rows sent in another when
 * a grid is given out. Past it the heaviest mode first drops the oldest rows of its grids (a long list
 * scrolled through), then, if that is not enough, all it holds: its next screens say so and are read anew.
 * The captures hold at most 2,900 parts (about 190 KB); a grid scrolled through to 15,000 rows of 40 columns
 * about 1,000,000 (65 MB).
 */
export const MAX_HELD = 1 << 20;
/** Different notes kept; more are counted under one key. */
const MAX_NOTES = 200;
/** The most characters of a note: it may name what the traffic named (an RFC function, a table). */
const MAX_NOTE = 300;
const OTHER_NOTES = "other notes";
/** Everything kept for one mode. */
class Mode {
    classic;
    controls;
    step = 0;
    /** Fragments of an RFC call still arriving, per direction. */
    fragments = [[], []];
    /** Bytes in `fragments`, per direction. */
    fragmentBytes = [0, 0];
    /** What was not read since this mode's last screen, with how often. */
    unread = new Map();
    /** Traffic was lost or damaged since this mode's last screen. */
    hit = false;
    /** Screen revision at the last loss: a control on show then and not touched since, a control area left empty, menus and keys not sent since, may miss what the lost bytes carried. */
    hitRevision;
    /** Controls on show when traffic was lost (and so possibly changed by what was lost), until the server touches them again. */
    suspects = new Set();
    lastCommand;
    /** The user acted since the last screen: the next server message opens a new step. */
    userActed = true;
    screen;
    /** The table cells SAP GUI sent with its last request. */
    sent = [];
    /** That request was read whole: when it carried no cell of a table, it had none. */
    sentRead = false;
    /**
     * About what the mode holds, its last screen included, in parts of about 64 bytes (budget.ts heft; what the
     * screen shares with the state counts once), and what its next screen makes anew of the controls.
     */
    weight() {
        return heft([this.classic, this.controls, this.sent, this.unread, this.lastCommand, this.screen]) + this.controls.ahead() + (this.fragmentBytes[0] + this.fragmentBytes[1]) / 64;
    }
    /** Traffic for this mode may have been lost: say so on the next screen, and on later ones while what SAP GUI holds may be stale. */
    damage() {
        this.hit = true;
        this.hitRevision = this.classic.revision;
        for (const w of this.screen?.windows ?? [])
            for (const c of w.controls)
                if (this.suspects.size < 1000)
                    this.suspects.add(c.id);
    }
    constructor(note) {
        const mine = (what) => note(what, this);
        this.classic = new ClassicState(mine);
        this.controls = new Controls(mine);
        this.classic.modeEnded = (m, budget) => this.controls.endMode(m, budget);
    }
}
export class DiagDecoder {
    /** Called after each server message that ends a dialog step, with the screen of the mode it was for. */
    onScreen;
    /**
     * Called when what the server sent for a mode (or for any mode: undefined)
     * was lost or could not be read, so that a step's answer may never come as
     * a screen: bytes dropped by the framer, a message that breaks off, does
     * not decompress or throws, a message that ends a step without a window.
     */
    onTrouble;
    /** Called for every message from the server, with its mode: what tells one session's silence from another's. */
    onServerMessage;
    /** What was not understood, with how often: unknown items, element types, pieces that broke off, lost bytes. At most MAX_NOTES different ones. */
    notes = new Map();
    /** Bytes dropped from the stream because they were lost or garbled in transit. */
    lostBytes = 0;
    /** How many times the stream had to be resynchronised. */
    losses = 0;
    framers = [new NiFramer(), new NiFramer()];
    /** The mode of the message being read, for the notes. */
    current;
    modes = new Map();
    latest;
    /** Parts made (Budget.used) since what all the modes hold was last weighed. */
    made = 0;
    /** What each mode weighed when last weighed. */
    weights = new WeakMap();
    /** Bytes of RFC pieces being joined, all modes and directions together. */
    joined = 0;
    note = (said, mode) => {
        const what = said.length > MAX_NOTE ? said.slice(0, MAX_NOTE) : said;
        count(this.notes, this.notes.has(what) || this.notes.size < MAX_NOTES ? what : OTHER_NOTES);
        if (mode && (mode.unread.has(what) || mode.unread.size < MAX_NOTES))
            count(mode.unread, what);
    };
    /** Bytes of one direction dropped by the framer: no piece being joined in that direction can be trusted, and every mode's next screen says so. */
    lost(dir, bytes, why) {
        this.lostBytes += bytes;
        this.losses++;
        this.note(`${dir === 1 ? "from the server" : "from SAP GUI"}: ${why}`);
        if (dir === 1)
            this.trouble(undefined);
        for (const m of this.modes.values()) {
            m.damage();
            if (m.fragments[dir].length)
                this.note("RFC pieces dropped after lost bytes", m);
            this.unjoin(m, dir);
        }
    }
    /** Forgets the RFC pieces a mode was joining in one direction. */
    unjoin(m, dir) {
        this.joined -= m.fragmentBytes[dir];
        m.fragments[dir] = [];
        m.fragmentBytes[dir] = 0;
    }
    /** Raw bytes of the connection: direction 0 from SAP GUI to the server, 1 from the server to SAP GUI. */
    push(dir, chunk) {
        let events;
        try {
            events = this.framers[dir].read(chunk);
        }
        catch (e) {
            this.note(`framing: ${e instanceof Error ? e.message : String(e)}`);
            return;
        }
        for (const e of events) {
            if ("lost" in e) {
                this.lost(dir, e.lost, e.why);
                continue;
            }
            try {
                this.message(dir, e.payload, e.suspect === true);
            }
            catch (err) {
                this.note(`message not read: ${err instanceof Error ? err.message : String(err)}`, this.current);
                if (dir === 1)
                    this.trouble(undefined);
            }
        }
    }
    /** The screen of the mode that last finished a step (or of the mode asked for). */
    screen(mode) {
        const m = mode ?? this.latest;
        return m === undefined ? undefined : this.modes.get(m)?.screen;
    }
    /** The table cells SAP GUI sent with its last request in a mode (what reached SAP of the cells typed into). */
    sentCells(mode) {
        return this.modes.get(mode)?.sent ?? [];
    }
    /** Was SAP GUI's last request in a mode read whole (no budget out, no parse error)? */
    sentRead(mode) {
        return this.modes.get(mode)?.sentRead ?? false;
    }
    /** The current screen of every mode of the connection, by mode number. */
    screens() {
        const out = new Map();
        for (const [n, m] of this.modes)
            if (m.screen)
                out.set(n, m.screen);
        return out;
    }
    trouble(mode) {
        try {
            this.onTrouble?.(mode);
        }
        catch {
            // the listener's failure is not the decoder's
        }
    }
    mode(n) {
        let m = this.modes.get(n);
        if (!m) {
            m = new Mode(this.note);
            // Joined in the middle of a connection: the first screen may lack what earlier steps sent.
            if (this.losses && this.latest === undefined)
                m.damage();
            this.modes.set(n, m);
        }
        return m;
    }
    message(dir, payload, suspect) {
        // What the message unpacks and makes, all its layers together.
        const budget = new Budget();
        try {
            this.read(dir, payload, suspect, budget);
        }
        finally {
            // Much of what it made stays: once a message's worth more was made, what the modes hold is weighed.
            this.made += budget.used() + payload.length / 64;
            if (this.made >= MAX_OBJECTS)
                this.weigh();
        }
    }
    /** Weighs a mode; the weight is kept for the next time the others are counted. */
    weighMode(m) {
        const w = m.weight();
        this.weights.set(m, w);
        return w;
    }
    /**
     * Weighs what the modes hold. While it is more than MAX_HELD together, the heaviest mode drops the oldest
     * rows of its grids, then, if that is not enough, all it holds. Before `emitting` gives out a screen, only
     * that mode is weighed anew, the others as last weighed with what was made since; all of them only when
     * that is too much.
     */
    weigh(emitting) {
        if (emitting) {
            let total = this.made;
            for (const m of this.modes.values())
                total += m === emitting ? this.weighMode(m) : (this.weights.get(m) ?? 0);
            if (total <= MAX_HELD)
                return;
        }
        this.made = 0;
        const all = [...this.modes].map(([n, m]) => ({ n, m, w: this.weighMode(m) })).sort((a, b) => b.w - a.w);
        let total = all.reduce((sum, x) => sum + x.w, 0);
        for (const x of all) {
            for (let shed = total > MAX_HELD ? x.m.controls.shed() : undefined; shed; shed = total > MAX_HELD ? x.m.controls.shed() : undefined) {
                this.note(shed.what, x.m);
                total -= shed.parts;
                x.w -= shed.parts;
                this.weights.set(x.m, x.w);
            }
            if (total <= MAX_HELD)
                return;
            total -= x.w;
            this.unjoin(x.m, 0);
            this.unjoin(x.m, 1);
            const m = new Mode(this.note);
            m.damage();
            this.modes.set(x.n, m);
            this.note(`what mode ${x.n} held grew past ${MAX_HELD} parts: dropped, read anew from the next screens`, m);
        }
    }
    read(dir, payload, suspect, budget) {
        this.current = undefined;
        const msg = parseMessage(payload, budget);
        if (!msg)
            return;
        if (msg.header.length < 8) {
            if (msg.problem)
                this.note(msg.problem);
            if (dir === 1)
                this.trouble(undefined);
            return;
        }
        const number = msg.header[0] ?? 0;
        const mode = this.mode(number);
        this.current = mode;
        if (dir === 1) {
            try {
                this.onServerMessage?.(number);
            }
            catch {
                // the listener's failure is not the decoder's
            }
        }
        if (msg.problem)
            this.note(msg.problem, mode);
        if (msg.broken || suspect) {
            // Read what can be read, but the screen this message ends may be wrong: say so on it.
            if (suspect)
                this.note(`${dir === 1 ? "from the server" : "from SAP GUI"}: a frame the next one does not follow (damaged in transit?)`, mode);
            mode.damage();
            if (dir === 1)
                this.trouble(number);
        }
        if (dir === 0)
            return this.fromClient(mode, msg.items, budget, !msg.broken && !msg.problem && !suspect);
        if (mode.userActed) {
            mode.classic.clearMessage();
            mode.userActed = false;
        }
        let waitsForAnswer = false;
        const plain = [];
        for (const it of msg.items) {
            if (hasId(it.type) && it.id === ID.rfc) {
                // Items before a call are applied before it, so that screen and controls keep their order.
                mode.classic.apply(plain.splice(0), budget);
                waitsForAnswer = this.rfc(mode, 1, it, budget) || waitsForAnswer;
            }
            else
                plain.push(it);
        }
        mode.classic.apply(plain, budget);
        if (msg.header[5] === 1 && !waitsForAnswer) {
            // A screen given out holds every column of every grid row: what the modes hold is weighed first.
            mode.classic.settle();
            this.weigh(mode);
            if (this.modes.get(number) === mode && mode.classic.windows.length)
                this.emit(number, mode);
            else
                this.trouble(number);
        }
    }
    fromClient(mode, items, budget, whole) {
        let answer = false;
        for (const it of items) {
            if (!hasId(it.type))
                continue;
            if (it.id === ID.rfc) {
                answer = true;
                this.rfc(mode, 0, it, budget);
            }
            else if (it.id === ID.window && it.sid === 0x04)
                mode.lastCommand = keep(clean(decode(it.value, mode.classic.utf8)).trim());
        }
        if (!answer && items.length)
            mode.userActed = true;
        // What the user typed, as SAP GUI sends it: the fields hold it until SAP sends them again.
        if (!answer) {
            const cells = mode.classic.clientValues(items, budget);
            mode.sent = cells;
            mode.sentRead = whole && mode.classic.sentComplete;
            // The screen on show holds them too (it is the one SAP GUI sent them from).
            const tables = new Map();
            const rows = new Map();
            if (cells.length)
                for (const t of mode.screen?.windows.at(-1)?.tables ?? [])
                    if (!tables.has(t.name))
                        tables.set(t.name, t);
            for (const c of cells) {
                const t = tables.get(c.table);
                if (!t)
                    continue;
                let byIndex = rows.get(t);
                if (!byIndex) {
                    byIndex = new Map();
                    for (const r of t.rows)
                        if (!byIndex.has(r.index))
                            byIndex.set(r.index, r);
                    rows.set(t, byIndex);
                }
                const cell = byIndex.get(c.index)?.cells[c.column];
                if (cell && cell.kind !== "checkbox" && cell.kind !== "radio")
                    cell.text = c.text;
            }
        }
    }
    /** One RFC item. Returns true when it is a call SAP GUI still has to answer (the step goes on). */
    rfc(mode, dir, it, budget) {
        const fragments = mode.fragments[dir];
        if (it.sid === RFC_PART.part) {
            if (this.joined + it.value.length > MAX_PIECES) {
                this.note(`RFC calls being joined longer than ${MAX_PIECES} bytes together: this one not read`, mode);
                this.unjoin(mode, dir);
            }
            else if (it.value.length) {
                // A copy: a piece of a decompressed message would hold on to all of it.
                fragments.push(Buffer.from(it.value));
                mode.fragmentBytes[dir] += it.value.length;
                this.joined += it.value.length;
            }
            return true;
        }
        const payload = fragments.length ? Buffer.concat([...fragments, it.value]) : it.value;
        this.unjoin(mode, dir);
        if (it.sid !== RFC_PART.call && it.sid !== RFC_PART.answer && it.sid !== RFC_PART.last) {
            this.note(`RFC item ${it.sid}`, mode);
            return false;
        }
        if (!payload.length)
            return it.sid === RFC_PART.call;
        const call = parseRfc(payload, budget);
        if (call.problem) {
            this.note(`${call.function || "RFC answer"}: ${call.problem}`, mode);
            // A call that breaks off lost a piece on the way: what it carried for the screen is missing.
            mode.damage();
        }
        for (const t of call.tables.values())
            if (t.problem)
                this.note(`table ${t.name} of ${call.function || "RFC answer"}: ${t.problem}`, mode);
        if (dir === 0) {
            mode.controls.clientAnswer(call);
            return false;
        }
        if (call.function === "GUICORE_BLOB_DIAG_PARSER") {
            const stream = call.params.get("STREAM");
            if (stream) {
                const inner = parseItems(stream, budget);
                if (inner.problem)
                    this.note(`inner stream: ${inner.problem}`, mode);
                mode.classic.apply(inner.items, budget);
            }
        }
        else if (call.function === "OLE_FLUSH_CALL")
            mode.controls.serverCall(call, mode.classic.utf8, mode.classic.revision, mode.classic.session.internalMode, budget);
        else if (call.function !== "SAPGUI_PROGRESS_INDICATOR")
            this.note(`RFC call ${call.function}`, mode);
        return it.sid === RFC_PART.call;
    }
    emit(number, mode) {
        mode.step++;
        const onShow = (program, dynpro) => mode.classic.windows.some((w) => w.program === program && Number(w.dynpro) === dynpro);
        mode.controls.dropClosed(onShow);
        const controls = mode.controls.snapshot();
        const byId = new Map(controls.map((c) => [c.id, c]));
        const windows = mode.classic.windows.map((w) => {
            const elements = w.elements.map((e) => ({ ...e }));
            pairLabels(elements);
            const mine = [];
            const areas = new Map();
            for (const k of w.containers)
                if (!areas.has(k.name))
                    areas.set(k.name, k);
            for (const c of controls) {
                const area = c.container === undefined ? undefined : areas.get(c.container);
                if (area)
                    mine.push({ ...c, area: { row: area.row, col: area.col, width: area.width, height: area.height } });
            }
            // A control tied to the dynpro itself draws the whole popup: its caption is the title the user sees.
            let caption;
            const here = (c) => !!c?.dynpro && c.dynpro.program === w.program && c.dynpro.number === Number(w.dynpro);
            for (const c of controls) {
                if (!here(c))
                    continue;
                mine.push(c);
                caption ??= c.title;
            }
            // A toolbar, an HTML page, a grid or a tree in a docking container of a main window's dynpro (ME23N's help
            // pane, VA03's document flow): shown with it. A grid or tree docked so was left to the rule below, which keeps
            // only what the server touched after the screen came: the document flow's tree, filled before its screen, was
            // never shown (O2C-08, 2026-12-06: "shell 117", "117", "html" tried before the screenshot). One with nothing
            // read says so (view.ts emptyControl). Never on a popup: a control there makes the guard read it as more than
            // a message (sapgui-diag plainPopup, lossUnclear).
            for (const c of controls) {
                if (w.modal || c.container !== undefined || c.dynpro || (c.kind !== "toolbar" && c.kind !== "html" && c.kind !== "grid" && c.kind !== "tree"))
                    continue;
                let at = c.parent === undefined ? undefined : byId.get(c.parent);
                for (let i = 0; at && !at.dynpro && i < 20; i++)
                    at = at.parent === undefined ? undefined : byId.get(at.parent);
                if (here(at))
                    mine.push(c);
            }
            return { ...w, elements, controls: mine, ...(caption ? { title: caption, dynproTitle: w.title } : {}) };
        });
        // Controls without a container on any window (docked beside the screen) go to the window on top while they are fresh.
        const placed = new Set(windows.flatMap((w) => w.controls.map((c) => c.id)));
        const top = windows[windows.length - 1];
        if (top)
            for (const c of controls)
                if (!placed.has(c.id) && !c.container && (c.grid || c.tree || (c.kind === "text" && c.text !== undefined)) && (mode.controls.controls.get(c.id)?.touched ?? -1) >= mode.classic.revision)
                    top.controls.push(c);
        // SAP describes the classic screen in full at every step, but not what SAP GUI already holds: the controls, and
        // menus and keys while they do not change. After a loss, a control the server has not touched since, a control
        // area with no control, or menus and keys not sent since, may be missing or old.
        const since = mode.hitRevision;
        for (const id of mode.suspects) {
            const c = mode.controls.controls.get(id);
            if (!c || c.touched > (since ?? -1))
                mode.suspects.delete(id);
        }
        const stale = since !== undefined &&
            (mode.classic.windows.some((w) => (mode.classic.chromeSent.get(w) ?? -1) <= since) ||
                windows.some((w) => {
                    const filled = new Set(w.controls.map((c) => c.container));
                    return w.controls.some((c) => mode.suspects.has(c.id) || (mode.controls.controls.get(c.id)?.touched ?? -1) === since) || w.containers.some((k) => !filled.has(k.name));
                }));
        const damaged = mode.hit || stale;
        mode.hit = false;
        const unread = [...mode.unread].map(([what, n]) => (n > 1 ? `${what} (${n} times)` : what));
        const screen = {
            mode: number,
            step: mode.step,
            session: { ...mode.classic.session },
            windows,
            ...(mode.classic.message ? { message: { ...mode.classic.message } } : {}),
            ...(mode.lastCommand ? { lastCommand: mode.lastCommand } : {}),
            ...(unread.length ? { unread } : {}),
            ...(damaged ? { damaged: true } : {}),
        };
        mode.unread.clear();
        mode.screen = screen;
        this.latest = number;
        this.onScreen?.(screen, number);
    }
}
/** Counts one more of `what`, a text of its own when it is new (text.ts keep). */
function count(map, what) {
    const n = map.get(what);
    map.set(n === undefined ? keep(what) : what, (n ?? 0) + 1);
}
/**
 * Gives each field, dropdown and unnamed checkbox the label that stands for
 * it: the nearest label to its left on the same row. A read-only text at the
 * start of a row with nothing before it is a label too (SAP screens use
 * output fields for texts that change, like "Standard Order").
 */
export function pairLabels(elements) {
    const rows = new Map();
    for (const e of elements) {
        if (e.hidden)
            continue;
        let row = rows.get(e.row);
        if (!row) {
            row = [];
            rows.set(e.row, row);
        }
        row.push(e);
    }
    for (const row of rows.values()) {
        row.sort((a, b) => a.col - b.col);
        let label;
        for (const e of row) {
            if (e.kind === "label") {
                if (e.text)
                    label = e.text;
            }
            else if (e.kind === "group")
                label = undefined;
            else if (e.kind === "field" || e.kind === "dropdown") {
                if (label === undefined && e.kind === "field" && !e.input && e.text)
                    label = e.text;
                else if (label !== undefined)
                    e.label = label;
            }
            else if ((e.kind === "checkbox" || e.kind === "radio") && !e.text && label !== undefined)
                e.label = label;
        }
    }
}
