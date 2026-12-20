/**
 * RFC calls as they travel inside DIAG (the RFC items, id 08): the server
 * calls function modules of the SAP GUI front end (the control framework),
 * and SAP GUI answers.
 *
 * The payload of a call is a list of fields, each
 *
 *   id 2, length 2 (big-endian), data, id 2 again
 *
 * and ends with ff ff (all 73 calls and answers of the captures do). What
 * each id read here holds, as the captured calls show it:
 *
 *   0102  the function's name ("OLE_FLUSH_CALL"); only in calls, not in answers
 *   0201  a parameter's name, followed by 0203, its value
 *   0301  a table's name, followed by 0302: row length and row count (uint32 each)
 *   0304  one row of that table, as many as the count; the server's rows have
 *         the row length, some of SAP GUI's are a single byte
 *   0305  up to 250 bytes of the table's rows, packed: the parts joined are
 *         7b 02 ?? ea, the packed length (uint32), and one LZH block that
 *         unpacks to row length x row count bytes (120 of 120 tables);
 *         an empty 0306 follows the last part
 *
 * The other ids (a header of about twenty fields before the function name:
 * host names, release, user, client) are not read.
 *
 * The fields, rows and bytes unpacked are taken from the message's Budget:
 * a table of a few KB could otherwise unpack to millions of one-byte rows.
 * A table that would go over is not read; a call whose fields do, neither.
 *
 * Example (synthetic): 01 02 00 04 "Z_GO" 01 02 | ff ff is a call of Z_GO
 * without parameters.
 */
import { Budget, OVER } from "./budget.js";
import { LZH_HEADER, lzhDecompress } from "./lzh.js";
/** Field ids, named by what their data is. */
const FIELD = { functionName: 0x0102, paramName: 0x0201, paramValue: 0x0203, tableName: 0x0301, tableShape: 0x0302, tableRow: 0x0304, tablePacked: 0x0305, end: 0xffff };
/** The fields of a call. Stops at ff ff, where the bytes stop being fields, or where `budget` is spent (`over`). */
export function rfcFields(b, start = 0, budget = new Budget()) {
    const fields = [];
    let i = start;
    while (i + 2 <= b.length) {
        const id = b.readUInt16BE(i);
        if (id === FIELD.end)
            return { fields, end: i + 2, complete: true };
        if (i + 4 > b.length)
            break;
        const n = b.readUInt16BE(i + 2);
        if (i + 6 + n > b.length || b.readUInt16BE(i + 4 + n) !== id)
            return { fields, end: i, complete: false };
        if (!budget.take(1))
            return { fields, end: i, complete: false, over: true };
        fields.push({ id, data: b.subarray(i + 4, i + 4 + n) });
        i += 6 + n;
    }
    return { fields, end: i, complete: false };
}
function unpackRows(packed, t, budget) {
    if (packed.length < 16 || packed[0] !== 0x7b) {
        t.problem = "packed table without its header";
        return;
    }
    const n = packed.readUInt32BE(4);
    const block = packed.subarray(8, 8 + n);
    // The rows the block would make, from the length its header gives: refused before anything is unpacked.
    const length = block.length >= LZH_HEADER ? block.readUInt32LE(0) : 0;
    const rows = t.rowLength > 0 ? Math.floor(length / t.rowLength) : length ? 1 : 0;
    if (!budget.take(rows)) {
        t.problem = `${rows} rows, ${OVER}: not read`;
        return;
    }
    let data;
    try {
        data = lzhDecompress(block, budget);
    }
    catch (e) {
        t.problem = e instanceof Error ? e.message : String(e);
        return;
    }
    if (t.rowLength > 0)
        for (let i = 0; i + t.rowLength <= data.length; i += t.rowLength)
            t.rows.push(data.subarray(i, i + t.rowLength));
    else if (data.length)
        t.rows.push(data);
}
/** One RFC call from the payload of an RFC item (or of several parts joined). Never throws. What it makes is taken from `budget`. */
export function parseRfc(payload, budget = new Budget()) {
    const call = { function: "", params: new Map(), tables: new Map() };
    const { fields, complete, over } = rfcFields(payload, 0, budget);
    if (over) {
        call.function = fields.find((f) => f.id === FIELD.functionName)?.data.toString("latin1") ?? "";
        call.problem = `RFC call not read: ${OVER}`;
        return call;
    }
    if (!complete)
        call.problem = "RFC payload breaks off";
    let param;
    let table;
    let packed = [];
    const closeTable = () => {
        if (table && packed.length)
            unpackRows(Buffer.concat(packed), table, budget);
        packed = [];
    };
    for (const f of fields) {
        if (f.id === FIELD.functionName)
            call.function = f.data.toString("latin1");
        else if (f.id === FIELD.paramName)
            param = f.data.toString("latin1");
        else if (f.id === FIELD.paramValue && param !== undefined) {
            call.params.set(param, f.data);
            param = undefined;
        }
        else if (f.id === FIELD.tableName) {
            closeTable();
            table = { name: f.data.toString("latin1"), rowLength: 0, count: 0, rows: [] };
            call.tables.set(table.name, table);
        }
        else if (f.id === FIELD.tableShape && table && f.data.length >= 8) {
            table.rowLength = f.data.readUInt32BE(0);
            table.count = f.data.readUInt32BE(4);
        }
        else if (f.id === FIELD.tableRow && table)
            table.rows.push(f.data);
        else if (f.id === FIELD.tablePacked && table)
            packed.push(f.data);
    }
    closeTable();
    return call;
}
