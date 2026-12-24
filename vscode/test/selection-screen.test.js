"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { selectionScreen, textPoolOf, adtTexts } = require("../selection-screen");
const run = require("../local-run");

const PROGRAM = `REPORT zsel.
DATA gv_n TYPE i.
SELECTION-SCREEN BEGIN OF BLOCK b1 WITH FRAME TITLE TEXT-001.
PARAMETERS: p_name TYPE c LENGTH 10 DEFAULT 'abc' OBLIGATORY,
            p_flag AS CHECKBOX DEFAULT 'X'.
SELECT-OPTIONS s_n FOR gv_n DEFAULT 1 TO 5.
SELECTION-SCREEN END OF BLOCK b1.
PARAMETERS: r_a RADIOBUTTON GROUP g1, r_b RADIOBUTTON GROUP g1 DEFAULT 'X'.
SELECTION-SCREEN BEGIN OF SCREEN 100.
PARAMETERS p_other TYPE i.
SELECTION-SCREEN END OF SCREEN 100.
SELECTION-SCREEN PUSHBUTTON 2(10) TEXT-004 USER-COMMAND go.
START-OF-SELECTION.
  DATA lv_hits TYPE i.
  DO 10 TIMES.
    IF sy-index IN s_n.
      lv_hits = lv_hits + 1.
    ENDIF.
  ENDDO.
  WRITE: / p_name, p_flag, r_b, lv_hits, lines( s_n ).
`;

test("the screen's elements in their order: a chain taken apart, another screen left out, what cannot be drawn named", () => {
  const elements = selectionScreen(PROGRAM).elements;
  assert.deepEqual(elements.map(e => e.kind + (e.name ? " " + e.name : "")), ["block B1", "parameter P_NAME", "parameter P_FLAG",
    "select-option S_N", "end-block", "parameter R_A", "parameter R_B", "note"]);
  const name = elements[1], range = elements[3];
  assert.deepEqual([name.length, name.obligatory, name.upper, name.default, name.start], [10, true, true, "abc", 4]);
  assert.equal(elements[2].start, 4, "the chain's second piece starts where the chain does");
  assert.deepEqual([range.type, range.numeric, range.default], ["I", true, { sign: "I", option: "BT", low: "1", high: "5" }]);
  assert.deepEqual(elements[0].title, { symbol: "001" });
  assert.equal(run.scenariosFor({ getText: () => PROGRAM })[0].default, "R_B");
});

test("a negative upper DEFAULT, and a tabbed block's END OF BLOCK leaving the frame around it open", () => {
  const elements = selectionScreen(`REPORT zsel.
DATA gv_n TYPE i.
SELECTION-SCREEN BEGIN OF BLOCK b1 WITH FRAME.
SELECTION-SCREEN BEGIN OF TABBED BLOCK t1 FOR 10 LINES.
SELECTION-SCREEN TAB (20) tab1 USER-COMMAND u1 DEFAULT SCREEN 101.
SELECTION-SCREEN END OF BLOCK t1.
SELECT-OPTIONS s_n FOR gv_n DEFAULT -5 TO -1.
SELECTION-SCREEN END OF BLOCK b1.
`).elements;
  assert.deepEqual(elements.map(e => e.kind), ["block", "note", "note", "select-option", "end-block"]);
  assert.deepEqual(elements[3].default, { sign: "I", option: "BT", low: "-5", high: "-1" });
});

test("a field left empty whose DEFAULT is a name is not sent, and not missed when OBLIGATORY", () => {
  const read = name => fs.readFileSync(path.join(__dirname, "../pages", name), "utf8");
  const input = (name, value, defaultName) => { const attributes = { "data-parameter": name, "data-obligatory": name };
    if (defaultName) attributes["data-default-name"] = defaultName;
    return { value, type: "text", hasAttribute: key => key in attributes, getAttribute: key => attributes[key] }; };
  const inputs = [input("P_DATE", "", "SY-DATUM"), input("P_GIVEN", "20261224", "SY-DATUM"), input("P_EMPTY", "")];
  const document = { querySelectorAll: () => inputs };
  const ui = new Function("document", read("selection-screen-ui.js") + ";return {missingObligatory,defaultStands};")(document);
  assert.deepEqual(ui.missingObligatory(), ["P_EMPTY"]);
  const page = read("program-window.html"), body = page.slice(page.indexOf("function selection(){"), page.indexOf("function executeWith("));
  const box = { querySelectorAll: selector => selector === "[data-parameter]" ? inputs : [] };
  const sent = new Function("$", "defaultStands", "entryEditors", body + ";return selection();")(() => box, ui.defaultStands, null);
  assert.deepEqual(sent.$parameters, { P_GIVEN: "20261224", P_EMPTY: "" });
  assert.match(read("visual-debug.html"), /if\(!defaultStands\(input\)\)selection\.\$parameters/);
});

test("SELECT-OPTIONS with a name as DEFAULT: untouched it is not sent, a changed row without its value is refused", async () => {
  const program = `REPORT zsel.
DATA gv_d TYPE d.
SELECT-OPTIONS s_d FOR gv_d DEFAULT sy-datum TO '99991231'.
START-OF-SELECTION.
  IF s_d[ 1 ]-low = sy-datum.
    WRITE / 'today'.
  ENDIF.
  WRITE / lines( s_d ).
`;
  const row = selectionScreen(program).elements[0].default;
  assert.deepEqual(row, { sign: "I", option: "BT", low: "", high: "99991231", lowDefault: "SY-DATUM" });
  const read = name => fs.readFileSync(path.join(__dirname, "../pages", name), "utf8");
  const ui = new Function(read("selection-screen-ui.js") + ";return {readRange,rangeStands};")();
  const field = (value, name) => ({ value, hasAttribute: () => !!name, getAttribute: () => name });
  const range = (low, high) => { const fields = { sign: field("I"), option: field("BT"), low: field(low, "SY-DATUM"), high: field(high) };
    return { getAttribute: () => JSON.stringify(row), querySelectorAll: () => [{ querySelector: selector => fields[/"(\w+)"/.exec(selector)[1]] }] }; };
  assert.equal(ui.rangeStands(range("", "99991231")), true);
  assert.equal(ui.rangeStands(range("20260101", "99991231")), false);
  assert.equal(ui.rangeStands(range("", "20261231")), false);
  for (const page of ["program-window.html", "visual-debug.html"]) assert.match(read(page), /if\(!rangeStands\(\w+\)\)\w+\.\$ranges/);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-screen-"));
  try {
    const file = path.join(folder, "zsel.prog.abap");
    fs.writeFileSync(file, program);
    const document = { uri: { scheme: "file", fsPath: file }, getText: () => program, isDirty: false };
    const vscode = { workspace: { getWorkspaceFolder: () => undefined },
      window: { createOutputChannel: () => ({ append() {}, appendLine() {}, hide() {}, show() {} }) } };
    const untouched = await run.launch(vscode, false, { document, trace: true, selection: { $ranges: {} } });
    assert.match(untouched.output, /^today\s+1/);
    await assert.rejects(run.launch(vscode, false, { document, trace: true,
      selection: { $ranges: { S_D: ui.readRange(range("", "20261231")) } } }), /SY-DATUM is known only in the run/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test("selection texts and text symbols, from abapGit's text pool and from ADT", () => {
  const pool = textPoolOf("<TPOOL><item><ID>I</ID><KEY>001</KEY><ENTRY>Main block</ENTRY></item>" +
    "<item><ID>S</ID><KEY>P_NAME</KEY><ENTRY>        Customer name</ENTRY></item></TPOOL>");
  assert.deepEqual(pool, { selections: { P_NAME: "Customer name" }, symbols: { "001": "Main block" } });
  assert.deepEqual(adtTexts("P_COUNT =Count\n\n@DDICReference\nP_TABCL =Kind\nP_X =?...", "@MaxLength:20\n001=Title"),
    { selections: { P_COUNT: "Count", P_TABCL: "Kind" }, symbols: { "001": "Title" } });
});

test("a program with a framed block, a sized parameter and SELECT-OPTIONS runs with the screen's values", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-screen-"));
  try {
    const file = path.join(folder, "zsel.prog.abap");
    fs.writeFileSync(file, PROGRAM.replace(/^SELECTION-SCREEN PUSHBUTTON.*\n/m, ""));
    const document = { uri: { scheme: "file", fsPath: file }, getText: () => fs.readFileSync(file, "utf8"), isDirty: false };
    const vscode = { workspace: { getWorkspaceFolder: () => undefined },
      window: { createOutputChannel: () => ({ append() {}, appendLine() {}, hide() {}, show() {} }) } };
    const defaults = await run.launch(vscode, false, { document, selection: {}, trace: true });
    assert.match(defaults.output, /^ABC\s+X\s*X\s*5\s*1/, "the DEFAULTs, upper-cased as SAP does: 5 of 10 in 1..5");
    const given = await run.launch(vscode, false, { document, trace: true, selection: { G1: "R_A", $parameters: { P_NAME: "xyz" },
      $ranges: { S_N: [{ low: "2", high: "4", option: "BT" }, { option: "EQ", low: "9" }] } } });
    assert.match(given.output, /^XYZ\s+X\s*4\s*2/, "R_B cleared, 2..4 and 9 hit four times in two rows");
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
