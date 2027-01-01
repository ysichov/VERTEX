"use strict";
const { test } = require('node:test');
const assert = require('node:assert/strict');
// The flow's own markup - the view toggle and the diagram toolbar - belongs
// to the shared script, so that is where a test looks for it.
const flowView = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'org.vertex.abap.ui', 'resources', 'vertex-flow.js'), 'utf8');
const { analyze, statements } = require('../value-origin');
const { tokenize } = require('../value-origin-tokens');
// Statements as production has them: abaplint's, with the parentheses of its calls marked (value-origin-linter).
const { parseSource, parsedTokens } = require('../value-origin-linter');
const parsedStatements = source => parseSource({ objectType: 'PROG', name: source.id, objectName: source.id, ...source }).source.aceStatements;
const { pathRows, siteRows } = require('../value-origin-points');
// The page draws the code flow of rows it is given; the host derives them from the sources, a test from the ids the flow names.
const view = require('../value-origin-view');
const html = (g, nonce, ...rest) => {
  const ids = [...new Set((g.fullFlow || []).map(row => row.source))];
  const sources = ids.map(id => ({ id, name: id, objectName: String(id).toUpperCase(), objectType: 'PROG' }));
  return view.html({ ...g, codeFlow: g.codeFlow || { rows: pathRows(g, sources), sites: siteRows(g, sources) } }, nonce, ...rest);
};
function graph(text, variable, line) { return analyze([{ id: 'demo', text }], { source: 'demo', variable, line }); }
test('execution flow enters resolved methods even when flow facts and event names are empty', () => {
  const sources = require('./fixtures/value-origin-demo.json').map(source => {
    const aceStatements = parsedStatements(source).map((s, i) => ({ ...s, aceIndex: i + 1, aceCalls: [] }));
    return { ...source, aceStatements, aceFlowSteps: aceStatements.map(s => ({ statement_index: s.aceIndex, line: s.line, calculated: [], composed: [], eventname: '' })) };
  });
  const g = analyze(sources, { source: 'zvertex_debug_lab.prog.abap', line: 16, variable: 'ls_result-amount' });
  const flow = g.executionFlow;
  const run = flow.findIndex(s => s.type === 'call' && /->\s*run\s*\(/i.test(s.text));
  assert(run >= 0);
  assert(flow.slice(run + 1).some(s => s.depth === 1 && /ZCL_CALC_FACADE->RUN/.test(s.scope || s.caller)));
  assert(flow.some(s => s.depth >= 2 && /ZCL_PRICE_ROAD/.test(s.scope || s.caller)));
  assert(flow.some(s => /rs_result = ls_context/i.test(s.text)));
  assert(!flow.some(s => /^ENDIF\./i.test(s.text)));
  const page = html(g, 'test');
  const data = JSON.parse(page.match(/<script id="mermaid-data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(data.nodes.length, flow.length);
  assert.deepEqual(data.nodes.map(n => n.text), flow.map(s => s.text || s.caller));
  for (const edge of data.edges) {
    const parent = data.nodes.find(n => n.id === edge.from);
    const child = data.nodes.find(n => n.id === edge.to);
    assert.equal(child.depth, parent.depth + 1);
  }
  const runChildren = data.edges.filter(e => e.from === 'flow' + run);
  assert(runChildren.length > 1, 'RUN operators must be siblings under the call');
  // The execution flow is a tree of data; only the shared flow script frames a routine, as a subgraph, when it draws.
  assert(!JSON.stringify(data).includes('subgraph '));
  assert(page.includes('class="execution-node" data-flow='));
  assert(page.includes('class="execution-leaf" data-flow='));
  assert(page.includes('window.bseMermaidToggle'));
  assert(page.includes("host.addEventListener('dblclick'"));
  assert(page.includes('data-view-toggle'));
  assert(page.includes('vertex-segment-toggle'));
  assert(flowView.includes('data-mermaid-direction="TD"'));
  assert(flowView.includes('data-mermaid-direction="LR"'));
  // ELK or the layered layout, in the direction chosen.
  assert(page.includes("'flowchart ')+(direction"));
  assert(page.includes('installUmlLens'));
  assert(page.includes("window.vertexLens.install"), "the flow uses the one lens");
  assert(page.includes("state.zoom = Math.max(1.5, Math.min(6"), "and the lens is in the page, loaded before the flow");
  assert(page.indexOf("vertexLens = {") < page.indexOf("window.vertexLens.install"), "before the flow draws");
  assert(page.includes("event.shiftKey"));
  assert(flowView.includes('id="mermaid-lens"'));
  assert(flowView.includes('aria-pressed="false"'));
  assert(flowView.includes('id="mermaid-zoom" type="range" min="10" max="100"'));
  assert(page.includes('bse-expandable'));
  assert(page.includes('bse-code-link'));
  assert(page.includes("element.classList.add('bse-navigable')"));
  assert(page.includes("'Click the label to open source'"));
  assert(page.includes("g.node.bse-navigable rect"));
  assert(page.includes('dataset.bseNode'));
  assert(!page.includes('body.data-mode .flow-code,body.data-mode .code-location{display:none}'));
  assert(page.includes("svg.style.background=background"));
  assert(page.includes("::-webkit-slider-thumb"));
  assert(page.includes("host.addEventListener('dblclick'"));
  assert(page.includes("g.node.bse-expandable rect"));
  assert(page.includes("#mermaid-graph g.node.bse-expandable rect"));
  assert(page.includes("stroke-width','3px','important'"));
  assert(page.includes('selectView'));
  assert(!page.includes('bse-splitter'));
  assert(page.includes('flow-call'));
  assert(page.includes('title="Open source; Ctrl+Click opens beside"'));
  assert(page.includes('syntax-keyword'));
  assert(page.includes('syntax-string'));
  assert(page.includes("host.style.display='inline-block'"));
  assert(!page.includes("subtree:true,attributeFilter:['class','style']"));
  assert(page.includes("if(!shown.size)drawing.nodes.filter"));
  // Data rendered the same statements as Code through the same function, so
  // the Type offers FLOW, Code and Formula and nothing else.
  assert(!page.includes('<option value="data">Data</option>'));
  assert(!page.includes("classList.toggle('data-mode'"));
  // Two Types, as a segment toggle: FLOW is what the program does, Formula is
  // how the value was computed.
  assert(page.includes('data-mode-toggle'));
  assert(/<button class="active" data-mode-choice="flow"[^>]*>FLOW<\/button>/.test(page));
  assert(/<button data-mode-choice="formula"[^>]*>Derivation<\/button>/.test(page));
  assert(page.includes("selectMode('flow');"));
  assert(flowView.includes('id="bse-formula-pane"'));
  assert(page.includes('Formula derivation — click a branch to expand its input formulas'));
  assert(!page.includes('formula-depth'));
  assert(page.includes('selectMode'));
  assert(data.nodes.some(node => /=/.test(node.dataText)));
  assert(!data.nodes.some(node => /^DATA\s*\(/i.test(node.dataText)));
  assert(page.includes('data-calculated'));
  assert(page.includes('data-composed'));
  assert(page.includes('data-technical'));
  assert(page.includes('body.data-mode .data-technical{display:none}'));
  assert(page.includes('button.data-composed{display:inline!important;width:auto!important'));
  assert(page.includes('Origin — Backward Symbolic Execution'));
  assert(page.includes("heading.insertAdjacentElement('afterend'"));
  assert(page.includes('box-shadow:0 3px 8px -3px var(--accent)'));
  const formulaStart = page.indexOf('Formula derivation — click a branch'), formulaEnd = page.indexOf('</template>', formulaStart);
  const formula = page.slice(formulaStart, formulaEnd).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  assert.match(formula, /cs_context\s*-\s*amount\s*=/i);
  assert.doesNotMatch(formula, /rs_result\s*=\s*ls_context/i);
  assert.doesNotMatch(formula, /lo_data_provider\s*=\s*NEW/i);
});
test('multiline statements retain source lines and ignore comments/literal periods', () => {
  const s = statements("* comment\nx = 'a.b'. \" comment\ny =\n x * 1.2.");
  assert.equal(s.length, 2); assert.equal(s[1].line, 3); assert.equal(s[1].end, 4);
});
test('execution flow is limited by the enclosing editor breakpoints', () => {
  const text = 'a = 1.\nb = a + 1.\nc = b + 1.\nWRITE c.';
  const source = { id: 'demo', text, aceStatements: parsedStatements({ id: 'demo', text }).map((s, i) => ({ ...s, aceIndex: i + 1, aceCalls: [] })) };
  source.aceFlowSteps = source.aceStatements.map(step => ({ statement_index: step.aceIndex, line: step.line, calculated: [], composed: [] }));
  const bounded = analyze([source], { source: 'demo', line: 3, variable: 'c', flowBounds: { source: 'demo', from: 2, to: 3 } });
  assert.deepEqual(bounded.flowBounds, { source: 'demo', from: 2, to: 3 });
  assert(bounded.boundedFlow.every(point => point.source !== 'demo' || (point.line >= 2 && point.line <= 3)));
  assert.match(html(bounded, 'test'), /BSE FLOW.*breakpoints 2–3/);
});
test('formula mode renders substitutions as independently collapsible branches', () => {
  const page = html(graph('b = 2.\nc = 3.\na = b + c.\nWRITE a.', 'a', 4), 'test');
  assert(page.includes('class="formula-node"'));
  assert(page.includes('class="formula-children"'));
  assert(page.includes('data-mode-choice="formula"'));
  assert(page.includes('b = 2.'));
  assert(page.includes('c = 3.'));
});
test('raw Value Origin HTML keeps data expressions hidden and inline links compact', () => {
  const page = html(graph("DATA(lv_scenario) = COND char12( WHEN p = abap_true THEN 'X' ELSE 'Y' ).\nDATA(ls_result) = NEW zcl_calc_facade( )->run( iv_scenario = lv_scenario ).", 'ls_result', 2), 'test');
  assert.match(page, /\.flow-data\{display:none\}/);
  assert.match(page, /button:not\(\.data-composed\)/);
  assert.match(page, /\.data-composed\{display:inline;width:auto/);
});
test('formula mode bypasses transparent transfers to the calculation that changes the selected value', () => {
  const page = html(graph('amount = 5.\nresult = amount.\nWRITE result.', 'result', 3), 'test');
  const start = page.indexOf('Formula derivation — click a branch'), end = page.indexOf('</template>', start);
  const formula = page.slice(start, end).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  assert.match(formula, /amount\s*=\s*5\s*\./);
  assert.doesNotMatch(formula, /result\s*=\s*amount\s*\./);
});
test('overwrites and self updates use previous definitions', () => {
  const g = graph('x = 2.\nx = x * 3.\ny = x + 1.\nWRITE y.', 'y', 4);
  assert(g.nodes.some(n => n.text === 'x = 2.'));
  assert(g.nodes.some(n => n.text === 'x = x * 3.'));
  const reset = graph('x = 2.\nx = 7.\nWRITE x.', 'x', 3);
  assert(!reset.nodes.some(n => n.text === 'x = 2.'));
});
test('conditional definitions retain baseline as a possible origin', () => {
  const g = graph('x = 2.\nIF flag = 1.\nx = 7.\nENDIF.\nWRITE x.', 'x', 5);
  assert(g.nodes.some(n => n.text === 'x = 2.'));
  assert(g.edges.some(e => e.label.includes('possible')));
});
test('static returning call binds actual expression to formal', () => {
  const g = graph('CLASS price DEFINITION.\nMETHODS calc IMPORTING iv_price TYPE i RETURNING VALUE(rv) TYPE i.\nENDCLASS.\nCLASS price IMPLEMENTATION.\nMETHOD calc.\nrv = iv_price * 2.\nENDMETHOD.\nENDCLASS.\np_price = 15.\nresult = price=>calc( iv_price = p_price ).\nWRITE result.', 'result', 11);
  assert(g.nodes.some(n => n.kind === 'parameter' && n.text === 'p_price → IV_PRICE'));
  assert(g.nodes.some(n => n.text === 'p_price = 15.'));
});
test('frontend unfolds a local DATA COND assignment omitted by ACE', () => {
  const source = {
    id: 'screen', objectName: 'ZSCREEN', objectType: 'PROG',
    text: "DATA(lv_scenario) = COND char12( WHEN p_prec = abap_true THEN 'PRECISION' ELSE 'CLEAN' ).\nresult = factory=>run( iv_scenario = lv_scenario ).\nWRITE result.",
    // Simulate an older ACE scanner which knows the call but not inline DATA.
    aceStatements: [{ line: 2, offset: 93, text: 'result = factory=>run( iv_scenario = lv_scenario ).', tokens: parsedTokens('result = factory=>run( iv_scenario = lv_scenario ).').filter(t => t.value !== '.').map(t => ({ ...t, offset: t.offset + 93, endOffset: t.endOffset + 93 })), aceCalls: [] }]
  };
  const g = analyze([source], { source: 'screen', line: 3, variable: 'lv_scenario' });
  assert(g.nodes.some(n => n.text.startsWith('DATA(lv_scenario)')));
  assert(g.nodes.some(n => n.text.includes('P_PREC')));
});
test('SQL includes statement, database and host-variable dependency', () => {
  const g = graph("key = 'CN'.\nSELECT SINGLE rate FROM zrates WHERE country = @key INTO @price.\nWRITE price.", 'price', 3);
  assert(g.nodes.some(n => n.kind === 'database' && n.text.includes('zrates')));
  assert(g.nodes.some(n => n.text === "key = 'CN'."));
});
test('dynamic dispatch is an explicit analysis boundary', () => {
  const g = graph('result = obj->calc( iv_price = price ).\nWRITE result.', 'result', 2);
  assert(g.nodes.some(n => n.kind === 'unknown' && n.text.includes('Unresolved call')));
});

test('demo traces the returned amount through factories, CHANGING, all modifier candidates and SQL', () => {
  const sources = require('./fixtures/value-origin-demo.json');
  const g = analyze(sources, { source: 'zvertex_debug_lab.prog.abap', line: 16, variable: 'ls_result-amount' });
  assert.equal(g.truncated, false);
  assert(!g.nodes.some(n => n.kind === 'unknown' && n.text.includes('LS_RESULT-AMOUNT')));
  assert(g.nodes.some(n => n.text === 'rs_result = ls_context.'));
  assert(g.calls.some(c => c.callees.includes('ZCL_CALC_FACADE->RUN')));
  assert(g.calls.some(c => c.callees.includes('ZCL_PRICING_FACTORY->CREATE')));
  const facadeCalls = g.calls.filter(c => c.source === 'zcl_calc_facade.clas.abap');
  assert.deepEqual(facadeCalls.map(c => c.line), [...facadeCalls.map(c => c.line)].sort((a, b) => a - b));
  const modifiers = g.calls.find(c => c.method === 'APPLY');
  assert.equal(modifiers.callees.length, 5);
  assert.equal(modifiers.possible, true);
  for (const name of ['customs', 'discount', 'fuel', 'hazard', 'tax']) assert(g.nodes.some(n => n.kind === 'calculation' && n.source === 'zcl_mod_' + name + '.clas.abap'));
  assert(g.nodes.some(n => n.kind === 'database' && n.text.includes('zlog_pipeline')));
  assert(g.nodes.some(n => n.kind === 'database' && n.text.includes('zlog_shipment')));
  assert(g.nodes.some(n => n.kind === 'select' && n.text.includes('ORDER BY step_no')));
  assert(g.nodes.some(n => n.kind === 'loop'));
  assert(!g.calls.some(c => ['DECFLOAT34', 'CHAR12'].includes(c.method)));
  assert(!g.nodes.some(n => n.kind === 'literal' && n.text.includes('1200')));
});

test('field copies preserve suffixes and multiple assignments on one line preserve order', () => {
  const g = graph('a-price = 2. a-tax = a-price * 3.\nb = a.\nWRITE b-tax.', 'b-tax', 3);
  assert(g.nodes.some(n => n.text === 'a-price = 2.'));
  assert(g.nodes.some(n => n.text === 'a-tax = a-price * 3.'));
  assert(!g.nodes.some(n => n.kind === 'unknown'));
  const selected = graph('a-price = 2.\na-tax = 99.\nb = a.\nWRITE b-price.', 'b-price', 4);
  assert(!selected.nodes.some(n => n.text.includes('99')));
});

test('loading closure reads unopened references once, reports failures and honors cancellation', async () => {
  const { collectSources } = require('../value-origin');
  const seen = [];
  const loaded = await collectSources([{ id: 'r', name: 'R', text: 'x = NEW zclass( ). y = NEW zclass( ).' }], async (name, type) => {
    seen.push([name, type]); if (name === 'ZMISSING') throw Error('missing');
    return { id: name, name, text: 'CLASS zclass DEFINITION. ENDCLASS. x = NEW zmissing( ).' };
  });
  assert.deepEqual(seen, [['ZCLASS', 'CLAS'], ['ZMISSING', 'CLAS']]);
  assert.equal(loaded.sources.length, 2); assert.equal(loaded.warnings.length, 1);
  await assert.rejects(collectSources([{ id: 'r', text: '' }], async () => {}, { cancelled: () => true }), /cancelled/);
});

test('dependency closure keeps standard ABAP classes outside the customer-code source limit', async () => {
  const { collectSources } = require('../value-origin');
  const seen = [];
  const loaded = await collectSources([{ id: 'r', name: 'ZROOT', text: 'a = NEW cl_abap_classdescr( ). b = NEW znext( ).' }], async name => {
    seen.push(name); return { id: name, name, text: '' };
  }, { maxSources: 2 });
  assert.deepEqual(seen, ['ZNEXT']);
  assert.deepEqual(loaded.skipped, ['CL_ABAP_CLASSDESCR']);
  assert.equal(loaded.warnings.length, 0);
});

test('ACE class definitions load the complete object when only its CU include is in the caller snapshot', async () => {
  const { collectSources } = require('../value-origin');
  const loaded = await collectSources([{
    id: 'factory-cu', name: 'ZCL_PRICING_FACTORY===========CU', objectName: 'ZCL_PRICING_FACTORY', text: '',
    aceClasses: [{ class: 'ZCL_PRICE_ROAD', is_intf: false }]
  }], async (name, type) => ({ id: name, name, objectName: name, objectType: type, text: 'METHOD zif_pricing_strategy~calculate_base. ENDMETHOD.' }));
  assert(loaded.sources.some(source => source.objectName === 'ZCL_PRICE_ROAD'));
});

test('ACE include owner loads a foreign class complete instead of treating its CU as the caller', async () => {
  const { collectSources } = require('../value-origin');
  const loaded = await collectSources([{
    id: 'factory-road-cu', name: 'ZCL_PRICE_ROAD================CU', objectName: 'ZCL_PRICING_FACTORY', text: 'CLASS zcl_price_road DEFINITION PUBLIC. INTERFACES zif_pricing_strategy. ENDCLASS.', aceOwner: 'ZCL_PRICE_ROAD', aceOwnerType: 'CLAS'
  }], async (name, type) => ({ id: name, name, objectName: name, objectType: type, text: '' }));
  assert.deepEqual(loaded.sources.map(source => source.objectName), ['ZCL_PRICING_FACTORY', 'ZCL_PRICE_ROAD', 'ZIF_PRICING_STRATEGY']);
});

test('closure with foreign ACE declarations reaches base-price and all five modifier calculations', async () => {
  const { collectSources } = require('../value-origin');
  const { sourcesFromAce } = require('../value-origin-ace');
  const { tokenize } = require('../value-origin-tokens');
  const fixtures = require('./fixtures/value-origin-demo.json');
  // Build transport fixtures with real declaration statements. Empty CU
  // fixtures cannot exercise the declaration-is-loaded bug in collectSources.
  function transport(text, include, owner) {
    const lines = text.split('\n'), starts = []; let offset = 0;
    for (const line of lines) { starts.push(offset); offset += line.length + 1; }
    const statements = []; let tokens = [];
    for (const token of tokenize(text)) {
      if (token.value === '.') { statements.push({ idx: statements.length + 1, line: tokens[0].row, tokens }); tokens = []; }
      else tokens.push({ str: token.value, row: token.line, col: token.offset - starts[token.line - 1] });
    }
    return { include, class: owner, source: lines, statements };
  }
  const requested = [];
  async function load(name) {
    requested.push(name);
    const fixture = fixtures.find(source => source.name === name);
    if (!fixture) throw new Error('Missing fixture ' + name);
    const includes = [transport(fixture.text, fixture.id, name)];
    if (name === 'ZCL_PRICING_FACTORY' || name === 'ZCL_CALC_FACADE') {
      const candidates = fixtures.filter(source => name === 'ZCL_PRICING_FACTORY' ? source.name === 'ZCL_PRICE_ROAD' : source.name.startsWith('ZCL_MOD_'));
      for (const candidate of candidates) includes.push(transport(candidate.text.slice(0, candidate.text.indexOf('ENDCLASS.') + 9), candidate.name + '-CU', candidate.name));
    }
    return sourcesFromAce({ schema_version: 1, includes }, { object_name: name, object_type: name === 'ZVERTEX_DEBUG_LAB' ? 'PROG' : 'CLAS' }, name);
  }
  const initial = await load('ZVERTEX_DEBUG_LAB');
  const loaded = await collectSources(initial, load, { maxSources: 240 });
  const graph = analyze(loaded.sources, { source: initial[0].id, line: 16, variable: 'ls_result-amount' });
  assert(requested.includes('ZCL_PRICE_ROAD'));
  assert.equal(requested.filter(name => name === 'ZCL_PRICE_ROAD').length, 1);
  assert.deepEqual(graph.calls.find(call => call.method === 'CALCULATE_BASE').callees, ['ZCL_PRICE_ROAD->ZIF_PRICING_STRATEGY~CALCULATE_BASE']);
  assert.equal(graph.calls.find(call => call.method === 'APPLY').callees.length, 5);
  assert(graph.nodes.some(node => node.location === 'ZCL_PRICE_ROAD->ZIF_PRICING_STRATEGY~CALCULATE_BASE' && node.text.includes('5.42')));
});

test('ACE statement boundaries, composite tokens and authoritative call targets drive the slice', () => {
  const { sourcesFromAce, locateTarget } = require('../value-origin-ace');
  // Deliberately no periods: boundaries below come exclusively from ACE.
  const lines = ['x = 2 y = x * 3', 'obj->bump( CHANGING cv = y )', 'WRITE y'];
  const tok = (str, row, col) => ({ str, row, col });
  const payload = { schema_version: 1, includes: [{ include: 'ZREPORT', source: lines, statements: [
    { idx: 1, line: 1, tokens: [tok('X',1,0),tok('=',1,2),tok('2',1,4)] },
    { idx: 2, line: 1, tokens: [tok('Y',1,6),tok('=',1,8),tok('X',1,10),tok('*',1,12),tok('3',1,14)] },
    { idx: 3, line: 2, tokens: [tok('OBJ->BUMP(',2,0),tok('CHANGING',2,11),tok('CV',2,20),tok('=',2,23),tok('Y',2,25),tok(')',2,27)], calls: [{ class: 'ZKNOWN', name: 'BUMP', bindings: [{ outer: 'Y', inner: 'CV', dir: 'C' }] }] },
    { idx: 4, line: 3, tokens: [tok('WRITE',3,0),tok('Y',3,6)] }
  ] }], params: [], units: [], calculated: [{ include: 'ZREPORT', eventtype: 'FORM', eventname: 'MAIN', line: 1, name: 'X' }], composed: [{ include: 'ZREPORT', eventtype: 'FORM', eventname: 'MAIN', line: 1, name: 'INPUT' }] };
  const sources = sourcesFromAce(payload, { object_name: 'ZREPORT', object_type: 'PROG' }, 'ace');
  sources.push({ id: 'known', text: 'CLASS zknown DEFINITION. METHODS bump CHANGING cv TYPE i. ENDCLASS. CLASS zknown IMPLEMENTATION. METHOD bump. cv = cv + 4. ENDMETHOD. ENDCLASS.' });
  const target = locateTarget(sources, lines.join('\n'), 'ZREPORT', 3, 'Y', 6);
  const g = analyze(sources, target);
  assert(g.nodes.some(n => n.text === 'x = 2'));
  assert(g.nodes.some(n => n.text === 'y = x * 3'));
  assert(g.nodes.some(n => n.text === 'cv = cv + 4.'));
  assert(g.calls.some(c => c.callees.includes('ZKNOWN->BUMP')));
  assert.equal(sources[0].aceCalculated[0].name, 'X');
  assert.equal(sources[0].aceComposed[0].name, 'INPUT');
  assert.throws(() => sourcesFromAce({}, {}, ''), /ACE origin index/);
});

test('ACE parameters and method includes work without an assembled class declaration', () => {
  const { sourcesFromAce } = require('../value-origin-ace');
  const sources = sourcesFromAce({ schema_version: 1, includes: [{ include: 'ZCALC=========================CM001', source: ['METHOD run.', 'rs-amount = iv * 2.', 'ENDMETHOD.'], statements: [
    { idx: 1, line: 1, tokens: [{ str: 'METHOD', row: 1, col: 0 }, { str: 'RUN', row: 1, col: 7 }] },
    { idx: 2, line: 2, tokens: [{ str: 'RS-AMOUNT', row: 2, col: 0 }, { str: '=', row: 2, col: 10 }, { str: 'IV', row: 2, col: 12 }, { str: '*', row: 2, col: 15 }, { str: '2', row: 2, col: 17 }] },
    { idx: 3, line: 3, tokens: [{ str: 'ENDMETHOD', row: 3, col: 0 }] }
  ] }], params: [{ class: 'ZCALC', event: 'RUN', param: 'RS', type: 'R' }, { class: 'ZCALC', event: 'RUN', param: 'IV', type: 'I' }], units: [] }, { object_name: 'ZCALC', object_type: 'CLAS' }, 'ace');
  sources.unshift({ id: 'report', text: 'price = 7.\nresult = NEW zcalc( )->run( iv = price ).\nWRITE result-amount.' });
  const g = analyze(sources, { source: 'report', line: 3, variable: 'result-amount' });
  assert(g.nodes.some(n => n.text === 'price = 7.'));
  assert(g.nodes.some(n => n.source.includes('CM001') && n.text === 'rs-amount = iv * 2.'));
  assert(g.nodes.some(n => n.location === 'ZCALC->RUN'));
  assert(sources[1].aceStatements[1].tokens.some(t => t.kind === 'symbol' && t.value === '*'));
});

test('ACE RETURNING keeps a structure component through rs_result = ls_context', () => {
  const { sourcesFromAce } = require('../value-origin-ace');
  const t = (str, row, col) => ({ str, row, col });
  const facade = sourcesFromAce({ schema_version: 1, includes: [{ include: 'ZCL_CALC_FACADE===============CM002', source: [
    'METHOD run.', 'ls_context-amount = iv_price * 2.', 'rs_result = ls_context.', 'ENDMETHOD.'
  ], statements: [
    { idx: 1, line: 1, tokens: [t('METHOD',1,0),t('RUN',1,7)] },
    { idx: 2, line: 2, tokens: [t('LS_CONTEXT-AMOUNT',2,0),t('=',2,18),t('IV_PRICE',2,20),t('*',2,29),t('2',2,31)] },
    { idx: 3, line: 3, tokens: [t('RS_RESULT',3,0),t('=',3,10),t('LS_CONTEXT',3,12)] },
    { idx: 4, line: 4, tokens: [t('ENDMETHOD',4,0)] }
  ] }], params: [
    { class: 'ZCL_CALC_FACADE', event: 'RUN', param: 'RS_RESULT', type: 'R' },
    { class: 'ZCL_CALC_FACADE', event: 'RUN', param: 'IV_PRICE', type: 'I' }
  ], units: [{ include: 'ZCL_CALC_FACADE===============CM002', class: 'ZCL_CALC_FACADE', eventtype: 'METHOD', eventname: 'RUN', index: 1, end_idx: 4 }] }, { object_name: 'ZCL_CALC_FACADE', object_type: 'CLAS' }, 'ace');
  facade.unshift({ id: 'report', objectName: 'ZVERTEX_DEBUG_LAB', text: 'price = 15.\nls_result = NEW zcl_calc_facade( )->run( iv_price = price ).\nWRITE ls_result-amount.' });
  const g = analyze(facade, { source: 'report', line: 3, variable: 'ls_result-amount' });
  assert(g.nodes.some(n => n.text === 'rs_result = ls_context.'));
  assert(g.nodes.some(n => n.text === 'ls_context-amount = iv_price * 2.'));
  assert(g.nodes.some(n => n.text === 'price = 15.'));
  assert(g.nodes.some(n => n.location === 'ZCL_CALC_FACADE->RUN'));
  assert(g.nodes.some(n => n.kind === 'call' && n.text === 'RETURNING RS_RESULT-AMOUNT'));
});

test('ACE reference types keep an interface dispatch on its implementation', () => {
  const { sourcesFromAce } = require('../value-origin-ace');
  const t = (str, row, col) => ({ str, row, col });
  const facade = sourcesFromAce({ schema_version: 1, includes: [{ include: 'ZCL_CALC_FACADE===============CM002', source: [
    'METHOD run.', 'DATA(lo_strategy) = zcl_pricing_factory=>create( ).', 'rs_result = lo_strategy->calculate_base( ).', 'ENDMETHOD.'
  ], statements: [
    { idx: 1, line: 1, tokens: [t('METHOD', 1, 0), t('RUN', 1, 7)] },
    { idx: 2, line: 2, tokens: [t('DATA(LO_STRATEGY)', 2, 0), t('=', 2, 18), t('ZCL_PRICING_FACTORY=>CREATE(', 2, 20), t(')', 2, 47)] },
    { idx: 3, line: 3, tokens: [t('RS_RESULT', 3, 0), t('=', 3, 10), t('LO_STRATEGY->CALCULATE_BASE(', 3, 12), t(')', 3, 39)] },
    { idx: 4, line: 4, tokens: [t('ENDMETHOD', 4, 0)] }
  ] }], params: [{ class: 'ZCL_CALC_FACADE', event: 'RUN', param: 'RS_RESULT', type: 'R' }],
  refs: [{ name: 'LO_STRATEGY', class: 'ZIF_PRICING_STRATEGY' }],
  implementations: [{ class: 'ZCL_PRICE_ROAD', interface: 'ZIF_PRICING_STRATEGY' }],
  units: [{ include: 'ZCL_CALC_FACADE===============CM002', class: 'ZCL_CALC_FACADE', eventtype: 'METHOD', eventname: 'RUN', index: 1, end_idx: 4 }] }, { object_name: 'ZCL_CALC_FACADE', object_type: 'CLAS' }, 'ace');
  facade.push({ id: 'factory', objectName: 'ZCL_PRICING_FACTORY', objectType: 'CLAS', text: 'CLASS zcl_pricing_factory DEFINITION. PUBLIC SECTION. CLASS-METHODS create RETURNING VALUE(ro_strategy) TYPE REF TO zif_pricing_strategy. ENDCLASS. CLASS zcl_pricing_factory IMPLEMENTATION. METHOD create. ro_strategy = NEW zcl_price_road( ). ENDMETHOD. ENDCLASS.' });
  facade.push({ id: 'road', objectName: 'ZCL_PRICE_ROAD', objectType: 'CLAS', text: 'CLASS zcl_price_road DEFINITION.\nPUBLIC SECTION. INTERFACES zif_pricing_strategy.\nENDCLASS.\nCLASS zcl_price_road IMPLEMENTATION.\nMETHOD zif_pricing_strategy~calculate_base.\nrs_result = 42.\nENDMETHOD.\nENDCLASS.' });
  facade.unshift({ id: 'report', text: 'result = NEW zcl_calc_facade( )->run( ).\nWRITE result.' });
  const call = analyze(facade, { source: 'report', line: 2, variable: 'result' }).calls.find(c => c.method === 'CALCULATE_BASE');
  assert.deepEqual(call.callees, ['ZCL_PRICE_ROAD->ZIF_PRICING_STRATEGY~CALCULATE_BASE']);
  assert.equal(call.possible, false);
  assert.equal(call.targets[0].line, 5);
});

test('an unknown dynamic receiver widens to loaded method implementations', () => {
  const sources = [
    { id: 'report', text: 'result = worker->calculate_base( ).\nWRITE result.' },
    { id: 'iface', objectName: 'ZIF_PRICING_STRATEGY', objectType: 'INTF', aceOwnerType: 'INTF', text: 'METHODS calculate_base.', aceStatements: [
      { aceIndex: 1, line: 1, offset: 0, tokens: [{ kind: 'word', value: 'METHODS', offset: 0, endOffset: 7 }, { kind: 'word', value: 'CALCULATE_BASE', offset: 8, endOffset: 22 }] }
    ], aceUnits: [{ class: 'ZIF_PRICING_STRATEGY', eventtype: 'METHOD', eventname: 'CALCULATE_BASE', index: 1, end_idx: 1 }] },
    { id: 'road', objectName: 'ZCL_PRICE_ROAD', objectType: 'CLAS', text: 'CLASS zcl_price_road IMPLEMENTATION. METHOD zif_pricing_strategy~calculate_base. rs = 42. ENDMETHOD. ENDCLASS.' }
  ];
  const call = analyze(sources, { source: 'report', line: 2, variable: 'result' }).calls.find(c => c.method === 'CALCULATE_BASE');
  assert.deepEqual(call.callees, ['ZCL_PRICE_ROAD->ZIF_PRICING_STRATEGY~CALCULATE_BASE']);
  assert.equal(call.possible, true);
});

test('assembled and CM ACE representations resolve to one method target', () => {
  const { sourcesFromAce } = require('../value-origin-ace');
  const t = (str, row, col) => ({ str, row, col });
  const source = sourcesFromAce({ schema_version: 1, includes: [{ include: 'ZCALC=========================CM001', source: ['METHOD run.', 'rs = iv.', 'ENDMETHOD.'], statements: [
    { idx: 1, line: 1, tokens: [t('METHOD', 1, 0), t('RUN', 1, 7)] },
    { idx: 2, line: 2, tokens: [t('RS', 2, 0), t('=', 2, 3), t('IV', 2, 5)] },
    { idx: 3, line: 3, tokens: [t('ENDMETHOD', 3, 0)] }
  ] }], params: [{ class: 'ZCALC', event: 'RUN', param: 'RS', type: 'R' }, { class: 'ZCALC', event: 'RUN', param: 'IV', type: 'I' }], units: [{ include: 'ZCALC=========================CM001', class: 'ZCALC', eventtype: 'METHOD', eventname: 'RUN', index: 1, end_idx: 3 }] }, { object_name: 'ZCALC', object_type: 'CLAS' }, 'ace');
  source.push({ id: 'assembled', objectName: 'ZCALC', objectType: 'CLAS', text: 'METHOD run.\nENDMETHOD.', aceStatements: [
    { aceIndex: 1, line: 1, offset: 0, tokens: [{ kind: 'word', value: 'METHOD', offset: 0, endOffset: 6 }, { kind: 'word', value: 'RUN', offset: 7, endOffset: 10 }] },
    { aceIndex: 2, line: 2, offset: 12, tokens: [{ kind: 'word', value: 'ENDMETHOD', offset: 12, endOffset: 21 }] }
  ], aceUnits: [{ class: 'ZCALC', eventtype: 'METHOD', eventname: 'RUN', index: 1, end_idx: 2 }] });
  source.unshift({ id: 'report', text: 'price = 3.\nresult = NEW zcalc( )->run( iv = price ).\nWRITE result.' });
  const g = analyze(source, { source: 'report', line: 3, variable: 'result' });
  assert.equal(g.nodes.filter(n => n.kind === 'call' && n.text === 'RETURNING RS').length, 1);
  assert(g.nodes.some(n => n.text === 'rs = iv.'));
});

test('view exposes a collapsible static call stack and navigable dependency tree, with escaped code', () => {
  const { navigationLine } = require('../value-origin-view');
  // CM include lines are local to each method.  The source opener maps them
  // into the assembled class document, and that mapped position must win.
  assert.equal(navigationLine({ line: 143 }, 1), 143);
  assert.equal(navigationLine({}, 7), 7);
  const g = graph("x = '<script>'.\nWRITE x.", 'x', 2);
  const page = html(g, 'test');
  assert(page.includes('Static call stack contributing'));
  assert(page.includes('<details class="origin-log debug-only"><summary>Analysis log — ACE'));
  assert(page.includes('Copy log'));
  assert(page.includes('Formula: '));
  assert(page.includes('Copy log'));
  assert(page.includes('ACE source closure'));
  assert(page.includes('Execution flow — changes and parameter transfers to'));
  assert(page.includes('&lt;script&gt;'));
  assert(page.includes('openBeside:e.ctrlKey||e.metaKey'));
  assert(page.includes('Ctrl+Click opens beside'));
  const demo = analyze(require('./fixtures/value-origin-demo.json'), { source: 'zvertex_debug_lab.prog.abap', line: 16, variable: 'ls_result-amount' });
  assert.deepEqual(demo.calls.filter(call => call.transformsSelectedValue).map(call => call.method), ['CALCULATE_BASE', 'APPLY', 'RUN']);
  const stack = html(demo, 'test');
  assert(stack.includes('class="call-frame"'));
  assert(stack.includes('data-source='));
  assert(stack.includes('data-line='));
  assert(stack.includes('ZCL_PRICE_ROAD-&gt;ZIF_PRICING_STRATEGY~CALCULATE_BASE'));
  assert(!stack.includes('No deeper call dependency'));
  assert.equal((stack.match(/ZVERTEX_DEBUG_LAB →/g) || []).length, 1);
  assert(page.includes('class="children"'));
  assert(page.includes('data-node="n0"'));
  assert(page.includes('&lt;script&gt;'));
  assert(!page.includes("x = '<script>'"));
});

test("what each routine declares and takes is listed, with the type, and inline DATA( x ) among the locals", () => {
  const { analyze } = require("../value-origin");
  const text = ["REPORT zr.", "PARAMETERS p_a TYPE c.", "DATA gv TYPE i.", "FORM f USING pv TYPE i.", "  DATA(lv) = 1.",
    "  DATA lt TYPE STANDARD TABLE OF zty.", "  DATA ls TYPE zif=>ty_ctx.", "ENDFORM."].join(String.fromCharCode(10));
  const graph = analyze([{ id: "a", name: "ZR", text, objectName: "ZR", objectType: "PROG" }], { source: "a", line: 1, variable: "" });
  const global = graph.declarations.find(d => d.name === "GLOBAL"), form = graph.declarations.find(d => d.name === "F");
  assert.deepEqual(global.locals.map(l => l.name + ":" + l.type), ["p_a:c", "gv:i"]);
  assert.deepEqual(form.params.map(p => p.name + ":" + p.mode + ":" + p.type), ["PV:USING:i"]);
  assert.deepEqual(form.locals.map(l => l.name + ":" + l.type), ["lv:", "lt:STANDARD TABLE OF zty", "ls:zif=>ty_ctx"]);
});

test("a method named like a statement is a call after an arrow, and a parameter typed REF TO types its receiver", () => {
  const { analyze } = require("../value-origin");
  const text = ["CLASS zcl_log DEFINITION.", "  PUBLIC SECTION.", "    METHODS add IMPORTING iv TYPE i.", "ENDCLASS.", "CLASS zcl_log IMPLEMENTATION.",
    "  METHOD add.", "    DATA(x) = iv.", "  ENDMETHOD.", "ENDCLASS.", "CLASS zcl_user DEFINITION.", "  PUBLIC SECTION.",
    "    METHODS run IMPORTING io_log TYPE REF TO zcl_log.", "ENDCLASS.", "CLASS zcl_user IMPLEMENTATION.", "  METHOD run.",
    "    io_log->add( iv = 1 ).", "  ENDMETHOD.", "ENDCLASS."].join(String.fromCharCode(10));
  const sources = [{ id: "a", name: "ZCL_X", text, objectName: "ZCL_X", objectType: "CLAS" }];
  const graph = analyze(sources, { source: "a", line: 1, variable: "" });
  const site = graph.callSites.find(s => s.line === 16);
  assert.ok(site, "io_log->add( ) is a call");
  assert.deepEqual(site.callees.map(c => c.owner + ">" + c.name), ["ZCL_LOG>ADD"]);
});

test("a variable declared by a call gets the type the method returns, and a structure type its components", () => {
  const { analyze } = require("../value-origin");
  const nl = String.fromCharCode(10);
  const types = ["INTERFACE zif_t PUBLIC.", "  TYPES: BEGIN OF ty_ctx,", "           id TYPE char10,", "           amount TYPE decfloat34,", "           BEGIN OF inner,",
    "             a TYPE i,", "           END OF inner,", "         END OF ty_ctx,", "         ty_alias TYPE ty_ctx.", "ENDINTERFACE."].join(nl);
  const facade = ["CLASS zcl_f DEFINITION.", "  PUBLIC SECTION.", "    METHODS run RETURNING VALUE(rs) TYPE zif_t=>ty_ctx.", "ENDCLASS.",
    "CLASS zcl_f IMPLEMENTATION.", "  METHOD run.", "  ENDMETHOD.", "ENDCLASS."].join(nl);
  const report = ["REPORT zr.", "DATA(ls_result) = NEW zcl_f( )->run( ).", "DATA(lo) = NEW zcl_f( )."].join(nl);
  const sources = [{ id: "t", name: "ZIF_T", text: types, objectName: "ZIF_T", objectType: "INTF" },
    { id: "f", name: "ZCL_F", text: facade, objectName: "ZCL_F", objectType: "CLAS" },
    { id: "r", name: "ZR", text: report, objectName: "ZR", objectType: "PROG" }];
  const graph = analyze(sources, { source: "r", line: 1, variable: "" });
  const locals = graph.declarations.find(d => d.source === "r" && d.name === "GLOBAL").locals;
  const result = locals.find(l => l.name === "ls_result"), object = locals.find(l => l.name === "lo");
  assert.equal(result.type, "zif_t=>ty_ctx", "the type is what run returns");
  assert.deepEqual(result.components.map(c => c.name + ":" + c.type), ["id:char10", "amount:decfloat34", "inner:structure"]);
  assert.deepEqual(result.components[2].components.map(c => c.name), ["a"], "a nested structure keeps its own components");
  assert.equal(object.type, "REF TO zcl_f");
  assert.equal(object.components, undefined, "a reference has no components to open");
});

test('the flow of Value origin is drawn by the builder the debugger uses, from rows of the analysis', () => {
  const g = graph('b = 2.\nc = 3.\na = b + c.\nWRITE a.', 'a', 4);
  const sources = [{ id: 'demo', name: 'demo', objectName: 'DEMO', objectType: 'PROG' }];
  const codeFlow = { rows: pathRows(g, sources), sites: siteRows(g, sources) };
  const data = JSON.parse(view.html({ ...g, codeFlow }, 'test').match(/<script id="mermaid-data" type="application\/json">(.*?)<\/script>/s)[1]);
  // One source, every reading of it: each is what the shared builder gives for that mode, and Methods is drawn first.
  const builder = require('../../org.vertex.abap.ui/resources/vertex-flow-graph.js'), input = { ...codeFlow, point: { url: '', line: 0 }, name: g.selectedProgram || 'PROGRAM' };
  assert.deepEqual(data.flowReadings.items.map(reading => reading.mode), ['classes', 'methods', 'logic', 'steps']);
  // Only the reading shown first is built; the others come from the input the page carries, through the same builder.
  assert.deepEqual(data.flowReadings.items.filter(reading => reading.bseFlow).map(reading => reading.mode), ['methods']);
  assert.deepEqual(data.flowReadings.input, JSON.parse(JSON.stringify(input)));
  assert.equal(data.flowReadings.active, 'methods');
  assert.deepEqual(data.bseFlow, JSON.parse(JSON.stringify(builder.build(input, 'methods').bseFlow)));
  assert.throws(() => view.html(g, 'test'), /no code flow/);
});

test('the Formula of Value origin is the derivation the shared formula algorithm gives', () => {
  const g = graph('b = 2.\nc = 3.\na = b + c.\nWRITE a.', 'a', 4);
  const { formula } = require('../value-origin-formula');
  const derived = formula(g);
  assert(derived.tree, 'the value has a derivation');
  const data = JSON.parse(html(g, 'test').match(/<script id="mermaid-data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(data.formula, JSON.parse(JSON.stringify({ nodes: derived.nodes, edges: derived.edges })));
  assert.equal(data.maxLevel, derived.maxLevel);
});

test('a definition met again in the formula is not drawn a second time', () => {
  const g = graph('x = 1.\nb = x * 2.\nc = x * 3.\na = b + c.\nWRITE a.', 'a', 5);
  const { tree } = require('../value-origin-formula').formula(g);
  const texts = [];
  const walk = node => { texts.push(node.text); node.children.forEach(walk); };
  walk(tree);
  assert.deepEqual(texts, ['A', 'a = b + c.', 'b = x * 2.', 'x = 1.', 'c = x * 3.']);
});

test('the definitions a loop over a pipeline makes stand in the pipeline order, each under the one after it', () => {
  const { sequence } = require('../value-origin-formula');
  const node = (id, location, children = []) => ({ id, location, text: id, of: 'AMOUNT', children });
  const base = node('base', 'ZCL_PRICE->CALCULATE_BASE'), a = node('a', 'ZCL_MOD_A->APPLY'), b = node('b', 'ZCL_MOD_B->APPLY'), c = node('c', 'ZCL_MOD_C->APPLY');
  const tree = { id: 'root', location: '', of: '', children: [a, base, c, b] };
  const skipped = sequence(tree, [{ step_no: 20, modifier_class: 'ZCL_MOD_A' }, { step_no: 10, modifier_class: 'ZCL_MOD_B' }]);
  assert.deepEqual(skipped, ['ZCL_MOD_C'], 'a modifier the pipeline lacks is not run, and is named');
  assert.deepEqual(tree.children.map(child => child.id), ['a'], 'the last step stands under the value');
  assert.deepEqual(a.children.map(child => child.id), ['b'], 'it reads what the step before left');
  assert.deepEqual(b.children.map(child => child.id), ['base'], 'and the first reads what was made before the loop');
});

test('the one expression is written by substitution, without the type conversions, and a value read by the whole step is a step of its own', () => {
  const { oneFormula } = require('../value-origin-formula');
  const node = (raw, of, children = [], location = 'ZCL_A->RUN') => ({ id: raw, raw, text: raw, of, location, children });
  const y = node('y = 3.', 'y');
  const x = node('x = CONV decfloat34( y ) * 2.', 'A', [y]);
  const one = oneFormula({ text: 'A', children: [x], of: '', location: '' });
  assert.equal(one.text, 'A = 3 * 2', 'what is read once is written where it is read');
  assert.deepEqual(one.steps, []);
  // a conversion round more than one operand keeps its brackets
  const sum = node('s = a * CONV decfloat34( b - c ).', 'A');
  assert.equal(oneFormula({ text: 'A', children: [sum], of: '', location: '' }).text, 'A = a * ( b - c )');
});

test('the Formula leaves the type conversions out of what it writes', () => {
  const g = graph('DATA b TYPE i.\nb = 2.\nDATA c TYPE p.\nc = CONV decfloat34( b ) * 3.\nWRITE c.', 'c', 5);
  const derived = require('../value-origin-formula').formula(g);
  assert(derived.nodes.some(node => /c = b \* 3/i.test(node.label)), derived.nodes.map(node => node.label).join(' / '));
  assert(!derived.nodes.some(node => /CONV/i.test(node.label)));
});

test('a step that adds a share of the value before it is that value times one plus the share, so the formula is one line', () => {
  const { oneFormula, sequence } = require('../value-origin-formula');
  const node = (raw, of, location, children = []) => ({ id: raw, raw, text: raw, of, location, source: 's', line: 1, children });
  const select = node('SELECT x FROM t INTO p.', 'p', 'ZCL_M->APPLY');
  const delta = node('d = a * p.', 'D', 'ZCL_M->APPLY', [select]);
  const step = node('a = a + d.', 'A', 'ZCL_M->APPLY', [delta]);
  const base = node('a = 2.', 'A', 'ZCL_P->BASE');
  const tree = { id: 'root', text: 'A', of: '', location: '', children: [step, base] };
  sequence(tree, [{ step_no: 1, modifier_class: 'ZCL_M' }]);
  const one = oneFormula(tree);
  assert.equal(one.text, 'A = 2 * (1 + p)');
  assert.deepEqual(one.steps, []);
});

test('optimized, the derivation reads every value by its name, and a value read by several branches is one name', () => {
  const { oneFormula } = require('../value-origin-formula');
  const { expressionPane } = require('../value-origin-formula-html');
  const node = (raw, of, location, children = [], conditions = []) => ({ id: raw, raw, text: raw, of, location, source: 's', line: 1, children, conditions });
  const weight = node('SELECT weight FROM t INTO w.', 'w', 'ZCL_D->GET');
  const base = () => node('amount = w * 2.', 'AMOUNT', 'ZCL_P->BASE', [weight]);
  const rate = node('SELECT rate FROM r INTO p.', 'p', 'ZCL_M->APPLY');
  const share = node('extra = amount * p.', 'EXTRA', 'ZCL_M->APPLY', [base(), rate]);
  const raised = node('amount = amount + extra.', 'AMOUNT', 'ZCL_M->APPLY', [base(), share], ['IF sy-subrc = 0.']);
  const tree = { id: 'root', text: 'R', of: '', location: '', children: [base(), raised] };
  const optimized = oneFormula(tree, false);
  assert.equal(optimized.text, 'R = {AMOUNT₁ otherwise | AMOUNT₂ when sy-subrc = 0}');
  assert.deepEqual(optimized.steps.map(step => step.name + ' = ' + step.text),
    ['AMOUNT₁ = w * 2', 'EXTRA₁ = AMOUNT₁ * p', 'AMOUNT₂ = AMOUNT₁ + EXTRA₁']);
  // The pane carries both: the derivation written out, and optimized - AMOUNT₂ opens what it reads one level down.
  const pane = expressionPane({ expression: { ...oneFormula(tree), optimized }, byRun: false, pipeline: '', skipped: [] });
  assert.match(pane, /^<div class="vx-analysis-whole">/);
  assert.match(pane, /<div class="vx-analysis-optimized">/);
  assert.match(pane, /<ol class="expression-alternatives">/);
  assert.match(pane, /Statically possible definitions/);
  assert.match(pane, /· ZCL_P/);
  assert.match(pane, /· ZCL_M/);
  assert.match(pane, /result: <code><button[^>]*>AMOUNT₁<\/button> = <button[^>]*>w<\/button> \* 2<\/code>/);
  assert.match(pane, /input: <code><button[^>]*>AMOUNT₁<\/button><\/code> · change:/);
  assert.match(pane, /<details><summary>.*condition not identified/);
  assert.match(pane, /data-source="s" data-line="1">otherwise<\/button>/);
  const decoded = pane.slice(pane.indexOf('<ul class="expression-decode">'));
  assert.ok(decoded.indexOf('>AMOUNT₁</button> = ') < decoded.indexOf('<li class="more"><details><summary><code><button'), 'AMOUNT₁ is opened first, at the first level');
  assert.match(decoded, /<li class="more"><details><summary><code><button[^>]*>AMOUNT₂<\/button> = .*<ul class="expression-decode"><li><code><button[^>]*>EXTRA₁<\/button> = /);
});

test('full Expression separates nested otherwise alternatives without changing quoted text', () => {
  const { layoutAlternatives } = require('../value-origin-formula-html');
  assert.equal(layoutAlternatives("R = {a otherwise | (b + {c otherwise | d when x = 'a | b'}) when ok}"),
    "R = {\n  a otherwise\n  | (b + {\n    c otherwise\n    | d when x = 'a | b'\n  }) when ok\n}");
});

test('a SELECT is shown by the field that concerns the value, its table and its conditions', () => {
  const { selectOf } = require('../value-origin-formula');
  const raw = "SELECT SINGLE shipment_id, distance_km, weight_kg FROM zlog_shipment\n  WHERE scenario_id = @iv_scenario INTO CORRESPONDING FIELDS OF @rs_context.";
  assert.equal(selectOf(raw, 'cs_context-distance_km'), 'SELECT distance_km FROM zlog_shipment WHERE scenario_id = @iv_scenario.');
  assert.equal(selectOf("SELECT SINGLE action_value FROM zlog_rule WHERE action = 'TAX' INTO @DATA(lv_percent).", 'lv_percent'), "SELECT action_value FROM zlog_rule WHERE action = 'TAX'.", 'one field fetched is the value');
  assert.equal(selectOf('x = 1.', 'x'), null);
});

test('a SELECT whose INTO feeds the value is a statement of the slice in Full flow', () => {
  const sources = require('./fixtures/value-origin-demo.json').map(source => ({ ...source, aceStatements: parsedStatements(source) }));
  const g = analyze(sources, { source: 'zvertex_debug_lab.prog.abap', line: 16, variable: 'ls_result-amount' });
  const select = g.fullFlow.find(row => row.source === 'zcl_calc_data_provider.clas.abap' && /^SELECT/i.test(row.text));
  assert.ok(select && select.included, 'the shipment read is green');
});

test('a SELECT ... ENDSELECT whose INTO @DATA(x) feeds the value is green, though the parser flow steps do not name x', () => {
  const text = ['REPORT z.', 'DATA ls_ctx TYPE zs.', 'SELECT price FROM ztariff INTO @DATA(ls_tariff) UP TO 1 ROWS.', 'ENDSELECT.',
    'ls_ctx-amount = ls_tariff-price * 2.', 'WRITE ls_ctx-amount.'].join('\n');
  const g = analyze([{ id: 'z', name: 'Z', objectName: 'Z', ...parseSource({ objectType: 'PROG', id: 'z', name: 'Z', objectName: 'Z', text }).source }],
    { source: 'z', line: 6, variable: 'ls_ctx-amount' });
  assert.ok(g.fullFlow.find(row => /^SELECT/i.test(row.text)).included);
});

test('a SELECT calculates its INTO targets and is composed of its host variables', () => {
  const text = ['REPORT z.', 'DATA ls_x TYPE zs. DATA lt TYPE ztt.', 'SELECT price, cur FROM zt WHERE a = @ls_x-a INTO @DATA(ls_tariff) UP TO 1 ROWS.', 'ENDSELECT.',
    'SELECT SINGLE a FROM zt INTO CORRESPONDING FIELDS OF @ls_x.', 'SELECT a, b FROM zt INTO (@DATA(lv_a), @DATA(lv_b)).', 'ENDSELECT.', 'SELECT * FROM zt INTO TABLE @lt WHERE a = @ls_x-b.'].join('\n');
  const s = parseSource({ objectType: 'PROG', id: 'z', name: 'Z', objectName: 'Z', text }).source;
  const steps = s.aceStatements.filter(st => /^SELECT/i.test(st.text)).map(st => s.aceFlowSteps.find(f => f.statement_index === st.aceIndex))
    .map(f => [f.calculated.map(c => c.name), f.composed.map(c => c.name)]);
  assert.deepEqual(steps, [[['LS_TARIFF'], ['LS_X-A']], [['LS_X'], []], [['LV_A', 'LV_B'], []], [['LT'], ['LS_X-B']]]);
});

test('a called method of the same source is drawn once, at its call, and the breakpoints do not cut it', () => {
  const text = ['CLASS zcl_one DEFINITION.', '  PUBLIC SECTION.', '    METHODS: run, help RETURNING VALUE(rv) TYPE i.', 'ENDCLASS.',
    'CLASS zcl_one IMPLEMENTATION.', '  METHOD run.', '    DATA lv TYPE i.', '    lv = help( ).', '    lv = lv + 1.', '  ENDMETHOD.',
    '  METHOD help.', '    rv = 42.', '  ENDMETHOD.', 'ENDCLASS.'].join('\n');
  const base = { id: 'zcl_one.clas.abap', text, objectType: 'CLAS', objectName: 'ZCL_ONE' };
  const aceStatements = parsedStatements(base).map((s, i) => ({ ...s, aceIndex: i + 1, aceCalls: [] }));
  const source = { ...base, aceStatements, aceFlowSteps: aceStatements.map(s => ({ statement_index: s.aceIndex, line: s.line, calculated: [], composed: [], eventname: '' })) };
  const ops = target => analyze([source], { source: source.id, line: 9, variable: 'lv', ...target }).executionFlow
    .filter(step => step.type !== 'operation' || /=/.test(step.text)).map(step => step.depth + ' ' + step.text.trim());
  const expected = ['0 lv = help( ).', '1 rv = 42.', '0 lv = lv + 1.'];
  assert.deepEqual(ops({}), expected);
  assert.deepEqual(ops({ flowBounds: { source: source.id, from: 7, to: 9 } }), expected);
});
test('an early exit above a statement is a condition of it, where the exit would skip it', () => {
  const exits = body => {
    const g = graph(['REPORT z.', 'CLASS lcl DEFINITION.', 'PUBLIC SECTION.', 'CLASS-METHODS f CHANGING c TYPE i.', 'ENDCLASS.', 'CLASS lcl IMPLEMENTATION.', 'METHOD f.',
      'DATA x TYPE i.', ...body, 'ENDMETHOD.', 'ENDCLASS.', 'START-OF-SELECTION.', 'DATA r TYPE i.', 'lcl=>f( CHANGING c = r ).', 'WRITE r.'].join('\n'), 'r', body.length + 14);
    const text = id => g.nodes.find(node => node.id === id).text;
    assert(g.nodes.some(node => node.text === 'c = 1.'), 'the value is followed into the method');
    return g.edges.filter(edge => edge.label === 'early exit').map(edge => text(edge.from) + ' > ' + text(edge.to));
  };
  assert.deepEqual(exits(['IF x = 0.', 'RETURN.', 'ENDIF.', 'c = 1.']), ['IF x = 0. > c = 1.']);
  assert.deepEqual(exits(['CHECK x = 0.', 'c = 1.']), ['CHECK x = 0. > c = 1.']);
  assert.deepEqual(exits(['DO 3 TIMES.', 'IF x = 2.', 'CONTINUE.', 'ENDIF.', 'c = 1.', 'ENDDO.']), ['IF x = 2. > c = 1.'], 'the pass of its own loop');
  assert.deepEqual(exits(['c = 1.', 'IF x = 0.', 'RETURN.', 'ENDIF.']), [], 'an exit after the statement');
  assert.deepEqual(exits(['DO 3 TIMES.', 'CHECK x = 0.', 'ENDDO.', 'c = 1.']), [], 'the pass of another loop');
  assert.deepEqual(exits(['SELECT matnr FROM mara INTO x.', 'CHECK x = 1.', 'ENDSELECT.', 'c = 1.']), [], 'the pass of a SELECT');
  assert.deepEqual(exits(['IF x = 1.', 'RETURN.', 'ELSE.', 'c = 1.', 'ENDIF.']), [], 'the other branch of its own IF');
});
test('a table filled by APPEND is followed to the rows added to it', () => {
  const added = body => {
    const g = graph(['REPORT z.', 'TYPES: BEGIN OF ty, m TYPE i, n TYPE i, END OF ty.', 'TYPES tt TYPE STANDARD TABLE OF ty WITH DEFAULT KEY.', 'CLASS lcl DEFINITION.', 'PUBLIC SECTION.',
      'CLASS-METHODS f RETURNING VALUE(rt_rows) TYPE tt.', 'ENDCLASS.', 'CLASS lcl IMPLEMENTATION.', 'METHOD f.', 'DATA ls_row TYPE ty.', 'DATA lt_rows TYPE tt.', ...body, 'ENDMETHOD.', 'ENDCLASS.',
      'START-OF-SELECTION.', 'DATA gt_rows TYPE tt.', 'DATA gs_row TYPE ty.', 'DATA gv_sum TYPE i.', 'gt_rows = lcl=>f( ).', 'LOOP AT gt_rows INTO gs_row.', 'gv_sum = gv_sum + gs_row-n.', 'ENDLOOP.', 'WRITE gv_sum.'].join('\n'), 'gv_sum', body.length + 22);
    const text = id => g.nodes.find(node => node.id === id).text, rows = g.edges.filter(edge => edge.label === 'row added');
    assert(!g.nodes.some(node => /^No assignment/.test(node.text)), 'the table is not reported as never filled');
    return { rows: rows.map(edge => text(edge.from) + ' > ' + text(edge.to)), reads: g.edges.filter(edge => rows.some(row => row.from === edge.to)).map(edge => text(edge.from)), texts: g.nodes.map(node => node.text) };
  };
  const plain = added(['SELECT m n FROM zt INTO TABLE lt_rows.', 'LOOP AT lt_rows INTO ls_row.', 'ls_row-n = ls_row-m * 2.', 'APPEND ls_row TO rt_rows.', 'ENDLOOP.']);
  assert.deepEqual(plain.rows, ['APPEND ls_row TO rt_rows. > RT_ROWS']);
  assert(plain.texts.includes('ls_row-n = ls_row-m * 2.') && plain.texts.includes('SELECT m n FROM zt INTO TABLE lt_rows.'), 'through the row to what it is made of');
  const lines = added(['ls_row-n = 1.', 'APPEND ls_row TO lt_rows.', 'ls_row-n = 2.', 'APPEND ls_row TO lt_rows.', 'APPEND LINES OF lt_rows TO rt_rows.']);
  assert.deepEqual(lines.rows, ['APPEND LINES OF lt_rows TO rt_rows. > RT_ROWS', 'APPEND ls_row TO lt_rows. > LT_ROWS', 'APPEND ls_row TO lt_rows. > LT_ROWS'], 'a later row does not replace an earlier one');
  assert.deepEqual(added(['APPEND VALUE #( m = 1 n = 7 ) TO rt_rows.']).reads, ['1', '7'], 'the names of the fields are no variables');
  assert.deepEqual(added(['APPEND INITIAL LINE TO rt_rows.']).reads, ['Initial row']);
});
