/**
 * What reading one DIAG message may cost, all its layers together: the bytes
 * decompressed or decoded into text (the message, the tables of its RFC
 * calls, the calls inside those, the cells of data provider tables) and the
 * objects made of them or visited for them (items, RFC fields, table rows,
 * data provider cells, screen elements, columns and cells, rows given to a
 * grid or a tree).
 *
 * In the captures a message unpacks to at most 340 KB and makes at most
 * 5,300 objects. Without a bound, a small one (from a hostile server,
 * from anyone on an unencrypted line, or from any local process through the
 * router) could unpack to gigabytes, or to millions of one-byte rows, and
 * the process that relays every SAP GUI session would run out of memory or
 * stall. What would go over is not read, with a note; the relay forwards the
 * bytes as they came either way.
 */
/** The most bytes decompressed or decoded while reading one message, every block of it together: what an uncompressed frame may hold (MAX_FRAME). */
export const MAX_UNPACKED = 8 << 20;
/** The most objects made or visited while reading one message (about 100 bytes each, a screen element a few hundred). */
export const MAX_OBJECTS = 1 << 18;
/** Said of what is not read because the budget is spent. */
export const OVER = `more than one message may make (${MAX_OBJECTS} parts)`;
/** Said of what is not read because the bytes of the budget are spent. */
export const OVER_BYTES = `more than one message may unpack (${MAX_UNPACKED} bytes)`;
export class Budget {
    /** Bytes still to decompress or decode. */
    bytes = MAX_UNPACKED;
    /** Objects still to make or visit. */
    objects = MAX_OBJECTS;
    /** Something was not read: a take or an unpack found too few left. */
    short = false;
    /** Takes `n` objects. False, and nothing taken, when fewer are left. */
    take(n) {
        if (!(n <= this.objects)) {
            this.short = true;
            return false;
        }
        this.objects -= n;
        return true;
    }
    /** Takes `n` bytes to decompress or decode. False, and nothing taken, when fewer are left. */
    unpack(n) {
        if (!(n <= this.bytes)) {
            this.short = true;
            return false;
        }
        this.bytes -= n;
        return true;
    }
    /** What was taken, in the parts heft counts: an object one, 64 bytes one. */
    used() {
        return MAX_OBJECTS - this.objects + (MAX_UNPACKED - this.bytes) / 64;
    }
}
/**
 * About what a value holds, in parts of about 64 bytes: an object or array half a part and one more per 8
 * of its slots, a Map or Set one and one more per 2 entries, a string a quarter and one per 64 characters
 * (an empty one nothing), a buffer one per 64 bytes. What is referred to from several places counts once.
 * Functions count nothing, weak collections one: what they hold is bounded where it is put. Strings are
 * counted by their length, so a string kept must hold no more than its own characters (text.ts keep).
 */
export function heft(root) {
    const seen = new Set();
    const stack = [];
    let n = 0;
    const visit = (v) => {
        if (typeof v === "string")
            n += v.length ? 0.25 + v.length / 64 : 0;
        else if (typeof v === "object" && v !== null && !seen.has(v)) {
            seen.add(v);
            stack.push(v);
        }
    };
    visit(root);
    for (let x = stack.pop(); x !== undefined; x = stack.pop()) {
        if (ArrayBuffer.isView(x))
            n += 1 + x.byteLength / 64;
        else if (x instanceof WeakMap || x instanceof WeakSet)
            n += 1;
        else if (Array.isArray(x)) {
            n += 0.5 + x.length / 8;
            for (const v of x)
                visit(v);
        }
        else if (x instanceof Map) {
            n += 1 + x.size / 2;
            for (const [k, v] of x) {
                visit(k);
                visit(v);
            }
        }
        else if (x instanceof Set) {
            n += 1 + x.size / 2;
            for (const v of x)
                visit(v);
        }
        else {
            const values = Object.values(x);
            n += 0.5 + values.length / 8;
            for (const v of values)
                visit(v);
        }
    }
    return n;
}
