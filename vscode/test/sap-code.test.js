"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createRepository, revision, adtPath, sourcePath } = require("../sap-code");

function fixture(kind = "PROG") {
  const type = { PROG: "PROG/P", CLAS: "CLAS/OC", FUNC: "FUGR/FF" }[kind];
  const calls = [], events = [];
  const url = kind === "PROG" ? "/sap/bc/adt/programs/programs/ztest"
    : kind === "CLAS" ? "/sap/bc/adt/oo/classes/ztest" : "/sap/bc/adt/functions/groups/zgroup/fmodules/ztest";
  let active = "original", working = active, exists = true, localLock = true;
  const client = {
    tadir: [],
    async runQuery(sql) { return { values: /FROM tadir/i.test(sql) ? client.tadir : [] }; },
    async searchObject(query, filter) {
      calls.push(["search", query, filter]);
      if (filter === "DEVC/K" && query !== "$TMP" && query !== "Z_RIG") return [];
      if (filter === "DEVC/K" || filter === "FUGR/F") {
        return [{ "adtcore:name": query, "adtcore:type": filter, "adtcore:uri": "/sap/bc/adt/packages/local", "adtcore:packageName": "$TMP" }];
      }
      return exists && filter === type ? [{ "adtcore:name": "ZTEST", "adtcore:type": type,
        "adtcore:uri": url, "adtcore:packageName": "$TMP" }] : [];
    },
    async objectStructure() { return { metaData: { "abapsource:sourceUri": "source/main" }, includes: kind === "CLAS"
      ? [{ "class:includeType": "main", "abapsource:sourceUri": "source/main" },
        { "class:includeType": "testclasses", "abapsource:sourceUri": "includes/testclasses" }] : [] }; },
    async getObjectSource(path, options) { calls.push(["read", options.version, path]); return options.version === "workingArea" ? working : active; },
    async createObject(options) { calls.push(["create", options]); if (exists) { throw Error("Already exists"); } exists = true; },
    async lock(path) { calls.push(["lock", path]); return { LOCK_HANDLE: "handle", IS_LOCAL: localLock ? "X" : "", CORRNR: "" }; },
    async syntaxCheck(...args) { calls.push(["check", ...args]); return []; },
    async setObjectSource(path, source, handle, transport) { calls.push(["write", path, handle, transport]); working = source; },
    async activate() { calls.push(["activate"]); active = working; return { success: true, messages: [] }; },
    async unLock(...args) { calls.push(["unlock", ...args]); },
    async logout() { calls.push(["logout"]); }
  };
  const repo = createRepository({ client, systemId: "DEV:100:USER", emit: e => events.push(e) });
  return { client, calls, events, repo, url, setActive: v => { active = v; working = v; },
    setWorking: v => { working = v; }, localLock: value => { localLock = value; }, absent: () => { exists = false; }, present: () => { exists = true; } };
}

test("UI5 resource reader uses the ADT filestore with encoded BSP path", async () => {
  const { repo, client } = fixture();
  client.httpClient = { request: async (path, options) => {
    assert.equal(path, "/sap/bc/adt/filestore/ui5-bsp/objects/GRC_RM_RISK%2Fi18n%2Fi18n.properties/content");
    assert.equal(options.method, "GET");
    return { body: "appTitle=Manage Risks" };
  } };
  assert.equal(await repo.ui5Resource("GRC_RM_RISK", "i18n/i18n.properties"), "appTitle=Manage Risks");
  await assert.rejects(repo.ui5Resource("GRC_RM_RISK", "../secret.txt"), /Invalid BSP/);
});

test("BSP navigator reads manifest identity and expands folders lazily", async () => {
  const { repo, client } = fixture();
  const requests = [];
  client.httpClient = { request: async path => {
    requests.push(path);
    const key = decodeURIComponent(path.split('/objects/')[1].split('/content')[0]);
    if (key === 'ZAPP/manifest.json') return { body: '{"sap.app":{"id":"example.app"}}' };
    const entries = key === 'ZAPP/' ? [['folder', 'ZAPP/view'], ['file', 'ZAPP/manifest.json']]
      : [['file', 'ZAPP/view/Main.view.xml']];
    return { body: '<atom:feed>' + entries.map(([type, title]) => '<atom:entry><atom:category term="' + type + '"/><atom:title>' + title + '</atom:title></atom:entry>').join('') + '</atom:feed>' };
  } };
  const root = await repo.objectNavigator('ZAPP', 'BSP');
  assert.equal(root[0].description, 'example.app');
  assert.deepEqual(root[1].expand, { name: 'ZAPP', type: 'BSP', node: 'view' });
  assert.equal(requests.length, 2);
  const folder = await repo.objectNavigator('ZAPP', 'BSP', 'view');
  assert.deepEqual(folder[0].open, { name: 'ZAPP', type: 'BSP', path: 'view/Main.view.xml' });
});

test("BSP navigator search opens a matching file at its line", async () => {
  const { repo, client } = fixture();
  client.httpClient = { request: async path => {
    const key = decodeURIComponent(path.split('/objects/')[1].split('/content')[0]);
    return { body: key === 'GRC_RM_RISK/' ? '<atom:feed><atom:entry><atom:category term="file"/><atom:title>GRC_RM_RISK/i18n.properties</atom:title></atom:entry></atom:feed>' : 'title=Risk\nlabel=Manage Risks' };
  } };
  const request = { query: 'Manage Risks', paths: [{ path: '', type: 'folder' }] };
  const tree = await repo.objectNavigator('GRC_RM_RISK', 'BSP', 'find64:' + Buffer.from(JSON.stringify(request)).toString('base64url'));
  assert.deepEqual(tree[1].open, { name: 'GRC_RM_RISK', type: 'BSP', path: 'i18n.properties', line: 2 });
});

test("BSP OData expansion uses registered Gateway classes and SADL CDS sources", async () => {
  const { repo, client } = fixture();
  client.runQuery = async sql => {
    if (sql.includes('/iwbep/i_mgw_srh')) return { values: [{ TECHNICAL_NAME: 'Z_SRV', VERSION: '0001', CLASS_NAME: 'ZCL_DPC' }] };
    if (sql.includes('/iwbep/i_mgw_srg')) return { values: [{ MODEL_TECH_NAME: 'Z_MDL', MODEL_VERSION: '0001' }] };
    if (sql.includes('/iwbep/i_mgw_ohd')) return { values: [{ CLASS_NAME: 'ZCL_MPC' }] };
    return { values: [] };
  };
  client.searchObject = async (query, filter) => [{ 'adtcore:name': query, 'adtcore:type': filter, 'adtcore:uri': '/sap/bc/adt/oo/classes/' + query.toLowerCase() }];
  client.getObjectSource = async () => '<sadl:dataSource type="CDS" name="Z_CDS" binding="Z_CDS" />';
  const tree = await repo.objectNavigator('ZAPP', 'BSP', 'odata:Z_SRV');
  assert.deepEqual(tree[0].children[0].children.map(c => c.label), ['ZCL_DPC', 'ZCL_MPC']);
  assert.deepEqual(tree[0].children.find(c => c.label === 'CDS from SADL model').children[0].open, { name: 'Z_CDS', type: 'DDLS' });
});

test('package Metrics discovery includes programs but not standalone includes',async()=>{
  const {repo,client}=fixture();
  client.nodeContents=async()=>({nodes:[
    {OBJECT_TYPE:'CLAS/OC',OBJECT_NAME:'ZCL_A'},
    {OBJECT_TYPE:'PROG/P',OBJECT_NAME:'ZREP'},
    {OBJECT_TYPE:'PROG/I',OBJECT_NAME:'ZINC'}]});
  assert.deepEqual(await repo.packageObjects('ZPACK'),[
    {object_name:'ZCL_A',object_type:'CLAS'},
    {object_name:'ZREP',object_type:'PROG'}]);
});
async function change(f) {
  const read = await f.repo.execute("read_sap_object", { object_type: "PROG", object_name: "ZTEST" });
  return f.repo.execute("modify_sap_object", { object_type: "PROG", object_name: "ZTEST",
    base_revision: read.revision, source: "replacement" });
}
test('analysis source reader fetches one version and caches metadata and requested includes', async () => {
  const f = fixture('CLAS');
  let structures = 0;
  const original = f.client.objectStructure;
  f.client.objectStructure = async (...args) => { structures++; return original(...args); };
  const read = f.repo.analysisReader();
  await read({ object_name: 'ZTEST', object_type: 'CLAS' });
  await read({ object_name: 'ZTEST', object_type: 'CLAS' });
  assert.equal(structures, 1);
  assert.equal(f.calls.filter(c => c[0] === 'search').length, 1);
  assert.deepEqual(f.calls.filter(c => c[0] === 'read').map(c => c[1]), ['active']);
  await read({ object_name: 'ZTEST', object_type: 'CLAS', include: 'testclasses' });
  assert.equal(structures, 1);
  assert.equal(f.calls.filter(c => c[0] === 'read').length, 2);
});
test('program text elements use the ADT text endpoint', async () => {
  const f = fixture();
  f.client.getTextElements = async (url, category) => {
    f.calls.push(['texts', url, category]);
    return { textElements: [{ id: 'P_CLEAN', text: 'CLEAN - baseline calculation' }] };
  };
  assert.deepEqual((await f.repo.textElements('ZTEST', 'selections')).textElements,
    [{ id: 'P_CLEAN', text: 'CLEAN - baseline calculation' }]);
  assert.deepEqual(f.calls.at(-1), ['texts', '/sap/bc/adt/textelements/programs/ztest', 'selections']);
});
test('value origin reads only the configured pipeline for one scenario', async () => {
  const f = fixture(), seen = [];
  f.client.httpClient = { async request(url, options) {
    seen.push([url, options]);
    return { body: JSON.stringify({ rows: [{ STEP_NO: '20', MODIFIER_CLASS: 'zcl_mod_tax' },
      { STEP_NO: '10', MODIFIER_CLASS: 'zcl_mod_fuel' }] }) };
  } };
  const result = await f.repo.execute('read_value_origin_pipeline', { scenario: 'pipeline' });
  assert.deepEqual(result, { table: 'ZLOG_PIPELINE', scenario: 'PIPELINE', steps: [
    { step_no: 10, modifier_class: 'ZCL_MOD_FUEL' }, { step_no: 20, modifier_class: 'ZCL_MOD_TAX' }
  ] });
  assert.equal(seen[0][0], '/sap/bc/adt/vertex/table/ZLOG_PIPELINE?rows=100&f1=SCENARIO_ID&s1=I&o1=EQ&l1=PIPELINE');
  assert.equal(seen[0][1].method, 'GET');
});
test("activation runs after releasing the editing lock and can recover a saved draft", async () => {
  const f = fixture();
  let locked = false;
  const lock = f.client.lock, unlock = f.client.unLock, activate = f.client.activate;
  f.client.lock = async (...args) => { locked = true; return lock(...args); };
  f.client.unLock = async (...args) => { locked = false; return unlock(...args); };
  f.client.activate = async () => {
    assert.equal(locked, false, "activation must not collide with our own lock");
    assert.equal(f.client.stateful, "stateless");
    throw Error("Activation unavailable");
  };
  const draft = await change(f);
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /source was written/);
  f.client.activate = activate;
  const retry = await f.repo.execute("modify_sap_object", { object_type: "PROG", object_name: "ZTEST",
    base_revision: draft.base_revision, source: draft.source });
  await f.repo.apply(retry.change_id, { source: retry.source });
  assert.equal(f.calls.filter(c => c[0] === "write").length, 1);
});
test("failed unlock prevents activation", async () => {
  const f = fixture(), draft = await change(f);
  f.client.unLock = async () => { throw Error("Unlock failed"); };
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /Unlock failed/);
  assert.equal(f.calls.some(c => c[0] === "activate"), false);
});
test("working source changed after unlock is not activated", async () => {
  const f = fixture(), draft = await change(f);
  f.client.unLock = async () => { f.setWorking("another editor"); };
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /changed before activation/);
  assert.equal(f.calls.some(c => c[0] === "activate"), false);
});
test("SAP trimming empty lines at EOF after a save does not block activation", async () => {
  const f = fixture(), draft = await change(f);
  f.client.setObjectSource = async () => { f.setWorking(draft.source + "\r\n  \r\n"); };
  const result = await f.repo.apply(draft.change_id, { source: draft.source });
  assert.equal(result.activated, true);
  assert.equal(result.revision, revision(draft.source));
});
test("a delayed working source read is retried before activation", async () => {
  const f = fixture(), draft = await change(f);
  const read = f.client.getObjectSource;
  let stale = true;
  f.client.getObjectSource = async (path, options) => {
    if (options.version === "workingArea" && f.calls.some(call => call[0] === "write") && stale) {
      stale = false; return "original";
    }
    return read(path, options);
  };
  const result = await f.repo.apply(draft.change_id, { source: draft.source });
  assert.equal(result.activated, true);
  assert.equal(f.calls.filter(call => call[0] === "activate").length, 1);
});
test("$TMP object saves without a transport even if SAP lock omits IS_LOCAL", async () => {
  const f = fixture();
  f.localLock(false);
  const draft = await change(f);
  await f.repo.apply(draft.change_id, { source: draft.source, transport: "" });
  assert.deepEqual(f.calls.find(c => c[0] === "write").slice(2), ["handle", ""]);
});
test("known inactive source is activated without a duplicate write", async () => {
  const f = fixture();
  const draft = await change(f);
  f.setWorking(draft.source);
  await f.repo.apply(draft.change_id, { source: draft.source });
  assert.equal(f.calls.filter(c => c[0] === "write").length, 0);
  assert.equal(f.calls.filter(c => c[0] === "activate").length, 1);
});
test("existing inactive edits are read, reviewed and can be saved", async () => {
  const f = fixture();
  f.setWorking("previous inactive edits");
  const read = await f.repo.execute("read_sap_object", { object_type: "PROG", object_name: "ZTEST" });
  assert.equal(read.source, "previous inactive edits");
  assert.equal(read.active_revision, revision("original"));
  const draft = await change(f);
  assert.equal(draft.original_source, read.source);
  await f.repo.apply(draft.change_id, { source: "manually edited replacement" });
  assert.equal(f.calls.filter(c => c[0] === "write").length, 1);
});
test("inactive edits changed after opening prevent preparing a stale review", async () => {
  const f = fixture();
  const read = await f.repo.execute("read_sap_object", { object_type: "PROG", object_name: "ZTEST" });
  f.setWorking("another editor");
  await assert.rejects(f.repo.execute("modify_sap_object", { object_type: "PROG", object_name: "ZTEST",
    base_revision: read.revision, source: "replacement" }), /Source changed in SAP/);
  assert.equal(f.calls.some(c => c[0] === "write"), false);
});
test("matching inactive target does not bypass an active version conflict", async () => {
  const f = fixture(), draft = await change(f);
  f.setActive("another activation");
  f.setWorking(draft.source);
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /changed since preview/);
  assert.equal(f.calls.some(c => c[0] === "write" || c[0] === "activate"), false);
});
for (const kind of ["PROG", "CLAS", "FUNC"]) {
  test(kind + " resolves by exact type/name and returns full source + revision", async () => {
    const f = fixture(kind);
    const result = await f.repo.execute("read_sap_object", { object_type: kind, object_name: "ztest" });
    assert.equal(result.source, "original");
    assert.equal(result.revision, revision("original"));
    assert.equal(result.source_url, f.url + "/source/main");
    assert.equal(f.calls.filter(c => c[0] === "write").length, 0);
  });
}
test("function module read falls back to an unfiltered exact FUGR search", async () => {
  const f = fixture("FUNC"), search = f.client.searchObject;
  f.client.searchObject = async (query, filter) => {
    if (filter === "FUGR/FF") return [];
    if (filter === undefined) return [{ "adtcore:name": "SAPGUI_PROGRESS_INDICATOR", "adtcore:type": "FUGR/I",
      "adtcore:uri": f.url, "adtcore:packageName": "SABP" }];
    return search(query, filter);
  };
  const result = await f.repo.execute("read_sap_object", { object_type: "FUNC", object_name: "SAPGUI_PROGRESS_INDICATOR" });
  assert.equal(result.object_type, "FUNC");
  assert.equal(result.object_name, "SAPGUI_PROGRESS_INDICATOR");
  assert.equal(result.source, "original");
});
test("function module search finds a module indexed outside FUGR/FF", async () => {
  const f = fixture("FUNC"), search = f.client.searchObject, filters = [];
  f.client.searchObject = async (query, filter) => {
    filters.push(filter);
    if (filter === "FUGR/FF") return [];
    if (filter === undefined) return [{ "adtcore:name": "FIMA_DAYS_AND_MONTHS_AND_YEARS", "adtcore:type": "FUGR/I",
      "adtcore:uri": "/sap/bc/adt/functions/groups/fima/fmodules/fima_days_and_months_and_years",
      "adtcore:packageName": "FIMA" }];
    return search(query, filter);
  };
  const result = await f.repo.execute("search_sap_objects", { query: "FIMA_DAYS_AND_MONTHS_AND_YEARS" });
  assert.deepEqual(result.objects.map(object => [object.object_type, object.object_name]),
    [["FUNC", "FIMA_DAYS_AND_MONTHS_AND_YEARS"]]);
  assert.ok(filters.includes(undefined));
});
test("package search returns DEVC results", async () => {
  const f = fixture();
  const result = await f.repo.execute("search_sap_objects", { query: "Z_RIG", object_type: "DEVC" });
  assert.deepEqual(result.objects.map(object => [object.object_type, object.object_name]), [["DEVC", "Z_RIG"]]);
  assert.deepEqual(f.calls.filter(call => call[0] === "search"), [["search", "Z_RIG", "DEVC/K"]]);
});
test("a second SAP search waits for the first instead of reporting a busy session", async () => {
  const f = fixture();
  let release;
  const firstGate = new Promise(resolve => { release = resolve; });
  const search = f.client.searchObject;
  let calls = 0;
  f.client.searchObject = async (...args) => {
    if (++calls === 1) await firstGate;
    return search(...args);
  };
  const first = f.repo.execute("search_sap_objects", { query: "ZTEST", object_type: "PROG" });
  const second = f.repo.execute("search_sap_objects", { query: "ZTEST", object_type: "PROG" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  release();
  const results = await Promise.all([first, second]);
  assert.equal(calls, 2);
  assert.equal(results[1].objects[0].object_name, "ZTEST");
});
test("class includes use their discovered source URL", async () => {
  const f = fixture("CLAS");
  const result = await f.repo.execute("read_sap_object", { object_type: "CLAS", object_name: "ZTEST", include: "testclasses" });
  assert.equal(result.source_url, f.url + "/includes/testclasses");
});
test("no exact search match does not read another object", async () => {
  const f = fixture();
  await assert.rejects(f.repo.execute("read_sap_object", { object_type: "PROG", object_name: "ZMISSING" }), /not found/);
  assert.equal(f.calls.filter(c => c[0] === "read").length, 0);
});
test("prepare never writes and application checks under lock, writes, activates, verifies and unlocks", async () => {
  const f = fixture(), draft = await change(f);
  assert.equal(f.calls.some(c => c[0] === "write" || c[0] === "lock"), false);
  f.calls.length = 0;
  const result = await f.repo.apply(draft.change_id, { source: draft.source });
  assert.equal(result.activated, true);
  assert.deepEqual(f.calls.map(c => c[0]), ["search", "lock", "read", "read", "check", "write", "unlock", "read", "activate", "read", "logout"]);
  assert.equal(f.client.stateful, "stateless");
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /not ready/);
});
for (const area of ["active", "working"]) {
  test("changed " + area + " source aborts with no overwrite and releases lock", async () => {
    const f = fixture(), draft = await change(f);
    if (area === "active") { f.setActive("another editor"); } else { f.setWorking("unsaved SAP draft"); }
    await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /changed since preview/);
    assert.equal(f.calls.some(c => c[0] === "write"), false);
    assert.equal(f.calls.some(c => c[0] === "unlock"), true);
  });
}
test("syntax failure never writes; SAP lock failure never tries to unlock another user's lock", async () => {
  const f = fixture(), draft = await change(f);
  f.client.syntaxCheck = async () => [{ severity: "E", line: 2, text: "Syntax error" }];
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /Syntax check failed/);
  assert.equal(f.calls.some(c => c[0] === "write"), false);
  f.calls.length = 0;
  f.client.lock = async () => { throw Error("Locked by another user"); };
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /another user/);
  assert.equal(f.calls.some(c => c[0] === "unlock"), false);
});
test("failed activation is reported as a saved source, never automatically retried", async () => {
  const f = fixture(), draft = await change(f);
  f.client.activate = async () => ({ success: false, messages: [{ shortText: "Dependency error" }] });
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /saved inactive/);
  assert.equal(f.repo.draft(draft.change_id).state, "needs-inspection");
  assert.equal(f.calls.some(c => c[0] === "unlock"), true);
});
test("network failure on write leaves an uncertain state and prevents duplicate write", async () => {
  const f = fixture(), draft = await change(f);
  f.client.setObjectSource = async () => { throw Error("Connection reset"); };
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /write was attempted/);
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /not ready/);
});
for (const kind of ["PROG", "CLAS", "FUNC"]) {
  test("create " + kind + " is deferred until apply with the right parent and type", async () => {
    const f = fixture(kind); f.absent();
    const draft = await f.repo.execute("create_sap_object", { object_type: kind, object_name: "ZTEST",
      package: "$TMP", function_group: "ZGROUP", source: "new source", description: "Test" });
    assert.equal(f.calls.some(c => c[0] === "create"), false);
    await f.repo.apply(draft.change_id, { source: draft.source });
    const options = f.calls.find(c => c[0] === "create")[1];
    assert.equal(options.parentName, kind === "FUNC" ? "ZGROUP" : "$TMP");
    assert.equal(options.objtype, { PROG: "PROG/P", CLAS: "CLAS/OC", FUNC: "FUGR/FF" }[kind]);
  });
}
test("same-name object created after preview cannot be overwritten", async () => {
  const f = fixture(); f.absent();
  const draft = await f.repo.execute("create_sap_object", { object_type: "PROG", object_name: "ZTEST", package: "$TMP", description: "Test", source: "new" });
  f.present();
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /Already exists/);
  assert.equal(f.calls.some(c => c[0] === "write"), false);
});
test("transport is sent with write; source verification failure is not reported as success", async () => {
  const f = fixture(), draft = await change(f);
  f.client.activate = async () => ({ success: true, messages: [] });
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source, transport: "DEVK900001" }), /active source differs/);
  assert.equal(f.calls.find(c => c[0] === "write")[3], "DEVK900001");
});
test("credentials cannot be redirected by a source URI", () => {
  assert.throws(() => adtPath("https://other.invalid/source"), /outside/);
  assert.throws(() => adtPath("//other.invalid/source"), /outside/);
  assert.throws(() => adtPath("../../../../outside", "/sap/bc/adt/x"), /outside/);
  assert.throws(() => sourcePath({ metaData: {} }, "/sap/bc/adt/programs/x"), /did not expose/);
});
test("invalid bounds and missing revisions fail before writes", async () => {
  const f = fixture();
  await assert.rejects(f.repo.execute("search_sap_objects", { query: "Z*", limit: Infinity }), /limit/);
  await assert.rejects(f.repo.execute("modify_sap_object", { object_type: "PROG", object_name: "ZTEST", source: "x" }), /base_revision/);
  await assert.rejects(f.repo.execute("apply", {}), /Unknown/);
  assert.equal(f.calls.length, 0);
});

test("where-used counts a place inside a class method from where SAP says the method starts", async () => {
  const mapped = [];
  const client = {
    async usageReferences() { return [{ objectIdentifier: "ABAPFULLNAME;ZCL_A" }, { objectIdentifier: "" }]; },
    async usageReferenceSnippets(used) {
      assert.equal(used.length, 1);
      return [{ objectIdentifier: "ABAPFULLNAME;ZCL_A", snippets: [
        { content: "show_source( ).", description: "", uri: { uri: "/sap/bc/adt/oo/classes/zcl_a/source/main", type: "CLAS/OM", name: "RUN",
          start: { line: 3, column: 4 }, end: { line: 3, column: 15 } } },
        { content: "show_source( ).", description: "", uri: { uri: "/sap/bc/adt/oo/classes/zcl_a/source/main", type: "CLAS/OM", name: "RUN",
          start: { line: 5, column: 4 }, end: { line: 5, column: 15 } } },
        { content: "PERFORM x.", description: "", uri: { uri: "/sap/bc/adt/programs/programs/zp/source/main",
          start: { line: 12, column: 2 }, end: { line: 12, column: 9 } } }] }];
    },
    async fragmentMappings(url, type, name) { mapped.push([url, type, name]); return { uri: url, line: 100, column: 2 }; }
  };
  const places = await createRepository({ client, systemId: "S" }).whereUsed("/sap/bc/adt/oo/classes/zcl_b/source/main", 7, 9);
  assert.deepEqual(mapped, [["/sap/bc/adt/oo/classes/zcl_a/source/main", "CLAS/OM", "RUN"]]);
  assert.deepEqual(places.map(p => [p.uri, p.line, p.column, p.end_line]), [
    ["/sap/bc/adt/oo/classes/zcl_a/source/main", 102, 4, 102],
    ["/sap/bc/adt/oo/classes/zcl_a/source/main", 104, 4, 104],
    ["/sap/bc/adt/programs/programs/zp/source/main", 12, 2, 12]]);
});

test("a source of any size is sent to SAP, as Eclipse sends it, and only one analysis runs at a time", async () => {
  const sent = [];
  let release;
  const client = { async codeCompletionElement(...args) { sent.push(args); await new Promise(resolve => { release = resolve; }); return { name: "X" }; } };
  const repo = createRepository({ client, systemId: "S" });
  const first = repo.elementInfo("/sap/bc/adt/programs/programs/zbig/source/main", "a\n".repeat(150000), 1, 0);
  await assert.rejects(() => repo.elementInfo("/sap/bc/adt/programs/programs/zok/source/main", "a\nb", 2, 0), /still analysing/);
  release();
  assert.deepEqual(await first, { name: "X" });
  assert.equal(sent.length, 1);
});

test("a click on a name waits for the analysis already running, a hover does not", async () => {
  const order = [];
  let release;
  const client = {
    async codeCompletionElement() { order.push("hover start"); await new Promise(resolve => { release = resolve; }); order.push("hover end"); return { name: "X" }; },
    async findDefinition() { order.push("definition"); return { url: "/u", line: 1, column: 0 }; }
  };
  const repo = createRepository({ client, systemId: "S" }), url = "/sap/bc/adt/programs/programs/zok/source/main";
  const hover = repo.elementInfo(url, "a\nb", 1, 0);
  await assert.rejects(() => repo.elementInfo(url, "a\nb", 2, 0), /still analysing/, "a second hover is refused");
  const click = repo.definition(url, "a\nb", 1, 0, 1);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(order, ["hover start"], "the click is not made while the hover runs, and is not refused");
  release();
  await hover;
  assert.deepEqual(await click, { url: "/u", line: 1, column: 0 });
  assert.deepEqual(order, ["hover start", "hover end", "definition"], "it is made once the hover is done");
});

test("a data preview statement goes in lines of at most 200 characters, broken outside literals", () => {
  const { dataPreviewLines } = require("../sap-code");
  const sql = "SELECT " + Array.from({ length: 20 }, (_, i) => "t0~field_" + i + " AS t0_field_" + i).join(", ")
    + " FROM sflight AS t0 WHERE t0~carrid = 'A B  C' AND t0~text LIKE 'it''s %'";
  const lines = dataPreviewLines(sql).split("\r\n");
  assert.ok(lines.length > 1 && lines.every(line => line.length <= 200), lines.map(line => line.length).join(", "));
  assert.ok(lines.some(line => line.includes("'A B  C'")) && lines.some(line => line.includes("'it''s %'")));
});

test("write failure and lost lock report the object and cause without retry", async () => {
  const f = fixture(), draft = await change(f);
  let writes = 0;
  f.client.setObjectSource = async () => { writes++; throw Error("connection ended"); };
  f.client.unLock = async () => { throw Error("session gone"); };
  await assert.rejects(f.repo.apply(draft.change_id, { source: draft.source }), /^Error: The lock on ZTEST was lost: connection ended/);
  assert.equal(writes, 1);
});

test("over RFC a source above vertex.rfc.maxAnalysedLines is not sent, and one that dumped is not sent again", async () => {
  const sent = [];
  let dump = true;
  const client = { async findDefinition(...args) {
    sent.push(args);
    if (dump) { dump = false; throw new Error('RFC call to SADT_REST_RFC_ENDPOINT failed: {"codeString":"RFC_ABAP_RUNTIME_FAILURE"}'); }
    return { url: "/u", line: 1, column: 0 };
  } };
  let limit = 2;
  const repo = createRepository({ client, systemId: "S", rfc: { maxLines: () => limit } });
  const big = "/sap/bc/adt/oo/classes/zbig/source/main", small = "/sap/bc/adt/oo/classes/zsmall/source/main";
  await assert.rejects(repo.definition(big, "a\nb\nc", 1, 0, 1), error => error.code === "VERTEX_SOURCE_NOT_SENT");
  assert.equal(sent.length, 0);
  limit = 0;
  await assert.rejects(repo.definition(big, "a\nb\nc", 1, 0, 1), /RFC_ABAP_RUNTIME_FAILURE/);
  await assert.rejects(repo.elementInfo(big + "#start=1,0", "a", 1, 0), error => error.code === "VERTEX_SOURCE_NOT_SENT");
  assert.deepEqual(await repo.definition(small, "a", 1, 0, 1), { url: "/u", line: 1, column: 0 });
  assert.equal(sent.length, 2);
});

test("over HTTP the RFC line limit does not apply", async () => {
  const client = { async findDefinition() { return { url: "/u", line: 1, column: 0 }; } };
  const repo = createRepository({ client, systemId: "S" });
  assert.equal((await repo.definition("/x", "a\nb\nc", 1, 0, 1)).line, 1);
});

test("abaplint finds a definition inside one SAP source that is not sent", async () => {
  const { resolveSource } = require("../local-navigation");
  const text = "CLASS zcl_x DEFINITION PUBLIC.\n  PUBLIC SECTION.\n    METHODS run.\n    METHODS go.\nENDCLASS.\nCLASS zcl_x IMPLEMENTATION.\n  METHOD run.\n    go( ).\n  ENDMETHOD.\n  METHOD go.\n  ENDMETHOD.\nENDCLASS.";
  const vscode = { Range: function (a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; },
    Location: function (uri, range) { this.uri = uri; this.range = range; } };
  const document = { uri: "u", getText: () => text };
  const found = await resolveSource(vscode, document, { line: 7, character: 5 }, "CLAS", "ZCL_X");
  assert.equal(found.target.range.start.line, 9);
});

test("an exact name is looked up in TADIR, so a table the ADT search leaves out is found", async () => {
  const f = fixture();
  f.client.searchObject = async () => [];
  f.client.tadir = [{ object: "TABL", obj_name: "ZTEST_MOVE", devclass: "$TMP" }];
  const result = await f.repo.execute("search_sap_objects", { query: "ZTEST_MOVE" });
  assert.deepEqual(result.objects.map(object => [object.object_type, object.object_name, object.package]), [["TABL", "ZTEST_MOVE", "$TMP"]]);
  let asked = "";
  f.client.runQuery = async sql => { asked = sql; return { values: [{ object: "TABL", obj_name: "ZTEST_MOVE" }] }; };
  f.client.searchObject = async (query, filter) => filter === "PROG/P" ? [{ "adtcore:name": "ZTEST_MOVE_DATA", "adtcore:type": "PROG/P", "adtcore:uri": "/sap/bc/adt/programs/programs/ztest_move_data" }] : [];
  const both = await f.repo.execute("search_sap_objects", { query: "ZTEST_MOV*" });
  assert.match(asked, /obj_name LIKE 'ZTEST#_MOV%' ESCAPE '#'/);
  assert.deepEqual(both.objects.map(object => object.object_name).sort(), ["ZTEST_MOVE", "ZTEST_MOVE_DATA"]);
});

test("direct SAP search includes function groups in TADIR",async()=>{
  const f=fixture();
  f.client.searchObject=async()=>[];
  f.client.runQuery=async sql=>({values:sql.includes("'FUGR'")?[{OBJECT:"FUGR",OBJ_NAME:"ZHR_FG_0014",DEVCLASS:"ZHR"}]:[]});
  const result=await f.repo.execute("search_sap_objects",{query:"ZHR_FG_0014"});
  assert.equal(result.objects[0].object_type,"FUGR");
});
