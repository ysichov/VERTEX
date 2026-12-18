"use strict";

// Parse in a worker: loading the ABAP grammar must not block the extension host.
// The ace* field names below are the existing model's input contract, not SAP
// data. Every fact in this adapter is produced locally from ADT source text.
/* What each token is, for Logic's Code view to colour: abaplint's own reading - a keyword is a token of the statement's
   grammar (TokenNode), a name or a literal one the grammar matched (TokenNodeRegex), a comment its own statement.
   [{ line, col (0-based), len, kind: keyword|string|number|comment|method|class (before =>) }]; other tokens are left plain. */
function colours(lint, file) {
  const out = [];
  const put = (token, kind) => out.push({ line: token.getRow(), col: token.getCol() - 1, len: token.getStr().length, kind });
  for (const statement of file.getStatements()) {
    const tokens = [];
    const walk = node => { for (const child of node.getChildren()) {
      if (child instanceof lint.Nodes.TokenNodeRegex || child instanceof lint.Nodes.TokenNode) tokens.push(child); else walk(child);
    } };
    walk(statement);
    tokens.forEach((node, at) => {
      const token = node.getFirstToken(), text = token.getStr(), type = token.constructor.name, next = tokens[at + 1]?.getFirstToken();
      if (type === 'Comment') put(token, 'comment');
      else if (/^StringTemplate/.test(type) || /^['`]/.test(text)) put(token, 'string');
      else if (/^\d+$/.test(text)) put(token, 'number');
      // TokenNodeRegex is a TokenNode too: only a grammar token that is no regex match is a keyword.
      else if (!(node instanceof lint.Nodes.TokenNodeRegex)) { if (/^[A-Za-z][\w-]*$/.test(text)) put(token, 'keyword'); }
      else if (/^ParenLeft/.test(next?.constructor.name || '') && next.getStart().getCol() === token.getEnd().getCol()) put(token, 'method');
      else if (next?.getStr() === '=>') put(token, 'class');
    });
  }
  return out;
}

/* The parentheses that open a call, as abaplint parsed them - a MethodCall's parameters, a NEW's - marked on the tokens:
   every "(" gets call true or false. callsIn reads a call only there (value-origin-model callOpen). */
function markCalls(lint, node, tokens, offsetOf) {
  // Recursive: a call in another's parameters - run( x = zcl_c=>scenario( ) ) - is a MethodCall inside a MethodCall.
  const opens = new Set([
    ...node.findAllExpressionsRecursive(lint.Expressions.MethodCall).map(n => n.findDirectExpression(lint.Expressions.MethodCallParam)?.getFirstToken()),
    ...node.findAllExpressionsRecursive(lint.Expressions.NewObject).map(n => n.getChildren().find(c => c.getFirstToken().getStr() === '(')?.getFirstToken())
  ].filter(Boolean).map(offsetOf));
  for (const t of tokens) if (t.value === '(') t.call = opens.has(t.offset);
}

/* One statement's text as parsed tokens, offsets within the text: for code that holds a statement as text only, such as
   Formula's nodes. abaplint parses it after a REPORT line; a statement it cannot place is still split into its tokens. */
function parsedTokens(text) {
  const lint = require('@abaplint/core');
  const prefix = 'REPORT zvx_fragment.\n';
  const registry = new lint.Registry().addFile(new lint.MemoryFile('zvx_fragment.prog.abap', prefix + String(text || '')));
  registry.parse();
  const file = registry.getFirstObject()?.getABAPFiles()[0];
  if (!file) throw new Error('abaplint did not parse the statement ' + String(text).slice(0, 80));
  const all = prefix + String(text || ''), starts = [0];
  for (let i = 0; i < all.length; i++) if (all[i] === '\n') starts.push(i + 1);
  const offsetOf = t => starts[t.getRow() - 1] + t.getCol() - 1 - prefix.length;
  const out = [];
  for (const node of file.getStatements().slice(1)) {
    if (['Comment', 'Empty'].includes(node.get().constructor.name)) continue;
    const tokens = node.getTokens().filter(t => !['Comment', 'Pragma'].includes(t.constructor.name)).flatMap(t => {
      const offset = offsetOf(t), value = t.getStr();
      return require('./value-origin-tokens').tokenize(value).map(p => ({ ...p, line: t.getRow() - 1, offset: offset + p.offset, endOffset: offset + p.endOffset }));
    });
    markCalls(lint, node, tokens, offsetOf);
    out.push(...tokens);
  }
  return out;
}

// A SELECT calculates what its INTO names - @x, @DATA(x), TABLE @x, CORRESPONDING FIELDS OF @x, (@a, @DATA(b)) - and is
// composed of its host variables (@x elsewhere in it): the columns and tables it names are the database's, not variables.
function selectFlow(tokens) {
  const V = i => String(tokens[i]?.value || '').toUpperCase(), calculated = [], composed = [];
  const path = i => { let name = tokens[i].value, j = i + 1;
    while (['-', '~', '->'].includes(tokens[j]?.value) && tokens[j + 1]) { name += tokens[j].value + tokens[j + 1].value; j += 2; }
    return { name: name.toUpperCase(), end: j }; };
  const into = tokens.findIndex(t => String(t.value).toUpperCase() === 'INTO');
  let i = 0;
  while (i < tokens.length) {
    if (i === into) {
      let j = i + 1;
      while (j < tokens.length && !/^(UP|WHERE|ORDER|GROUP|HAVING|FROM|FOR|BYPASSING|CONNECTION|PACKAGE|APPENDING|UNION)$/.test(V(j))) {
        if (V(j) === 'DATA' && tokens[j + 1]?.value === '(') { calculated.push(V(j + 2)); j += 4; continue; }
        if (/^[A-Z_<][\w<>]*$/.test(V(j)) && !/^(TABLE|CORRESPONDING|FIELDS|OF|NEW)$/.test(V(j))) { const p = path(j); calculated.push(p.name); j = p.end; continue; }
        j++;
      }
      i = j; continue;
    }
    if (tokens[i].value === '@' && tokens[i + 1] && /^[A-Za-z_<]/.test(tokens[i + 1].value)) { const p = path(i + 1); composed.push(p.name); i = p.end; continue; }
    i++;
  }
  return { calculated, composed };
}

function parseSource(source) {
  const lint = require('@abaplint/core');
  const { assignment, variablePaths, buildIndex, proceduresByStatement } = require('./value-origin-model');
  const kind = { CLAS: 'clas', INTF: 'intf' }[source.objectType] || 'prog';
  const registry = new lint.Registry().addFile(new lint.MemoryFile('vertex.' + kind + '.abap', source.text));
  registry.parse();
  const file = registry.getFirstObject()?.getABAPFiles()[0];
  if (!file) throw new Error('abaplint did not produce an ABAP source index.');
  const starts = [0];
  for (let i = 0; i < source.text.length; i++) if (source.text[i] === '\n') starts.push(i + 1);
  const warnings = [];
  const tokensOf = node => node.getTokens().filter(t => !['Comment', 'Pragma'].includes(t.constructor.name))
    .map(t => {
      const value = t.getStr(), offset = starts[t.getRow() - 1] + t.getCol() - 1;
      const literal = /^(StringToken|StringTemplate)/.test(t.constructor.name);
      return { value, kind: literal ? 'literal' : /^\d+(\.\d+)?$/.test(value) ? 'number'
        : /^(?:[A-Za-z_][\w\/]*|\/[A-Za-z_][\w\/]*|<\w+>)$/.test(value) ? 'word' : 'symbol',
        line: t.getRow(), offset, endOffset: offset + value.length };
    });
  const statements = [];
  for (const node of file.getStatements()) {
    const statementKind = node.get().constructor.name;
    if (['Comment', 'Empty'].includes(statementKind)) continue;
    const tokens = tokensOf(node).filter(t => !['.', ','].includes(t.value));
    // ABAP keywords containing '-' are single lexer tokens; the shared model
    // expects CLASS - METHODS / START - OF - SELECTION instead.
    const expanded = tokens.flatMap(t => t.kind !== 'literal' && /^[\w/]+(?:[-~][\w/]+)+$/.test(t.value)
      ? require('./value-origin-tokens').tokenize(t.value).map(p => ({ ...p, line: t.line,
        offset: t.offset + p.offset, endOffset: t.offset + p.endOffset })) : [t]);
    if (!expanded.length) continue;
    // A FUNCTION statement carrying its interface (as ADT and SAP's ADT extension show a module) is no statement abaplint
    // knows, but the analysis reads it itself (value-origin-model functionParameters): no gap to report.
    const functionInterface = statementKind === 'Unknown' && String(expanded[0].value).toUpperCase() === 'FUNCTION';
    if (['Unknown', 'MacroCall', 'MacroContent', 'NativeSQL'].includes(statementKind) && !functionInterface) {
      warnings.push(source.name + ':' + expanded[0].line + ': unsupported ' + statementKind);
    }
    const targets = node.findAllExpressions(lint.Expressions.Target).map(n => tokensOf(n));
    markCalls(lint, node, expanded, t => starts[t.getRow() - 1] + t.getCol() - 1);
    const parameterOffsets = new Set([lint.Expressions.ParameterS, lint.Expressions.ParameterT]
      .flatMap(type => node.findAllExpressions(type)).map(n => {
        const t = n.getFirstToken(); return starts[t.getRow() - 1] + t.getCol() - 1;
      }));
    // A chain element (WRITE: / a, b.) begins with the chain's keyword, so its first token is on the keyword's
    // line; the debugger stops on the line where the element's own part starts, after the colon.
    const colon = node.getColon(), colonAt = colon && starts[colon.getRow() - 1] + colon.getCol() - 1;
    const own = colon ? expanded.find(t => t.offset > colonAt) : null;
    statements.push({ tokens: expanded, offset: expanded[0].offset, line: expanded[0].line, stepLine: own ? own.line : expanded[0].line,
      text: node.concatTokens(), aceIndex: statements.length + 1, localTargets: targets,
      localParameterOffsets: [...parameterOffsets], parserKind: statementKind });
  }
  const indexed = { ...source, aceStatements: statements, aceFlowSteps: [], lexColors: colours(lint, file) };
  const procedureByStatement = proceduresByStatement(buildIndex([indexed]).procedures);
  for (const statement of statements) {
    const a = assignment(statement.tokens), sql = String(statement.tokens[0].value).toUpperCase() === 'SELECT' ? selectFlow(statement.tokens) : null;
    const names = a ? [a.name] : sql ? sql.calculated : statement.localTargets.map(ts => ts.map(t => t.value).join(''))
      .filter(name => /^(?:[A-Za-z_][\w]*|<\w+>)(?:-[\w]+)*$/.test(name)).map(name => name.toUpperCase());
    const operands = a ? a.expression : statement.tokens;
    const dependencies = sql ? [...new Set(sql.composed)] : [...new Set(variablePaths(operands)
      .filter(p => !statement.localParameterOffsets.includes(operands[p.from].offset)).map(p => p.name))];
    const procedure = procedureByStatement.get(statement.aceIndex);
    indexed.aceFlowSteps.push({ statement_index: statement.aceIndex, line: statement.line,
      eventname: procedure?.name || 'GLOBAL',
      calculated: [...new Set(names)].map(name => ({ name, class: procedure?.owner || source.objectName,
        eventname: procedure?.name || 'GLOBAL', line: statement.line })),
      composed: dependencies.map(name => ({ name })) });
    delete statement.localTargets;
    delete statement.localParameterOffsets;
  }
  return { source: indexed, warnings };
}

function createParser(cancelled = () => false) {
  const { Worker } = require('worker_threads');
  const worker = new Worker(__filename);
  let serial = 0;
  return {
    parse(source) {
      return new Promise((resolve, reject) => {
        const id = ++serial;
        const finish = (error, result) => {
          clearInterval(poll); clearTimeout(timeout);
          worker.off('message', message); worker.off('error', failed); worker.off('exit', exited);
          error ? reject(error) : resolve(result);
        };
        const message = reply => { if (reply.id === id) finish(reply.error ? new Error(reply.error) : null, reply.result); };
        const failed = error => finish(error);
        const exited = code => finish(new Error('Local ABAP parser stopped (' + code + ').'));
        const poll = setInterval(() => { if (cancelled()) { finish(new Error('Value origin cancelled.')); void worker.terminate(); } }, 100);
        const timeout = setTimeout(() => { finish(new Error('Local ABAP parser exceeded its time limit.')); void worker.terminate(); }, 120000);
        worker.on('message', message); worker.once('error', failed); worker.once('exit', exited);
        worker.postMessage({ id, source });
      });
    },
    close: () => worker.terminate()
  };
}

const { isMainThread, parentPort } = require('worker_threads');
if (!isMainThread && parentPort) parentPort.on('message', ({ id, source }) => {
  try { parentPort.postMessage({ id, result: parseSource(source) }); }
  catch (error) { parentPort.postMessage({ id, error: error.message }); }
});
module.exports = { parseSource, createParser, parsedTokens };
