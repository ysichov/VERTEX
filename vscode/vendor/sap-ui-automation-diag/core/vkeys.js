/**
 * SAP's virtual keys (SendVKey), the one table every surface and every export reads: 0 Enter, 1 to 12 F1 to F12,
 * 13 to 24 Shift+F1 to Shift+F12, 25 to 36 Ctrl+F1 to Ctrl+F12, 37 to 48 Ctrl+Shift+F1 to Ctrl+Shift+F12, and the
 * keys SAP numbers from 70 (Ctrl+E) to 86 (Ctrl+P). Names are SAP's English ("Shift+F3", "Ctrl+PageUp"); each
 * caller spells them its own way (scripting "Control+s", Playwright "Control+e", a tester "F8 (Execute)").
 * Which keys a surface can send is the surface's own: sapgui/keys.ts SAPGUI_VKEYS, webgui/keys.ts WEBGUI_VKEYS.
 */
const MODIFIERS = ["", "Shift+", "Ctrl+", "Ctrl+Shift+"];
/** A function key 1 to 48 by its name: 8 -> "F8", 15 -> "Shift+F3", 40 -> "Ctrl+Shift+F4". A key that is not a whole number has none. */
export function functionKeyName(vkey) {
    if (!Number.isInteger(vkey) || vkey < 1 || vkey > 48)
        return undefined;
    return `${MODIFIERS[Math.floor((vkey - 1) / 12)]}F${((vkey - 1) % 12) + 1}`;
}
/** The function key a name gives, the other way round: "F8" 8, "Control+Shift+F4" 40 ("Ctrl" or "Control", any case, no spaces). */
export function functionKeyNumber(name) {
    const f = /^((?:ctrl|control)\+)?(shift\+)?f(\d{1,2})$/i.exec(name);
    if (!f)
        return undefined;
    const n = Number(f[3]);
    if (n < 1 || n > 12)
        return undefined;
    return n + (f[1] ? 24 : 0) + (f[2] ? 12 : 0);
}
/** The keys SAP numbers beyond the function keys. */
export const NAMED_VKEYS = {
    70: "Ctrl+E",
    71: "Ctrl+F",
    72: "Ctrl+/",
    73: "Ctrl+\\",
    74: "Ctrl+N",
    75: "Ctrl+O",
    76: "Ctrl+X",
    77: "Ctrl+C",
    78: "Ctrl+V",
    79: "Ctrl+Z",
    80: "Ctrl+PageUp",
    81: "PageUp",
    82: "PageDown",
    83: "Ctrl+PageDown",
    84: "Ctrl+G",
    85: "Ctrl+R",
    86: "Ctrl+P",
};
/** Enter, the function keys, and the named keys: SAP's English name of a virtual key; undefined for a number SAP gives none. */
export function vkeyName(vkey) {
    if (vkey === 0)
        return "Enter";
    return functionKeyName(vkey) ?? (Object.hasOwn(NAMED_VKEYS, vkey) ? NAMED_VKEYS[vkey] : undefined);
}
