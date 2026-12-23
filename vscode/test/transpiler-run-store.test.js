"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const history = require("../transpiler-history");

test("a transpiler run kept in the run folder opens again from a new session", () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-run-store-"));
  const root = path.join(work, "runs"), main = path.join(work, "zlab.prog.abap"), cls = path.join(work, "zcl_a.clas.abap");
  fs.writeFileSync(main, "REPORT zlab."); fs.writeFileSync(cls, "CLASS zcl_a DEFINITION.");
  const records = [{ file: main, line: 1, owner: "ZLAB", routine: "ZLAB", changed: { a: 1 } },
    { file: cls, line: 7, owner: "ZCL_A", routine: "RUN", changed: { b: 2 } }];
  const first = history.create(() => root);
  const run_id = first.save(records.slice(0, 1), { object_name: "ZLAB", object_type: "PROG" }, { output: "", main });
  first.update(run_id, records, "out", main);
  assert.equal(first.list()[0].steps, 2);
  assert.equal(fs.readdirSync(root).length, 1);
  assert.equal(first.number(run_id), 1);
  assert.equal(first.get(run_id).session_id, run_id);
  assert.equal(first.number(first.save(records, { object_name: "ZLAB" })), 2);
  first.resetNumbers();
  assert.equal(first.number(run_id), null);
  fs.rmSync(main); fs.rmSync(cls);
  const later = history.create(() => root);
  assert.deepEqual(later.known(), [run_id]);
  assert.equal(later.number(run_id), null);
  assert.equal(later.resolve(run_id.slice(0, 8)), run_id);
  const run = later.get(run_id.slice(0, 8));
  assert.equal(run.output, "out");
  assert.equal(fs.readFileSync(run.main, "utf8"), "REPORT zlab.");
  assert.equal(fs.readFileSync(run.records[1].file, "utf8"), "CLASS zcl_a DEFINITION.");
  assert.equal(later.read({ run_id, from_step: 2, limit: 1 }).steps[0].routine, "RUN");
  // A folder handed to someone else opens on its own.
  const moved = path.join(work, "moved");
  fs.cpSync(run.folder, moved, { recursive: true });
  assert.equal(history.load(moved).records[0].file, path.join(moved, "sources", "0", "zlab.prog.abap"));
  assert.throws(() => history.create(() => "").get("abcdef12"), /runPath is not set/);
  assert.throws(() => later.get("ffffffff"), /unknown/);
});

test("the list reads a kept run once, and again after its file changed or its folder went", () => {
  const nodeFs = require("node:fs"), nodePath = require("node:path"), root = nodeFs.mkdtempSync(nodePath.join(require("node:os").tmpdir(), "vertex-run-list-"));
  const read = nodeFs.readFileSync;
  try {
    const source = nodePath.join(root, "z.abap"), runs = nodePath.join(root, "runs");
    nodeFs.writeFileSync(source, "REPORT z.");
    const { create } = require("../transpiler-history");
    const id = create(() => runs).save([{ line: 1, file: source }], { object_name: "Z", object_type: "PROG" }, { main: source });
    const later = create(() => runs);
    let reads = 0;
    nodeFs.readFileSync = (file, ...rest) => { if (String(file).endsWith("vertex-run.json")) reads++; return read(file, ...rest); };
    const [row] = later.list();
    assert.deepEqual([row.run_id, row.name, row.type, row.steps, row.saved], [id, "Z", "PROG", 1, true]);
    row.name = "changed by the caller";
    assert.equal(later.list()[0].name, "Z");
    assert.equal(reads, 1);
    const folder = nodePath.join(runs, nodeFs.readdirSync(runs)[0]), file = nodePath.join(folder, "vertex-run.json"), run = JSON.parse(read(file, "utf8"));
    nodeFs.writeFileSync(file, JSON.stringify({ ...run, records: run.records.concat(run.records) }));
    assert.equal(later.list()[0].steps, 2);
    later.remove(id);
    assert.deepEqual(later.list(), []);
  } finally { nodeFs.readFileSync = read; nodeFs.rmSync(root, { recursive: true, force: true }); }
});
