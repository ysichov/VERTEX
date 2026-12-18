"use strict";
const { test } = require('node:test');
const assert = require('node:assert/strict');

// A request that names a class deleted since: the review is built from what is left, the class is listed, not fatal.
test('a review built from ADT lists an object the system no longer has instead of failing on it', async () => {
  const versions = require('../versions-front');
  const partsOf = versions.partsOf;
  versions.partsOf = async (api, type, name) => { if (name === 'ZCL_GONE') throw new Error('Class/Interface ZCL_GONE does not exist'); return []; };
  try {
    const api = { query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: 'A4HK900001' }] };
      if (/FROM e070 WHERE strkorr/.test(sql)) return { values: [] };
      if (/FROM e071/.test(sql)) return { values: [{ PGMID: 'R3TR', OBJECT: 'CLAS', OBJ_NAME: 'ZCL_GONE' }, { PGMID: 'R3TR', OBJECT: 'PROG', OBJ_NAME: 'ZKEPT' }] };
      if (/FROM tadir/.test(sql)) return { values: [] };
      return { values: [] };
    } };
    const payload = await require('../review-live').build(api, 'A4HK900001', () => {});
    assert.deepEqual(payload.MISSING, [{ object: 'CLAS', name: 'ZCL_GONE', reason: 'deleted since' }]);
    assert.ok(!JSON.stringify(payload).includes('MISSING'));
  } finally { versions.partsOf = partsOf; }
});

test('an object that exists and fails to read is listed with the error, and the review goes on', async () => {
  const versions = require('../versions-front');
  const partsOf = versions.partsOf;
  versions.partsOf = async () => { throw new Error('ADT is down'); };
  try {
    const api = { query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: 'A4HK900002' }] };
      if (/FROM e071/.test(sql)) return { values: [{ PGMID: 'R3TR', OBJECT: 'CLAS', OBJ_NAME: 'ZCL_HERE' }] };
      if (/FROM tadir/.test(sql)) return { values: [{ OBJ_NAME: 'ZCL_HERE' }] };
      return { values: [] };
    } };
    const payload = await require('../review-live').build(api, 'A4HK900002', () => {});
    assert.deepEqual(payload.MISSING, [{ object: 'CLAS', name: 'ZCL_HERE', reason: 'ADT is down' }]);
  } finally { versions.partsOf = partsOf; }
});

test('a part whose versions ADT will not give is listed in the words of SAP, and the review goes on', async () => {
  const versions = require('../versions-front');
  const saved = { partsOf: versions.partsOf, partOf: versions.partOf };
  versions.partsOf = async (api, type, name) => [{ name, part_type: type === 'DTEL' ? 'DTED' : 'REPS', unit: '' }];
  versions.partOf = async (api, type, name) => ({ url: '/x/' + name, include: '' });
  try {
    const api = { query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: 'A4HK900003' }] };
      if (/FROM e071/.test(sql)) return { values: [{ PGMID: 'R3TR', OBJECT: 'DTEL', OBJ_NAME: 'ZDE' }, { PGMID: 'R3TR', OBJECT: 'PROG', OBJ_NAME: 'ZP' }] };
      return { values: [] };
    }, revisions: async url => { if (url === '/x/ZDE') throw new Error('Request version for DTEL is not supported'); return []; } };
    const payload = await require('../review-live').build(api, 'A4HK900003', () => {});
    // ZP has no version at all: it is listed too, not dropped without a word.
    // Without VERTEX's ABAP on the system the data element says what it needs.
    assert.deepEqual(payload.MISSING, [{ object: 'DTEL', name: 'ZDE', reason: versions.NEEDS_BACKEND },
      { object: 'PROG', name: 'ZP', reason: 'no version of this part, and no active state' }]);
  } finally { Object.assign(versions, saved); }
});

test("a data element ADT keeps no versions of is reviewed from VRSD and the text VERTEX's ABAP gives", async () => {
  const versions = require('../versions-front');
  const saved = { partsOf: versions.partsOf, partOf: versions.partOf };
  versions.partsOf = async (api, type, name) => [{ name, part_type: 'DTED', unit: '' }];
  versions.partOf = async (api, type, name) => ({ url: '/x/' + name, include: '' });
  try {
    const texts = { '': ['Data type         : CHAR', 'Length            : 000040'], '00001': ['Data type         : CHAR', 'Length            : 000030'] };
    const api = { query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: 'A4HK900004', TRSTATUS: 'D' }] };
      if (/FROM e071/.test(sql)) return { values: [{ PGMID: 'R3TR', OBJECT: 'DTEL', OBJ_NAME: 'ZDE2' }] };
      if (/FROM vrsd/.test(sql)) return { values: [{ VERSNO: '00000', KORRNUM: 'A4HK900004', AUTHOR: 'DEV', DATUM: '20261029', ZEIT: '120000' },
        { VERSNO: '00001', KORRNUM: 'A4HK900001', AUTHOR: 'OLD', DATUM: '20261001', ZEIT: '100000' }] };
      return { values: [] };
    }, revisions: async () => { throw new Error('Request version for DTEL is not supported'); },
    ddicVersions: async () => true, ddicVersion: async (type, name, versno) => texts[versno] };
    const payload = await require('../review-live').build(api, 'A4HK900004', () => {});
    assert.deepEqual(payload.MISSING, []);
    assert.deepEqual(payload.HUNKS.map(h => [h.OBJTYPE, h.OBJ_NAME, h.CHANGE_KIND]), [['DTED', 'ZDE2', 'changed']]);
    assert.deepEqual(payload.DIFF_DATA[0].DIFF.filter(o => o.OP !== '=').map(o => o.OP + o.TEXT),
      ['-Length            : 000030', '+Length            : 000040']);
  } finally { Object.assign(versions, saved); }
});

test("a data element never versioned is the request's new object, reviewed from its active state", async () => {
  const versions = require('../versions-front');
  const saved = { partsOf: versions.partsOf, partOf: versions.partOf };
  versions.partsOf = async (api, type, name) => [{ name, part_type: 'DTED', unit: '' }];
  versions.partOf = async (api, type, name) => ({ url: '/x/' + name, include: '' });
  try {
    const api = { query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: 'A4HK900005', TRSTATUS: 'R' }] };
      if (/FROM e071/.test(sql)) return { values: [{ PGMID: 'R3TR', OBJECT: 'DTEL', OBJ_NAME: 'ZNEW' }] };
      return { values: [] };
    }, revisions: async () => { throw new Error('Request version for DTEL is not supported'); },
    ddicVersions: async () => true, ddicVersion: async (type, name, versno) => versno ? [] : ['Data type         : CHAR'] };
    const payload = await require('../review-live').build(api, 'A4HK900005', () => {});
    assert.deepEqual(payload.MISSING, []);
    assert.deepEqual(payload.HUNKS.map(h => [h.OBJ_NAME, h.CHANGE_KIND, h.VERSNO_NEW, h.VERSNO_OLD]), [['ZNEW', 'added', '99998', '00000']]);
  } finally { Object.assign(versions, saved); }
});

test("review skips unknown keys and continues after a program lookup fails", async () => {
  const versions = require('../versions-front');
  const partsOf = versions.partsOf, opened = [];
  versions.partsOf = async (api, type, name) => { opened.push(name); return []; };
  try {
    const api = { query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: 'A4HK900001' }] };
      if (/FROM e071/.test(sql)) return { values: [
        { PGMID: 'R3TR', OBJECT: 'TEXT', OBJ_NAME: 'ZTEXT' },
        { PGMID: 'R3TR', OBJECT: 'PROG', OBJ_NAME: 'ZBAD' },
        { PGMID: 'R3TR', OBJECT: 'CLAS', OBJ_NAME: 'ZKEPT' }] };
      if (/FROM trdir/.test(sql)) throw new Error('lookup failed');
      return { values: [] };
    } };
    const payload = await require('../review-live').build(api, 'A4HK900001', () => {});
    assert.deepEqual(opened, ['ZKEPT']);
    assert.deepEqual(payload.MISSING, [{ object: 'PROG', name: 'ZBAD', reason: 'lookup failed' }]);
  } finally { versions.partsOf = partsOf; }
});
