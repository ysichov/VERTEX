"use strict";
/* The static path of a value as text for Smart Debugger, which walks along it in SAP (ZCL_SMD_PATH_SEARCH, smd-path/1):
   the statements that can influence the value and, for each routine, the variables of it that matter. */
const { buildIndex } = require('./value-origin-model');

// What the debugger stops at. A declaration, a literal or an unresolved call is no statement of its own.
const STATEMENTS = new Set(['calculation', 'select', 'call', 'condition', 'loop', 'append', 'parameter']);
const upper = value => String(value || '').toUpperCase();

/* The routine as the debugger names it: CLASS!METHOD for a method of a global class, whose include begins at METHOD;
   INCLUDE!EVENT with the include's own lines for the rest. null where the include cannot be told from the source. */
function unitOf(source, procedure) {
  const name = upper(source.programInclude || source.objectName || source.name), type = upper(source.objectType);
  if (type === 'CLAS' && (source.include || 'main') === 'main' && upper(procedure.owner) === name) return { unit: name + '!' + upper(procedure.name), first: procedure.line };
  const part = { definitions: 'CCDEF', implementations: 'CCIMP', macros: 'CCMAC' }[source.include];
  if (type === 'CLAS' && part) return { unit: name + part + '!' + upper(procedure.name), first: 1 };
  if (type === 'PROG') return { unit: name + '!' + (procedure.name === 'GLOBAL' ? 'START-OF-SELECTION' : upper(procedure.name)), first: 1 };
  return null;
}

/* The line behind which a routine does not come back to the path: its last statement there, or the end of a loop round one.
   An ENDSELECT counts with any statement before it: its SELECT is not told from a single one here, and later is safe. */
function lastLine(procedure, lines) {
  const loops = [];
  let last = Math.max(...lines);
  for (const s of procedure.body) {
    const word = upper(s.tokens[0]?.value);
    if (['LOOP', 'DO', 'WHILE'].includes(word)) loops.push(s.line);
    else if (['ENDLOOP', 'ENDDO', 'ENDWHILE'].includes(word)) { const from = loops.pop(); if ([...lines].some(at => at >= from && at <= s.line)) last = Math.max(last, s.line); }
    else if (word === 'ENDSELECT' && [...lines].some(at => at <= s.line)) last = Math.max(last, s.line);
  }
  return last;
}

/* { text, statements, left_out }: left_out names the routines that are on the path and not in the text. */
function smdPath(graph, sources) {
  const procedures = new Map(buildIndex(sources).procedures.map(p => [p.id, p])), units = new Map(), leftOut = new Set();
  for (const node of graph.nodes) {
    const procedure = procedures.get(node.procedureId), statement = STATEMENTS.has(node.kind) && node.line;
    if (!procedure || !statement && node.kind !== 'value') continue;
    const place = unitOf(procedure.source, procedure);
    if (!place) { if (statement) leftOut.add(node.location); continue; }
    if (!units.has(place.unit)) units.set(place.unit, { lines: new Map(), vars: new Set(), procedure, first: place.first });
    const unit = units.get(place.unit);
    if (!statement) { const name = upper(node.text); if (!name.startsWith('SY-')) unit.vars.add(name); continue; }
    unit.lines.set(node.line - place.first + 1, (procedure.source.text.split('\n')[node.line - 1] || '').split(/\s+/).filter(Boolean).join(' '));
  }
  const text = ['smd-path/1', 'value ' + upper(graph.selectedVariable)];
  let statements = 0;
  for (const [name, { lines, vars, procedure, first }] of units) {
    if (!lines.size) continue;
    const last = lastLine(procedure, new Set([...lines.keys()].map(line => line + first - 1))) - first + 1;
    text.push('unit ' + name, ...[...vars].sort().map(v => 'vars ' + v), 'last ' + last, ...[...lines].sort((a, b) => a[0] - b[0]).map(([line, code]) => 'line ' + line + ' | ' + code));
    statements += lines.size;
  }
  if (!statements) throw new Error('The path of ' + graph.selectedVariable + ' has no statement Smart Debugger could stop at' + (leftOut.size ? ': ' + [...leftOut].join(', ') : '') + '.');
  return { text: text.join('\r\n') + '\r\n', statements, left_out: [...leftOut] };
}
// What the button says afterwards.
const pathCopied = path => 'Path copied: ' + path.statements + ' statements' + (path.left_out.length ? '. Not in it, Smart Debugger cannot find them: ' + path.left_out.join(', ') : '');
/* The same for VERTEX Smart Debugger, from the analysis its host keeps: of the value it is asked for, not of another one
   analysed since. { text, said, statements, left_out } */
function smdPathOf(graph, sources, variable) {
  if (!variable) throw new Error('Choose the value in Variables first.');
  if (!graph || upper(graph.selectedVariable) !== upper(variable)) throw new Error('Press Analyze flow path for ' + upper(variable) + ' first.');
  const path = smdPath(graph, sources);
  return { text: path.text, said: pathCopied(path), statements: path.statements, left_out: path.left_out };
}
module.exports = { smdPath, pathCopied, smdPathOf };
