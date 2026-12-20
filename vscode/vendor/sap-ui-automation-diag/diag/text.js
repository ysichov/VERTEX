/** Small helpers for the texts of the stream. */
import { vkeyName } from "../core/vkeys.js";
/** Bytes as text in the session's code page (UTF-8 on a Unicode system, else Latin-1). */
export function decode(b, utf8 = true) {
    return Buffer.from(b.buffer, b.byteOffset, b.length).toString(utf8 ? "utf8" : "latin1");
}
/** The most characters kept of a text: a field, cell or title (SAP's fields hold at most 255, a list line 1,023), a name, a note. */
export const MAX_TEXT = 2048;
/**
 * A text to keep beyond the message it came in: at most `max` characters, and a copy. What trim, slice,
 * split, replace and a regular expression give of a text holds all of that text in memory (a whole item
 * for a few characters), which no count of characters shows.
 */
export function keep(s, max = MAX_TEXT) {
    const t = s.length > max ? s.slice(0, max) : s;
    return t.length ? Buffer.from(t, "utf8").toString("utf8") : t;
}
/** Text of a fixed-width field: without the padding at its end. */
export function clean(s) {
    return s.replace(/[\u0000 ]+$/, "");
}
/** The strings of a buffer that holds NUL-terminated strings. */
export function cstrings(b, utf8 = true) {
    const s = decode(b, utf8).split("\0");
    if (s.length && s[s.length - 1] === "")
        s.pop();
    return s;
}
/** The NUL-terminated string at `at`. */
export function cstringAt(b, at, utf8 = true, limit = b.length) {
    if (at < 0 || at >= limit)
        return "";
    let end = b.indexOf(0, at);
    if (end < 0 || end > limit)
        end = limit;
    return decode(b.subarray(at, end), utf8);
}
/**
 * SAP writes an icon and a quick info into a text as `@<icon>\Q<quick info>@<text>`
 * ("@3Q@ Sales", "@0Y\QCreate@", "@\QSales Unit@Un"). The parts, the text trimmed.
 */
export function iconText(raw) {
    const m = /^@([^@\\]{0,3})(?:\\Q([^@]*))?@([\s\S]*)$/.exec(raw);
    if (!m)
        return { text: raw.trim() };
    const out = { text: (m[3] ?? "").trim() };
    if (m[1])
        out.icon = m[1];
    if (m[2]?.trim())
        out.tooltip = m[2].trim();
    return out;
}
/** The tooltip of a property bag (`<Propertybag><DefaultTooltip>…</DefaultTooltip></Propertybag>`), if it has one. */
export function bagTooltip(xml) {
    const m = /<(?:TooltipText|DefaultTooltip)>([^<]*)<\//.exec(xml);
    const t = m?.[1]?.trim();
    return t ? unescapeXml(t) : undefined;
}
function unescapeXml(s) {
    return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
/** Name of an SAP virtual key (core/vkeys.ts): "Shift+F3", "Ctrl+PageUp"; "VKey 94" for one SAP gives no name. */
export function keyName(vkey) {
    return vkeyName(vkey) ?? `VKey ${vkey}`;
}
