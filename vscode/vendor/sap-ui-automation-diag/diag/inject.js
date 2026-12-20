/**
 * A request of SAP GUI's, sent by the router itself (Smart-Debugger, local
 * change): a function code and, when asked, the text of one input field
 * named as the screen names it, with no mouse and no keyboard.
 *
 * SAP GUI's request is the window, then per input field it sends the chain
 * of areas the field sits in and the field's own element record with the
 * text, then the tabstrips' state and the focus. It is made here from two
 * things kept per session (mode):
 *
 *  - SAP GUI's last request of the session: the window part, the tabstrip
 *    part, the focus. Its fields (each a chain from area item 0a/01 to an
 *    element list 09/02) are left out, and so are 04/24 and 0f/01 (where a
 *    mouse click landed).
 *  - SAP's last screen of the session. The field is looked up there by its
 *    name: in an element list (09/02) an input field record (element type
 *    130) followed by its name record (114). SAP GUI sends that same record
 *    with its text in it, after the same chain of areas that led to the
 *    element list in SAP's screen, less the area names (0a/06).
 *
 * and with
 *
 *   04/26  the step counter: SAP sends it with every screen, SAP GUI only
 *          echoes it. The one of SAP's last screen of that session.
 *   0c/04  the function code (a button's is its code with a leading "=").
 *   09/0b  the focus, its caret offset set to 0. SAP refuses an offset past
 *          the text of the focused field ("Error in GUI input data: FOCUS
 *          DATA") and resets the session.
 *
 * SAP answers as it answers SAP GUI; SAP GUI takes the screen it did not ask
 * for, and its next request carries the counter of that screen. What SAP GUI
 * holds and has not sent (a field typed into since its last request) is not
 * in the request sent here, and SAP's answer overwrites it.
 *
 * The window part must be of the screen on show: a request is refused when
 * SAP has named another program or screen number since SAP GUI's last
 * request of the session, and when SAP's answer to the last request has not
 * come.
 */
import { Budget } from "./budget.js";
import { lzhCompress } from "./lzh.js";
import { parseRfc } from "./rfc.js";
import { hasId, ID, ITEM, MESSAGE_HEADER, NiFramer, parseItems, parseMessage } from "./wire.js";
export class InjectError extends Error {
}
const is = (it, id, sid) => hasId(it.type) && it.id === id && it.sid === sid;
const trimmed = (b) => b.toString("latin1").replace(/\0.*$/s, "").trim();
const copy = (it) => ({ ...it, value: Buffer.from(it.value) });
/** Element types of an element record (byte 4). */
const EL = { name: 114, tooltip: 120, inputField: 130 };
/** SAP's element lists: 09/02, and 09/10 for a tabstrip's tabs and the elements of its page (the debugger's tools sit
    on one). Their records are alike; tab records name tabs, not fields. */
const elementList = (it) => is(it, ID.screen, 0x02) || is(it, ID.screen, 0x10);
/** The input fields of an element list with their names, as the decoder reads it: a name record names the last element
    before it, with tooltips in between skipped. */
function namedInputs(recs) {
    const out = [];
    let last;
    for (const r of recs) {
        if (r[4] === EL.name) {
            if (last && last[4] === EL.inputField && last.length >= FIELD_TEXT + 1)
                out.push({ name: trimmed(r.subarray(13)), record: last });
            last = undefined;
        }
        else if (r[4] !== EL.tooltip)
            last = r;
    }
    return out;
}
/** The first byte of the text in an input field record: length 2, flags, element type, row, column, attributes, 6 more. */
const FIELD_TEXT = 19;
/** The records of an element list (09/02): each starts with its length. */
function records(v) {
    const out = [];
    for (let i = 0; i + 13 <= v.length;) {
        const n = v.readUInt16BE(i);
        if (n < 13 || i + n > v.length)
            break;
        out.push(v.subarray(i, i + n));
        i += n;
    }
    return out;
}
/** In SAP's screen: the chain of areas (less their names) and the input field record of the field named `name`. */
export function findField(shown, name) {
    let chain;
    for (const it of shown) {
        if (is(it, ID.area, 0x01))
            chain = [it];
        else if (chain && hasId(it.type) && it.id === ID.area && it.sid !== 0x06)
            chain.push(it);
        else if (chain && is(it, ID.window, 0x06))
            chain.push(it);
        else if (chain && elementList(it)) {
            for (const f of namedInputs(records(it.value)))
                if (f.name === name)
                    return { chain: chain.map(copy), record: Buffer.from(f.record) };
        }
    }
    return undefined;
}
/** Every input field of SAP's message, by name: the chain of areas (less their names) and its field record. */
export function allFields(shown) {
    const out = new Map();
    let chain;
    for (const it of shown) {
        if (is(it, ID.area, 0x01))
            chain = [it];
        else if (chain && hasId(it.type) && it.id === ID.area && it.sid !== 0x06)
            chain.push(it);
        else if (chain && is(it, ID.window, 0x06))
            chain.push(it);
        else if (chain && elementList(it)) {
            for (const f of namedInputs(records(it.value)))
                out.set(f.name, { chain: chain.map(copy), record: Buffer.from(f.record) });
        }
    }
    return out;
}
/** The shape of items for a log: type, id/sid, length and their leading bytes in hex; field records show only their
   headers (row, column, kind), never their text. */
export function describeItems(items) {
    const hex = (b, n) => Buffer.from(b.subarray(0, n)).toString("hex");
    return items.map((it) => {
        const v = it.value ?? Buffer.alloc(0);
        const head = hasId(it.type) ? `${it.type.toString(16)}:${it.id.toString(16)}/${it.sid.toString(16)}` : it.type.toString(16);
        if (is(it, ID.screen, 0x02))
            return `${head}[${v.length}] records ${records(v).map((r) => hex(r, FIELD_TEXT)).join(" ")}`;
        return `${head}[${v.length}] ${hex(v, 24)}`;
    }).join("\n");
}
/** Every named element of SAP's message, for the log: name, the type of the element it names, and whether it sat in an
    area chain (an input field outside one cannot be sent). */
function namedElements(items) {
    const out = [];
    let chain = false;
    for (const it of items) {
        if (is(it, ID.area, 0x01))
            chain = true;
        else if (elementList(it)) {
            let last;
            for (const r of records(it.value)) {
                if (r[4] === EL.name) {
                    out.push(`${trimmed(r.subarray(13))}(${last ? last[4] : "-"}${chain ? "" : ", no area"})`);
                    last = undefined;
                }
                else if (r[4] !== EL.tooltip)
                    last = r;
            }
        }
    }
    return out;
}
export class RequestKeeper {
    framers = [new NiFramer(), new NiFramer()];
    modes = new Map();
    mode(n) {
        let m = this.modes.get(n);
        if (!m) {
            m = { waiting: false };
            this.modes.set(n, m);
        }
        return m;
    }
    /** Raw bytes of the connection: direction 0 from SAP GUI, 1 from SAP. */
    push(dir, chunk) {
        for (const payload of this.framers[dir].push(chunk)) {
            const msg = parseMessage(payload, new Budget());
            if (!msg || msg.header.length < MESSAGE_HEADER)
                continue;
            // SAP's message is read as far as it can be, as the decoder reads it; SAP GUI's request, the template, only whole.
            if (dir === 0 && (msg.broken || msg.problem))
                continue;
            const m = this.mode(msg.header[0] ?? 0);
            if (dir === 1) {
                if (msg.problem)
                    m.problems = [...(m.problems ?? []), `${msg.problem} (${msg.items.length} items read)`].slice(-6);
                // Parts of a screen can come inside an RFC call, GUICORE_BLOB_DIAG_PARSER, whose STREAM holds DIAG items
                // (the debugger's tools do): read as the decoder reads them.
                const inner = this.rfcItems(m, msg.items);
                // The counter comes with a screen: the answer is in (an RFC call to SAP GUI's controls before it is not).
                const counter = msg.items.find((it) => is(it, ID.user, 0x26));
                if (!counter) {
                    if (inner.length && m.fields)
                        this.keep(m, inner);
                    continue;
                }
                m.counter = Buffer.from(counter.value);
                m.waiting = false;
                m.shownAt = Date.now();
                m.shown = msg.items.map(copy);
                // The last few messages of SAP's, for the log when a field is not found in them.
                m.recent = [...(m.recent ?? []), m.shown].slice(-6);
                const program = msg.items.find((it) => is(it, ID.session, 0x0f));
                const dynpro = msg.items.find((it) => is(it, ID.session, 0x0e));
                const screen = program && dynpro ? `${trimmed(program.value)} ${trimmed(dynpro.value)}` : m.screen;
                // SAP sends only the parts of a screen that changed, also after a popup over it closed: what it sent
                // of a screen is kept per screen, as the decoder keeps it per window, and a part sent again replaces
                // it. Whether a field is shown now is the decoder's to say (the MCP server checks it).
                m.byScreen ??= new Map();
                let kept = m.byScreen.get(screen);
                if (!kept)
                    m.byScreen.set(screen, kept = { fields: new Map(), names: new Set() });
                m.fields = kept.fields;
                m.names = kept.names;
                m.screen = screen;
                this.keep(m, [...msg.items, ...inner]);
                continue;
            }
            // An RFC answer of SAP GUI's control framework is no request of the user's.
            if (msg.items.some((it) => is(it, ID.rfc, it.sid)))
                continue;
            m.waiting = true;
            if (!msg.dp && m.screen && msg.items.some((it) => is(it, ID.window, 0x04))) {
                // The compressed block's own header follows the message header: its algorithm byte and special byte are kept.
                const lzhHead = msg.header[7] === 1 ? Buffer.from(payload.subarray(MESSAGE_HEADER, MESSAGE_HEADER + 8)) : Buffer.alloc(0);
                m.template = { header: Buffer.from(msg.header), items: msg.items.map(copy), lzhHead, screen: m.screen };
            }
        }
    }
    /** What SAP sent of the screen: its input fields and named elements, kept for the requests. */
    keep(m, items) {
        for (const n of namedElements(items))
            m.names.add(n);
        for (const [name, field] of allFields(items))
            m.fields.set(name, field);
    }
    /** The DIAG items in SAP's RFC calls GUICORE_BLOB_DIAG_PARSER of this message; a call in parts (04, then 06) is
        joined across messages. */
    rfcItems(m, items) {
        const out = [];
        for (const it of items) {
            if (!hasId(it.type) || it.id !== ID.rfc)
                continue;
            m.rfcParts ??= [];
            if (it.sid === 0x04) {
                m.rfcParts.push(Buffer.from(it.value));
                continue;
            }
            const payload = Buffer.concat([...m.rfcParts, it.value]);
            m.rfcParts = [];
            if ((it.sid !== 0x00 && it.sid !== 0x06) || !payload.length)
                continue;
            const call = parseRfc(payload, new Budget());
            const stream = call.function === "GUICORE_BLOB_DIAG_PARSER" ? call.params.get("STREAM") : undefined;
            if (call.problem)
                m.problems = [...(m.problems ?? []), `${call.function || "RFC call"}: ${call.problem}`].slice(-6);
            if (stream)
                out.push(...parseItems(stream, new Budget()).items.map(copy));
        }
        return out;
    }
    /** The sessions a request can be sent to now. */
    ready() {
        return [...this.modes].filter(([, m]) => m.template && m.counter && !m.waiting && m.template.screen === m.screen).map(([n]) => n);
    }
    /** One NI frame: SAP GUI's request for the session's screen, with this function code and, when given, this text in that field. */
    build(mode, okcode, field) {
        const m = this.modes.get(mode);
        const t = m?.template;
        if (!m || !t)
            throw new InjectError(`session ${mode}: no request of SAP GUI's seen in it yet`);
        if (!m.counter || !m.shown)
            throw new InjectError(`session ${mode}: no screen from SAP yet`);
        if (m.waiting)
            throw new InjectError(`session ${mode} waits for SAP's answer to the last request: nothing sent`);
        if (t.screen !== m.screen)
            throw new InjectError(`session ${mode} shows ${m.screen ?? "another screen"}, SAP GUI's last request was on ${t.screen}: nothing sent`);
        let group = [];
        if (field) {
            const found = m.fields?.get(field.name);
            if (!found) {
                const error = new InjectError(`session ${mode}: SAP has not sent input field ${field.name} since ${m.screen ?? "the screen"} was shown`);
                error.detail = `fields known: ${[...(m.fields?.keys() ?? [])].join(", ") || "none"}\n`
                    + `named elements since the screen (element type): ${[...(m.names ?? [])].join(", ") || "none"}\n`
                    + `SAP's messages read only in part: ${(m.problems ?? []).join("; ") || "none"}\n`
                    + (m.recent ?? []).map((items, i) => `SAP's message ${i + 1} of the last ${m.recent.length}:\n${describeItems(items)}`).join("\n");
                throw error;
            }
            else {
                const record = Buffer.concat([found.record.subarray(0, FIELD_TEXT), Buffer.from(field.text, "utf8"), Buffer.from([0])]);
                record.writeUInt16BE(record.length, 0);
                group = [...found.chain, { type: ITEM.short, id: ID.screen, sid: 0x02, value: record }];
            }
        }
        // The template without its fields: a field is the run from area item 0a/01 to the element list 09/02 that ends it.
        const kept = [];
        let run;
        let placed = false;
        const place = () => {
            if (placed)
                return;
            kept.push(...group);
            placed = true;
        };
        for (const it of t.items) {
            if (is(it, ID.user, 0x24) || is(it, 0x0f, 0x01))
                continue;
            // The data SAP GUI's controls sent with that action (<DATAMANAGER>): the template's own action, not this
            // one's. A request of the wrapper's Start carries none; one of its Load does, and SAP refused it repeated.
            if (it.type === ITEM.xml)
                continue;
            if (is(it, ID.area, 0x01)) {
                if (run)
                    kept.push(...run);
                run = [it];
                continue;
            }
            if (run) {
                if (is(it, ID.screen, 0x02) || is(it, ID.screen, 0x09)) {
                    place();
                    run = undefined;
                    continue;
                }
                if ((hasId(it.type) && it.id === ID.area) || is(it, ID.window, 0x06)) {
                    run.push(it);
                    continue;
                }
                // Something else in the run (a tabstrip's state): not a field, kept as it was; the new field goes before it.
                place();
                kept.push(...run);
                run = undefined;
            }
            if (it.type === ITEM.end)
                place();
            kept.push(it);
        }
        if (run)
            kept.push(...run);
        place();
        const parts = [];
        for (const it of kept) {
            let value = it.value;
            if (is(it, ID.user, 0x26))
                value = m.counter;
            else if (is(it, ID.window, 0x04))
                value = Buffer.from(okcode, "latin1");
            else if (is(it, ID.screen, 0x0b) && value.length >= 9) {
                value = Buffer.from(value);
                value.writeUInt32BE(0, 5);
            }
            if (hasId(it.type)) {
                if (value.length > 0xffff)
                    throw new InjectError(`item ${it.id}/${it.sid} too long`);
                const h = Buffer.alloc(5);
                h[0] = ITEM.short;
                h[1] = it.id;
                h[2] = it.sid;
                h.writeUInt16BE(value.length, 3);
                parts.push(h, value);
            }
            else
                parts.push(Buffer.from([it.type]), value);
        }
        const data = Buffer.concat(parts);
        let body = data;
        if (t.header[7] === 1) {
            body = lzhCompress(data);
            if (t.lzhHead.length === 8) {
                body[4] = t.lzhHead[4];
                body[7] = t.lzhHead[7];
            }
        }
        const payload = Buffer.concat([t.header, body]);
        const frame = Buffer.alloc(4 + payload.length);
        frame.writeUInt32BE(payload.length, 0);
        payload.copy(frame, 4);
        return frame;
    }
}
