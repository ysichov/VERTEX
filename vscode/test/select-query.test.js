"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { prepare, preview, run: runSelect, DEFAULT_ROWS } = require("../select-query");

const at = (text, line) => text.split("\n").slice(0, line - 1).join("\n").length + 3;
const run = (statement) => { const text = "REPORT z.\n" + statement + "\n"; return prepare(text, at(text, 2)); };

test("Run Select sends the complete WITH query without its ABAP target to the SQL pilot", async () => {
  const query = "WITH +langs AS ( SELECT spras FROM t002 WHERE spras = 'E' )\nSELECT spras FROM +langs";
  const source = "REPORT z.\n" + query + " INTO TABLE @DATA(rows).";
  const result = await runSelect({
    queryCte(sql) {
      assert.equal(sql, query);
      return { COLUMNS: ["SPRAS"], ROWS: [{ SPRAS: "E" }] };
    }
  }, source, source.indexOf("FROM +langs"));
  assert.equal(result.line, 2);
  assert.match(result.html, /<td>E<\/td>/);
});

test("SELECT preview reads at most six rows with the recorded WHERE values and displays five", async () => {
  const values = Array.from({ length: 6 }, (_, index) => ({ MATNR: String(index) }));
  const result = await preview({ query(sql, rows) {
    assert.match(sql, /WHERE werks = '1000'/);
    assert.equal(rows, 6);
    return { columns: [{ name: "MATNR" }], values };
  } }, {
    text: "SELECT matnr FROM marc WHERE werks = @ls_key-werks INTO TABLE @DATA(rows).",
    values: { LS_KEY: { WERKS: "1000" } },
  });
  assert.deepStrictEqual(result.columns, ["MATNR"]);
  assert.deepStrictEqual(result.rows, values.slice(0, 5));
  assert.equal(result.more, true);
});

test("SELECT preview never reads rows with missing WHERE inputs or FOR ALL ENTRIES", async () => {
  const api = { query() { assert.fail("must not run a broader SELECT"); } };
  await assert.rejects(preview(api, { mode: "history", text: "SELECT matnr FROM marc WHERE werks = @lv_werks INTO TABLE @DATA(rows)." }), /lv_werks/);
  await assert.rejects(preview(api, {
    mode: "static",
    text: "SELECT matnr FROM marc FOR ALL ENTRIES IN @lt_keys WHERE matnr = @lt_keys-matnr INTO TABLE @DATA(rows).",
  }), /FOR ALL ENTRIES/);
});

test("Static SELECT preview keeps known filters and reports omitted conditions", async () => {
  const result = await preview({ query(sql, count) {
    assert.strictEqual(sql, "SELECT matnr FROM marc WHERE werks = '1000' AND dismm = 'PD'");
    assert.strictEqual(count, 6);
    return { columns: [{ name: "MATNR" }], values: [{ MATNR: "123" }] };
  } }, {
    mode: "static",
    text: "SELECT matnr FROM marc WHERE werks = @ls_key-werks AND matnr = @iv_material AND dismm = 'PD' INTO TABLE @DATA(rows).",
    values: { LS_KEY: { WERKS: "1000" } },
  });
  assert.deepStrictEqual(result.dropped, ["matnr = @iv_material"]);
  assert.deepStrictEqual(result.rows, [{ MATNR: "123" }]);
});

test("History SELECT preview accepts a structure component recorded as a watched field", async () => {
  await preview({ query(sql) {
    assert.match(sql, /valid_from <= '20260901'/);
    return { columns: [], values: [] };
  } }, {
    mode: "history",
    text: "SELECT price_per_unit FROM zlog_base_tariff WHERE valid_from <= @cs_context-pricing_date INTO TABLE @DATA(rows).",
    values: { "CS_CONTEXT-PRICING_DATE": "20260901" },
  });
});

test('a logged join SELECT reuses the SelecTor parser with its ON and filters',()=>{
 const {loggedSource}=require('../select-query');
 const text=loggedSource("SELECT a~trkorr,b~obj_name FROM e070 AS a INNER JOIN e071 AS b ON a~trkorr = b~trkorr WHERE a~as4date >= '20261015'");
 const result=prepare(text,text.indexOf('\n')+1);
 assert.equal(result.selector.table,'E070');assert.deepEqual(result.selector.join,['E071']);assert.equal(result.selector.on.T1,'t0~trkorr = t1~trkorr');assert.equal(result.selector.filters[0].low,'20261015');
 assert.throws(()=>loggedSource('DELETE FROM e070'),/SELECT/);
 const executed=loggedSource('SELECT * FROM e070 INTO TABLE @DATA(lt_rows) UP TO 20 ROWS.');assert.equal((executed.match(/INTO TABLE/g)||[]).length,1);
});

test("a known condition stays, a program value is left out, INTO and FOR ALL ENTRIES go, UP TO is the row count", () => {
  const result = run("SELECT a~matnr, b~maktx FROM mara AS a INNER JOIN makt AS b ON b~matnr = a~matnr FOR ALL ENTRIES IN @lt_k "
    + "WHERE a~matnr = @lv_m AND b~spras = 'E' INTO TABLE @DATA(lt_r) UP TO 10 ROWS.");
  assert.strictEqual(result.sql, "SELECT a~matnr, b~maktx FROM mara AS a INNER JOIN makt AS b ON b~matnr = a~matnr WHERE b~spras = 'E'");
  assert.strictEqual(result.rows, 10);
  assert.deepStrictEqual(result.dropped, ["a~matnr = @lv_m"]);
});

test("an OR with an unknown branch is left out whole and reported", () => {
  const result = run("SELECT * FROM mara WHERE mtart = 'FERT' AND ( matkl = 'A' OR matkl = @lv_k ) INTO TABLE @lt.");
  assert.strictEqual(result.sql, "SELECT * FROM mara WHERE mtart = 'FERT'");
  assert.deepStrictEqual(result.dropped, ["matkl = 'A' OR matkl = @lv_k"]);
  assert.strictEqual(result.rows, DEFAULT_ROWS);
});

test("old syntax: the list gets commas, SINGLE reads one row, a select-option is left out", () => {
  const result = run("SELECT SINGLE matnr mtart FROM mara INTO ls WHERE matnr IN s_matnr AND mtart = 'FERT'.");
  assert.strictEqual(result.sql, "SELECT matnr, mtart FROM mara WHERE mtart = 'FERT'");
  assert.strictEqual(result.rows, 1);
});

test("an unknown value under NOT is refused to run as written, and opens in SelecTor as an empty excluding line", () => {
  const joined = "SELECT * FROM mara AS a INNER JOIN makt AS b ON b~matnr = a~matnr WHERE NOT a~matnr = @lv_m INTO TABLE @lt.";
  assert.deepStrictEqual(run(joined).selector.filters, [{ field: "matnr", sign: "E", option: "EQ", low: "", high: "" }]);
  const result = run("SELECT * FROM mara INTO TABLE lt WHERE NOT matnr = lv_m.");
  assert.strictEqual(result.sql, undefined);
  assert.deepStrictEqual(result.selector.filters, [{ field: "matnr", sign: "E", option: "EQ", low: "", high: "" }]);
});

test("one table opens in SelecTor: known conditions filled, program values as empty lines", () => {
  const result = run("SELECT step_no, modifier_class AS name FROM zlog_pipeline WHERE scenario_id = @lv_s AND step_no BETWEEN '010' AND '030'"
    + " AND name LIKE 'ZCL_%' AND kind IN ('A','B') AND flag NOT IN ('X') ORDER BY step_no INTO TABLE @rt.");
  assert.deepStrictEqual(result.selector, { table: "ZLOG_PIPELINE", filters: [
    { field: "scenario_id", sign: "I", option: "EQ", low: "", high: "" },
    { field: "step_no", sign: "I", option: "BT", low: "010", high: "030" },
    { field: "name", sign: "I", option: "CP", low: "ZCL+*", high: "" },
    { field: "kind", sign: "I", option: "EQ", low: "A", high: "" },
    { field: "kind", sign: "I", option: "EQ", low: "B", high: "" },
    { field: "flag", sign: "E", option: "EQ", low: "X", high: "" }], columns: ["step_no", "modifier_class", "scenario_id", "name", "kind", "flag"] });
  assert.ok(result.sql, "it still runs as written");
});

test("what select-options cannot say stays out of SelecTor, with the reason", () => {
  const reason = statement => run(statement).notSelector;
  assert.match(reason("SELECT * FROM mara WHERE mtart = 'A' OR matkl = 'B' INTO TABLE @lt."), /different fields/);
  assert.match(reason("SELECT * FROM mara WHERE ersda >= '2020' AND ersda <= '2021' INTO TABLE @lt."), /two including conditions/);
  assert.match(reason("SELECT * FROM mara WHERE matkl = 'A' OR matkl = @lv INTO TABLE @lt."), /program value/);
  assert.match(reason("SELECT mtart, COUNT(*) FROM mara GROUP BY mtart HAVING COUNT(*) > 1 INTO TABLE @lt."), /HAVING/);
  assert.match(reason("SELECT DISTINCT mtart FROM mara INTO TABLE @lt."), /DISTINCT/);
  assert.match(reason("SELECT mtart, matkl, COUNT(*) FROM mara GROUP BY mtart INTO TABLE @lt."), /neither grouped nor aggregated/);
  assert.match(reason("SELECT * FROM mara WHERE lvorm IS INITIAL INTO TABLE @lt."), /cannot say/);
  assert.strictEqual(run("SELECT * FROM mara WHERE matkl = 'A' OR matkl = 'B' INTO TABLE @lt.").selector.filters.length, 2);
});

test("a dynamic table and a program value outside WHERE are refused", () => {
  assert.throws(() => run("SELECT * FROM (lv_tab) INTO TABLE lt."), /dynamic/);
  assert.throws(() => run("SELECT * FROM mara AS a INNER JOIN makt AS b ON b~matnr = a~matnr AND b~spras = @lv_l INTO TABLE @lt."), /program value/);
});

test("a statement that is not a SELECT is refused", () => {
  assert.throws(() => run("WRITE 'x'."), /not a SELECT/);
});

test("a SELECT loop runs like a SELECT", () => {
  const text = "REPORT z.\nSELECT matnr FROM mara INTO lv WHERE mtart = 'X'.\nENDSELECT.\n";
  assert.strictEqual(prepare(text, at(text, 2)).sql, "SELECT matnr FROM mara WHERE mtart = 'X'");
});

test("a join becomes SelecTor's: tables in order as t1, t2, their type and ON renamed, fields and filters on its column names", () => {
  const result = run("SELECT r~trkorr, x~as4text FROM e070 AS t INNER JOIN e070 AS r ON r~trkorr = t~strkorr"
    + " LEFT OUTER JOIN e07t AS x ON x~trkorr = r~trkorr AND x~langu = 'E'"
    + " WHERE t~as4user = @lv_uname AND r~trstatus IN ('D','L') APPENDING TABLE @lt.");
  assert.deepStrictEqual(result.selector, { table: "E070", join: ["E070", "E07T"],
    jtypes: { T1: "INNER", T2: "LEFT OUTER" },
    on: { T1: "t1~trkorr = t0~strkorr", T2: "t2~trkorr = t1~trkorr AND t2~langu = 'E'" },
    fields: ["t1~trkorr", "t2~as4text", "t0~as4user", "t1~trstatus", "t0~strkorr", "t2~trkorr", "t2~langu"],
    filters: [{ field: "as4user", sign: "I", option: "EQ", low: "", high: "" },
      { field: "t1_trstatus", sign: "I", option: "EQ", low: "D", high: "" },
      { field: "t1_trstatus", sign: "I", option: "EQ", low: "L", high: "" }] });
});

test("a join SelecTor cannot build stays out, with the reason", () => {
  const reason = statement => run(statement).notSelector;
  // A program value in ON can be neither run nor handed to SelecTor.
  assert.throws(() => run("SELECT * FROM e070 AS t INNER JOIN e07t AS x ON x~trkorr = t~trkorr AND x~langu = @sy-langu INTO TABLE @lt."), /program value/);
  assert.match(reason("SELECT * FROM e070 AS t RIGHT OUTER JOIN e07t AS x ON x~trkorr = t~trkorr INTO TABLE @lt."), /INNER or LEFT OUTER/);
  assert.match(reason("SELECT trkorr FROM e070 AS t INNER JOIN e07t AS x ON x~trkorr = t~trkorr INTO TABLE @lt."), /which table/);
});

test("ABAP's two spellings of a comparison give the same selection line: >= and GE, <> and NE", () => {
  const lines = statement => run(statement).selector.filters.map(f => f.option);
  assert.deepStrictEqual(lines("SELECT * FROM mara WHERE ersda >= '2020' AND matkl <> 'A' INTO TABLE @lt."), ["GE", "NE"]);
  assert.deepStrictEqual(lines("SELECT * FROM mara WHERE ersda GE '2020' AND matkl NE 'A' INTO TABLE @lt."), ["GE", "NE"]);
});

test("GROUP BY with aggregates becomes SelecTor's pivot: the grouped fields its rows, the aggregates its measures", () => {
  const result = run("SELECT trfunction, COUNT(*) AS cnt, MAX( as4date ) AS last FROM e070 WHERE as4user = @p_user GROUP BY trfunction INTO TABLE @DATA(lt).");
  assert.deepStrictEqual(result.selector, { table: "E070", join: [], jtypes: {}, on: {}, fields: [],
    filters: [{ field: "as4user", sign: "I", option: "EQ", low: "", high: "" }],
    pivot: { rows: ["t0~trfunction"], cols: [], vals: [{ key: "*", agg: "COUNT" }, { key: "t0~as4date", agg: "MAX" }] } });
});

test("result columns include all used fields, once, without treating program variables as columns", () => {
  const result = run("SELECT matnr FROM mara WHERE mtart = @p_type AND matkl IN ('A','B') ORDER BY ersda INTO TABLE @DATA(lt).");
  assert.deepStrictEqual(result.selector.columns, ["matnr", "mtart", "matkl", "ersda"]);
  assert.deepStrictEqual(run("SELECT * FROM mara WHERE mtart = @p INTO TABLE @DATA(lt).").selector.columns, []);
});
test("ORDER BY output aliases use the selected source column rather than inventing a column", () => {
  const result = run("SELECT matnr AS material FROM mara WHERE mtart = @p ORDER BY material INTO TABLE @DATA(lt).");
  assert.deepStrictEqual(result.selector.columns, ["matnr", "mtart"]);
});

test("WHERE host structure components are values, never result columns", () => {
  const result = run(`SELECT price_per_unit, currency
    FROM zlog_base_tariff
    WHERE transport_type = @cs_context-transport_type
      AND country_from = @cs_context-country_from
      AND country_to = @cs_context-country_to
      AND valid_from <= @cs_context-pricing_date
      AND valid_to >= @cs_context-pricing_date
    ORDER BY valid_from DESCENDING
    INTO @DATA(ls_tariff) UP TO 1 ROWS.`);
  assert.deepStrictEqual(result.selector.columns, ["price_per_unit", "currency", "transport_type", "country_from", "country_to", "valid_from", "valid_to"]);
  assert.deepStrictEqual(result.selector.filters.map(f => f.field), ["transport_type", "country_from", "country_to", "valid_from", "valid_to"]);
  assert.ok(result.selector.filters.every(f => f.low === ""));
  assert.equal(result.rows, 1);
});

// A recording of the run: the values a stop held, a structure by its components, as record-formula keeps them.
const held = (statement, values) => { const text = "REPORT z.\n" + statement + "\n"; return prepare(text, at(text, 2), values); };

test("a host variable the recording holds a value for is read again with that value, not left out", () => {
  const values = { LV_M: "000000000000000042", LS_KEY: { WERKS: "1000" } };
  const one = held("SELECT SINGLE maktx FROM makt WHERE matnr = @lv_m.", values);
  assert.strictEqual(one.sql, "SELECT maktx FROM makt WHERE matnr = '000000000000000042'");
  assert.deepStrictEqual(one.dropped, []);
  assert.deepStrictEqual(one.filled, [{ written: "matnr = @lv_m", ran: "matnr = '000000000000000042'" }]);
  // abaplint reads @structure-component as the structure, a dash and a field name: the three are one name.
  const part = held("SELECT SINGLE name1 FROM t001w WHERE werks = @ls_key-werks.", values);
  assert.strictEqual(part.sql, "SELECT name1 FROM t001w WHERE werks = '1000'");
  // The same SELECT without the recording is the statement as it was: the condition left out.
  const blind = held("SELECT SINGLE maktx FROM makt WHERE matnr = @lv_m.", {});
  assert.strictEqual(blind.sql, "SELECT maktx FROM makt");
  assert.deepStrictEqual(blind.dropped, ["matnr = @lv_m"]);
  assert.deepStrictEqual(blind.filled, []);
});

test("what the recording is silent about is still left out, beside what it filled", () => {
  const result = held("SELECT SINGLE maktx FROM makt WHERE matnr = @lv_m AND spras = @lv_spras.", { LV_M: "42" });
  assert.strictEqual(result.sql, "SELECT maktx FROM makt WHERE matnr = '42'");
  assert.deepStrictEqual(result.dropped, ["spras = @lv_spras"]);
  assert.deepStrictEqual(result.filled.map(item => item.ran), ["matnr = '42'"]);
  // A structure or a table as a whole is no value for a WHERE, so the condition is left out as before.
  const whole = held("SELECT * FROM t001w WHERE werks = @ls_key.", { LS_KEY: { WERKS: "1000" } });
  assert.deepStrictEqual(whole.dropped, ["werks = @ls_key"]);
});

test("with the value in hand a condition under NOT runs, and a quote in it is doubled", () => {
  // Without the value this SELECT cannot run as written - dropping a NOT would narrow the result rather than widen
  // it - and only SelecTor holds it, with an excluding line the reader has to fill in.
  const blind = held("SELECT * FROM mara WHERE NOT ( matnr = @lv_m ).", {});
  assert.strictEqual(blind.sql, undefined);
  assert.deepStrictEqual(blind.selector.filters, [{ field: "matnr", sign: "E", option: "EQ", low: "", high: "" }]);
  const result = held("SELECT * FROM mara WHERE NOT ( matnr = @lv_m ).", { LV_M: "O'Brien" });
  assert.strictEqual(result.sql, "SELECT * FROM mara WHERE NOT matnr = 'O''Brien'");
  assert.deepStrictEqual(result.selector.filters, [{ field: "matnr", sign: "E", option: "EQ", low: "O'Brien", high: "" }]);
});

test("a recorded value fills the SelecTor line the reader would otherwise have to type", () => {
  const result = held("SELECT * FROM t001w WHERE werks = @ls_key-werks OR werks = '2000'.", { LS_KEY: { WERKS: "1000" } });
  assert.strictEqual(result.selector.table, "T001W");
  assert.deepStrictEqual(result.selector.filters.map(line => line.field + " " + line.sign + " " + line.option + " " + line.low),
    ["werks I EQ 1000", "werks I EQ 2000"]);
  // Without it, an OR holding a program value is not SelecTor's: an empty line would narrow the OR.
  const blind = held("SELECT * FROM t001w WHERE werks = @ls_key-werks OR werks = '2000'.", {});
  assert.match(blind.notSelector, /program value/);
  const between = held("SELECT * FROM mara WHERE ersda BETWEEN @lv_from AND @lv_to.", { LV_FROM: "20260101", LV_TO: "20261231" });
  assert.deepStrictEqual(between.selector.filters, [{ field: "ersda", sign: "I", option: "BT", low: "20260101", high: "20261231" }]);
});
