"use strict";

const { tokenize } = require('./value-origin-tokens');
const {isProcedureEnd,classifyStatement}=require('./abap-control');
const U = value => String(value || '').toUpperCase();
const words = new Set(('ABAP_TRUE ABAP_FALSE SPACE INITIAL AND OR NOT IS BOUND EQ NE GT GE LT LE ' +
  'IF ELSE ELSEIF ENDIF CASE WHEN OTHERS ENDCASE LOOP AT INTO ASSIGNING ENDLOOP DO ENDDO WHILE ENDWHILE TRY CATCH ENDTRY ' +
  'DATA FINAL CONSTANTS STATICS TYPE LIKE REF TO VALUE NEW CONV CAST COND SWITCH CORRESPONDING BASE ' +
  'IMPORTING EXPORTING CHANGING RECEIVING RETURNING OPTIONAL DEFAULT PREFERRED PARAMETER ' +
  'SELECT SINGLE FROM JOIN ON WHERE AS TABLE FIELDS ORDER BY UP DOWN ASCENDING DESCENDING ' +
  'REPORT START-OF-SELECTION WRITE CLEAR MOVE ADD SUBTRACT MULTIPLY DIVIDE COMPUTE ' +
  'CLASS INTERFACE ENDCLASS ENDINTERFACE DEFINITION IMPLEMENTATION PUBLIC PRIVATE PROTECTED SECTION ' +
  'METHOD METHODS CLASS-METHODS ENDMETHOD INTERFACES ENDSELECT CHECK RETURN EXIT CONTINUE ' +
  'FORM ENDFORM FUNCTION ENDFUNCTION CALL TRANSPORTING NO ROWS CLIENT SPECIFIED DISTINCT GROUP HAVING WHEN THEN ELSE PARAMETERS RADIOBUTTON DEFAULT').split(' '));
const modes = new Set(['IMPORTING', 'EXPORTING', 'CHANGING', 'RETURNING', 'RECEIVING']);
const cache = new Map();
const word = t => t && t.kind === 'word';
const variable = t => word(t) && !words.has(U(t.value));
const text = ts => ts.map(t => t.value).join(' ').split(' .').join('.').split('( ').join('(').split(' )').join(')');
const val = (ts, i) => U(ts[i]?.value);
const find = (ts, value, start = 0) => ts.findIndex((t, i) => i >= start && U(t.value) === value);
function close(ts, at) { if (at < 0) return -1; let depth = 0; for (let i = at; i < ts.length; i++) { if (ts[i].value === '(') depth++; if (ts[i].value === ')' && --depth === 0) return i; } return -1; }
function pathAt(ts, i) {
  if (!word(ts[i])) return null;
  let name = U(ts[i].value), end = i + 1;
  while (['-', '~'].includes(ts[end]?.value) && word(ts[end + 1]) && ts[end - 1].endOffset === ts[end].offset && ts[end].endOffset === ts[end + 1].offset) {
    name += ts[end].value + U(ts[end + 1].value); end += 2;
  }
  return { name, end };
}
function onlyPath(ts) { if (ts[0]?.value === '@') ts = ts.slice(1); const p = pathAt(ts, 0); return p && p.end === ts.length ? p.name : null; }
// The variables an expression reads, each with the tokens it stands in: [{ name, from, to }], `to` past the last token.
function variablePaths(ts) {
  const result = [];
  for (let i = 0; i < ts.length; i++) {
    const p = pathAt(ts, i); if (!p) continue;
    if (variable(ts[i]) && !['TYPE', 'LIKE', 'AS', 'NEW', 'CONV', 'CAST'].includes(val(ts, i - 1)) && !['(', '=>', '~'].includes(ts[p.end]?.value)) result.push({ name: p.name, from: i, to: p.end });
    i = p.end - 1;
  }
  return result;
}
function refs(ts) { return [...new Set(variablePaths(ts).map(path => path.name))]; }
function contains(base, target) { return target === base || target.startsWith(base + '-'); }
function assignment(ts) {
  let depth = 0, equal = -1;
  for (let i = 0; i < ts.length; i++) { if (ts[i].value === '(') depth++; if (ts[i].value === ')') depth--; if (!depth && ['=', '+=', '-=', '*=', '/='].includes(ts[i].value)) { equal = i; break; } }
  if (equal > 0 && !['IF', 'ELSEIF', 'CHECK', 'WHILE', 'SELECT', 'WHEN', 'LOOP'].includes(val(ts, 0))) {
    const start = ['DATA', 'FINAL'].includes(val(ts, 0)) ? 2 : val(ts, 0) === 'COMPUTE' ? 1 : 0;
    const p = pathAt(ts, start);
    if (p && (p.end === equal || (start === 2 && p.end === equal - 1))) return { name: p.name, expression: ts.slice(equal + 1), compound: ts[equal].value !== '=' };
  }
  if (val(ts, 0) === 'MOVE') { const to = find(ts, 'TO'), p = pathAt(ts, to + 1); if (p) return { name: p.name, expression: ts.slice(1, to) }; }
  if (['ADD', 'SUBTRACT', 'MULTIPLY', 'DIVIDE'].includes(val(ts, 0))) {
    const left = ['MULTIPLY', 'DIVIDE'].includes(val(ts, 0)), at = find(ts, left ? 'BY' : val(ts, 0) === 'ADD' ? 'TO' : 'FROM');
    const p = pathAt(ts, left ? 1 : at + 1); if (p) return { name: p.name, expression: left ? ts.slice(at + 1) : ts.slice(1, at), compound: true };
  }
  return null;
}
function callOf(ts) {
  if (val(ts, 0) === 'CALL' && val(ts, 1) === 'METHOD') ts = ts.slice(2);
  let receiver = '', owner = '', at = 0, arrow = '';
  if (val(ts, 0) === 'NEW' && word(ts[1]) && ts[2]?.value === '(') {
    owner = val(ts, 1); at = close(ts, 2) + 1;
    if (ts[at]?.value !== '->') return null;
    arrow = '->'; at++;
  } else {
    const p = pathAt(ts, 0);
    if (!p) return null;
    if (['->', '=>'].includes(ts[p.end]?.value)) { receiver = p.name; arrow = ts[p.end].value; at = p.end + 1; if (arrow === '=>') owner = receiver; }
  }
  const method = pathAt(ts, at);
  const open = method && method.end;
  // After an arrow a name is a method, whatever statement it would be on its own: lo->add( ) is no ADD statement. So is a
  // keyword with its parenthesis right at it and a blank inside - add( x ) -, which no statement writes so.
  const called = method && ts[open]?.value === '(' && ts[open - 1].endOffset === ts[open].offset && callOpen(ts, open);
  if (!method || (!arrow && words.has(method.name) && !called)) return null;
  if (ts[open]?.value === '(' && close(ts, open) === ts.length - 1) return { receiver, owner, arrow, method: method.name, args: ts.slice(open + 1, -1) };
  return null;
}
// The type a TYPE or LIKE at `at` names: REF TO x, a table of x, or the one word.
function typeAfter(ts, at) {
  const t = ts[at + 1]; if (!t) return '';
  const v = String(t.value).toUpperCase();
  if (v === 'REF' && val(ts, at + 2) === 'TO') return 'REF TO ' + (ts[at + 3]?.value || '');
  if (['STANDARD', 'SORTED', 'HASHED'].includes(v) && val(ts, at + 2) === 'TABLE') {
    const of = ts.findIndex((x, i) => i > at && val(ts, i) === 'OF'); return v + ' TABLE OF ' + (of >= 0 ? ts[of + 1]?.value || '' : '');
  }
  if (v === 'TABLE' && val(ts, at + 2) === 'OF') return 'TABLE OF ' + (ts[at + 3]?.value || '');
  // A type written zif=>ty or struc-comp is one name.
  let name = String(t.value), k = at + 2;
  while (['=>', '-', '~'].includes(String(ts[k]?.value)) && ts[k + 1]) { name += ts[k].value + ts[k + 1].value; k += 2; }
  return name;
}
// Every call in a token list, the ones inside the arguments of another included: lo->m( x = me->n( ) ) is two. A call is
// a path, an optional ->/=> and a method name, then a balanced ( ... ); NEW x( )->m( ) is one call.
/* Whether the parenthesis at `at` opens a call is abaplint's to say, not the tokens' neighbours': value-origin-linter
   marks each "(" with call - true where it opens a MethodCall's parameters or a NEW's. Guessed from blanks it took
   IN ( ... ), AND ( ... ) for methods. A "(" with no mark comes from no parse and is refused. */
const callOpen = (ts, at) => {
  const t = ts[at];
  if (t?.value !== '(') return false;
  if (typeof t.call !== 'boolean') throw new Error('A call is read from the abaplint parse (value-origin-linter); this token list has no parse.');
  return t.call;
};
function callsIn(ts, withTokens = false) {
  const found = [];
  for (let i = 0; i < ts.length; i++) {
    if (!word(ts[i])) continue;
    // Constructor-expression types are not functional method names.
    if (['COND','SWITCH','CONV','CAST','VALUE','CORRESPONDING','REDUCE','FILTER','EXACT','REF'].includes(val(ts,i))) {
      const type=pathAt(ts,i+1);let open=type?type.end:i+2;
      if(ts[open]?.value==='=>'){const component=pathAt(ts,open+1);if(component)open=component.end;}
      const last=ts[open]?.value==='('?close(ts,open):-1;
      if(last>=0){found.push(...callsIn(ts.slice(open+1,last), withTokens));i=last;}
      continue;
    }
    let end = -1;
    if (val(ts, i) === 'NEW' && word(ts[i + 1]) && callOpen(ts, i + 2)) {
      const first = close(ts, i + 2);
      if(first>=0){
        found.push({owner:val(ts,i+1),receiver:'',arrow:'->',method:'CONSTRUCTOR',args:ts.slice(i+3,first),...(withTokens?{tokens:ts.slice(i,first+1)}:{})},...callsIn(ts.slice(i+3,first), withTokens));
        if(ts[first+1]?.value!=='->'){i=first;continue;}
      }
      if (first >= 0 && ts[first + 1]?.value === '->') {
        const method = pathAt(ts, first + 2);
        if (method && callOpen(ts, method.end)) end = close(ts, method.end);
      }
    } else {
      const path = pathAt(ts, i); if (!path) continue;
      let open = path.end;
      if (['->', '=>'].includes(ts[path.end]?.value)) { const method = pathAt(ts, path.end + 1); if (!method) continue; open = method.end; }
      if (callOpen(ts, open)) end = close(ts, open);
    }
    if (end < 0) continue;
    const call = callOf(ts.slice(i, end + 1));
    if (!call) continue;
    found.push(withTokens ? {...call,tokens:ts.slice(i,end+1)} : call, ...callsIn(call.args, withTokens));
    i = end;
  }
  return found;
}
// The parameters a FORM takes: USING, CHANGING and TABLES, each name with the type written after it.
/* The interface a FUNCTION statement writes - IMPORTING, EXPORTING, CHANGING, TABLES - read by the transpiler's own reader of it
   (sap-fugr.js moduleSignature, over the statement's tokens). A module whose source has no interface there has none here. */
function functionParameters(p) {
  if (!p.functionStatement) return [];
  let parts;
  // The statement as the source writes it: tokens joined again would part ZIF_X=>TY_Y into three names.
  const first = p.functionStatement[0], last = p.functionStatement[p.functionStatement.length - 1];
  const text = Number.isInteger(first && first.offset) && Number.isInteger(last && last.endOffset)
    ? p.source.text.slice(first.offset, last.endOffset) : p.functionStatement.map(t => t.value).join('');
  try { parts = require('./sap-fugr').moduleSignature(text + '.').parts; }
  catch (_) { return []; }
  return ['IMPORTING', 'EXPORTING', 'CHANGING', 'TABLES'].flatMap(mode => (parts[mode] || []).map(x =>
    ({ name: U(x.name), mode, type: x.refClass ? 'REF TO ' + x.type : x.type || x.structure || x.like || '' })));
}
function formParameters(ts) {
  const out = []; let mode = '';
  for (let i = 2; i < ts.length; i++) {
    const v = val(ts, i);
    if (['USING', 'CHANGING', 'TABLES'].includes(v)) { mode = v; continue; }
    if (!mode || !word(ts[i])) continue;
    if (['TYPE', 'LIKE', 'STRUCTURE'].includes(val(ts, i + 1))) { out.push({ name: v, mode, type: typeAfter(ts, i + 1) }); i += 1; }
    else if (['USING', 'CHANGING', 'TABLES'].includes(val(ts, i - 1))) out.push({ name: v, mode, type: '' });
  }
  return out;
}
function parameters(ts) {
  // !name marks a name as no keyword (IMPORTING !is_x TYPE ...), as SAP's generator and ADT's formatter write it.
  // abaplint gives it as one token (!is_x), the source tokenizer as a symbol before the name: both are taken as the name.
  ts = ts.filter(t => !(t.kind === 'symbol' && t.value === '!'))
    .map(t => typeof t.value === 'string' && t.value.length > 1 && t.value[0] === '!' ? { ...t, value: t.value.slice(1), kind: 'word' } : t);
  const result = []; let mode = '';
  for (let i = 0; i < ts.length; i++) {
    if (modes.has(val(ts, i))) { mode = val(ts, i); continue; }
    if (!mode) continue;
    let name, type = '';
    if (['VALUE', 'REFERENCE'].includes(val(ts, i)) && ts[i + 1]?.value === '(') {
      name = val(ts, i + 2); i = close(ts, i + 1); if (['TYPE', 'LIKE'].includes(val(ts, i + 1))) type = typeAfter(ts, i + 1);
    }
    else if (word(ts[i]) && ['TYPE', 'LIKE'].includes(val(ts, i + 1))) { name = val(ts, i); type = typeAfter(ts, i + 1); }
    if (name) result.push({ name, mode, type });
  }
  return result;
}
// The components of a structure type, read from the TYPES BEGIN OF name ... END OF name that declares it - the tokens the model
// already has. `zif=>ty` names its interface, a bare name any source; a type that is only another type's alias is followed.
// Each component is { name, type, components? }; null where the type is not declared in the sources given.
function typeComponents(sources, typeText, depth = 0) {
  const text = String(typeText || ''), arrow = text.indexOf('=>');
  const owner = arrow >= 0 ? U(text.slice(0, arrow)) : '', name = U(arrow >= 0 ? text.slice(arrow + 2) : text);
  if (!name || depth > 8) return null;
  const joined = ts => ts.map(t => String(t.value)).reduce((all, one, at) => all + (at && !['-', '=>', '~'].includes(one) && !['-', '=>', '~'].includes(all.slice(-1)) && !all.endsWith('=>') ? ' ' : '') + one, '');
  for (const source of sources) {
    if (owner && U(source.objectName) !== owner && U(source.aceOwner) !== owner) continue;
    // A chained TYPES: BEGIN OF ..., ... END OF ... is one statement of the model's own tokens but one statement per part
    // in abaplint's (aceStatements); the open BEGIN OFs are therefore kept across the statements of a source.
    const open = [], found = {};
    for (const statement of parse(source).statements) {
      const ts = statement.tokens || []; if (val(ts, 0) !== 'TYPES') continue;
      const items = [[]];
      for (let i = ts[1]?.value === ':' ? 2 : 1; i < ts.length; i++) { if (ts[i].value === ',') items.push([]); else items[items.length - 1].push(ts[i]); }
      for (const item of items) {
        if (val(item, 0) === 'BEGIN' && val(item, 1) === 'OF') { open.push({ name: U(item[2]?.value), components: [] }); continue; }
        if (val(item, 0) === 'END' && val(item, 1) === 'OF') {
          const done = open.pop(); if (!done) continue;
          if (open.length) open[open.length - 1].components.push({ name: done.name.toLowerCase(), type: 'structure', components: done.components });
          else found[done.name] = done.components;
          continue;
        }
        const type = item.findIndex((t, at) => at > 0 && ['TYPE', 'LIKE'].includes(val(item, at)));
        if (open.length && item[0] && type > 0) open[open.length - 1].components.push({ name: String(item[0].value), type: joined(item.slice(type + 1)) });
        else if (!open.length && type > 0 && U(item[0]?.value) === name) return typeComponents(sources, joined(item.slice(type + 1)), depth + 1);
      }
      if (found[name]) return found[name];
    }
  }
  return null;
}
// The variables a routine's own statements declare: DATA, CONSTANTS, STATICS, FIELD-SYMBOLS and PARAMETERS, and the inline
// DATA( x ) and FINAL( x ) wherever one stands. Read from the tokens the model already has.
function declaredIn(body) {
  const result = [];
  for (const s of body) {
    const ts = s.tokens || [], first = val(ts, 0);
    if (['DATA', 'CONSTANTS', 'STATICS', 'FIELD-SYMBOLS', 'PARAMETERS'].includes(first) && ts[1]?.value !== '(') {
      const at = ts[1]?.value === ':' ? 2 : 1, type = ts.findIndex((x, i) => i > at && ['TYPE', 'LIKE'].includes(val(ts, i)));
      if (ts[at]) result.push({ name: String(ts[at].value), type: type >= 0 ? typeAfter(ts, type) : '', line: s.line });
    }
    for (let i = 0; i < ts.length; i++) {
      if (['DATA', 'FINAL'].includes(val(ts, i)) && ts[i + 1]?.value === '(' && ts[i + 2] && ts[i + 3]?.value === ')') {
        result.push({ name: String(ts[i + 2].value), type: '', line: s.line });
      }
    }
  }
  return result.filter((one, at, all) => all.findIndex(x => x.name.toUpperCase() === one.name.toUpperCase()) === at);
}
// ACE's statements come parsed: their token list is joined once per statement list, not at every call - the index asks
// for it once for each procedure of a source.
const aceParsed = new WeakMap();
function parse(source) {
  if (source.aceStatements) {
    const statements = source.aceStatements, old = aceParsed.get(statements);
    if (old?.count === statements.length) return old.parsed;
    const parsed = { tokens: statements.flatMap(s => s.tokens), statements };
    aceParsed.set(statements, { count: statements.length, parsed });
    return parsed;
  }
  const old = cache.get(source.id); if (old?.text === source.text) return old;
  // A source with no statements of its own is parsed by abaplint as every source is (value-origin-linter), not split
  // from its text here: a call is the parser's to tell.
  const statements = require('./value-origin-linter').parseSource({ objectType: 'PROG', name: source.id, objectName: source.id, ...source }).source.aceStatements;
  const tokens = statements.flatMap(s => s.tokens);
  const parsed = { text: source.text, tokens, statements };
  cache.set(source.id, parsed); if (cache.size > 128) cache.delete(cache.keys().next().value);
  return parsed;
}
// A source's statements as abaplint parsed them (parse): FLOW reads its calls, conditions and writes from these.
// Kept per source object while its text stays: the index asks again for each procedure the slice reaches.
const localParsed = new WeakMap();
function localStatements(source) {
  const kept = localParsed.get(source);
  if (kept?.text === source.text) return kept.statements;
  const statements = readLocalStatements(source);
  localParsed.set(source, { text: source.text, statements });
  return statements;
}
function readLocalStatements(source) {
  // The text a step shows is the source's own - WRITE: / a, b. as written -, not the parser's re-joined tokens. A later
  // element of a chain is shown as its keyword with its own part: WRITE: b.
  const text = String(source.text || '');
  // Parsed from the source's text, whatever statement list came with it: an ACE scan can miss one (inline DATA).
  const { aceStatements, ...own } = source;
  return parse(own).statements.map(s => {
    const first = s.tokens[0], second = s.tokens[1], last = s.tokens[s.tokens.length - 1];
    if (!first || !last) return s;
    let end = last.endOffset; while (text[end] === ' ') end++;
    if (text[end] === '.' || text[end] === ',') end++;
    const between = second ? text.slice(first.endOffset, second.offset) : '';
    const shown = between.includes(':') && between.includes(',')
      ? first.value + ': ' + text.slice(second.offset, end) : text.slice(first.offset, end);
    return { ...s, text: shown };
  });
}
function radioGroups(sources) {
  const groups = new Map();
  for (const source of sources) for (const statement of localStatements(source)) {
    const ts = statement.tokens;
    if (val(ts, 0) !== 'PARAMETERS') continue;
    const parameter = pathAt(ts, 1), radio = find(ts, 'RADIOBUTTON'), group = find(ts, 'GROUP');
    if (!parameter || radio < 0 || group < 0 || !word(ts[group + 1])) continue;
    const name = parameter.name, key = val(ts, group + 1);
    if (!groups.has(key)) groups.set(key, { group: key, choices: [], default: '' });
    const entry = groups.get(key); entry.choices.push({ name, label: name });
    const def = find(ts, 'DEFAULT'); if (def >= 0 && ts[def + 1]) entry.default = name;
  }
  return [...groups.values()];
}
/* The selection screen's other PARAMETERS - a value or AS CHECKBOX - with DEFAULT as written (a literal unquoted) and
   whether SAP would upper-case the input (no LOWER CASE, a character type). Radio buttons are radioGroups'. */
function selectionParameters(sources) {
  const result = [];
  for (const source of sources) for (const statement of localStatements(source)) {
    const ts = statement.tokens;
    if (val(ts, 0) !== 'PARAMETERS' || find(ts, 'RADIOBUTTON') >= 0) continue;
    const parameter = pathAt(ts, 1); if (!parameter) continue;
    const checkbox = find(ts, 'CHECKBOX') >= 0, def = find(ts, 'DEFAULT'), type = find(ts, 'TYPE');
    let value = def >= 0 && ts[def + 1] ? String(ts[def + 1].value) : '';
    if (/^'.*'$|^`.*`$/.test(value)) value = value.slice(1, -1).replace(/''/g, "'");
    const typeName = type >= 0 ? val(ts, type + 1) : 'C';
    const numeric = ['I', 'INT8', 'P', 'F', 'N', 'DECFLOAT16', 'DECFLOAT34'].includes(typeName);
    result.push({ name: parameter.name, kind: checkbox ? 'checkbox' : 'value', default: checkbox ? (U(value) === 'X' ? 'X' : '') : value,
      numeric, upper: !checkbox && !numeric && !(find(ts, 'LOWER') >= 0 && val(ts, find(ts, 'LOWER') + 1) === 'CASE') });
  }
  return result;
}
// Calls and Value Origin append newly discovered sources to request-local
// state. Callers that omit state get an independent index.
function buildIndex(sources, state = {}) {
  const { signatures, interfaces, dependencies, referenceTypes, selected, globals, navigation } =
    state.tables ??= { signatures: new Map(), interfaces: new Map(), dependencies: new Map(), referenceTypes: new Map(),
      selected: new Map(), globals: [], navigation: new Map() };
  const procedures = [];
  for (const source of sources) {
    // ACE resolves reference declarations in its scanner pass. Keep that
    // fact with this source; a CM include normally has no CLASS DEFINITION.
    for (const ref of source.aceRefs || []) {
      const name = U(ref.name), type = U(ref.class);
      if (!name || !type) continue;
      const key = source.id + ':' + name;
      if (!referenceTypes.has(key)) referenceTypes.set(key, new Set());
      referenceTypes.get(key).add(type);
    }
    // The relation is emitted by ACE for the complete class, so it remains
    // available even when this source is only a generated CM method include.
    for (const implementation of source.aceImplementations || []) {
      const owner = U(implementation.class), face = U(implementation.interface);
      if (!owner || !face) continue;
      if (!interfaces.has(owner)) interfaces.set(owner, new Set());
      interfaces.get(owner).add(face);
    }
    // ACE source parsing may expose a referenced class only as its CU
    // declaration include under the caller's program.  That is enough to
    // name ZCL_PRICE_ROAD, but not enough to reach its CM implementation.
    // Request each ACE-discovered class as an object of its own; this is a
    // scanner fact, not a source-text search.
    for (const definition of source.aceClasses || []) {
      const name = U(definition.class);
      if (name) dependencies.set(name, definition.is_intf ? 'INTF' : 'CLAS');
    }
    // A foreign CU may be parsed as part of the caller's ACE snapshot. Its
    // owner comes from ACE's ts_prog-class field. Load that owner separately
    // so its CP/CM implementation participates in the backward slice.
    const externalOwner = U(source.aceOwner);
    if (externalOwner && externalOwner !== U(source.objectName)) dependencies.set(externalOwner, source.aceOwnerType || 'CLAS');
    const global = { id: source.id + ':GLOBAL', name: 'GLOBAL', owner: '', source, body: [], start: 0, end: source.text.length + 1, line: 1 };
    // ACE lists interface METHOD declarations in its unit table as well.
    // They are signatures, not executable bodies and must never become a
    // call target ahead of a class implementation.
    const interfaceSource = source.objectType === 'INTF' || source.aceOwnerType === 'INTF';
    const aceProcedures = new Map();
    const aceProcedure = unit => {
      const owner = U(unit.class || source.objectName), name = U(unit.eventname);
      const key = owner + '~' + name;
      if (!aceProcedures.has(key)) {
        const startStatement = parse(source).statements.find(s => s.aceIndex === unit.index);
        const endStatement = parse(source).statements.find(s => s.aceIndex > unit.end_idx);
        const procedure = { id: source.id + ':' + key, name, owner, source, body: [], start: startStatement?.offset || 0,
          end: endStatement?.offset || source.text.length + 1, line: unit.line || 1 };
        aceProcedures.set(key, procedure); procedures.push(procedure);
      }
      return aceProcedures.get(key);
    };
    procedures.push(global); let owner = ['CLAS', 'INTF'].includes(source.objectType) ? source.objectName : '', current = global, conditions = [];
    for (const raw of parse(source).statements) {
      const ts = raw.tokens, first = val(ts, 0), s = { ...raw, assignment: assignment(ts), call: callOf(ts) };
      const aceUnit = !interfaceSource && source.aceUnits?.find(unit => {
        const kind = U(unit.eventtype);
        return ['METHOD', 'FORM', 'FUNCTION'].includes(kind) && raw.aceIndex >= unit.index && (!unit.end_idx || raw.aceIndex <= unit.end_idx);
      });
      if (aceUnit) current = aceProcedure(aceUnit);
      if (['CLASS', 'INTERFACE'].includes(first) && ts[1]?.value !== '-') { owner = val(ts, 1); if (!interfaces.has(owner)) interfaces.set(owner, new Set()); }
      if (owner && !interfaces.has(owner)) interfaces.set(owner, new Set());
      if (first === 'INTERFACES') interfaces.get(owner)?.add(val(ts, 1));
      if (first === 'METHODS' || (first === 'CLASS' && ts[1]?.value === '-' && val(ts, 2) === 'METHODS')) {
        const start = first === 'METHODS' ? 1 : 3, p = pathAt(ts, start); if (p) signatures.set(owner + '~' + p.name, parameters(ts.slice(p.end)));
      }
      if (['METHOD', 'FORM', 'FUNCTION'].includes(first)) {
        if (!aceUnit) {
          const p = pathAt(ts, 1);
          current = { id: source.id + ':' + owner + ':' + p?.name, name: U(p?.name), owner: U(owner), source, body: [], start: s.offset, end: source.text.length + 1, line: s.line };
          procedures.push(current);
        }
        if (first === 'FORM') current.declaration = ts;
        // A function module as ADT and SAP's ADT extension show it carries its interface in the FUNCTION statement itself.
        if (first === 'FUNCTION') current.functionStatement = ts;
        conditions = []; continue;
      }
      if (isProcedureEnd(first)) { current.end = s.offset; current.endLine = s.line; current = global; conditions = []; continue; }
      if (['ENDIF', 'ENDCASE', 'ENDLOOP', 'ENDDO', 'ENDWHILE', 'ENDTRY'].includes(first)) conditions.pop();
      if (['ELSE', 'ELSEIF', 'WHEN', 'CATCH'].includes(first) && conditions.length) {
        const group = conditions[conditions.length - 1]; conditions[conditions.length - 1] = { ...group, branch: s };
      }
      s.conditions = conditions.slice(); current.body.push(s);
      if (['IF', 'CASE', 'LOOP', 'DO', 'WHILE', 'TRY'].includes(first)) conditions.push({ statement: s, branch: s, loop: ['LOOP', 'DO', 'WHILE'].includes(first) });
      if (['ENDCLASS', 'ENDINTERFACE'].includes(first)) owner = '';
      for (let i = 0; i < ts.length; i++) {
        if (val(ts, i) === 'NEW' && word(ts[i + 1])) dependencies.set(val(ts, i + 1), 'CLAS');
        if (word(ts[i]) && ts[i + 1]?.value === '=>') dependencies.set(val(ts, i), 'CLAS');
        if (val(ts, i) === 'INTERFACES' && word(ts[i + 1])) dependencies.set(val(ts, i + 1), 'INTF');
        if (val(ts, i) === 'TYPE' && val(ts, i + 1) === 'REF' && val(ts, i + 2) === 'TO' && word(ts[i + 3])) dependencies.set(val(ts, i + 3), 'CLAS');
      }
      for (const call of s.aceCalls || []) {
        if (call.class && !call.class.includes('(')) dependencies.set(U(call.class), 'CLAS');
        if (U(call.event) === 'FUNCTION' && call.name && !call.name.includes('(')) dependencies.set(U(call.name), 'FUNC');
      }
    }
    // A module of a local function group: its interface comes from the group's XML (sap-fugr.js moduleParameters).
    for (const param of source.functionParams || []) {
      const key = '~' + U(param.module), params = signatures.get(key) || [];
      if (!params.some(p => p.name === U(param.name))) params.push({ name: U(param.name), mode: param.mode, type: param.type || '' });
      signatures.set(key, params);
    }
    for (const param of source.aceParams || []) {
      // ACE ts_params names the method in EVENT; NAME is the class/unit name
      // in other ACE tables and is deliberately only a legacy fallback here.
      const key = U(param.class || source.objectName) + '~' + U(param.event || param.name), params = signatures.get(key) || [];
      const mode = { I: 'IMPORTING', E: 'EXPORTING', C: 'CHANGING', R: 'RETURNING' }[param.type];
      if (mode && !params.some(p => p.name === U(param.param))) params.push({ name: U(param.param), mode, preferred: param.preferred === 'X' });
      signatures.set(key, params);
    }
  }
  // ACE can expose a method both through an assembled class unit and through
  // its CM include.  They are two representations of one ABAP procedure, not
  // two dispatch targets.  Keep the richest body before resolving calls.

  for (const procedure of procedures) {
    if (procedure.name === 'GLOBAL') { globals.push(procedure); continue; }
    const key = procedure.owner + '~' + procedure.name, previous = selected.get(key);
    const score = p => p.body.length * 1000000 + Math.max(0, p.end - p.start);
    if (!previous || score(procedure) > score(previous)) selected.set(key, procedure);
  }
  // CM includes number their method body from 1. The editor, however, shows
  // the assembled class source. Attach every procedure to the matching METHOD
  // statement in the richest loaded class source so both the shown number and
  // the navigation position are meaningful to the reader.
  for (const source of sources) {
    if (source.objectType === 'INTF' || source.aceOwnerType === 'INTF') continue;
    const owner = U(source.objectName);
    if (!navigation.has(owner)) navigation.set(owner, new Map());
    const methods = navigation.get(owner);
    for (const statement of parse(source).statements) {
      if (val(statement.tokens, 0) !== 'METHOD') continue;
      const name = pathAt(statement.tokens, 1)?.name, previous = methods.get(name);
      if (!previous || previous.source.text.length < source.text.length) methods.set(name, { source, statement });
    }
  }
  for (const procedure of selected.values()) {
    const match = navigation.get(procedure.owner)?.get(procedure.name);
    if (match) {
      procedure.navigationSource = match.source;
      procedure.navigationLine = match.statement.line;
    }
  }
  const signature = p => signatures.get(p.owner + '~' + p.name) || (p.name.includes('~') ? signatures.get(p.name) : null) || [];
  return { procedures: [...globals, ...selected.values()], signatures, interfaces, dependencies, referenceTypes, signature };
}
function argumentsOf(call, p, s, inherited, signature) {
  const ts = call.args, result = { $context: (inherited.$context || '') + '/' + p.id + ':' + s.offset };
  let mode = 'EXPORTING', found = false;
  for (let i = 0; i < ts.length; i++) {
    if (modes.has(val(ts, i))) { mode = val(ts, i); continue; }
    if (!word(ts[i]) || ts[i + 1]?.value !== '=') continue;
    const name = val(ts, i); let end = i + 2, depth = 0;
    for (; end < ts.length; end++) {
      if (depth === 0 && (modes.has(val(ts, end)) || (end > i + 2 && word(ts[end]) && ts[end + 1]?.value === '='))) break;
      if (ts[end].value === '(') depth++; if (ts[end].value === ')') depth--;
    }
    result[name] = { actual: ts.slice(i + 2, end), p, s, inherited, mode }; found = true; i = end - 1;
  }
  if (!found && ts.length) { const formal = signature.find(x => x.preferred) || signature.find(x => x.mode === 'IMPORTING'); if (formal) result[formal.name] = { actual: ts, p, s, inherited, mode: 'EXPORTING' }; }
  const ace = (s.aceCalls || []).find(c => U(c.name).split('~').pop() === call.method.split('~').pop());
  for (const b of ace?.bindings || []) {
    if (!b.inner || !b.outer) continue;
    const name = U(b.inner), mode = { I: 'EXPORTING', E: 'IMPORTING', C: 'CHANGING' }[b.dir] || 'EXPORTING';
    if (result[name]) { result[name].mode = mode; result[name].aceBinding = true; }
    else result[name] = { actual: tokenize(b.outer), p, s, inherited, mode, aceBinding: true };
  }
  return result;
}
function firstBy(items, key) {
  const map = new Map();
  for (const item of items) {
    const k = key(item);
    if (!map.has(k)) map.set(k, item);
  }
  return map;
}
function proceduresByStatement(procedures) {
  const result = new Map();
  for (const p of procedures) for (const s of p.body) {
    if (!result.has(s.aceIndex)) result.set(s.aceIndex, p);
  }
  return result;
}
function resolver(index) {
  const resolving = new Set(), byMethod = new Map(), statements = new WeakMap();
  for (const candidate of index.procedures) {
    if (candidate.source.objectType === 'INTF' || candidate.source.aceOwnerType === 'INTF') continue;
    // Preserve source order for both qualified and unqualified calls.
    for (let name = candidate.name; ; name = name.slice(name.indexOf('~') + 1)) {
      if (!byMethod.has(name)) byMethod.set(name, []);
      byMethod.get(name).push(candidate);
      if (!name.includes('~')) break;
    }
  }
  function types(ts, p, before, bound, depth = 0) {
    if (depth > 15) return new Set();
    if (newOnly(ts)) return new Set([val(ts, 1)]);
    const call = callOf(ts);
    if (call) {
      const result = new Set();
      for (const callee of resolve(call, p, before, bound, depth + 1)) {
        const ret = index.signature(callee).find(x => x.mode === 'RETURNING'); if (!ret) continue;
        const s = { offset: before, line: p.line }, b = argumentsOf(call, p, s, bound, index.signature(callee));
        for (const t of variableTypes(callee, ret.name, callee.end, b, depth + 1)) result.add(t);
      }
      return result;
    }
    const name = onlyPath(ts); return name ? variableTypes(p, name, before, bound, depth + 1) : new Set();
  }
  function variableTypes(p, name, before, bound, depth) {
    if (depth > 15) return new Set();
    const key = p.id + name + before; if (resolving.has(key)) return new Set(); resolving.add(key);
    const result = new Set();
    try {
      // This is an ACE type result, not a source-text declaration heuristic.
      // It retains an interface receiver's type in a method CM include.
      for (const type of index.referenceTypes.get(p.source.id + ':' + name) || []) result.add(type);
      const b = bound[name]; if (b) for (const t of types(b.actual, b.p, b.s.offset, b.inherited, depth + 1)) result.add(t);
      // A parameter the routine's signature types REF TO x is of that type, where no call has bound it.
      for (const x of index.signature(p) || []) if (U(x.name) === U(name) && String(x.type || '').toUpperCase().startsWith('REF TO ')) result.add(U(String(x.type).slice(7)));
      for (const s of p.body) {
        if (s.offset >= before) break;
        if (s.assignment?.name === name) {
          if (!s.conditions.length) result.clear();
          for (const t of types(s.assignment.expression, p, s.offset, bound, depth + 1)) result.add(t);
        }
        if (val(s.tokens, 0) === 'DATA' && val(s.tokens, 1) === name && val(s.tokens, 2) === 'TYPE' && val(s.tokens, 3) === 'REF' && val(s.tokens, 4) === 'TO') result.add(val(s.tokens, 5));
      }
    } finally { resolving.delete(key); }
    return result;
  }
  function resolve(call, p, before, bound, depth = 0) {
    let owners = call.owner ? new Set([call.owner]) : (!call.receiver || call.receiver === 'ME') ? new Set([p.owner]) : variableTypes(p, call.receiver, before, bound, depth + 1);
    if (!statements.has(p)) statements.set(p, firstBy(p.body, s => s.offset));
    const statement = statements.get(p).get(before);
    const aceTargets = (statement?.aceCalls || []).filter(c => U(c.name).split('~').pop() === call.method.split('~').pop() && c.class).map(c => U(c.class));
    // Concrete ACE targets are authoritative. Interface targets are expanded
    // by the inferred concrete references and known implementors below.
    for (const owner of aceTargets) owners.add(owner);
    const result = [];
    const candidates = byMethod.get(call.method) || [];
    for (const candidate of candidates) {
      if (owners.has(candidate.owner) || [...owners].some(owner => index.interfaces.get(candidate.owner)?.has(owner))) result.push(candidate);
    }
    // A dynamic receiver can remain unknown even though ACE has supplied the
    // complete source closure.  That must widen the static call set, not cut
    // the backward path: all loaded implementations of the named method are
    // alternatives.  The caller renders these as "possible targets".
    if (!result.length && call.arrow === '->' && !call.owner) {
      for (const candidate of candidates) result.push(candidate);
      result.possible = result.length > 0;
    }
    return result;
  }
  resolve.owners = (call,p,before) => call.owner ? [call.owner] : (!call.receiver || call.receiver === 'ME') ? [p.owner] : [...variableTypes(p,call.receiver,before,{},0)];
  return resolve;
}

/* APPEND row TO table, APPEND LINES OF other TO table: the table and what is added; no source for INITIAL LINE. */
function appended(ts) {
  if (val(ts, 0) !== 'APPEND') return null;
  let depth = 0, to = -1;
  for (let i = 1; i < ts.length && to < 0; i++) { if (ts[i].value === '(') depth++; else if (ts[i].value === ')') depth--; else if (!depth && val(ts, i) === 'TO') to = i; }
  const table = to > 0 && pathAt(ts, to + 1); if (!table) return null;
  const from = val(ts, 1) === 'LINES' && val(ts, 2) === 'OF' ? 3 : 1;
  return { name: table.name, source: val(ts, 1) === 'INITIAL' && val(ts, 2) === 'LINE' ? null : ts.slice(from, to) };
}
/* The statements that end a procedure or a pass of its loop early, in their order; loop is the loop whose pass ends. */
const exits = new WeakMap();
function exitsOf(p) {
  if (!exits.has(p)) exits.set(p, p.body.flatMap((s, at) => {
    const kind = val(s.tokens, 0);
    if (!['RETURN', 'CHECK', 'EXIT', 'CONTINUE'].includes(kind)) return [];
    const loop = kind === 'RETURN' ? null : s.conditions.filter(c => c.loop).pop() || null;
    // SELECT ... ENDSELECT is a loop too, which the conditions do not hold: its pass ends, not the procedure.
    if (kind !== 'RETURN' && !loop) {
      const next = p.body.slice(at + 1).find(other => ['SELECT', 'ENDSELECT'].includes(val(other.tokens, 0)));
      if (next && val(next.tokens, 0) === 'ENDSELECT') return [];
    }
    return [{ s, loop }];
  }));
  return exits.get(p);
}
function analyze(sources, target, options = {}) {
  const index = options.index || buildIndex(sources), resolve = resolver(index), nodes = [], edges = [], seen = new Map(), calls = new Map();
  const limit = options.maxNodes || 1200; let truncated = false;
  const node = (kind, label, p, s, extra = {}) => {
    if (nodes.length >= limit) { truncated = true; return null; }
    const location = p.owner && p.name !== 'GLOBAL' ? p.owner + '->' + p.name : (p.source.objectName || p.source.name || p.source.id);
    const id = 'n' + nodes.length; nodes.push({ id, kind, text: label, source: p.source.id, location, line: s.line || p.line, statementIndex: s.aceIndex, statementOffset: s.offset, procedureId: p.id, ...extra }); return id;
  };
  const edgeKeys = new Set();
  const edge = (from, to, label) => {
    if (!from || !to) return;
    const key = JSON.stringify([from, to, label]);
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from, to, label });
  };
  function record(call, p, s, matches) {
    const key = p.id + ':' + s.offset + ':' + call.method;
    calls.set(key, { source: p.source.id, line: s.line, statementIndex: s.aceIndex || s.idx || 0, text: s.text, caller: p.owner ? p.owner + '->' + p.name : p.source.objectName || p.source.name || p.source.id,
      method: call.method, callees: matches.map(c => c.owner + '->' + c.name),
      targets: matches.map(c => ({ label: c.owner + '->' + c.name, procedureId: c.id, source: (c.navigationSource || c.source).id, line: c.navigationLine || c.line })),
      possible: matches.length !== 1 || matches.possible === true });
  }
  function conditions(list, p, parent, bound, depth, label = 'execution condition') {
    for (const c of list) {
      const n = node(c.loop ? 'loop' : 'condition', c.statement.text + (c.branch !== c.statement ? ' / ' + c.branch.text : ''), p, c.statement);
      edge(n, parent, c.loop ? 'possible iteration; order/count not evaluated' : label);
      const ts = c.statement.tokens;
      if (val(ts, 0) === 'LOOP') {
        const at = find(ts, 'AT'), into = find(ts, 'INTO');
        expression(ts.slice(at + 1, into >= 0 ? into : ts.length), p, c.statement, n, bound, depth + 1);
        edge(node('boundary', 'Loop-carried values and database-dependent iteration order require runtime evidence.', p, c.statement), n, 'loop boundary');
      } else { for (const v of refs(ts.slice(1))) edge(trace(p, v, c.statement.offset, bound, depth + 1), n, 'condition input'); }
      if (c.branch !== c.statement) for (const v of refs(c.branch.tokens.slice(1))) edge(trace(p, v, c.branch.offset, bound, depth + 1), n, 'branch input');
    }
  }
  /* IF ... RETURN above a statement decides whether it runs, though the statement does not stand in that IF. The same for
     CHECK and EXIT, which leave the procedure outside a loop and, with CONTINUE, the pass inside one. */
  function earlyExits(s, p, parent, bound, depth) {
    for (const e of exitsOf(p)) {
      if (e.s.offset >= s.offset) break;
      if (e.loop && !s.conditions.some(c => c.statement === e.loop.statement)) continue;
      // What both stand in is linked as the statement's own condition already.
      const guards = e.s.conditions.filter(c => val(c.statement.tokens, 0) !== 'TRY' && !s.conditions.some(own => own.statement === c.statement));
      if (val(e.s.tokens, 0) === 'CHECK') guards.push({ statement: e.s, branch: e.s, loop: false });
      conditions(guards, p, parent, bound, depth, 'early exit');
    }
  }
  function trace(p, name, before, bound = {}, depth = 0) {
    if (depth > 60) { truncated = true; return node('boundary', 'Recursion limit: ' + name, p, { line: p.line }); }
    const key = p.id + ':' + name + ':' + before + ':' + (bound.$context || ''); if (seen.has(key)) return seen.get(key);
    const at = p.body.find(s => s.offset >= before) || { line: p.line };
    const root = node('value', name, p, at); seen.set(key, root); if (!root) return root;
    const candidates = [];
    for (const s of p.body) {
      if (s.offset >= before) break;
      const a = s.assignment, ts = s.tokens, into = find(ts, 'INTO');
      let candidate;
      if (a && contains(a.name, name)) candidate = { s, a, suffix: name.slice(a.name.length) };
      // A write to one of the value's own components changes the value too, but only in part: it is kept beside the
      // definitions before it instead of replacing them. Followed into a call, the component goes under the formal's name.
      if (a && a.name.startsWith(name + '-')) { candidates.push({ s, a, suffix: '', part: a.name.slice(name.length) }); continue; }
      // A row added to a table is beside the rows already in it, as a component is.
      const added = appended(ts);
      if (added && contains(added.name, name)) { candidates.push({ s, added, suffix: name.slice(added.name.length) }); continue; }
      if (val(ts, 0) === 'CLEAR' && contains(pathAt(ts, 1)?.name || '?', name)) candidate = { s, clear: true };
      if (val(ts, 0) === 'SELECT' && into >= 0) {
        let start = into + 1; while (['@', 'TABLE', 'CORRESPONDING', 'FIELDS', 'OF'].includes(val(ts, start))) start++;
        if (val(ts, start) === 'DATA') start += 2;
        const selected = pathAt(ts, start); if (selected && contains(selected.name, name)) candidate = { s, sql: true };
      }
      if (s.call) {
        const matches = resolve(s.call, p, s.offset, bound), b = argumentsOf(s.call, p, s, bound, matches.length ? index.signature(matches[0]) : []);
        for (const [formal, binding] of Object.entries(b)) {
          if (!['CHANGING', 'IMPORTING', 'RECEIVING'].includes(binding?.mode)) continue;
          const actual = onlyPath(binding.actual); if (actual && contains(actual, name)) candidate = { s, call: s.call, matches, formal, suffix: name.slice(actual.length) };
          else if (actual && actual.startsWith(name + '-')) candidates.push({ s, call: s.call, matches, formal, suffix: '', part: actual.slice(name.length) });
        }
      }
      if (candidate) { if (!s.conditions.length) candidates.length = 0; candidates.push(candidate); }
    }
    // Older ACE scanners can omit inline declarations such as
    // DATA(lv_scenario) = COND ... .  Do not merge them into ACE's procedure
    // graph (that changes its method boundaries); use one only when ACE has
    // no definition for the requested local name.
    if (!candidates.length && p.source.aceStatements) {
      for (const raw of localStatements(p.source)) {
        if (raw.offset >= before) continue;
        const a = assignment(raw.tokens);
        if (a && contains(a.name, name)) {
          candidates.push({ s: { ...raw, assignment: a, call: callOf(raw.tokens), conditions: [] }, a,
            suffix: name.slice(a.name.length) });
        }
      }
    }
    // Writes to components only leave the rest of the value as it came in: where it came from is still asked.
    if (!candidates.length || candidates.every(c => c.s.conditions.length || c.part || c.added)) {
      const formal = Object.keys(bound).find(k => !k.startsWith('$') && contains(k, name)), b = formal && bound[formal];
      const output = index.signature(p).find(param => param.mode === 'RETURNING' && contains(param.name, name));
      if (output && candidates.some(c => c.added)) { /* it starts empty and has its rows from there */ }
      else if (output) edge(node('literal', 'No assignment in loaded ACE statements: ' + name, p, { line: p.line }), root, 'assignment not found');
      else if (b && b.mode !== 'IMPORTING') { const n = node('parameter', text(b.actual) + name.slice(formal.length) + ' → ' + name, b.p, b.s, { copy: !!(onlyPath(b.actual) || callOf(b.actual)) }); edge(n, root, 'actual → formal'); expression(b.actual, b.p, b.s, n, b.inherited, depth + 1, name.slice(formal.length)); }
      else {
        const loop = p.body.find(s => s.offset < before && val(s.tokens, 0) === 'LOOP' && (() => { const i = find(s.tokens, 'INTO'), a = val(s.tokens, i + 1) === 'DATA' ? i + 3 : i + 1; return contains(pathAt(s.tokens, a)?.name || '?', name); })());
        if (loop) { const n = node('loop', loop.text, p, loop); edge(n, root, 'row from table'); const at = find(loop.tokens, 'AT'), into = find(loop.tokens, 'INTO'); expression(loop.tokens.slice(at + 1, into), p, loop, n, bound, depth + 1); }
        else {
          const declaration = [...p.body, ...index.procedures.filter(q => q.source.id === p.source.id && q.name === 'GLOBAL').flatMap(q => q.body)].find(s => {
            const first = val(s.tokens, 0), start = s.tokens[1]?.value === '(' ? 2 : 1;
            return ['PARAMETERS', 'DATA', 'STATICS', 'CONSTANTS'].includes(first) && contains(pathAt(s.tokens, start)?.name || '?', name);
          });
          edge(node(declaration ? 'input' : 'unknown', declaration ? declaration.text + ' (initial/input value)' : 'Unresolved input / caller / alias: ' + name, p, declaration || { line: p.line }), root, 'input');
        }
      }
    }
    for (const c of candidates) {
      const n = node(c.added ? 'append' : c.sql ? 'select' : c.call ? 'call' : 'calculation', c.s.text, p, c.s, {
        conditional: !!c.s.conditions.length || !!c.part, component: c.suffix || c.part || '',
        // The value is taken over unchanged: a plain copy, the result of one call, or a parameter handed over.
        copy: !c.part && !c.clear && !c.sql && !c.added && (c.a ? !c.a.compound && !!(onlyPath(c.a.expression) || callOf(c.a.expression)) : !!c.call),
        componentTransfer: !!c.a && !!c.suffix && !!onlyPath(c.a.expression)
      });
      edge(n, root, c.added ? 'row added' : c.part ? 'component ' + c.part.slice(1) : c.s.conditions.length ? 'possible definition' : 'definition');
      conditions(c.s.conditions, p, n, bound, depth);
      earlyExits(c.s, p, n, bound, depth);
      if (c.clear) edge(node('literal', 'Initial value', p, c.s), n, 'CLEAR');
      if (c.added && !c.added.source) edge(node('literal', 'Initial row', p, c.s), n, 'constant');
      else if (c.added) {
        // VALUE #( a = b ) as a whole row: its fields are names of the row, only what they get is read.
        const row = c.added.source, open = row.findIndex(t => t.value === '('), fields = val(row, 0) === 'VALUE' && !c.suffix ? Object.entries(argumentsOf({ args: row.slice(open + 1, close(row, open)) }, p, c.s, bound, [])).filter(([field, got]) => !field.startsWith('$') && got?.actual) : [];
        if (fields.length) for (const [, got] of fields) expression(got.actual, p, c.s, n, bound, depth + 1);
        else expression(row, p, c.s, n, bound, depth + 1, c.suffix);
      }
      if (c.a) { expression(c.a.expression, p, c.s, n, bound, depth + 1, c.suffix); if (c.a.compound) edge(trace(p, name, c.s.offset, bound, depth + 1), n, 'previous value'); }
      if (c.sql) {
        const ts = c.s.tokens, tables = []; for (let i = 0; i < ts.length; i++) if (['FROM', 'JOIN'].includes(val(ts, i))) tables.push(ts[i + 1]?.value);
        edge(node('database', 'Database rows: ' + tables.join(', ') + '; contents and sy-subrc require runtime evidence', p, c.s), n, 'data source');
        const into = find(ts, 'INTO'); for (let i = 0; i < ts.length; i++) if (ts[i].value === '@' && i !== into + 1) { const v = pathAt(ts, i + 1); if (v && !contains(v.name, name)) edge(trace(p, v.name, c.s.offset, bound, depth + 1), n, 'SQL input'); }
      }
      if (c.call) {
        record(c.call, p, c.s, c.matches);
        if (c.call.receiver && c.call.receiver !== 'ME' && c.call.arrow === '->') edge(trace(p, c.call.receiver, c.s.offset, bound, depth + 1), n, 'dispatch receiver');
        if (!c.matches.length) edge(node('unknown', 'Unresolved call: ' + c.s.text, p, c.s), n, 'call boundary');
        for (const callee of c.matches) {
          const b = argumentsOf(c.call, p, c.s, bound, index.signature(callee));
          const formal = c.formal;
          edge(trace(callee, formal + c.suffix, callee.end, b, depth + 1), n, (c.matches.length > 1 ? 'possible ' : '') + callee.owner + '->' + callee.name + ' / ' + formal);
        }
      }
    }
    return root;
  }
  function expression(ts, p, s, parent, bound, depth, suffix = '') {
    if (depth > 60 || !parent) { truncated = true; return; }
    const call = callOf(ts);
    if (call) {
      const matches = resolve(call, p, s.offset, bound); record(call, p, s, matches); let returned = false;
      if (call.receiver && call.receiver !== 'ME' && call.arrow === '->') edge(trace(p, call.receiver, s.offset, bound, depth + 1), parent, 'dispatch receiver');
      for (const callee of matches) {
        const formal = index.signature(callee).find(x => x.mode === 'RETURNING'); if (!formal) continue; returned = true;
        const bindings = argumentsOf(call, p, s, bound, index.signature(callee));
        // The parent definition already owns the complete ABAP statement.
        // Repeating it here only obscures that this node denotes its returned
        // value, rather than a second execution of the statement.
        const n = node('call', 'RETURNING ' + formal.name + suffix, p, s, { callee: callee.owner + '->' + callee.name, possible: matches.length > 1 || matches.possible === true });
        edge(n, parent, 'return' + suffix);
        edge(trace(callee, formal.name + suffix, callee.end, bindings, depth + 1), n, 'RETURNING ' + formal.name);
        // A returned value also depends on the values supplied to this call.
        // Keep the actual argument visible even when the callee reaches it
        // only through another dispatch or an ACE analysis boundary.
        for (const [name, binding] of Object.entries(bindings)) {
          if (name.startsWith('$') || !binding.aceBinding || !['EXPORTING', 'CHANGING'].includes(binding.mode)) continue;
          const argument = node('parameter', name + ' = ' + text(binding.actual), p, s);
          edge(argument, n, 'argument ' + name);
          expression(binding.actual, p, s, argument, bound, depth + 1);
        }
      }
      if (!returned) edge(node('unknown', 'Unresolved call: ' + text(ts), p, s), parent, 'call boundary');
      return;
    }
    const path = onlyPath(ts); if (path && !words.has(path)) { edge(trace(p, path + suffix, s.offset, bound, depth + 1), parent, 'operand'); return; }
    if (suffix && val(ts, 0) === 'VALUE') {
      const open = ts.findIndex(t => t.value === '('), end = close(ts, open), fields = argumentsOf({ args: ts.slice(open + 1, end) }, p, s, bound, []), component = suffix.slice(1).split('-')[0];
      if (fields[component]) { expression(fields[component].actual, p, s, parent, bound, depth + 1, suffix.slice(component.length + 1)); return; }
      if (find(ts, 'BASE') < 0) edge(node('literal', 'Initial value of ' + suffix, p, s), parent, 'omitted VALUE component');
      else edge(node('boundary', 'Structure constructor component unresolved: ' + suffix + ' in ' + text(ts), p, s), parent, 'constructor');
      return;
    }
    if (['CONV', 'CAST', 'COND', 'SWITCH'].includes(val(ts, 0))) { const open = ts.findIndex(t => t.value === '('); if (open >= 0 && close(ts, open) === ts.length - 1) { expression(ts.slice(open + 1, close(ts, open)), p, s, parent, bound, depth + 1, suffix); return; } }
    if (val(ts, 0) === 'NEW') { edge(node('literal', text(ts), p, s), parent, 'object construction'); return; }
    // Resolve nested calls in arithmetic without treating their formal names as variables.
    const remaining = [];
    for (let i = 0; i < ts.length; i++) {
      if (['CONV', 'CAST', 'COND', 'SWITCH'].includes(val(ts, i))) {
        const open = ts.findIndex((t, j) => j > i && t.value === '('), end = close(ts, open);
        if (open > i && end > open) { expression(ts.slice(i, end + 1), p, s, parent, bound, depth + 1); i = end; continue; }
      }
      let end = -1;
      for (let j = i; j < ts.length && j < i + 10; j++) if (ts[j].value === '(') { end = close(ts, j); break; }
      if (end >= i && callOf(ts.slice(i, end + 1))) { expression(ts.slice(i, end + 1), p, s, parent, bound, depth + 1); i = end; } else remaining.push(ts[i]);
    }
    const variables = refs(remaining);
    if (!variables.length) edge(node('literal', text(remaining), p, s), parent, 'constant');
    for (const v of variables) edge(trace(p, v, s.offset, bound, depth + 1), parent, 'operand');
    if (suffix) edge(node('boundary', 'Component projection not supported for this expression: ' + suffix, p, s), parent, 'projection boundary');
  }
  const source = sources.find(s => s.id === target.source); if (!source) throw new Error('Selected source is not present.');
  const parsed = parse(source), token = parsed.tokens.find(t => t.line >= target.line);
  let before = target.offset === undefined ? (token?.offset ?? source.text.length) : target.offset;
  // Selecting an assignment's destination asks for the result of that
  // assignment. A selection in its operands still asks for the incoming value.
  const selected = parsed.statements.find(s => s.offset === before);
  const selectedAssignment = selected && assignment(selected.tokens);
  if (selectedAssignment && contains(selectedAssignment.name, U(target.variable))) {
    const start = ['DATA', 'FINAL'].includes(val(selected.tokens, 0)) ? 2 : val(selected.tokens, 0) === 'COMPUTE' ? 1 : 0;
    const destination = pathAt(selected.tokens, start);
    const cursor = target.cursorOffset ?? (target.column === undefined ? before : source.text.split('\n').slice(0, target.line - 1).reduce((n, line) => n + line.length + 1, 0) + target.column);
    if (destination && cursor >= selected.tokens[start].offset && cursor <= selected.tokens[destination.end - 1].endOffset) before = selected.offset + 1;
  }
  const p = index.procedures.filter(p => p.source.id === source.id && p.start <= before && p.end >= before).sort((a, b) => b.start - a.start)[0];
  if (!p) throw new Error('No procedure at selected location.');
  const root = trace(p, U(target.variable), before);
  // A method declaration is a navigation fallback, not a contribution to the
  // value. Prefer the first actual BSE node inside each resolved callee as a
  // call target, so a stack link opens a participating expression.
  const component = U(target.variable).split('-').pop();
  for (const call of calls.values()) for (const destination of call.targets || []) {
    // A generic "value" node is the method's formal parameter and normally
    // points at its declaration.  It is not useful navigation evidence.  A
    // calculation/select node is an actual statement that participates in the
    // selected component, and is therefore the place a call-path link should
    // land.
    const evidence = nodes
      .filter(node => node.location === destination.label && ['calculation', 'select'].includes(node.kind))
      .sort((left, right) => {
        const leftMatches = U(left.component).split('-').pop() === component ? 0 : 1;
        const rightMatches = U(right.component).split('-').pop() === component ? 0 : 1;
        return leftMatches - rightMatches || left.line - right.line;
      })[0];
    if (evidence) { destination.source = evidence.source; destination.line = evidence.line; destination.evidence = true; }
    // The concise call stack is a stack of transformations of the selected
    // component. Factory/configuration calls still exist in the dependency
    // tree, but do not masquerade as amount calculations.
    destination.writesSelectedValue = nodes.some(node => {
      if (node.location !== destination.label || node.kind !== 'calculation') return false;
      const left = U(node.text).split('=').shift().trim();
      return left === component || left.endsWith('-' + component) ||
        (node.componentTransfer && U(node.component).split('-').pop() === component);
    });
  }
  for (const call of calls.values()) call.transformsSelectedValue = (call.targets || []).some(destination => destination.writesSelectedValue);
  // The graph is walked backward, so discovery order is dependency order, not
  // source order.  The call-path panel is a source navigator: keep its rows in
  // the order in which the corresponding ABAP statements appear.
  const orderedCalls = [...calls.values()].sort((left, right) =>
    String(left.source).localeCompare(String(right.source)) || left.line - right.line ||
    String(left.caller).localeCompare(String(right.caller)) || String(left.method).localeCompare(String(right.method)));
  // ACE owns execution order. BSE contributes only the relevance mask; never
  // reconstruct this order from its backward dependency edges.
  const operationKinds = new Set(['calculation', 'select', 'call', 'parameter']);
  // Lookups the per-step loops below make, built once per source: a step of a long flow no longer walks every procedure,
  // statement and node. Each map keeps the match a linear search would have found first.
  const procedureById = firstBy(index.procedures, p => p.id), bySource = new Map();
  for (const p of index.procedures) {
    if (!bySource.has(p.source.id)) bySource.set(p.source.id, []);
    bySource.get(p.source.id).push(p);
  }
  const lookups = new Map(sources.map(source => {
    const procedures = bySource.get(source.id) || [];
    const procedureByStatement = proceduresByStatement(procedures);
    return [source.id, { procedures, procedureByStatement, global: procedures.find(p => p.name === 'GLOBAL'),
      statementByLine: firstBy(source.aceStatements || [], statement => statement.line),
      reachedIndex: new Set(), reachedOffset: new Set(), calculatedLines: new Set() }];
  }));
  for (const node of nodes) {
    const at = lookups.get(node.source); if (!at) continue;
    if (operationKinds.has(node.kind)) node.statementIndex !== undefined ? at.reachedIndex.add(node.statementIndex) : at.reachedOffset.add(node.statementOffset);
    if (node.kind === 'calculation' || node.kind === 'select') at.calculatedLines.add(node.line);
  }
  const stepsBySource = new Map();
  for (const source of sources) {
    const at = lookups.get(source.id);
    const statements = new Map((source.aceStatements || []).map(statement => [statement.aceIndex ?? statement.idx, statement]));
    const statementOf = step => statements.get(step.statement_index || step.idx) || at.statementByLine.get(step.line);
    const stepIds = new Set();
    const steps = (source.aceFlowSteps || []).filter(step => {
      const statement = statementOf(step);
      const reached = statement && (at.reachedIndex.has(statement.aceIndex) || at.reachedOffset.has(statement.offset));
      const stepId = step.line + ':' + (step.statement_index || step.idx || 0);
      if (stepIds.has(stepId) || !reached) return false;
      stepIds.add(stepId);
      return true;
    }).map(step => {
      const procedure = at.procedureByStatement.get(step.statement_index || step.idx);
      return {
        source: source.id, line: step.line, statementIndex: step.statement_index || step.idx || 0, text: statementOf(step)?.text || (step.calculated || []).map(change => change.name).join(', '),
        calculated: (step.calculated || []).map(change => String(change.name)), composed: (step.composed || []).map(item => String(item.name)),
        scope: (source.aceOwner || source.objectName || source.name) + '->' + (procedure?.name || step.eventname || 'GLOBAL'),
        event: procedure?.name || U(step.eventname)
      };
    }).sort((left, right) => left.line - right.line);
    stepsBySource.set(source.id, steps);
  }
  const callsAt = new Map();
  for (const call of orderedCalls) {
    const key = call.source + ':' + call.line + ':' + call.statementIndex;
    if (!callsAt.has(key)) callsAt.set(key, []);
    callsAt.get(key).push(call);
  }
  // A pair of editor breakpoints limits only the entry procedure.  A called
  // method is still shown as a complete frame, also when it is in the same
  // source: the breakpoints stand in the entry procedure, not in it.
  const flowBounds = target.flowBounds && target.flowBounds.source === target.source &&
    Number.isInteger(target.flowBounds.from) && Number.isInteger(target.flowBounds.to) &&
    target.flowBounds.from < target.flowBounds.to ? target.flowBounds : null;
  const executionFlow = [];
  const emitFlow = (source, depth = 0, active = new Set(), event = '') => {
    const activeKey = source + ':' + event;
    if (active.has(activeKey)) return;
    const next = new Set(active); next.add(activeKey);
    for (const step of (stepsBySource.get(source) || []).filter(step =>
      (!event || step.event === event) && (!flowBounds || depth > 0 || source !== target.source ||
        (step.line >= flowBounds.from && step.line <= flowBounds.to)))) {
      const relatedCalls = callsAt.get(source + ':' + step.line + ':' + step.statementIndex) || [];
      if (!relatedCalls.length) executionFlow.push({ type: 'operation', depth, ...step });
      for (const call of relatedCalls) {
        executionFlow.push({ type: 'call', depth, source: call.source, line: call.line, text: call.text, caller: call.caller, targets: call.targets || [] });
        for (const target of call.targets || []) {
          const procedure = procedureById.get(target.procedureId);
          if (procedure) emitFlow(procedure.source.id, depth + 1, next, procedure.name);
        }
      }
    }
  };
  // The flow starts in the routine the selection stands in; the routines it calls follow at their calls, once.
  emitFlow(target.source, 0, new Set(), p.name);
  // The point inventory comes from ACE Flow, not from the client parser. The
  // client only marks whether the already-built backward slice reached it.
  const flow = sources.flatMap(source => (source.aceFlowSteps || []).flatMap(step => (step.calculated || []).map(change => {
    const dependencies = (step.composed || []).map(dependency => String(dependency.name));
    const included = lookups.get(source.id).calculatedLines.has(change.line);
    const owner = U(change.class || source.aceOwner || source.objectName);
    const event = U(change.eventname);
    const statement = lookups.get(source.id).statementByLine.get(change.line);
    return { id: source.id + ':' + change.line + ':' + U(change.name), source: source.id, include: source.name, line: change.line,
      scope: owner && event ? owner + '→' + event : (owner || source.name), changed: String(change.name), dependencies, included,
      text: statement?.text || String(change.name),
      reason: included ? 'Reached by the backward slice of the selected value.' : 'Not reached by the backward slice of the selected value.' };
  })));
  // A composed variable belongs to the calculation that produces it, not to
  // the initial selected value. Link every dependency to that calculation in
  // the same ACE execution scope; unresolved values remain terminal inputs.
  // A whole structure calculated (SELECT ... INTO @DATA(ls_x)) is what any of its fields is read from: ls_x-price links to it.
  const flowByScope = new Map();
  for (const point of flow) { const key = point.source + '\n' + point.scope; if (!flowByScope.has(key)) flowByScope.set(key, []); flowByScope.get(key).push(point); }
  for (const point of flow) point.links = point.dependencies.map(name => {
    const candidates = flowByScope.get(point.source + '\n' + point.scope).filter(candidate => U(candidate.changed) === U(name) || U(name).startsWith(U(candidate.changed) + '-'));
    candidates.sort((left, right) => Math.abs(left.line - point.line) - Math.abs(right.line - point.line));
    return { name, pointId: candidates[0]?.id || '' };
  });
  const conditionsByScope = new Map(), nodeById = firstBy(nodes, node => node.id), edgesTo = new Map();
  for (const node of nodes) if (node.kind === 'condition') {
    const key = node.source + '\n' + node.location; if (!conditionsByScope.has(key)) conditionsByScope.set(key, []); conditionsByScope.get(key).push(node);
  }
  for (const edge of edges) { if (!edgesTo.has(edge.to)) edgesTo.set(edge.to, []); edgesTo.get(edge.to).push(edge); }
  for (const point of flow) {
    const condition = (conditionsByScope.get(point.source + '\n' + point.scope) || []).filter(node => node.line <= point.line).sort((left, right) => right.line - left.line)[0];
    point.condition = condition && {
      text: condition.text,
      inputs: (edgesTo.get(condition.id) || []).map(edge => nodeById.get(edge.from)?.text).filter(Boolean)
    };
  }
  // FLOW is the ACE flow already collected for BSE.  Editor breakpoints only
  // bound the source currently being analysed; referenced objects retain their
  // own complete coordinate range.
  const boundedFlow = flowBounds ? flow.filter(point => point.source !== target.source ||
    (point.line >= flowBounds.from && point.line <= flowBounds.to)) : flow;
  // ACE's calculated records are deliberately a sparse BSE slice.  Full FLOW
  // needs the actual ABAP statement stream instead: calls, conditions, loops
  // and writes must remain visible even when they do not calculate a value.
  const includedLines = new Map();
  for (const point of boundedFlow) if (point.included) { if (!includedLines.has(point.source)) includedLines.set(point.source, new Set()); includedLines.get(point.source).add(point.line); }
  // A program's INCLUDE stands for the include's statements: they are listed where it stands, under the event open there,
  // and an event the include opens goes on after it.
  const includeSources = new Map(sources.filter(source => source.programInclude)
    .map(source => [U(source.objectName) + ':' + U(source.programInclude), source])), written = new Set();
  // at: the line of the selected source the statement stands on - for an include's statement, that of its INCLUDE.
  const flowOf = (source, event = '', at = null) => {
    // A program's statements outside any form or method belong to the event
    // that opened them, and to START-OF-SELECTION when none did - that is
    // where ABAP runs them. The event names the level; it is not a step in it.
    // A class's DEFINITION ... ENDCLASS declares and runs nothing: its sections and METHODS are not steps of the flow.
    let definition = false;
    const rows = localStatements(source).flatMap((statement, statementIndex) => {
    if (statement.parserKind === 'Include') {
      const key = U(source.objectName) + ':' + U(statement.tokens[1]?.value), include = includeSources.get(key);
      if (!include || written.has(key)) return [];
      written.add(key);
      const inner = flowOf(include, event, at ?? (source.id === target.source ? statement.line : null));
      event = inner.event;
      return inner.rows;
    }
    const classification=classifyStatement(statement,callsIn),first=classification.word;
    const words=statement.tokens.map(token=>U(token.value));
    if((first==='CLASS'||first==='INTERFACE')&&(words.includes('DEFINITION')||first==='INTERFACE')&&!words.includes('DEFERRED')&&!words.includes('LOAD')){definition=true;return [];}
    if(definition){if(first==='ENDCLASS'||first==='ENDINTERFACE')definition=false;return [];}
    if(classification.container||classification.procedureStart||classification.declaration)return [];
    if(classification.event){event=classification.event;return [];}
    const procedure = lookups.get(source.id).procedures.find(item =>
      statement.offset >= item.start && (statement.offset < item.end ||
        (isProcedureEnd(first) && statement.offset === item.end)) && item.name !== 'GLOBAL') ||
      lookups.get(source.id).global;
    // A statement is the slice's where ACE's flow says so, or - with no ACE flow, as in a local analysis - where the
    // backward slice itself reached a calculation on its line.
    // A statement over several lines - SELECT ... INTO @DATA(x) - is reached on any of them: the slice names the line of its target.
    const head = statement.tokens[0], tail = statement.tokens[statement.tokens.length - 1];
    const lastLine = head && tail ? statement.line + (String(source.text || '').slice(head.offset, tail.endOffset).match(/\n/g) || []).length : statement.line;
    const onStatement = line => line >= statement.line && line <= lastLine;
    const onAny = lines => { for (let line = statement.line; line <= lastLine; line++) if (lines.has(line)) return true; return false; };
    const isBse = onAny(includedLines.get(source.id) || new Set())
      || (!(source.aceFlowSteps || []).length && onAny(lookups.get(source.id).calculatedLines));
    return [{ id: source.id + ':full:' + statement.offset, source: source.id, line: statement.line, lastLine, statementIndex,
      control: classification, text: statement.text, changed: statement.text, scope: ((procedure && procedure.name !== 'GLOBAL' && procedure.owner) || source.aceOwner || source.objectName || source.name) + '→' + (procedure && procedure.name !== 'GLOBAL' ? procedure.name : (event || 'START-OF-SELECTION')), included: isBse, at: at ?? (source.id === target.source ? statement.line : null) }];
  });
    return { rows, event };
  };
  const fullFlow = sources.filter(source => !source.programInclude).flatMap(source => flowOf(source).rows)
  // Outside the breakpoints a statement is marked, not dropped: a routine the bounded stretch calls may lie in the same
  // source beyond them, and the flow still goes into it. Which rows are drawn is the view's choice.
    .map(({ at, ...point }) => flowBounds && at !== null && (at < flowBounds.from || at > flowBounds.to)
      ? { ...point, outside: true } : point);
  const flowLog = nodes.map(node => ({ source: node.source, scope: node.location || node.source, line: node.line, text: node.text,
    included: true, reason: (edgesTo.get(node.id) || []).map(edge => edge.label).join(', ') || 'selected value' }));
  const selectedProgram = sources.find(source => source.id === target.source)?.objectName || sources.find(source => source.id === target.source)?.name || target.source;
  // Every call that a statement makes, with the routines it can reach - not only those the slice walked through. A flow
  // between two breakpoints needs them to nest a call where it happens; the slice only marks what it reaches.
  // SET HANDLER is no call: the methods it registers run later, from an event. They are kept apart from the calls.
  const callSites = [], handlerSites = [];
  const executionCalls = require('./call-graph').create(index);
  for (const p of index.procedures) {
    for (const s of p.body) {
      const handlers = executionCalls.handlers(p, s).flatMap(record => record.targets);
      if (handlers.length) handlerSites.push({ source: p.source.id, line: s.line,
        handlers: handlers.map(c => ({ owner: c.owner || c.source.objectName || c.source.name || c.source.id, name: c.name })) });
      for (const record of executionCalls.calls(p,s)) {
        const matches = record.targets;
        if (matches.length) callSites.push({ source: p.source.id, line: s.line, destination: record.call.destination || '',
          caller: p.owner && p.name !== 'GLOBAL' ? p.owner + '->' + p.name : p.source.objectName || p.source.name || p.source.id,
          callees: matches.map(c => ({ owner: c.owner || c.source.objectName || c.source.name || c.source.id, name: c.name })) });
      }
    }
  }
  // What each routine declares and takes, for a panel that shows the variables before anything has run.
  // A type's components are read once for all the routines that use it: each reading walks every statement of the sources.
  const componentsByType = new Map();
  const componentsOf = type => { if (!componentsByType.has(type)) componentsByType.set(type, typeComponents(sources, type)); return componentsByType.get(type); };
  const declarations = index.procedures.map(p => ({ source: p.source.id, owner: p.owner || p.source.objectName || '', name: p.name,
    // The routine ends at its ENDMETHOD, ENDFORM or ENDFUNCTION; without one, after the last line of its last statement.
    first: p.line, last: p.endLine || (p.body.length ? (p.body[p.body.length - 1].tokens?.at(-1)?.line || p.body[p.body.length - 1].line) : p.line) + 1,
    params: (p.declaration ? formParameters(p.declaration) : (index.signature(p) || []).length ? index.signature(p) : functionParameters(p)).map(x => {
      const type = x.type || '', components = type && !/^(REF TO|STANDARD|SORTED|HASHED|TABLE)\b/i.test(type) ? componentsOf(type) : null;
      return components ? { name: x.name, mode: x.mode, type, components } : { name: x.name, mode: x.mode, type };
    }),
    locals: declaredIn(p.body).map(local => {
      let type = local.type;
      if (!type) {
        // DATA( x ) = expr: the type is what the expression gives - the RETURNING parameter of the method it calls.
        const statement = p.body.find(item => item.line === local.line && item.assignment && U(item.assignment.name) === U(local.name));
        const expression = statement?.assignment?.expression || [], call = callOf(expression);
        if (call) {
          for (const callee of resolve(call, p, statement.offset, {})) {
            const returning = (index.signature(callee) || []).find(x => x.mode === 'RETURNING');
            if (returning?.type) { type = returning.type; break; }
          }
        } else if (newOnly(expression)) type = 'REF TO ' + expression[1].value;
      }
      const components = type && !/^(REF TO|STANDARD|SORTED|HASHED|TABLE)\b/i.test(type) ? componentsOf(type) : null;
      return components ? { ...local, type, components } : { ...local, type };
    }) }));
  return { root, nodes, edges, callSites, handlerSites, declarations, calls: orderedCalls, flow, boundedFlow, fullFlow, executionFlow, flowBounds, flowLog, scenarios: radioGroups(sources), selectedVariable: U(target.variable), selectedSource: target.source, selectedProgram,
    selectedLine: target.line, truncated, mode: 'static', notice: 'Backward source dependencies across calls. Possible dispatch targets and branches are alternatives; loop order, database contents and runtime values are not inferred.' };
}
/* NEW x( ... ) and nothing after it: the object made is the value. NEW x( )->m( ) is the value m returns. */
function newOnly(ts) {
  if (val(ts, 0) !== 'NEW' || !word(ts[1]) || ts[2]?.value !== '(') return false;
  let depth = 0;
  for (let i = 2; i < ts.length; i++) {
    if (ts[i].value === '(') depth++;
    else if (ts[i].value === ')' && --depth === 0) return i === ts.length - 1 || (i === ts.length - 2 && ts[i + 1].value === '.');
  }
  return false;
}
function variableAt(source, offset) {
  // Editor hit testing only. The selected SAP source is parsed by ACE.
  const part = c => !!c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || '_-/~<>'.includes(c));
  let start = offset, end = offset;
  while (start > 0 && part(source[start - 1])) start--;
  while (end < source.length && part(source[end])) end++;
  return start < end ? U(source.slice(start, end)) : null;
}
// Whether the cursor stands in a text literal ('..', `..`, |..| outside {..}) or
// a comment (* first on the line, or " to its end): neither has a value history.
// Editor hit testing only, on the one line under the cursor.
function literalAt(source, offset) {
  const start = source.lastIndexOf('\n', offset - 1) + 1;
  const stop = source.indexOf('\n', offset), end = stop < 0 ? source.length : stop;
  const line = source.slice(start, end), at = offset - start;
  if (line.startsWith('*')) return 'comment';
  const states = [];
  let quote = null; const code = [];
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote === null) {
      if (c === '"') { for (let j = i; j < line.length; j++) states[j] = 'comment'; break; }
      states[i] = 'code';
      if (c === "'" || c === '`' || c === '|') { quote = c; states[i] = 'literal'; }
      else if (c === '}' && code.length) { quote = code.pop(); states[i] = 'literal'; }
      continue;
    }
    states[i] = 'literal';
    if (quote === '|' && c === '\\') { i++; states[i] = 'literal'; continue; }
    if (quote === '|' && c === '{') { code.push('|'); quote = null; states[i] = 'code'; continue; }
    if (c === quote) {
      if (quote !== '|' && line[i + 1] === quote) { i++; states[i] = 'literal'; continue; }
      quote = null;
    }
  }
  const here = [states[at], states[at - 1]].filter(Boolean);
  return here.length && here.every(state => state === here[0] && state !== 'code') ? here[0] : null;
}
function customerObject(name) {
  const text = U(name);
  return text.startsWith('Z') || text.startsWith('Y') || text.startsWith('/');
}
async function collectSources(initial, load, options = {}) {
  const sources = initial.slice(), warnings = [], skipped = [], visited = new Set(initial.flatMap(s => [U(s.name), U(s.objectName)])), limit = options.maxSources || 80;
  for (let cursor = 0; cursor < sources.length; cursor++) {
    if (options.cancelled?.()) throw new Error('Value origin cancelled.');
    const idx = buildIndex([sources[cursor]]);
    for (const [name, type] of idx.dependencies) {
      // A declaration in a foreign CU is not a loaded implementation. Only
      // local fixture declarations can satisfy a dependency without an object
      // request; ACE snapshots carry declarations from other global objects.
      const localDeclaration = !sources[cursor].objectName && !sources[cursor].aceStatements && idx.interfaces.has(name);
      if (visited.has(name) || localDeclaration || name === 'ME' || name === 'OBJECT') continue;
      visited.add(name);
      if (options.customerOnly !== false && !customerObject(name)) { skipped.push(name); continue; }
      if (sources.length >= limit) { warnings.push('Source limit reached: ' + name); continue; }
      try { const loaded = await load(name, type); for (const source of Array.isArray(loaded) ? loaded : [loaded]) { if (!sources.some(s => s.id === source.id)) sources.push(source); } options.progress?.(name); }
      catch (e) { warnings.push(name + ': ' + e.message); }
    }
  }
  return { sources, warnings, skipped };
}
module.exports = { proceduresByStatement, firstBy, analyze, buildIndex, collectSources, radioGroups, selectionParameters, variableAt, literalAt, customerObject, typeComponents, assignment, variablePaths, callsIn, resolver, declaredIn, formParameters };
