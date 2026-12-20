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
import { hasId, ID, ITEM, MESSAGE_HEADER, NiFramer, parseMessage } from "./wire.js";
export class InjectError extends Error {
}
const is = (it, id, sid) => hasId(it.type) && it.id === id && it.sid === sid;
const trimmed = (b) => b.toString("latin1").replace(/\0.*$/s, "").trim();
const copy = (it) => ({ ...it, value: Buffer.from(it.value) });
/** Element types of an element record (byte 4). */
const EL = { name: 114, inputField: 130 };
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
        else if (chain && is(it, ID.screen, 0x02)) {
            const recs = records(it.value);
            for (let i = 0; i + 1 < recs.length; i++) {
                const r = recs[i];
                const next = recs[i + 1];
                if (r[4] !== EL.inputField || next[4] !== EL.name || r.length < FIELD_TEXT + 1)
                    continue;
                if (trimmed(next.subarray(13)) === name)
                    return { chain: chain.map(copy), record: Buffer.from(r) };
            }
        }
    }
    return undefined;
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
            if (!msg || msg.broken || msg.problem || msg.header.length < MESSAGE_HEADER)
                continue;
            const m = this.mode(msg.header[0] ?? 0);
            if (dir === 1) {
                // The counter comes with a screen: the answer is in (an RFC call to SAP GUI's controls before it is not).
                const counter = msg.items.find((it) => is(it, ID.user, 0x26));
                if (!counter)
                    continue;
                m.counter = Buffer.from(counter.value);
                m.waiting = false;
                m.shown = msg.items.map(copy);
                const program = msg.items.find((it) => is(it, ID.session, 0x0f));
                const dynpro = msg.items.find((it) => is(it, ID.session, 0x0e));
                if (program && dynpro)
                    m.screen = `${trimmed(program.value)} ${trimmed(dynpro.value)}`;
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
            const found = findField(m.shown, field.name);
            if (!found)
                throw new InjectError(`session ${mode}: no input field ${field.name} on SAP's last screen`);
            const record = Buffer.concat([found.record.subarray(0, FIELD_TEXT), Buffer.from(field.text, "utf8"), Buffer.from([0])]);
            record.writeUInt16BE(record.length, 0);
            group = [...found.chain, { type: ITEM.short, id: ID.screen, sid: 0x02, value: record }];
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
            if (is(it, ID.area, 0x01)) {
                if (run)
                    kept.push(...run);
                run = [it];
                continue;
            }
            if (run) {
                if (is(it, ID.screen, 0x02)) {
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
