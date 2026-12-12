"use strict";

const fs = require("fs");
const path = require("path");

const { decodeVlq: vlq } = require("./source-map-vlq");
function mappedLines(map) {
  let source = 0, original = 0;
  return map.mappings.split(";").map(line => {
    let first = 0, found = false;
    for (const segment of line.split(",")) {
      if (!segment) continue;
      const fields = vlq(segment);
      if (fields.length >= 4) {
        source += fields[1]; original += fields[2];
        if (!found) { first = source === 0 ? original + 1 : 0; found = true; }
      }
    }
    return first;
  });
}
/* Each generated line's place: [source index, 1-based line], or null. A function group's module maps several
   sources - its includes and its modules - into one file. */
function mappedPlaces(map) {
  let source = 0, original = 0;
  return map.mappings.split(";").map(line => {
    let first = null;
    for (const segment of line.split(",")) {
      if (!segment) continue;
      const fields = vlq(segment);
      if (fields.length >= 4) {
        source += fields[1]; original += fields[2];
        if (!first) first = [source, original + 1];
      }
    }
    return first;
  });
}
const JS_KEYWORDS = new Set(("break case catch class const continue debugger default delete do else enum export extends false " +
  "finally for function if import in instanceof new null return super switch this throw true try typeof var void while with " +
  "yield let static implements interface package private protected public await").split(" "));
const declared = new Map();
/* The variables a source declares, read by the parser: every DATA of a chain, field symbols, and - apart - class attributes. */
function declaredNames(source) {
  if (declared.has(source)) return declared.get(source);
  const { Registry, MemoryFile, Statements: S, Expressions: E } = require("@abaplint/core");
  const registry = new Registry().addFile(new MemoryFile("source.prog.abap", source));
  registry.parse();
  const names = new Set(), attributes = new Set(); let inClass = false;
  for (const statement of registry.getFirstObject()?.getABAPFiles()[0]?.getStatements() || []) {
    const kind = statement.get(), found = expression => statement.findAllExpressions(expression).map(node => node.getFirstToken().getStr().toLowerCase());
    if (kind instanceof S.ClassDefinition) inClass = true;
    else if (kind instanceof S.EndClass) inClass = false;
    else if ([S.Data, S.DataBegin, S.ClassData, S.ClassDataBegin, S.Static].some(one => kind instanceof one))
      [...found(E.DefinitionName), ...found(E.NamespaceSimpleName)].forEach(name => (inClass ? attributes : names).add(name));
    else if (kind instanceof S.SelectOption) found(E.FieldSub).slice(0, 1).forEach(name => names.add(name));
    else if (kind instanceof S.FieldSymbol) found(E.FieldSymbol).forEach(name => names.add(name));
    for (const node of statement.findAllExpressions(E.InlineData)) names.add(node.findFirstExpression(E.TargetField)?.getFirstToken().getStr().toLowerCase());
    for (const node of statement.findAllExpressions(E.InlineFS)) names.add(node.findFirstExpression(E.TargetFieldSymbol)?.concatTokens().toLowerCase());
  }
  names.delete(undefined);
  const answer = { names: [...names], attributes: [...attributes] };
  if (declared.size > 500) declared.clear();
  declared.set(source, answer);
  return answer;
}
/* What a source contributes: its lines, the names whose values are recorded, its owner, the routine of each line, and
   which of its routines are forms and which function modules. */
function sourceContext(sourceFile, source) {
  const original = source.split(/\r?\n/);
  const interfaceTexts = [...source.matchAll(/\bINTERFACES\s+([A-Za-z_]\w*)/gi)].map(match => {
    const file = path.join(path.dirname(sourceFile), match[1].toLowerCase() + ".intf.abap");
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  });
  const signatures = [source, ...interfaceTexts].join("\n");
  const methodParameters = [...signatures.matchAll(/\bMETHODS\s+[\w~]+([^.]*?)\./gi)].flatMap(match =>
    [...match[1].matchAll(/\b(?:VALUE\s*\(\s*)?([A-Za-z_]\w*)\s*\)?\s+(?:TYPE|LIKE)\b/gi)].map(entry => entry[1].toLowerCase()));
  // A function module's parameters are in its group's XML; its Local Interface comment names them.
  const moduleParameters = [...source.matchAll(/^\*"\s+(?:REFERENCE|VALUE)\(\s*([A-Za-z_]\w*)\s*\)/gim)].map(match => match[1].toLowerCase());
  const names = [...new Set([
    ...[...source.matchAll(/\b(?:DATA|PARAMETERS)\s+([A-Za-z_]\w*)\b/gi)].map(match => match[1].toLowerCase()),
    ...[...source.matchAll(/\bDATA\s*\(\s*([A-Za-z_]\w*)\s*\)/gi)].map(match => match[1].toLowerCase()),
    ...methodParameters, ...moduleParameters, ...declaredNames(source).names
  ])];
  // A name read where it is not yet declared - DATA further down the routine - is a JavaScript let before its
  // initialisation, which even typeof cannot touch: each one is read on its own, and an unreadable one is undefined.
  // A name that is a JavaScript keyword cannot be written here at all.
  // A field symbol <ls> is fs_ls_ there.
  const values = names.filter(name => !JS_KEYWORDS.has(name)).map(name => `${JSON.stringify(name)}:globalThis.__vertexTrace.read(` +
    `(()=>{try{return ${/^<.*>$/.test(name) ? "fs_" + name.slice(1, -1) + "_" : name}}catch{return undefined}})())`)
    .filter(text => /return [A-Za-z_]\w*\}catch/.test(text)).join(",");
  // The attributes of the object the routine runs in; the runtime keeps the private ones beside it.
  const attributes = declaredNames(source).attributes.filter(name => /^[a-z_]\w*$/.test(name)).map(name => `${JSON.stringify(name)}:globalThis.__vertexTrace.read(` +
    `(()=>{try{return this.${name}??this.FRIENDS_ACCESS_INSTANCE?.${name}}catch{return undefined}})())`).join(",");
  const owner = path.basename(sourceFile).split(".")[0].toUpperCase();
  let routine = owner; const kinds = {};
  const routines = original.map(line => {
    const start = /^\s*(METHOD|FORM|FUNCTION)\s+([A-Za-z_\/]\w*(?:~[A-Za-z_]\w*)?)\b/i.exec(line);
    if (start) { routine = start[2].toUpperCase(); if (start[1].toUpperCase() !== "METHOD") kinds[owner + "|" + routine] = start[1].toUpperCase(); }
    const current = routine;
    if (/^\s*(?:ENDMETHOD|ENDFORM|ENDFUNCTION)\b/i.test(line)) routine = owner;
    return current;
  });
  return { sourceFile, original, values, attributes, names, owner, routines, kinds };
}
/* sources: [{ index, file, text }] - the sources of the map to record, by their index in it. */
function instrumentSources(file, sources, live = false, interventions = [], matched = new Set(), kinds = {}) {
  const map = JSON.parse(fs.readFileSync(file + ".map", "utf8"));
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const places = mappedPlaces(map);
  const contexts = new Map(sources.map(source => [source.index, sourceContext(source.file, source.text)]));
  for (const context of contexts.values()) Object.assign(kinds, context.kinds);
  const executable = line => line && !/^\s*(?:\*|"|REPORT\b|PROGRAM\b|FUNCTION-POOL\b|DATA\b(?!\s*\()|PARAMETERS\b|ENDDO\b|ENDMETHOD\b|ENDCLASS\b|ENDFUNCTION\b)/i.test(line);
  const output = [];
  for (let index = 0; index < lines.length; index++) {
    const place = places[index], context = place && contexts.get(place[0]), at = place && place[1];
    if (context && executable(context.original[at - 1]) &&
        /^\s*(?:abap\.|[A-Za-z_]\w*\.|await\b|return\b|if\s*\(|for\s*\(|while\s*\(|throw\b)/.test(lines[index])) {
      // On the statement's own line: the generated lines keep their numbers, so a stack and the map still agree.
      const indent = /^\s*/.exec(lines[index])[0];
      const injections = interventions.filter(item => item.line === at &&
        path.basename(context.sourceFile).toUpperCase().split(".").includes(item.object_name));
      const prefix = injections.map(item => {
        if (!context.names.includes(item.name.toLowerCase())) throw new Error("Intervention variable " + item.name + " is not declared in " + item.object_name + ".");
        matched.add(item.id);
        const variable = item.name.toLowerCase();
        return `globalThis.__vertexTrace.inject(${JSON.stringify(item)},()=>${variable},value=>${variable}.set(value)); `;
      }).join("");
      output.push(`${indent}${prefix}${live ? "await " : ""}globalThis.__vertexTrace?.capture(${JSON.stringify(context.sourceFile)},${at},{${context.values}},` +
        `${JSON.stringify(context.owner)},${JSON.stringify(context.routines[at - 1])}${context.attributes ? `,{${context.attributes}}` : ""}); ` + lines[index].slice(indent.length));
      continue;
    }
    output.push(lines[index]);
  }
  fs.writeFileSync(file, output.join("\n"));
}
function instrument(file, sourceFile, source, live = false) {
  return instrumentSources(file, [{ index: 0, file: sourceFile, text: source }], live);
}
/* skip: sources not recorded - the program VERTEX writes to call a method or function module, so a run shows only
   the code it calls. kinds: filled with what each form and function module is, for traceBootstrap. */
function instrumentProject(outputRoot, live = false, skip = [], interventions = [], kinds = {}) {
  let count = 0; const matched = new Set();
  function visit(folder) {
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, item.name);
      if (item.isDirectory()) { if (item.name !== "node_modules") visit(file); continue; }
      if (!item.name.endsWith(".mjs") || !fs.existsSync(file + ".map")) continue;
      const map = JSON.parse(fs.readFileSync(file + ".map", "utf8"));
      // Every ABAP source of the map: a function group's file holds its includes and modules together.
      const sources = (map.sources || []).map((name, index) => ({ index, file: path.resolve(path.dirname(file), name) }))
        .filter(source => /\.abap$/i.test(source.file) && fs.existsSync(source.file)
          && !skip.some(name => path.basename(source.file).toLowerCase() === name.toLowerCase())
          // SAP's own classes, from the bundled open-abap-core: run, never recorded or stepped into.
          && !source.file.toLowerCase().split(/[\\/]/).includes("open-abap-core"))
        .map(source => ({ ...source, text: fs.readFileSync(source.file, "utf8") }));
      if (!sources.length) continue;
      instrumentSources(file, sources, live, interventions, matched, kinds); count++;
    }
  }
  visit(outputRoot);
  for (const item of interventions) if (!matched.has(item.id)) throw new Error("Intervention target " + item.object_name + " line " + item.line + " was not found in executable transpiled code.");
  return count;
}
/* The run keeps none of its records: each goes to VS Code as it is made, on the control pipe (fd 3), so a long run is
   held once, by VS Code, and nothing is written out at its end. */
function traceBootstrap(outputRoot, entry, live = false, kinds = {}) {
  const wrapper = path.join(outputRoot, "vertex-local-trace.mjs");
  const relative = "./" + path.relative(outputRoot, entry).replaceAll("\\", "/");
  fs.writeFileSync(wrapper, `import fs from 'node:fs';\n` +
    (live ? `import readline from 'node:readline';\nlet resumeTrace;\n` +
      `readline.createInterface({input:process.stdin}).on('line',line=>{try{if(JSON.parse(line).vertexTrace==='resume'){const done=resumeTrace;resumeTrace=null;done?.();}}catch{}});\n` : "") +
    `const kinds=${JSON.stringify(kinds)};let recorded=false;const last=new Map();const injectionHits=new Map();const injections=[];\n` +
    // Only an object inside itself is circular: the same object reached twice side by side is written twice.
    `function safe(value){try {const path=[];const json=JSON.stringify(value,function(_key,item){\n` +
    ` if(typeof item==='bigint')return item.toString();\n` +
    ` while(path.length&&path[path.length-1]!==this)path.pop();\n` +
    ` if(item&&typeof item==='object'){if(path.includes(item))return '[circular]';path.push(item);}\n` +
    ` return item;});return json===undefined?['undefined',undefined]:[json,JSON.parse(json)];}\n` +
    ` catch(error){return [String(value),String(value)];}}\n` +
    `globalThis.__vertexTrace={sql:[],inject(spec,get,set){const hit=(injectionHits.get(spec.id)||0)+1;injectionHits.set(spec.id,hit);\n` +
    ` if(hit!==spec.occurrence)return;const target=get();if(!target||typeof target.set!=='function')throw Error('Intervention '+spec.name+' cannot be set at '+spec.object_name+':'+spec.line);\n` +
    ` const before=this.read(target);set(spec.value);const after=this.read(target);injections.push({id:spec.id,name:spec.name,object_name:spec.object_name,line:spec.line,occurrence:hit,before,requested:spec.value,after});\n` +
    ` },read(value,depth=0){\n` +
    ` if(depth>5)return '[nested]';\n` +
    // A field symbol stands for what it is assigned to.
    ` try{if(value&&typeof value.isAssigned==='function'&&typeof value.getPointer==='function')return this.read(value.getPointer(),depth);\n` +
    ` if(value&&typeof value.array==='function')return value.array().map(row=>this.read(row,depth+1));\n` +
    ` if(value&&typeof value.get==='function')return this.read(value.get(),depth+1);\n` +
    ` if(Array.isArray(value))return value.map(row=>this.read(row,depth+1));\n` +
    ` if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).slice(0,100).map(([k,v])=>[k,this.read(v,depth+1)]));\n` +
    ` return value;}catch(error){return '[unavailable: '+error.message+']';}\n` +
    ` },${live ? "async " : ""}capture(file,line,values,owner,routine,attributes){const changed={},same=[],more={};\n` +
    // Each routine's own variables: a name another routine has too is compared in its own routine. A routine coming upon a
    // value recorded already - a parameter as it was passed, a global - names it, rather than keeping it twice.
    ` for(const [name,value] of Object.entries(values)){const [signature,plain]=safe(value),key=owner+'|'+routine+'|'+name,before=last.get(key);\n` +
    ` if(before===signature)continue;last.set(key,signature);if(plain===undefined)continue;\n` +
    ` if((before===undefined||before==='undefined')&&last.get('|'+name)===signature){same.push(name);continue;}changed[name]=plain;last.set('|'+name,signature);}\n` +
    ` for(const [name,value] of Object.entries(attributes||{})){const [signature,plain]=safe(value),key=owner+'->'+name;\n` +
    ` if(plain!==undefined&&last.get(key)!==signature){more[name]=plain;last.set(key,signature);}}\n` +
    ` const stack=String(new Error().stack||'').split('\\n').slice(2).map(frame=>{\n` +
    ` const found=/[\\\\/]([^\\\\/]+)\\.(?:prog|clas|intf|fugr)\\.mjs(?::\\d+)?/.exec(frame);\n` +
    ` if(!found)return null;const fn=/^\\s*at (?:async )?([^\\s(]+)\\s*\\(/.exec(frame);\n` +
    // A method's JavaScript function is named with its class, a form's and a module's alone; an event has none. A private
    // method is a JavaScript private one, which the stack names #name, without its class.
    ` const owner=found[1].toUpperCase(),name=fn?fn[1].split('.').pop():'',unit=fn?name.replace(/^#/,'').replaceAll('$','~').toUpperCase():owner;\n` +
    ` return {owner,unit,kind:!fn?'EVENT':fn[1].includes('.')||name.startsWith('#')?'METHOD':kinds[owner+'|'+unit]};\n` +
    ` }).filter(Boolean);\n` +
    // The SY fields statements set, as they stand before this one runs; and the SELECTs the statement before it ran.
    ` const sy={};try{const fields=globalThis.abap?.builtin?.sy?.get?.()||{};for(const name of ['subrc','tabix','index','dbcnt','fdpos']){\n` +
    ` if(!fields[name])continue;const [signature,plain]=safe(this.read(fields[name]));if(last.get('sy-'+name)!==signature){sy[name.toUpperCase()]=plain;last.set('sy-'+name,signature);}}}catch{}\n` +
    ` const record={file,line,owner,routine,stack:stack.length?stack:[{owner,unit:routine}],changed};if(same.length)record.same=same;if(Object.keys(more).length)record.attributes=more;\n` +
    ` if(injections.length)record.interventions=injections.splice(0);\n` +
    ` if(Object.keys(sy).length)record.sy=sy;if(this.sql.length)record.sql=this.sql.splice(0);recorded=true;\n` +
    ` fs.writeSync(3,JSON.stringify({record})+'\\n');` +
    (live ? `await new Promise(resolve=>{resumeTrace=resolve;});` : "") +
    `}};\n` +
    // The SELECTs of the last statement have no next step: they go with the last one.
    `try { await import(${JSON.stringify(relative)}); } finally {\n` +
    ` const tail=globalThis.__vertexTrace.sql.splice(0);if(tail.length&&recorded)fs.writeSync(3,JSON.stringify({tail})+'\\n');\n` +
    ` process.stdin.destroy(); }\n`);
  return wrapper;
}

/* A failed run as the ABAP it ran: the error's own line, then each place of its stack that the transpiler's maps lead
   back to an ABAP line - object, line and file, innermost first - the way ST22 names where a program stopped. null when
   no place of the text is ABAP's. */
function abapFailure(text) {
  const places = [], seen = new Set(), maps = new Map();
  // A drive letter stands alone: the "e:" of "file:///" on macOS or Linux is not one.
  for (const found of String(text || "").matchAll(/(?:file:\/\/\/)?((?<![A-Za-z])(?:[A-Za-z]:|\/)[^\s:()'"]*?\.mjs):(\d+)/g)) {
    const file = path.resolve(decodeURI(found[1])), line = Number(found[2]);
    if (!maps.has(file)) {
      let map = null;
      try { const json = JSON.parse(fs.readFileSync(file + ".map", "utf8")); map = { json, places: mappedPlaces(json) }; }
      catch (_) { /* no map: not ABAP */ }
      maps.set(file, map);
    }
    const map = maps.get(file), place = map && map.places[line - 1];
    if (!place || !map.json.sources?.[place[0]]) continue;
    const source = path.resolve(path.dirname(file), map.json.sources[place[0]]);
    const key = source + ":" + place[1];
    if (seen.has(key)) continue;
    seen.add(key);
    // A function group's file names its part - the module or include - after .fugr.
    const parts = path.basename(source).split("."), object = parts[1] === "fugr" && parts[2] ? parts[2] : parts[0];
    places.push(object.toUpperCase().replace(/#/g, "/") + " line " + place[1] + " (" + path.basename(source) + ")");
  }
  if (!places.length) return null;
  const message = String(text).split(/\r?\n/).find(line => /^\s*(?:[A-Za-z]*Error|Exception)\b.*?:/.test(line))
    || String(text).split(/\r?\n/).find(line => line.trim()) || "The run failed.";
  return message.trim() + "\n" + places.map((place, index) => (index ? "  called from " : "  at ") + place).join("\n");
}

module.exports = { mappedPlaces, mappedLines, instrument, instrumentProject, traceBootstrap, abapFailure };
