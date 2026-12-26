"use strict";
// Tools transport adapter. Every analysis fact comes from standard ADT source
// and the bundled parser; the /vertex paths are UI protocol names only.
const { firstBy, buildIndex, assignment, customerObject } = require('./value-origin-model');
const callGraph = require('./call-graph');
const { createParser } = require('./value-origin-linter');
const upper = s => String(s || '').toUpperCase();
// Mermaid quoted labels accept arrows literally. HTML entities survive as
// visible text when htmlLabels is disabled; use Mermaid escapes if needed.
const quoted = s => String(s).replace(/["\r\n]/g, ' ').replace(/&/g, '#38;').replace(/</g, '#60;');
// Repository APIs are scoped to URL/client/user/system by code-workbench.
// Cache immutable parser results, not the mutable index/graph of a request.
const sourceCaches = new WeakMap();
const CACHE_TTL = 5 * 60 * 1000, CACHE_LIMIT = 100, CACHE_BYTES = 32 * 1024 * 1024;
function invalidate(api) { sourceCaches.delete(api); }
function cacheFor(api) {
  if (!sourceCaches.has(api)) sourceCaches.set(api, new Map());
  return sourceCaches.get(api);
}
function trimCache(cache) {
  let bytes = [...cache.values()].reduce((n,e)=>n+(e.bytes||0),0);
  for(const [key,e] of cache) {
    if(cache.size<=CACHE_LIMIT&&bytes<=CACHE_BYTES)break;
    if(e.completed){cache.delete(key);bytes-=e.bytes||0;}
  }
}
function declarations(sources) {
  const nodes = [], edges = [];
  for (const source of sources) {
    let owner, implementation, visibility = 'public';
    for (const s of source.aceStatements) {
      const t = s.tokens.map(t => upper(t.value)), raw = s.text;
      if (t[0] === 'CLASS' && t.includes('IMPLEMENTATION')) {
        owner = null;
        implementation = nodes.find(node => node.kind === 'class' && node.name === t[1]);
      }
      if (['CLASS', 'INTERFACE'].includes(t[0]) && t[1] !== '-' && !t.includes('IMPLEMENTATION')) {
        owner = { name: t[1], kind: t[0] === 'INTERFACE' ? 'interface' : 'class', methods: [] };
        nodes.push(owner); implementation = null; visibility = 'public';
        const at = t.indexOf('FROM');
        if (t.includes('INHERITING') && at >= 0) edges.push({ source: owner.name, target: t[at + 1], kind: 'inheritance' });
      }
      if (t[1] === 'SECTION') visibility = t[0].toLowerCase();
      if (owner && t[0] === 'INTERFACES') edges.push({ source: owner.name, target: t[1], kind: 'implementation', visibility });
      if (owner && (t[0] === 'METHODS' || t.slice(0, 3).join(' ') === 'CLASS - METHODS')) {
        const start = t[0] === 'METHODS' ? 1 : 3;
        const chunks = [[]];
        for (const token of t.slice(start)) { if (token === ',') chunks.push([]); else if (![':', '.'].includes(token)) chunks.at(-1).push(token); }
        for (const chunk of chunks) if (chunk.length) owner.methods.push({ name: chunk[0], visibility, is_static: start === 3 ? 'X' : '', signature: raw });
      }
      if (implementation && t[0] === 'METHOD' && t[2] === '~' && t[3]) {
        const target = t[1], edge = edges.find(e => e.kind === 'implementation' && e.source === implementation.name && e.target === target);
        implementation.methods.push({ name: target + '~' + t[3], visibility: edge?.visibility || 'public', is_static: '', signature: raw });
      }
      // ACE UML scans references only in attributes and method declarations.
      const declaration=t[0]==='DATA'||t[0]==='METHODS'||t.slice(0,3).join(' ')==='CLASS - DATA'||t.slice(0,3).join(' ')==='CLASS - METHODS';
      if (owner&&declaration) for (let i = 0; i < t.length - 2; i++) if (t[i] === 'REF' && t[i + 1] === 'TO' && t[i + 2]!==owner.name && t[i + 2]!=='OBJECT')
        edges.push({ source: owner.name, target: t[i + 2], kind: 'dependency' });
      if (['ENDCLASS', 'ENDINTERFACE'].includes(t[0])) { owner = null; implementation = null; }
    }
  }
  for(const node of nodes)node.methods=[...new Map(node.methods.map(m=>[m.name,m])).values()].sort((a,b)=>a.name.localeCompare(b.name));
  return { nodes, edges: [...new Map(edges.map(e => [JSON.stringify(e), e])).values()] };
}
let metricKeywords;
function grammarKeywords() {
  if(metricKeywords)return metricKeywords;
  metricKeywords=new Set();
  const lint=require('@abaplint/core');
  // zcl_vx_ace_keywords walks both statement and expression matchers.
  for(const group of [lint.Statements,lint.Expressions])for(const Matcher of Object.values(group)){
    if(typeof Matcher!=='function'||typeof Matcher.prototype?.getMatcher!=='function')continue;
    for(const phrase of new Matcher().getMatcher().listKeywords()){
      metricKeywords.add(upper(phrase));
      for(const word of phrase.split(/\s+/))metricKeywords.add(upper(word));
    }
  }
  return metricKeywords;
}
// ACE offsets are in source order. Chained statements can share the same
// offset, so take the first match at each boundary.
function statementAt(statements, offset) {
  let lo = 0, hi = statements.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (statements[mid].offset < offset) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function metric(p, preparedLines) {
  const lines = Array.isArray(preparedLines) ? preparedLines : p.source.text.split(/\r?\n/);
  const statements = p.source.aceStatements, first = p.line;
  const body = statements.slice(statementAt(statements, p.start),
    statementAt(statements, p.unitType === 'EVENT' ? p.end : p.end + 1));
  const last = body.at(-1)?.tokens.at(-1)?.line || first;
  const text = lines.slice(first - 1, last), tokens = body.flatMap(s => s.tokens);
  const ops = [], operands = [];
  const words = grammarKeywords();
  tokens.forEach(t => (words.has(upper(t.value)) ? ops : operands).push(upper(t.value)));
  const n1 = ops.length, n2 = operands.length, big_n1 = new Set(ops).size, big_n2 = new Set(operands).size;
  const vocabulary = big_n1 + big_n2, prog_length = n1 + n2;
  const volume = vocabulary ? prog_length * Math.log2(vocabulary) : 0;
  const difficulty = big_n2 ? big_n1 / 2 * n2 / big_n2 : 0, effort = volume * difficulty;
  const cyclomatic = 1 + body.filter(s => ['IF','ELSEIF','WHEN','CATCH','LOOP','DO','WHILE','CHECK','AT','ON'].includes(upper(s.tokens[0]?.value))).length;
  const loc = text.length, cloc = text.filter(l => /^\s*(\*|")/.test(l)).length;
  return { include: p.source.name, unit_type: p.unitType || (p.owner ? 'METHOD' : 'EVENT'),
    unit_name: (p.owner ? p.owner + '=>' : '') + p.name, visibility: 'unknown', line_from: first, line_to: last,
    cyclomatic, loc, lloc: body.length, cloc, n1, n2, big_n1, big_n2, vocabulary, prog_length,
    volume, difficulty, effort, time_t: effort / 18, bugs: volume / 3000,
    mi: volume > 0 && loc > 0 ? 171 - 5.2 * Math.log(volume) - .23 * cyclomatic - 16.2 * Math.log(loc) : 0 };
}
// ACE Parts are routine/event boundaries, not the model's synthetic GLOBAL.
function analysisUnits(index) {
  const result=[], procedures=new Map();
  for(const p of index.procedures)if(p.name!=='GLOBAL'){
    if(!procedures.has(p.source))procedures.set(p.source,[]);
    procedures.get(p.source).push(p);
  }
  for(const p of index.procedures){
    if(p.name!=='GLOBAL'){
      const statements=p.source.aceStatements,header=statements[statementAt(statements,p.start)];
      const type=header?.offset===p.start?upper(header.tokens[0]?.value):'';
      result.push({...p,unitType:['METHOD','FORM','FUNCTION','MODULE'].includes(type)?type:(p.owner?'METHOD':'FORM')});
      continue;
    }
    if(['CLAS','INTF'].includes(p.source.objectType))continue;
    const statements=p.source.aceStatements;
    const events=statements.filter(s=>s.parserKind==='Get'||/^(?:LOAD-OF-PROGRAM|INITIALIZATION|START-OF-SELECTION|END-OF-SELECTION|TOP-OF-PAGE|END-OF-PAGE|AT\s+(?:SELECTION-SCREEN|LINE-SELECTION|USER-COMMAND|PF\d+))/i.test(s.text));
    const modules=[];
    for(let i=0;i<statements.length;i++)if(upper(statements[i].tokens[0]?.value)==='MODULE'){
      const first=statements[i],last=statements.slice(i+1).find(s=>upper(s.tokens[0]?.value)==='ENDMODULE');
      if(last){modules.push({start:first.offset,end:last.offset});result.push({...p,id:p.id+':'+first.offset,name:upper(first.tokens[1]?.value),unitType:'MODULE',line:first.line,start:first.offset,end:last.offset,body:p.body.filter(s=>s.offset>first.offset&&s.offset<last.offset)});}
    }
    for(let i=0;i<events.length;i++){
      const first=events[i],next=events[i+1]?.offset??p.end;
      const end=Math.min(next,...(procedures.get(p.source)||[]).filter(q=>q.start>first.offset).map(q=>q.start),...modules.filter(q=>q.start>first.offset).map(q=>q.start));
      result.push({...p,id:p.id+':'+first.offset,name:upper(first.text.replace(/\.$/,'').trim()),unitType:'EVENT',line:first.line,start:first.offset,end,body:p.body.filter(s=>s.offset>=first.offset&&s.offset<end)});
    }
    if(!events.length&&!modules.length&&!procedures.has(p.source)){
      const body=p.body.filter(s=>!['REPORT','PROGRAM'].includes(upper(s.tokens[0]?.value)));
      /* Statements outside every event belong to START-OF-SELECTION only when one of them runs: an include of
         declarations - a local class's DEFINITION, DATA, TYPES - has no event of its own. */
      const {classifyStatement}=require('./abap-control');let declaring=false;
      const runs=body.some(s=>{const kind=s.parserKind;
        if(kind==='ClassDefinition'||kind==='Interface'){declaring=true;return false;}
        if(declaring){if(kind==='EndClass'||kind==='EndInterface')declaring=false;return false;}
        const flow=classifyStatement(s);return !flow.declaration&&!flow.container;});
      if(body.length&&runs)result.push({...p,name:'START-OF-SELECTION',unitType:'EVENT',line:body[0].line,start:body[0].offset,body});
    }
  }
  return result;
}
async function request(api, resource, progress, cancelled = () => false) {
  const check=()=>{if(cancelled())throw new Error('Analysis cancelled: a newer request replaced it.');};
  async function untilCancelled(promise){
    check();let poll;
    try{return await Promise.race([promise,new Promise((_,reject)=>{poll=setInterval(()=>{try{check();}catch(e){reject(e);}},50);})]);}
    finally{clearInterval(poll);}
  }
  const url = new URL(resource, 'https://sap.invalid');
  const match = /^\/sap\/bc\/adt\/vertex\/(metrics|class|package|flow|problems)\/(.+)$/.exec(url.pathname);
  if (!match) {
    // SelecTor's table, join and pivot, for a host that sends every analysis here (Eclipse's bundle).
    if (/^\/sap\/bc\/adt\/vertex\/(table|fields|join)\//.test(url.pathname)) {
      return await require('./selector-table').request(api, resource) ?? await require('./selector-join').request(api, resource);
    }
    if (/^\/sap\/bc\/adt\/vertex\/backward\//.test(url.pathname)) return backward(api, resource, progress, cancelled);
    const navigator = /^\/sap\/bc\/adt\/vertex\/navigator\/([^/]+)$/.exec(url.pathname);
    if (navigator) {
      if (typeof api.objectNavigator !== 'function') throw new Error('Object Navigator is not available for this system.');
      return api.objectNavigator(upper(decodeURIComponent(navigator[1])), upper(url.searchParams.get('type')).split('/')[0], url.searchParams.get('node') || '', url.searchParams.get('parts') === 'X');
    }
    // Versions, the review of a request and the finding of requests, for the same host: read over ADT here too.
    if (/^\/sap\/bc\/adt\/vertex\/(versions|review)\//.test(url.pathname) || url.pathname === '/sap/bc/adt/vertex/requests') {
      return await require('./versions-front').request(api, resource)
        ?? await require('./review-front').request(api, resource, progress, api.reviewIo ? await api.reviewIo() : undefined);
    }
    return null;
  }
  const [, service, encoded] = match;
  if (service === 'problems' && !api.local) throw new Error('Problems reads a local folder of ABAP sources; choose Local folder in VERTEX DevTools.');
  let name = upper(decodeURIComponent(encoded));
  let type = upper(url.searchParams.get('type') || (service === 'class' ? 'CLAS' : 'PROG')).split('/')[0];
  const pool = /^(.+?)=+CP$/.exec(name);
  const requestedDepth=Number(url.searchParams.get('depth'));
  const callDepth=Math.min(99,Math.max(1,Number.isFinite(requestedDepth)&&requestedDepth>0?Math.floor(requestedDepth):2));
  const callStart=upper(url.searchParams.get('unit')||url.searchParams.get('start'));
  const walkedCalls=[];
  const entries=available=>{
    let roots=available.filter(p=>p.source.objectName===name);
    if(callStart)return roots.filter(p=>upper((p.owner?p.owner+'=>':'')+p.name)===callStart||p.name===callStart);
    if(type==='CLAS')return roots.filter(p=>p.owner===name&&p.name==='CONSTRUCTOR');
    const events=roots.filter(p=>p.unitType==='EVENT');
    return type==='PROG'&&events.length?events:roots;
  };
  if (service === 'flow' && url.searchParams.get('mode') === 'statements' && pool) { name = pool[1]; type = 'CLAS'; }
  let parser;
  const read = api.analysisReader(), sources = [], warnings = [], cache=cacheFor(api);
  const started=Date.now();let phase='Reading '+name,packageTotal=0,packageDone=0;
  const report=()=>{if(typeof progress==='function')progress(phase+' · '+(packageTotal?packageDone+'/'+packageTotal+' objects':sources.length+' sources')+' · '+Math.floor((Date.now()-started)/1000)+' s');};
  const stage=text=>{check();phase=text;report();};
  report();const pulse=setInterval(report,2000);
  async function load(object_name, object_type) {
    const key=object_type+':'+object_name, existing=cache.get(key);
    if(existing&&(!existing.completed||Date.now()-existing.completed<CACHE_TTL)){
      stage('Reusing '+object_name+' (cached)');
      const loaded=structuredClone(await untilCancelled(existing.promise));
      sources.push(...loaded.sources);warnings.push(...loaded.warnings);
      cache.delete(key);cache.set(key,existing);return;
    }
    cache.delete(key);
    const entry={completed:0,bytes:0};
    // Start the work in a microtask so concurrent requests see the entry first.
    entry.promise=Promise.resolve().then(()=>readObject(object_name,object_type));
    cache.set(key,entry);
    try{
      const loaded=await untilCancelled(entry.promise);check();entry.completed=Date.now();
      entry.bytes=loaded.sources.reduce((n,s)=>n+Buffer.byteLength(s.text||'','utf8'),0);
      trimCache(cache);
      const copy=structuredClone(loaded);sources.push(...copy.sources);warnings.push(...copy.warnings);
    }catch(e){if(cache.get(key)===entry)cache.delete(key);throw e;}
  }
  async function readObject(object_name, object_type) {
    const loaded={sources:[],warnings:[]};
    stage('Reading '+object_name);
    let data;
    try { data = await read({ object_name, object_type }); }
    catch (e) {
      if (!/was not found/.test(e.message)) throw e;
      if (object_type === 'CLAS') data = await read({ object_name, object_type: 'INTF' });
      else if (object_type === 'PROG') {
        // Not found as a program, it may be an include. Not readable as one either, the object is not there: that is said,
        // not what the server answered for an include that does not exist (one system answered with a CUA error).
        const source_url = '/sap/bc/adt/programs/includes/' + encodeURIComponent(object_name.toLowerCase()) + '/source/main';
        let source;
        try { source = await api.sourceAt(source_url); }
        catch (asInclude) { throw new Error(e.message + ' Read as an include, SAP answered: ' + (asInclude && asInclude.message || asInclude)); }
        data = { object_name, object_type, source_url, source, includes: [] };
      } else throw e;
    }
    async function part(data) {
      stage('Parsing '+data.object_name+(data.include&&data.include!=='main'?' / '+data.include:''));
      if(!parser)parser=createParser(cancelled);
      const result = await parser.parse({ id: data.source_url, name: data.object_name + (data.include && data.include !== 'main' ? '.' + data.include : ''), objectName: data.object_name,
        objectType: data.object_type, text: data.source });
      // A program's include keeps its own name, so what is in it opens there.
      if(data.object_type==='PROG'&&data.include&&data.include!=='main')result.source.programInclude=data.include;
      loaded.sources.push(result.source);loaded.warnings.push(...result.warnings);
    }
    await part(data);
    /* A program's INCLUDEs are part of it: its local classes and forms are often all in them. Each is read and parsed as
       a part of the program, nested ones too, once each; one that cannot be read is said, not skipped silently. */
    if (data.object_type === 'PROG') {
      const done = new Set([upper(object_name)]);
      for (let at = 0; at < loaded.sources.length; at++) {
        for (const statement of loaded.sources[at].aceStatements.filter(s => s.parserKind === 'Include')) {
          const include = upper(statement.tokens[1]?.value);
          if (!include || done.has(include)) continue;
          done.add(include);check();
          stage('Reading '+object_name+' / '+include);
          // In a local folder an include is a file of its own, as abapGit writes it (name.prog.abap).
          let source_url = '/sap/bc/adt/programs/includes/' + encodeURIComponent(include.toLowerCase()) + '/source/main', source;
          try {
            if (api.local) { const file = await read({ object_name: include, object_type: 'PROG' }); source_url = file.source_url; source = file.source; }
            else source = await api.sourceAt(source_url);
          } catch (e) { loaded.warnings.push(include + ' (INCLUDE in ' + object_name + '): ' + (e && e.message || e)); continue; }
          await part({ object_name, object_type: 'PROG', source_url, source, include });
        }
      }
    }
    // Value origin may start in a test class, so its read takes the class's test classes too; diagrams and metrics do not.
    const classParts = ['definitions','implementations','macros', ...(url.searchParams.get('mode') === 'origin' ? ['testclasses'] : [])];
    if (data.object_type === 'CLAS') for (const include of data.includes.filter(i => classParts.includes(i)))
      {stage('Reading '+object_name+' / '+include);await part(await read({ object_name, object_type: 'CLAS', include }));}
    return loaded;
  }
  try {
    if (service === 'package' || service === 'problems' || type === 'DEVC') {
      const objects = await api.packageObjects(name);
      packageTotal=objects.length;report();
      for (const object of objects) {await load(object.object_name, object.object_type);packageDone++;report();}
    } else await load(name, type);
    let callUnits;
    if (service === 'flow' && url.searchParams.get('mode') === 'calls') {
      const seen = new Set(sources.map(s => s.objectName));
      const depth = callDepth;
      const state = {};
      let executionCalls, indexedCount = 0;
      const refreshCalls = () => {
        const index = buildIndex(sources.slice(indexedCount), state);
        indexedCount = sources.length;
        callUnits = analysisUnits(index);
        executionCalls = callGraph.create(index, callUnits);
      };
      refreshCalls();
      await callGraph.walk(entries(callUnits),{
        maxDepth:depth,cancelled,
        onLevel:level=>stage('Resolving calls: level '+level+' / '+depth),
        calls:async(p,s,level)=>{
          check();
          const original=executionCalls, records=original.calls(p,s);
          for(const record of records){
            const first=record.call, same=r=>r.call.method===first.method&&r.call.receiver===first.receiver&&r.call.kind===first.kind&&(first.created?!!r.call.created:r.call.owner===first.owner);
            /* A CREATE OBJECT whose target's type stops at a class not loaded (call-graph missing): that class is read
               whatever the depth - it types the call, it is no level of it - and the call is asked again, until it has
               its class or names one that cannot be read. */
            for(let missing=record.missing||[];missing.length;){
              const next=missing.filter(owner=>customerObject(owner)&&!seen.has(owner));
              if(!next.length)break;
              for(const owner of next){
                if(seen.size>=100){warnings.push('Call source closure limited to 100 objects.');break;}
                seen.add(owner);try{await load(owner,'CLAS');}catch(e){check();warnings.push(owner+': '+e.message);}
              }
              if(indexedCount===sources.length)break;
              refreshCalls();
              const again=executionCalls.calls(p,s).find(same);
              if(!again)break;
              Object.assign(record,{call:again.call,owners:again.owners,targets:again.targets,missing:again.missing});
              missing=again.missing||[];
            }
            const c=record.call;
            for(const owner of record.owners)if(level+1<depth&&owner&&customerObject(owner)&&!seen.has(owner)){
              if(seen.size>=100){warnings.push('Call source closure limited to 100 objects.');}
              else{seen.add(owner);try{await load(owner,c.kind==='FORM'?'PROG':c.kind==='FUNCTION'?'FUNC':'CLAS');}catch(e){check();warnings.push(owner+': '+e.message);}}
            }
            if(indexedCount!==sources.length)refreshCalls();
            const refreshed=executionCalls!==original && executionCalls.calls(p,s).find(same);
            record.targets=refreshed?.targets||record.targets;
            walkedCalls.push({caller:p.id,owner:record.owners[0]||'',receiver:c.receiver,method:c.method,kind:c.kind,targets:record.targets.map(q=>q.id),boundary:level+1===depth});
          }
          return records;
        }
      });
    }
    stage('Building '+service+' analysis');
    // Let the host paint this stage before the synchronous index and metric work.
    await new Promise(resolve=>setTimeout(resolve,0));
    // Empty routines are real ACE units too (metrics and call leaves).
    if (service === 'flow' && url.searchParams.get('mode') === 'origin') return { sources, warnings };
    const base = { object: name, program: name, type, engine: api.local ? 'Local source + abaplint' : 'ADT + abaplint', warnings };
    if (service === 'problems') return { ...base, ...await require('./sap-problems').analyze(sources, { cancelled }), skipped: api.skipped || [] };
    if (service === 'class' || service === 'package') {
      const graph=declarations(sources);
      if(service==='class'){graph.nodes=graph.nodes.filter(n=>n.name===name);graph.edges=graph.edges.filter(e=>e.source===name);}
      return { ...base, ...graph };
    }
    const units = callUnits || analysisUnits(buildIndex(sources));
    if (service === 'metrics') {
      stage('Calculating metrics');
      await new Promise(resolve=>setTimeout(resolve,0));
      // A unit a program keeps in an include opens there, at its line: its name alone would be looked for in the program.
      const lines = new Map(), groups = new Map();
      if (type === 'DEVC') for (const source of sources) {
        const object = source.objectName;
        if (!groups.has(object)) groups.set(object, { object, object_type: source.objectType, unit_rows: [], units: 0, cyclomatic: 0, loc: 0 });
      }
      const rows = units.map(p => {
        const source = p.source;
        if (!lines.has(source)) lines.set(source, source.text.split(/\r?\n/));
        const row = metric(p, lines.get(source));
        if (source.programInclude) row.writtenIn = { name: source.programInclude, type: api.local ? 'PROG' : 'INCL', line: p.line };
        // A class's part of a local folder is a file of its own; its name opens it.
        else if (api.local && source.objectType === 'CLAS' && source.name !== source.objectName) row.writtenIn = { name: source.name, type: 'CLAS', line: p.line };
        const group = groups.get(source.objectName);
        if (group) {
          group.unit_rows.push(row);
          group.units++;
          group.cyclomatic += row.cyclomatic;
          group.loc += row.loc;
        }
        return row;
      }), totals = { units: rows.length };
      for (const key of ['cyclomatic','loc','lloc','cloc','volume','effort','time_t','bugs']) totals[key] = rows.reduce((sum, r) => sum + r[key], 0);
      const definitions = declarations(sources), methods = new Map(), visibility = new Map();
      for (const node of definitions.nodes) if (!methods.has(node.name))
        methods.set(node.name, new Map(node.methods.map(m => [m.name, m])));
      for (const edge of definitions.edges) if (edge.kind === 'implementation') {
        const key = edge.source + '~' + edge.target;
        if (!visibility.has(key)) visibility.set(key, edge.visibility);
      }
      for (const row of rows) {
        const [owner, method] = row.unit_name.split('=>');
        const member = methods.get(owner)?.get(method);
        if (member) { row.visibility = member.visibility; row.is_static = member.is_static; }
        else if (method?.includes('~')) row.visibility = visibility.get(owner + '~' + method.split('~')[0]) || 'public';
      }
      const objects = type === 'DEVC' ? [...groups.values()] : undefined;
      return { ...base, units: rows, totals, ...(objects ? { objects } : {}) };
    }
    const mode = url.searchParams.get('mode') || 'scheme';
    if (mode === 'statements') return { ...base, includes: sources.map(s => ({ include: s.objectType === 'CLAS' && s.name === s.objectName ? '$ADT_MAIN' : s.name, statements: s.aceStatements.map(st => {
      const kw = upper(st.text.match(/^([\w-]+)/)?.[1]);
      const calls = !!st.tokens.find(t => ['->','=>'].includes(t.value)) || /^(CALL|PERFORM|SUBMIT)$/.test(kw) || st.parserKind === 'CreateObject';
      const unsafe = ['Unknown','MacroCall','MacroContent','NativeSQL'].includes(st.parserKind);
      const target = /^(FORM|PERFORM)$/.test(kw) && !/[()]/.test(st.tokens[1]?.value || '') ? upper(st.tokens[1]?.value) : '';
      // quiet: a statement that writes no variable - list output and its layout - so a recorded stop after it has no
      // value to read. WRITE ... TO writes one, and is not quiet.
      const quiet = /^(WRITE|SKIP|ULINE|NEW-LINE|NEW-PAGE|FORMAT)$/.test(kw) && !(kw === 'WRITE' && st.tokens.some(t => upper(t.value) === 'TO'));
      return { line: st.stepLine || st.line, to: st.tokens.at(-1)?.line || st.line, kw, calls, quiet, coordinate: 'adt-source', source_url: s.id,
        kind: calls ? 'call' : unsafe || /^(IF|ELSE|ELSEIF|ENDIF|CASE|WHEN|ENDCASE|LOOP|ENDLOOP|DO|ENDDO|WHILE|ENDWHILE|CHECK|RETURN|TRY|CATCH|ENDTRY|SELECT|ENDSELECT|EXIT|CONTINUE|RAISE|LEAVE|STOP|AT|ENDAT|ON)$/.test(kw) ? 'flow' : !assignment(st.tokens) && /^(DATA|TYPES|CLASS|METHOD|METHODS|INTERFACE|PARAMETERS|PUBLIC|PRIVATE|PROTECTED|CONSTANTS|STATICS|FIELD-SYMBOLS)$/.test(kw) ? 'decl' : 'plain', target, owners: '', callees: '' };
    }) })) };
    const wanted = upper(url.searchParams.get('unit') || url.searchParams.get('start'));
    const chosen = wanted ? units.filter(p => upper((p.owner ? p.owner + '=>' : '') + p.name) === wanted || p.name === wanted) : units;
    if (wanted && !chosen.length) throw new Error('Routine not found: ' + wanted);
    if (mode === 'calls') {
      const nodes = [], edges = [], ids = new Map(), links=[];
      const all=url.searchParams.get('all')==='X';
      const style=p=>p.unitType==='METHOD'?(all&&['CONSTRUCTOR','CLASS_CONSTRUCTOR'].includes(p.name)?'constr':'method'):!all?'event':p.unitType==='FUNCTION'?'func':['FORM','MODULE'].includes(p.unitType)?'form':p.unitType==='ENHANCEMENT'?'enh':'event';
      const routineLabel=p=>!all?p.owner||p.source.objectName:p.owner?p.owner+'->'+p.name:p.unitType==='FUNCTION'?'FUNCTION:'+p.name:['FORM','MODULE'].includes(p.unitType)?p.unitType+' '+p.name:p.source.objectName+':'+p.name;
      const id = (label,kind='event') => { if (!ids.has(label)) { const value = 'c' + ids.size; ids.set(label, value); nodes.push(value + '("' + quoted(label) + '"):::'+kind); } return ids.get(label); };
      // Where each drawn routine is: a class local to a program is in the program's source, not a global class of that
      // name, so a click opens the object the routine was read from, at its line.
      const places={},place=p=>{const key=routineLabel(p).replace(/\s+/g,'');if(!places[key])places[key]=p.source.programInclude?{name:p.source.programInclude,type:api.local?'PROG':'INCL',line:p.line||0}:{name:p.source.objectName,type:p.source.objectType,line:p.line||0};};
      const link=(from,to,arrow,cost=1)=>{if(from!==to){links.push({from,to,cost,text:from+arrow+to});}};
      const byId = firstBy(units, unit => unit.id);
      for (const c of walkedCalls) {
        check();const p=byId.get(c.caller);if(!p)continue;
        const label=routineLabel(p),owner=c.owner;place(p);
        const matches=c.targets.map(target=>byId.get(target)).filter(Boolean);
        // NEW also works without an explicit constructor. Keep source discovery
        // in the walker, but draw only executable constructor implementations.
        // A CREATE OBJECT whose class could not be typed has no owner: it is drawn unresolved, not left out.
        if(c.method==='CONSTRUCTOR'&&!matches.length&&owner)continue;
        matches.forEach(place);
        const targets = matches.length ? matches.map(q=>({label:routineLabel(q),style:style(q)})) : [{label:c.kind==='FUNCTION'?(all?'FUNCTION:'+c.method:c.method):c.kind==='FORM'?(all?'FORM '+c.method:owner||p.source.objectName):all?(owner || '?[' + c.receiver + ']') + '->' + c.method:owner || '?['+c.receiver+']',style:c.kind==='FUNCTION'?(all?'func':'event'):c.kind==='FORM'?(all?'form':'event'):['CONSTRUCTOR','CLASS_CONSTRUCTOR'].includes(c.method)&&all?'constr':'method'}];
        for (const target of targets) link(id(label,style(p)),id(target.label,target.style),matches.length||c.boundary&&owner?' --> ':' -. unresolved .-> ');
      }
      // ACE starts with execution entries at level 1; it does not invent
      // a program node or an EVENT edge above those entries.
      const starts=entries(units);
      for(const p of starts){id(routineLabel(p),style(p));place(p);}
      // Depth was enforced before reading targets. Recomputing it on the
      // aggregated Classes graph loses routine levels and can drop real calls.
      for(const e of links)edges.push(e.text);
      const palette=require('./resources/vertex-flow-graph').palette;
      const colors=Object.entries(palette).map(([kind,[fill,stroke]])=>'classDef '+kind+' fill:'+fill+',stroke:'+stroke);
      return { ...base, mode, depth:callDepth, steps: ids.size, places, mermaid: 'flowchart TD\n' + [...nodes, ...new Set(edges),...colors].join('\n') };
    }
    if (chosen.length !== 1) throw new Error('Pick one method to draw its logic diagram.');
    // Logic's depth: the levels inside the routine shown, deeper blocks folded; 1 when the page names none.
    const logicDepth = Number.isFinite(requestedDepth) && requestedDepth > 0 ? Math.min(99, Math.floor(requestedDepth)) : 1;
    const drawn = require('./ace-scheme').scheme(chosen[0], url.searchParams.get('expand') || '', false, logicDepth);
    // Reachability: the path to each drawn line inside its METHOD or FORM (reach-path.js), for the page to light up on a click.
    const reach = ['METHOD', 'FORM'].includes(chosen[0].unitType)
      ? require('./reach-path').reachLines(chosen[0].source.aceStatements, Object.values(drawn.nodeLines)) : null;
    // The source the routine is written in: its include when a program keeps it in one - where a node click opens.
    const written = chosen[0].source.programInclude ? { name: chosen[0].source.programInclude, type: api.local ? 'PROG' : 'INCL' } : null;
    return { ...base, mode, unit: wanted || name, unit_type: chosen[0].unitType, ...drawn, reach, ...(written ? { writtenIn: written } : {}),
      logicMermaid:require('./ace-scheme').scheme(chosen[0], url.searchParams.get('expand') || '',true,logicDepth).mermaid,
      // Logic's Code view: the routine's lines as written, folded to the same depth.
      code:require('./ace-scheme').codeView(chosen[0], url.searchParams.get('expand') || '', logicDepth) };
  } finally { clearInterval(pulse);if(parser)await parser.close(); }
}
// The object an ADT source address belongs to, and the address of its source: what where-used names is a place in a
// source, sometimes inside a class's include or a function module of a group.
function sourceAddress(uri) {
  const path = String(uri || '').split('#')[0].split('?')[0];
  let found = /^(\/sap\/bc\/adt\/oo\/classes\/([^/]+))(?:\/includes\/(\w+)|\/source\/main)?$/.exec(path);
  if (found) {
    const include = found[3] || 'main';
    if (!['main', 'definitions', 'implementations', 'macros', 'testclasses'].includes(include)) return undefined;
    return { object_type: 'CLAS', object_name: decodeURIComponent(found[2]).toUpperCase(),
      source_url: include === 'main' ? found[1] + '/source/main' : found[1] + '/includes/' + include };
  }
  if ((found = /^(\/sap\/bc\/adt\/oo\/interfaces\/([^/]+))(?:\/source\/main)?$/.exec(path))) return { object_type: 'INTF', object_name: decodeURIComponent(found[2]).toUpperCase(), source_url: found[1] + '/source/main' };
  if ((found = /^(\/sap\/bc\/adt\/programs\/(?:programs|includes)\/([^/]+))(?:\/source\/main)?$/.exec(path))) return { object_type: 'PROG', object_name: decodeURIComponent(found[2]).toUpperCase(), source_url: found[1] + '/source/main' };
  if ((found = /^(\/sap\/bc\/adt\/functions\/groups\/[^/]+\/fmodules\/([^/]+))(?:\/source\/main)?$/.exec(path))) return { object_type: 'FUNC', object_name: decodeURIComponent(found[2]).toUpperCase(), source_url: found[1] + '/source/main' };
  return undefined;
}

// Backward Usage Analysis for a host that runs it here (Eclipse): where the values of the routine at the cursor go in
// its callers, up through theirs - the walk VS Code's command runs (backward-usage.js), over the same parsed sources.
// SAP's where-used comes from the host (api.whereUsed), the stop at a breakpoint is the host's question
// (api.askBreakpoint). Sources are addressed by their ADT source URL, so a line is the line ADT shows.
// CANCELLED, when it answers true, stops the walk at its next read: a host whose reader cancels the analysis (Eclipse).
async function backward(api, resource, progress = () => {}, cancelled = () => false) {
  const check = () => { if (cancelled()) throw new Error('Analysis cancelled.'); };
  const params = new URL(resource, 'https://sap.invalid').searchParams;
  const start = { url: String(params.get('source') || ''), name: upper(params.get('name')), type: upper(params.get('type')) };
  if (!/^\/sap\/bc\/adt\//.test(start.url)) throw new Error('Backward Usage Analysis needs the ADT source of the object.');
  const breakpoints = String(params.get('breakpoints') || '').split(',').filter(Boolean).map(Number);
  const { parseSource } = require('./value-origin-linter');
  const { customerObject } = require('./value-origin');
  const sources = new Map();
  const sourceOf = (url, name, type) => {
    if (!sources.has(url)) {
      check();
      sources.set(url, Promise.resolve(api.sourceAt(url)).then(text => {
        progress('reading ' + name);
        return parseSource({ id: url, name, text: String(text), objectName: name, objectType: type, include: 'main' }).source;
      }));
    }
    return sources.get(url);
  };
  const whereUsed = async (source, line, column) => {
    check();
    progress('where-used in ' + source.objectName + ', line ' + line);
    const places = [], skipped = [];
    for (const place of await api.whereUsed(source.id, line, column)) {
      const address = sourceAddress(place.uri);
      if (!address) { skipped.push(String(place.object || place.uri)); continue; }
      if (!customerObject(address.object_name)) { if (!skipped.includes(address.object_name)) skipped.push(address.object_name); continue; }
      places.push({ source: await sourceOf(address.source_url, address.object_name, address.object_type), line: place.line });
    }
    return { places, skipped };
  };
  const first = await sourceOf(start.url, start.name, start.type);
  const result = await require('./backward-usage').analyze({ source: first, line: Number(params.get('line')) || 1, variable: upper(params.get('variable')) }, {
    callers: routine => whereUsed(routine.source, routine.line, routine.column),
    uses: attribute => whereUsed(attribute.source, attribute.line, attribute.column),
    breakpointAt: (id, line) => id === start.url && breakpoints.includes(line),
    ask: points => api.askBreakpoint(points)
  });
  return { backward: result, page: require('./backward-usage').page(result) };
}

// A reviewer's action or the save of a review built from ADT, for a host that sends every request here (Eclipse's
// bundle); null for any other write. /sap/bc/adt/vertex/reach is no SAP resource: the path to a line of the editor's
// text, which the body carries with the cursor and the page's options (reach-path.js build).
async function write(api, resource, body, progress) {
  // Run Select: the SELECT at the cursor of the editor's text, decided as VS Code decides it (select-query.run).
  if (new URL(resource, 'https://sap.invalid').pathname === '/sap/bc/adt/vertex/runselect') {
    const command = JSON.parse(String(body));
    return require('./select-query').run(api, String(command.text), Number(command.offset), command.values);
  }
  if (new URL(resource, 'https://sap.invalid').pathname === '/sap/bc/adt/vertex/reach') {
    const command = JSON.parse(String(body));
    return require('./reach-path').build(String(command.text), Number(command.offset), Number(command.line), command);
  }
  if (!/^\/sap\/bc\/adt\/vertex\/review\//.test(new URL(resource, 'https://sap.invalid').pathname)) { return null; }
  return require('./review-front').write(api, resource, body, api.reviewIo ? await api.reviewIo() : undefined, progress);
}

module.exports = { request, write, backward, sourceAddress, declarations, metric, analysisUnits, invalidate };
