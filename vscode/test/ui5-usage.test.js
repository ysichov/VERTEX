"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { mappings, scan } = require("../ui5-usage");
const metadata = '<edmx:Edmx><EntitySet EntityType="X.Type" Name="GRRM_CV_Activity"/><EntitySet Name="Unmapped" EntityType="X.Other"/></edmx:Edmx>';
const source = '<sadl:dataSource type="CDS" name="ACT" binding="GRRM_CV_ACTIVITY"/><sadl:structure name="GRRM_CV_Activity" dataSource="ACT" />';
const listing = entries => '<atom:feed>' + entries.map(([kind, path]) => '<atom:entry><atom:category term="' + kind + '"/><atom:title>GRC_RM_RISK/' + path + '</atom:title></atom:entry>').join('') + '</atom:feed>';
test("metadata entity sets and SADL sources are joined by matching structure names", () => {
  assert.deepEqual(mappings(metadata, [source]), [{ entity: 'GRRM_CV_Activity', cds: 'GRRM_CV_ACTIVITY' }, { entity: 'Unmapped', cds: null }]);
});
test("bounded scan reports literal references and source lines, excluding generated files", async () => {
  const files = { '': listing([['folder','view'],['file','Component-preload.js'],['file','manifest.json']]),
    view: listing([['file','view/Main.view.xml'],['file','view/Huge.js']]),
    'manifest.json': '{}', 'view/Main.view.xml': '<View>\n<Table items="/GRRM_CV_Activity"/>\n</View>', 'view/Huge.js': 'x'.repeat(500001) };
  const result = await scan({ ui5Resource: async (_app, path) => files[path] }, 'GRC_RM_RISK', metadata, [source]);
  assert.deepEqual(result.hits.map(({entity,cds,path,line}) => ({entity,cds,path,line})), [{ entity:'GRRM_CV_Activity',cds:'GRRM_CV_ACTIVITY',path:'view/Main.view.xml',line:2 }]);
  assert.equal(result.scanned, 3); assert.equal(result.issues.length, 1); assert.equal(result.truncated, false);
  const capped = await scan({ ui5Resource: async (_app, path) => files[path] }, 'GRC_RM_RISK', metadata, [source], 1);
  assert.equal(capped.truncated, true);
});
test("debug JS is scanned in preference to its minified counterpart", async () => {
  const files = { '': listing([['file','Worklist.controller.js'],['file','Worklist-dbg.controller.js']]),
    'Worklist.controller.js': 'GRRM_CV_Activity', 'Worklist-dbg.controller.js': '\nGRRM_CV_Activity' };
  const result = await scan({ ui5Resource: async (_app, path) => files[path] }, 'GRC_RM_RISK', metadata, [source]);
  assert.equal(result.scanned, 1); assert.equal(result.hits[0].path, 'Worklist-dbg.controller.js'); assert.equal(result.hits[0].line, 2);
});
