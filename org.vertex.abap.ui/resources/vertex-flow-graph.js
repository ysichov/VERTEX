/* The flow of a path through code, as a graph for vertex-flow.js: one builder for every view that draws it. What differs
   between views is only where the rows come from - the analysis of a value, or the analysis from a breakpoint in the
   debugger - never how they are drawn. `sf` = {rows, sites, point, name, stopAt}. */
(function (root) {
"use strict";
var control=root.vertexAbapControl;if(typeof module!=='undefined'&&module.exports){try{control=require('../abap-control');}catch(error){control=require('../../vscode/abap-control');}}
var palette={event:['#FFE0B2','#E65100'],method:['#BBDEFB','#1565C0'],form:['#EEEEEE','#616161'],constr:['#E1BEE7','#6A1B9A'],enh:['#FCE4EC','#AD1457'],func:['#C8E6C9','#2E7D32']};
function routineColor(method,row){
 if(/^(CLASS_)?CONSTRUCTOR$/.test(method))return 'constr';
 if(row&&/^(FORM|MODULE)\b/i.test(row.text||''))return 'form';
 if(row&&/^(FUNCTION)\b/i.test(row.text||''))return 'func';
 if(row&&/^(ENHANCEMENT)\b/i.test(row.text||''))return 'enh';
 if(row&&row.type==='FUNC')return 'func';
 if(row&&/^(PROG|FUGR)$/.test(row.type))return /^(GLOBAL|START-OF-SELECTION|END-OF-SELECTION|INITIALIZATION|AT |TOP-OF-PAGE|END-OF-PAGE|LOAD-OF-PROGRAM)/.test(method)?'event':row.type==='FUGR'?'func':'form';
 return 'method';
}
function build(sf,mode){
  var sequence=[],stopped=false,rows=sf.rows,b=sf.point,nodes=[],edges=[],scopes={},order=[],sites={},passing={},called={},registers={},handled={},remote={},seq=0;
  rows.forEach(function(w){if(!scopes[w.scope]){scopes[w.scope]=[];order.push(w.scope);}scopes[w.scope].push(w);});
  (sf.sites||[]).forEach(function(c){var k=c.name+":"+c.line;sites[k]=(sites[k]||[]).concat(c.callees);passing[k]=(passing[k]||[]).concat(c.parameters||[]);
    if(c.destination)c.callees.forEach(function(x){remote[k+">"+x]=c.destination;});
    // A path that ends at a breakpoint is what runs up to it: no event comes in between.
    if(!sf.stopAt)(c.handlers||[]).forEach(function(h){if(scopes[h]){(registers[k]=registers[k]||[]).push(h);handled[h]=true;}});});
  Object.keys(sites).forEach(function(k){sites[k].forEach(function(c){if(scopes[c])called[c]=true;});});
  var id=function(){return "f"+(seq++);},at=function(scope){var cut=scope.indexOf("→");return {klass:cut>=0?scope.slice(0,cut):scope,method:cut>=0?scope.slice(cut+1):"GLOBAL"};};
  // A node opens as Value origin opens its own: by the analysis's source and the line it counts in, not by the debugger's.
  var src=function(w){return w.source?"origin:"+w.source+"|"+(w.location||""):"";};
  // A class or a routine opens its METHOD (line 1 of its include, as Value origin opens a method), not the line of its first
  // statement: the two count differently, and the head is what the node stands for. A program's event has no head to open.
  var head=function(w){return String(w.type).toUpperCase()==="CLAS"?1:w.aceLine;};
  nodes.push({id:"bseroot",key:"root",text:sf.name,location:sf.name,owner:sf.name,source:b.url,line:b.line,stack:0,type:"program",colorType:"event",bse:false});
  // The flow starts where the breakpoints are: the routines of that object no call reaches. What no call of the flow reaches
  // and is not one of them is left out and said (below) - drawn under the program it would say it is called from there.
  var entries=order.filter(function(x){return !called[x]&&!handled[x]&&at(x).klass===sf.name;});
  if(!entries.length)entries=order.filter(function(x){return !called[x];}).slice(0,1);
  if(!entries.length)entries=order.slice(0,1);
  var seen={},unit={},firstOf={},klassNode={},pairs={},stubs=[],routineFlows=[];
  // Among classes the program under debug is its root node: its own events and routines are not drawn as a second box.
  if(mode==="classes")klassNode[sf.name]=nodes[0];
  // A path ends at a statement that stands on a checked breakpoint (sf.stopAt): that statement is the last one drawn, and what it calls is not.
  function atEnd(w){return !!(sf.stopAt&&String(w.name).toUpperCase()===sf.stopAt.name&&w.line===sf.stopAt.line);}
  // A class stands at the depth of the call that first reached it, as a routine and a statement do: the depth control counts calls.
  function classNode(klass,w,depth){
    if(!klassNode[klass]){klassNode[klass]={id:id(),key:"c|"+klass,text:klass,location:klass,owner:klass,source:src(w),line:head(w),aceLocation:w.location,stack:depth||1,type:"class",colorType:w.type==="CLAS"?"method":/^(FUNC|FUGR)$/.test(w.type)?"func":"event",bse:false};nodes.push(klassNode[klass]);}
    return klassNode[klass];
  }
  // A routine the flow lists no statement of is still entered: the transition is drawn, as a block with nothing under it, so a call
  // is never lost for want of statements to show under it.
  function callee(c,parent,label,depth,destination){
    enter(c,parent,label,depth);
    // A call with DESTINATION is said on the line of the call: the same module may be called locally elsewhere.
    var from=mode==="classes"?klassNode[parent.klass]:parent,to=mode==="classes"?klassNode[at(c).klass]:unit[c];
    if(destination&&from&&to)edges.forEach(function(e){if(e.from!==from.id||e.to!==to.id)return;e.destinations=e.destinations||[];if(e.destinations.indexOf(destination)<0)e.destinations.push(destination);});
  }
  function enter(c,parent,label,depth){
    if(scopes[c]){emit(c,parent,label,depth);return;}
    var n=at(c);if(stubs.indexOf(c)<0)stubs.push(c);
    if(mode==="classes"){
      var k=classNode(n.klass,{type:"CLAS",source:"",location:c.replace("→","->"),aceLine:1},depth),key=(parent.klass||"root")+">"+n.klass;
      if(parent.klass!==n.klass&&!pairs[key]){pairs[key]=true;edges.push({from:parent.klass?klassNode[parent.klass].id:"bseroot",to:k.id,label:label});}
      return;
    }
    if(!unit[c]){unit[c]={id:id(),key:"m|"+c,text:n.klass+"=>"+n.method,location:c,owner:n.klass,source:"",line:1,stack:depth,type:"method",colorType:routineColor(n.method,scopes[c]&&scopes[c][0]),bse:false};nodes.push(unit[c]);}
    edges.push({from:parent.id,to:unit[c].id,label:label});
  }
  // Execution order and the stack: a routine is drawn where it is called, its statements in order, and a call inside
  // them draws the routine it reaches under that statement, one level deeper.
  function emit(scope,parent,label,depth){
    if(stopped)return;
    var first=scopes[scope][0],n=at(scope),from=parent;
    if(mode==="classes"){
      var k=classNode(n.klass,first,depth);
      if(!seen[scope]){seen[scope]=true;
        if(parent.klass){var key=parent.klass+">"+n.klass;if(parent.klass!==n.klass&&!pairs[key]){pairs[key]=true;edges.push({from:klassNode[parent.klass].id,to:k.id,label:label});}}
        else if(n.klass!==sf.name&&!pairs["root>"+n.klass]){pairs["root>"+n.klass]=true;edges.push({from:"bseroot",to:k.id,label:""});}
        scopes[scope].forEach(function(w){if(stopped)return;if(atEnd(w)){stopped=true;return;}var callees=sites[w.name+":"+w.line]||[];
          callees.forEach(function(c){callee(c,{klass:n.klass},String(w.line),depth+1,remote[w.name+":"+w.line+">"+c]);});});}
      return;
    }
    // A routine owns its statements at the same call depth; only entering a callee increases it.
    if(!unit[scope]){
      unit[scope]={id:id(),key:"m|"+scope,text:n.klass===sf.name||first.type==="FUNC"?n.method:n.klass+"=>"+n.method,location:scope,group:scope,owner:n.klass,source:src(first),line:head(first),aceLocation:first.location,stack:depth,type:"method",colorType:routineColor(n.method,first),bse:false};
      nodes.push(unit[scope]);
    }
    edges.push({from:parent.id,to:unit[scope].id,label:label});
    if(seen[scope])return;seen[scope]=true;
    var container=unit[scope];
    if(mode==="methods"){
      scopes[scope].forEach(function(w){if(stopped)return;if(atEnd(w)){stopped=true;return;}(sites[w.name+":"+w.line]||[]).forEach(function(c){callee(c,unit[scope],String(w.line),depth+1,remote[w.name+":"+w.line+">"+c]);});});
      return;
    }
    // ABAP blocks are hierarchy: a control statement is the parent of its body, ENDIF and ENDLOOP only close the level,
    // and WHEN / ELSE close the previous branch and own what follows.
    var blocks=[],diagramRows=[];
    scopes[scope].forEach(function(w){
      var word=(String(w.text).match(/^([A-Za-z-]+)/)||[])[1]||"";word=word.toUpperCase();
      if(stopped)return;
      var closing=/^END(IF|CASE|LOOP|DO|WHILE|SELECT|TRY)$/.test(word),opened=null;if(closing){while(blocks.length&&blocks[blocks.length-1].branch)blocks.pop();opened=blocks.pop()||null;}
      var diagramRow=Object.assign({},w,{nodeId:null});diagramRows.push(diagramRow);
      if(stopped)return;
      // The end of a routine and ENDSELECT only close what opened them: the frame and the SELECT already show where they end.
      if(/^(ENDMETHOD|ENDFORM|ENDFUNCTION|ENDMODULE|ENDSELECT)$/.test(word)&&!atEnd(w))return;
      sequence.push(w);
      if(mode==='logic'){
        var rules=w.control||(control&&control.classifyStatement({text:w.text}));
        if(!rules)throw new Error('Shared ABAP statement rules are required for Diagram.');
        if(!rules.logic&&!(sites[w.name+":"+w.line]||[]).length&&!atEnd(w))return;
      }
      var branch=/^(WHEN|ELSE|ELSEIF)$/.test(word);
      if(branch)while(blocks.length&&blocks[blocks.length-1].branch)blocks.pop();
      var node={id:id(),key:"o|"+w.name+":"+w.line,text:w.text.length>100?w.text.slice(0,97)+"…":w.text,location:scope,owner:n.klass,source:src(w),
        group:scope,line:w.aceLine,aceLocation:w.location,stack:depth,type:"operation",bse:!!w.included,branch:branch,closes:opened?opened.id:undefined};
      diagramRow.nodeId=node.id;nodes.push(node);edges.push({from:blocks.length?blocks[blocks.length-1].id:container.id,to:node.id,label:String(w.line)});
      if(!blocks.length&&!firstOf[scope])firstOf[scope]=node.id;
      if(branch||/^(IF|CASE|LOOP|DO|WHILE|SELECT)$/.test(word))blocks.push({id:node.id,branch:branch});
      if(atEnd(w)){stopped=true;return;}
      // FLOW contains source statements and nested routines; parameter bindings belong to data analysis.
      var callParent=node;
      (sites[w.name+":"+w.line]||[]).forEach(function(c){callee(c,callParent,String(w.line),depth+1,remote[w.name+":"+w.line+">"+c]);});
    });
    var execution=control.executionEdges(diagramRows);routineFlows.push({header:container.id,entry:execution.entry,edges:execution.edges});
  }
  // Among classes the program's own routines are its root, so what they call stands one call below it.
  entries.forEach(function(x){emit(x,mode==="classes"?{}:{id:"bseroot"},"",mode==="classes"&&at(x).klass===sf.name?0:1);});
  // Event handlers have a branch of their own: no statement calls them, the framework does when the event comes. Only those
  // a drawn routine registers, and a handler may register more. Among classes the handler's class hangs on the one that registers it.
  var branch=null,listed={};
  for(var more=true;more;){more=false;order.forEach(function(scope){if(!seen[scope])return;scopes[scope].forEach(function(w){
    (registers[w.name+":"+w.line]||[]).forEach(function(h){
      if(listed[h])return;listed[h]=more=true;
      if(mode==="classes"){var klass=at(scope).klass;emit(h,klassNode[klass]?{klass:klass}:{},String(w.line),klassNode[klass]?(klassNode[klass].stack||0)+1:1);return;}
      if(!branch){branch={id:id(),key:"handlers",text:"Event handlers",location:"",owner:sf.name,source:"",line:0,stack:1,type:"handlers",colorType:"event",bse:false};
        nodes.push(branch);edges.push({from:"bseroot",to:branch.id,label:""});}
      emit(h,branch,"",2);
    });});});}
  // A handler of the object itself whose SET HANDLER stands in a routine that is not drawn starts the flow like any other uncalled one.
  order.forEach(function(x){if(handled[x]&&!called[x]&&!seen[x]&&at(x).klass===sf.name)emit(x,mode==="classes"?{}:{id:"bseroot"},"",mode==="classes"?0:1);});
  var unreached=sf.stopAt?[]:order.filter(function(x){return !seen[x];}),said=[];
  var named=function(list){return list.slice(0,3).map(function(x){return x.replace("→","=>");}).join(", ")+(list.length>3?", …":"");};
  if(unreached.length)said.push("Not drawn: "+unreached.length+" routine"+(unreached.length===1?"":"s")+" of the flow that no call the analysis can follow reaches ("+named(unreached)+").");
  if(stubs.length)said.push("Called, with no statement of theirs in the flow: "+named(stubs)+".");
  var byId={};nodes.forEach(function(x){byId[x.id]=x;});
  rows.forEach(function(w){if(!w.included)return;var n=at(w.scope);
    if(klassNode[n.klass])klassNode[n.klass].bse=true;if(unit[w.scope])unit[w.scope].bse=true;});
  for(var again=true;again;){again=false;edges.forEach(function(e){var from=byId[e.from],to=byId[e.to];if(from&&to&&to.bse&&!from.bse){from.bse=true;again=true;}});}
  var idOf={},deepest=0;nodes.forEach(function(x){idOf[x.key]=x.id;if(x.stack>deepest)deepest=x.stack;});
  var diagramEdges=edges.filter(function(edge){var target=byId[edge.to];return target&&['method','class','program','handlers'].indexOf(target.type)>=0;});routineFlows.forEach(function(flow){if(flow.entry)diagramEdges.push({from:flow.header,to:flow.entry,label:''});diagramEdges=diagramEdges.concat(flow.edges);});
  // A WHEN is said on the line from its CASE, not drawn again as a box: the line takes the box's way on, the box is left out of the diagram (the tree keeps it).
  nodes.forEach(function(n){if(!n.branch||!/^WHEN[\s.]/i.test(n.text))return;var into=diagramEdges.filter(function(e){return e.to===n.id;});if(!into.length)return;n.diagramHidden=true;var out=diagramEdges.filter(function(e){return e.from===n.id;});diagramEdges=diagramEdges.filter(function(e){return e.to!==n.id&&e.from!==n.id;});into.forEach(function(e){out.forEach(function(o){diagramEdges.push({from:e.from,to:o.to,label:e.label||o.label});});});});
  return {nodes:[],edges:[],formula:{nodes:[],edges:[]},bseFlow:{nodes:nodes,edges:edges,palette:palette,diagramEdges:diagramEdges,grouped:mode==="steps"||mode==="logic"},originTitle:"",maxStack:deepest,maxLevel:0,bseFlowHtml:"",sequence:sequence,ids:idOf,said:said};
}
// Use the same bounded call sites as Flow → Methods. Expand each body once
// and keep every incoming call, including repeated calls and recursion.
// These paths are local to the two visualizations, never debugger stops.
// isOff(node, program) leaves a routine out with every call only it leads to.
function staticCalls(path, isOff) {
  const graph = build(path, "methods").bseFlow;
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const sites = new Map(), paths = new Map(), steps = [], lengths = new Map();
  for (const row of path.rows) {
    const key = row.scope + "|" + row.line;
    if (!sites.has(key)) sites.set(key, row);
    if (row.loc) lengths.set(row.scope, row.loc);
  }
  let calls = graph.edges;
  if (isOff) {
    // Walk from the root in call order: a body first reached through a
    // routine left out may still be reached through another one.
    const program = nodes.get("bseroot").owner, outgoing = new Map(), entered = new Set(["bseroot"]);
    for (const edge of graph.edges) {
      if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
      outgoing.get(edge.from).push(edge);
    }
    calls = [];
    const pending = (outgoing.get("bseroot") || []).slice().reverse();
    while (pending.length) {
      const edge = pending.pop();
      if (isOff(nodes.get(edge.to), program)) continue;
      calls.push(edge);
      if (entered.has(edge.to)) continue;
      entered.add(edge.to);
      pending.push(...(outgoing.get(edge.to) || []).slice().reverse());
    }
  }
  for (const edge of calls) {
    const node = nodes.get(edge.to);
    if (node?.type !== "method") continue;
    const caller = nodes.get(edge.from), parents = paths.get(edge.from) || [];
    const site = sites.get(caller.location + "|" + edge.label);
    const unit = node.location.slice(node.location.indexOf("→") + 1);
    const kind = { event: "EVENT", form: "FORM", func: "FUNCTION" }[node.colorType] || "METHOD";
    const frame = { program: node.owner, unit, unitType: kind, line: node.line, bse: node.bse };
    if (lengths.has(node.location)) frame.loc = lengths.get(node.location);
    const stack = [frame, ...parents];
    if (!paths.has(node.id)) paths.set(node.id, stack);
    steps.push({ stack, site, staticCall: true });
  }
  return steps;
}

// A recorded stack is leaf-first. Reuse one block per routine across callers.
function stackLevel(frame, index, stack) {
  return frame.level > 0 ? Number(frame.level) : stack.length - index;
}

function callSpace(timeline, poolName, isStandard = () => false, showStandard = true, maxDepth = Infinity, slicePoints = null) {
  const byName = new Map(), links = new Map(), paths = [];
  let previous = [];
  timeline.forEach((step, index) => {
    const path = [], edges = [];
    let same = true;
    const frames = (step.stack || []).filter((frame, index, stack) => stackLevel(frame, index, stack) <= maxDepth)
      .map(frame => ({ frame, standard: isStandard(frame) }))
      .reverse()
      .filter((entry, depth, callers) => showStandard || !entry.standard || !callers[depth - 1]?.standard);
    frames.forEach(({frame, standard}, depth) => {
      const owner = poolName(frame.program) || frame.include || "?";
      const unit = String(frame.unit || owner).replace(/^(METHOD|FORM|FUNCTION|EVENT|MODULE)\s+/i, "");
      const key = JSON.stringify([owner, unit]);
      if (!byName.has(key)) {
        const node = {owner, unit, visits: [], depth, standard};
        byName.set(key, node);
      }
      const node = byName.get(key);
      if (step.staticCall && frame.bse) node.bse = true;
      if (slicePoints && [owner, frame.program, frame.include].some(name =>
        name && Object.hasOwn(slicePoints, String(name).toUpperCase() + ":" + frame.line))) node.bse = true;
      same = same && node === previous[depth] && !(step.staticCall && depth === frames.length - 1);
      if (!same) node.visits.push(index);
      if (depth) {
        const from = path[depth - 1];
        if (!links.has(from)) links.set(from, new Map());
        const targets = links.get(from);
        if (!targets.has(node)) targets.set(node, {from, to:node, first:index});
        edges.push(targets.get(node));
      }
      path.push(node);
    });
    paths.push({path, edges});
    previous = path;
  });
  return {nodes:Array.from(byName.values()), edges:Array.from(links.values()).flatMap(m => Array.from(m.values())), paths};
}

function callDiagram(model, at, direction = "LR") {
  const nodes = model.nodes.filter(node => node.visits[0] <= at);
  const ids = new Map(nodes.map((node, index) => [node, index]));
  const edges = model.edges.filter(edge => edge.first <= at);
  const label = value => String(value).replace(/[^\p{L}\p{N} _./:-]/gu, char => "#" + char.codePointAt(0) + ";");
  const lines = [direction === "TD" ? "flowchart TD" : "flowchart LR"];
  for (const [index, node] of nodes.entries()) {
    lines.push(`call${index}["${label(node.owner)} · ${label(node.unit)}"]:::call${index}`);
  }
  const edgeIds = edges.map(edge => [ids.get(edge.from), ids.get(edge.to)]);
  for (const [from, to] of edgeIds) {
    lines.push(`call${from} --> call${to}`);
  }
  return {nodes, edges, edgeIds, text:lines.join("\n")};
}

function space(viewport, host, status, poolName, replay, isStandard, depthInput, depthOutput, render, onError, controls = {}) {
  let model, source, showStandard, maxDepth, slice, at, zoom = 1, drag;
  let direction = "LR";
  let autoFit = !!controls.autoFit;
  let diagram, drawn, rendering = false, sequence = 0;
  function setZoom(value) {
    zoom = value;
    const percent = Math.round(zoom * 100);
    if (controls.zoom) controls.zoom.value = percent;
    if (controls.zoomValue) controls.zoomValue.value = percent ? percent + "%" : "<1%";
    const svg = host.querySelector("svg");
    if (!svg) return;
    const box = svg.viewBox.baseVal;
    if (!box.width || !box.height) return;
    svg.style.width = box.width * zoom + "px";
    svg.style.height = box.height * zoom + "px";
  }
  function fit() {
    const svg = host.querySelector("svg");
    if (!svg || !viewport.clientWidth || !viewport.clientHeight) return;
    if (drawn) svg.setAttribute("viewBox", (autoFit && drawn.visibleBox || drawn.fullBox).join(" "));
    const box = svg.viewBox.baseVal;
    if (!box.width || !box.height) return;
    setZoom(Math.min(1, Math.max(1, viewport.clientWidth - 24) / box.width,
      Math.max(1, viewport.clientHeight - 24) / box.height));
    viewport.scrollLeft = viewport.scrollTop = 0;
  }
  function setAutoFit(enabled) {
    autoFit = enabled;
    controls.autoFit?.classList.toggle("on", enabled);
    controls.autoFit?.setAttribute("aria-pressed", String(enabled));
    if (enabled) fit();
    else if (drawn) {
      host.querySelector("svg").setAttribute("viewBox", drawn.fullBox.join(" "));
      setZoom(zoom);
    }
  }
  if (controls.autoFit) {
    controls.autoFit.onclick = () => setAutoFit(!autoFit);
    new ResizeObserver(() => { if (autoFit) fit(); }).observe(viewport);
  }
  function highlight() {
    if (!drawn) return;
    const current = model.paths[at] || {path:[], edges:[]};
    const leaf = current.path.at(-1);
    const activeNodes = new Set(current.path), activeEdges = new Set(current.edges);
    let visibilityChanged = drawn.position === undefined;
    function show(element, first) {
      if (element && (drawn.position === undefined || (first <= at) !== (first <= drawn.position))) {
        element.style.visibility = first <= at ? "" : "hidden";
        visibilityChanged = true;
      }
    }
    drawn.nodes.forEach((node, index) => {
      const element = drawn.nodeElements[index];
      show(element, node.visits[0]);
      element?.classList.toggle("vx-call-active", activeNodes.has(node));
      element?.classList.toggle("vx-call-current", node === leaf);
    });
    drawn.edges.forEach((edge, index) => {
      const element = drawn.edgeElements[index];
      show(element, edge.first);
      element?.classList.toggle("vx-call-active", activeEdges.has(edge));
    });
    drawn.position = at;
    if (visibilityChanged) {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const {first, points} of drawn.bounds) {
        if (first > at) continue;
        for (const {x, y} of points) {
          left = Math.min(left, x); top = Math.min(top, y);
          right = Math.max(right, x); bottom = Math.max(bottom, y);
        }
      }
      const padding = 8;
      drawn.visibleBox = Number.isFinite(left)
        ? [left - padding, top - padding, right - left + 2 * padding, bottom - top + 2 * padding]
        : null;
      if (autoFit) fit();
    }
  }
  async function draw() {
    if (rendering || diagram.text === drawn?.text) return;
    const next = diagram, renderingModel = model, renderingDirection = direction;
    if (!next.nodes.length) {
      host.replaceChildren();
      drawn = null;
      return;
    }
    rendering = true;
    try {
      const {svg} = await render("vertex-recorded-calls-" + ++sequence, next.text);
      if (renderingModel !== model || renderingDirection !== direction) return;
      host.innerHTML = svg;
      const root = host.querySelector("svg");
      root.style.maxWidth = "none";
      const {x, y, width, height} = root.viewBox.baseVal;
      drawn = {...next,
        fullBox:[x || 0, y || 0, width, height],
        nodeElements:next.nodes.map((_, index) => root.querySelector("g.node.call" + index)),
        edgeElements:next.edgeIds.map(([from, to]) => root.querySelector(
          `.flowchart-link.LS-call${from}.LE-call${to}, [data-id="L_call${from}_call${to}_0"], #L_call${from}_call${to}_0`))
      };
      drawn.nodeElements.forEach((element, index) => {
        if (!element) return;
        for (const label of element.querySelectorAll("text, tspan")) {
          if (label.childElementCount) continue;
          label.textContent = label.textContent.replace(/&#(\d+);/g,
            (_, codePoint) => String.fromCodePoint(Number(codePoint)));
        }
        element.classList.toggle("vx-call-standard", drawn.nodes[index].standard);
        element.classList.toggle("vx-call-bse", !!drawn.nodes[index].bse);
        element.setAttribute("role", "button");
        element.setAttribute("tabindex", "0");
        const jump = () => {
          const visits = drawn.nodes[index].visits;
          replay(visits.find(position => position > at) ?? visits[0]);
        };
        element.onclick = jump;
        element.onkeydown = event => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          jump();
        };
      });
      const inverse = root.getCTM?.()?.inverse();
      const boundsOf = (element, first) => {
        if (!element || !inverse) return null;
        const matrix = inverse.multiply(element.getCTM());
        const {x, y, width, height} = element.getBBox();
        const points = [[x,y], [x+width,y], [x,y+height], [x+width,y+height]]
          .map(([px,py]) => ({x:matrix.a*px+matrix.c*py+matrix.e, y:matrix.b*px+matrix.d*py+matrix.f}));
        return {first, points};
      };
      drawn.bounds = [
        ...drawn.nodeElements.map((element, index) => boundsOf(element, next.nodes[index].visits[0])),
        ...drawn.edgeElements.map((element, index) => boundsOf(element, next.edges[index].first))
      ].filter(Boolean);
      if (!autoFit) setZoom(zoom);
      highlight();
      controls.installLens?.(root);
    } catch (error) {
      if (next.text === diagram.text) onError(error);
    } finally {
      rendering = false;
      if (next.text !== diagram.text || renderingModel !== model || renderingDirection !== direction) void draw();
    }
  }
  viewport.addEventListener("wheel", event => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setAutoFit(false);
    setZoom(Math.max(.1, Math.min(3, zoom * Math.exp(-event.deltaY * .001))));
  }, {passive:false});
  viewport.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target.closest("g.node")) return;
    drag = {x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener("pointermove", event => {
    if (!drag) return;
    viewport.scrollLeft = drag.left + drag.x - event.clientX;
    viewport.scrollTop = drag.top + drag.y - event.clientY;
  });
  viewport.addEventListener("lostpointercapture", () => { drag = null; });
  function update(timeline, index, includeStandard = true, slicePoints = slice) {
    const recordingChanged = source !== timeline || model.paths.length !== timeline.length;
    if (recordingChanged) {
      const showAll = depthInput.value === depthInput.max;
      let deepest = 1;
      for (const step of timeline) {
        (step.stack || []).forEach((frame, i, stack) => {
          deepest = Math.max(deepest, stackLevel(frame, i, stack));
        });
      }
      depthInput.max = deepest;
      depthInput.disabled = deepest <= 1;
      if (showAll || Number(depthInput.value) > deepest) depthInput.value = depthInput.max;
    }
    const depth = Math.max(1, Math.floor(Number(depthInput.value)));
    const limit = !depthInput.value || depth >= Number(depthInput.max) ? Infinity : depth;
    depthOutput.value = Number.isFinite(limit) ? String(limit) : "all";
    const changed = recordingChanged || showStandard !== includeStandard || maxDepth !== limit || slice !== slicePoints;
    if (changed) {
      model = callSpace(timeline, poolName, isStandard, includeStandard, limit, slicePoints);
      slice = slicePoints;
      source = timeline;
      showStandard = includeStandard;
      maxDepth = limit;
    }
    const position = index ?? timeline.length - 1;
    if (!changed && position === at) return;
    at = position;
    const leaf = model.paths[at]?.path.at(-1);
    const stack = timeline[at]?.stack || [];
    const recordedDepth = stack.reduce((deepest, frame, index) =>
      Math.max(deepest, stackLevel(frame, index, stack)), 0);
    const analysis = timeline[at]?.staticCall;
    status.textContent = (analysis ? "Static · " : "") + (leaf ? leaf.owner + " · " + leaf.unit : analysis ? "No visible calls at this step" : "No recorded calls at this step")
      + (recordedDepth ? " · Stack depth " + recordedDepth : "");
    if (changed) {
      diagram = callDiagram(model, Infinity, direction);
      host.replaceChildren();
      drawn = null;
    }
    if (diagram.text === drawn?.text) highlight();
    else {
      void draw();
    }
  }
  depthInput.oninput = () => update(source, at, showStandard);
  depthInput.onchange = () => {
    depthInput.value = Number.isFinite(maxDepth) ? maxDepth : depthInput.max;
  };
  if (controls.zoom) controls.zoom.oninput = () => {
    const selectedZoom = Number(controls.zoom.value) / 100;
    setAutoFit(false);
    setZoom(selectedZoom);
  };
  function setDirection(value) {
    if (direction === value || !model) return;
    direction = value;
    diagram = callDiagram(model, Infinity, direction);
    void draw();
  }
  return {fit, update, setDirection};
}

function filterCalls(graph, isVisible) {
  const nodes = graph.nodes.filter(isVisible);
  if (nodes.length === graph.nodes.length) return graph;
  const visible = new Set(nodes.map(node => node.id));
  const root = graph.nodes.find(node => node.id === "bseroot");
  if (root && nodes.length && !visible.has(root.id)) {
    nodes.unshift({id:root.id, text:"Customer code", type:"program", stack:0, bse:true});
    visible.add(root.id);
  }
  function reconnect(edges) {
    const outgoing = new Map();
    for (const edge of edges) {
      if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
      outgoing.get(edge.from).push(edge);
    }
    const result = [];
    for (const {id} of nodes) {
      const seen = new Set([id]);
      const direct = outgoing.get(id) || [];
      const queue = direct.filter(edge => !visible.has(edge.to));
      for (const edge of direct) {
        if (!visible.has(edge.to)) continue;
        result.push(edge);
        seen.add(edge.to);
      }
      for (const edge of queue) {
        if (seen.has(edge.to)) continue;
        seen.add(edge.to);
        if (visible.has(edge.to)) result.push({...edge, from:id});
        else queue.push(...(outgoing.get(edge.to) || []));
      }
    }
    return result;
  }
  return {...graph, nodes, edges:reconnect(graph.edges),
    ...(graph.diagramEdges && {diagramEdges:reconnect(graph.diagramEdges)})};
}

var api={staticCalls:staticCalls,space:space,callSpace:callSpace,callDiagram:callDiagram,filterCalls:filterCalls,build:build,palette:palette,routineColor:routineColor};
if(typeof module!=="undefined"&&module.exports){module.exports=api;}else{root.vertexFlowGraph=api;}
})(typeof window!=="undefined"?window:this);
