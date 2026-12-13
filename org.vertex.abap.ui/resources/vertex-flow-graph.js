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
 if(row&&/^(PROG|FUGR)$/.test(row.type))return /^(GLOBAL|START-OF-SELECTION|END-OF-SELECTION|INITIALIZATION|AT |TOP-OF-PAGE|END-OF-PAGE|LOAD-OF-PROGRAM)/.test(method)?'event':row.type==='FUGR'?'func':'form';
 return 'method';
}
function build(sf,mode){
  var sequence=[],stopped=false,rows=sf.rows,b=sf.point,nodes=[],edges=[],scopes={},order=[],sites={},passing={},called={},seq=0;
  rows.forEach(function(w){if(!scopes[w.scope]){scopes[w.scope]=[];order.push(w.scope);}scopes[w.scope].push(w);});
  (sf.sites||[]).forEach(function(c){var k=c.name+":"+c.line;sites[k]=(sites[k]||[]).concat(c.callees);passing[k]=(passing[k]||[]).concat(c.parameters||[]);});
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
  var entries=order.filter(function(x){return !called[x]&&at(x).klass===sf.name;});
  if(!entries.length)entries=order.filter(function(x){return !called[x];}).slice(0,1);
  if(!entries.length)entries=order.slice(0,1);
  var seen={},unit={},firstOf={},klassNode={},pairs={},stubs=[],routineFlows=[];
  // Among classes the program under debug is its root node: its own events and routines are not drawn as a second box.
  if(mode==="classes")klassNode[sf.name]=nodes[0];
  // A path ends at a statement that stands on a checked breakpoint (sf.stopAt): that statement is the last one drawn, and what it calls is not.
  function atEnd(w){return !!(sf.stopAt&&String(w.name).toUpperCase()===sf.stopAt.name&&w.line===sf.stopAt.line);}
  // A class stands at the depth of the call that first reached it, as a routine and a statement do: the depth control counts calls.
  function classNode(klass,w,depth){
    if(!klassNode[klass]){klassNode[klass]={id:id(),key:"c|"+klass,text:klass,location:klass,owner:klass,source:src(w),line:head(w),aceLocation:w.location,stack:depth||1,type:"class",colorType:w.type==="CLAS"?"method":"event",bse:false};nodes.push(klassNode[klass]);}
    return klassNode[klass];
  }
  // A routine the flow lists no statement of is still entered: the transition is drawn, as a block with nothing under it, so a call
  // is never lost for want of statements to show under it.
  function callee(c,parent,label,depth){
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
          callees.forEach(function(c){callee(c,{klass:n.klass},String(w.line),depth+1);});});}
      return;
    }
    // A routine owns its statements at the same call depth; only entering a callee increases it.
    if(!unit[scope]){
      unit[scope]={id:id(),key:"m|"+scope,text:n.klass===sf.name?n.method:n.klass+"=>"+n.method,location:scope,group:scope,owner:n.klass,source:src(first),line:head(first),aceLocation:first.location,stack:depth,type:"method",colorType:routineColor(n.method,first),bse:false};
      nodes.push(unit[scope]);
    }
    edges.push({from:parent.id,to:unit[scope].id,label:label});
    if(seen[scope])return;seen[scope]=true;
    var container=unit[scope];
    if(mode==="methods"){
      scopes[scope].forEach(function(w){if(stopped)return;if(atEnd(w)){stopped=true;return;}(sites[w.name+":"+w.line]||[]).forEach(function(c){callee(c,unit[scope],String(w.line),depth+1);});});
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
      (sites[w.name+":"+w.line]||[]).forEach(function(c){callee(c,callParent,String(w.line),depth+1);});
    });
    var execution=control.executionEdges(diagramRows);routineFlows.push({header:container.id,entry:execution.entry,edges:execution.edges});
  }
  // Among classes the program's own routines are its root, so what they call stands one call below it.
  entries.forEach(function(x){emit(x,mode==="classes"?{}:{id:"bseroot"},"",mode==="classes"&&at(x).klass===sf.name?0:1);});
  var unreached=sf.stopAt?[]:order.filter(function(x){return !seen[x];}),said=[];
  var named=function(list){return list.slice(0,3).map(function(x){return x.replace("→","=>");}).join(", ")+(list.length>3?", …":"");};
  if(unreached.length)said.push("Not drawn: "+unreached.length+" routine"+(unreached.length===1?"":"s")+" of the flow that no call the analysis can follow reaches ("+named(unreached)+").");
  if(stubs.length)said.push("Called, with no statement of theirs in the flow: "+named(stubs)+".");
  var byId={};nodes.forEach(function(x){byId[x.id]=x;});
  rows.forEach(function(w){if(!w.included)return;var n=at(w.scope);
    if(klassNode[n.klass])klassNode[n.klass].bse=true;if(unit[w.scope])unit[w.scope].bse=true;});
  for(var again=true;again;){again=false;edges.forEach(function(e){var from=byId[e.from],to=byId[e.to];if(from&&to&&to.bse&&!from.bse){from.bse=true;again=true;}});}
  var idOf={},deepest=0;nodes.forEach(function(x){idOf[x.key]=x.id;if(x.stack>deepest)deepest=x.stack;});
  var diagramEdges=edges.filter(function(edge){var target=byId[edge.to];return target&&['method','class','program'].indexOf(target.type)>=0;});routineFlows.forEach(function(flow){if(flow.entry)diagramEdges.push({from:flow.header,to:flow.entry,label:''});diagramEdges=diagramEdges.concat(flow.edges);});
  // A WHEN is said on the line from its CASE, not drawn again as a box: the line takes the box's way on, the box is left out of the diagram (the tree keeps it).
  nodes.forEach(function(n){if(!n.branch||!/^WHEN[\s.]/i.test(n.text))return;var into=diagramEdges.filter(function(e){return e.to===n.id;});if(!into.length)return;n.diagramHidden=true;var out=diagramEdges.filter(function(e){return e.from===n.id;});diagramEdges=diagramEdges.filter(function(e){return e.to!==n.id&&e.from!==n.id;});into.forEach(function(e){out.forEach(function(o){diagramEdges.push({from:e.from,to:o.to,label:e.label||o.label});});});});
  return {nodes:[],edges:[],formula:{nodes:[],edges:[]},bseFlow:{nodes:nodes,edges:edges,palette:palette,diagramEdges:diagramEdges,grouped:mode==="steps"||mode==="logic"},originTitle:"",maxStack:deepest,maxLevel:0,bseFlowHtml:"",sequence:sequence,ids:idOf,said:said};
}
// A recorded stack is leaf-first. Reuse one block per routine across callers.
function stackLevel(frame, index, stack) {
  return frame.level > 0 ? Number(frame.level) : stack.length - index;
}

function callSpace(timeline, poolName, isStandard = () => false, showStandard = true, maxDepth = Infinity) {
  const byName = new Map(), links = new Map(), levels = [], paths = [];
  let previous = [];
  timeline.forEach((step, index) => {
    const path = [], edges = [];
    let same = true;
    const frames = (step.stack || []).filter((frame, index, stack) => stackLevel(frame, index, stack) <= maxDepth)
      .map(frame => ({ frame, standard: isStandard(frame) }))
      .filter(entry => showStandard || !entry.standard).reverse();
    frames.forEach(({frame, standard}, depth) => {
      const owner = poolName(frame.program) || frame.include || "?";
      const unit = String(frame.unit || owner).replace(/^(METHOD|FORM|FUNCTION|EVENT|MODULE)\s+/i, "");
      const key = JSON.stringify([owner, unit]);
      if (!byName.has(key)) {
        const row = levels[depth] || (levels[depth] = []);
        const node = {owner, unit, visits: [], depth, standard};
        row.push(node);
        byName.set(key, node);
      }
      const node = byName.get(key);
      same = same && node === previous[depth];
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
  let y = 0;
  for (const row of levels) {
    const cols = Math.min(4, row.length);
    row.forEach((node, i) => {
      const count = Math.min(cols, row.length - Math.floor(i / cols) * cols);
      node.x = (i % cols - (count - 1) / 2) * 190;
      node.y = y + Math.floor(i / cols) * 94;
      node.z = Math.abs(node.x) * .27;
    });
    y += 94 * Math.ceil(row.length / cols) + 52;
  }
  for (const node of byName.values()) node.y -= (y - 146) / 2;
  return {nodes:Array.from(byName.values()), edges:Array.from(links.values()).flatMap(m => Array.from(m.values())), paths};
}

function space(canvas, status, poolName, replay, isStandard, depthInput, depthOutput) {
  const ctx = canvas.getContext("2d");
  let model, source, showStandard, maxDepth, at, yaw, pitch, zoom, dx, dy, drag, hits = [];
  function fit() {
    yaw = -.13; pitch = .52; zoom = 1; dx = dy = 0;
    paint();
  }
  function paint() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!model || !w || !h) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = w * ratio; canvas.height = h * ratio;
    hits = [];
    const current = model.paths[at] || {path:[], edges:[]};
    const leaf = current.path[current.path.length - 1];
    status.textContent = leaf ? leaf.owner + " · " + leaf.unit : "No recorded stack at this step";
    if (!model.nodes.length) return;
    const css = getComputedStyle(canvas);
    const accent = css.getPropertyValue("--vscode-focusBorder").trim() || "Highlight";
    const standardInk = css.getPropertyValue("--vscode-charts-orange").trim()
      || css.getPropertyValue("--vscode-descriptionForeground").trim() || "GrayText";
    const fg = css.color, bg = css.getPropertyValue("--vscode-editor-background").trim() || "Canvas";
    function project(x,y,z) {
      const u = x*Math.cos(yaw)-y*Math.sin(yaw), v = y*Math.cos(yaw)+x*Math.sin(yaw);
      return [u,v*Math.cos(pitch)+z*Math.sin(pitch),v*Math.sin(pitch)-z*Math.cos(pitch)];
    }
    let width = 0, height = 0;
    for (const n of model.nodes) {
      n.p = project(n.x,n.y,n.z);
      width = Math.max(width, Math.abs(n.p[0])+100);
      height = Math.max(height, Math.abs(n.p[1])+65);
    }
    const scale = zoom*Math.min(1.6,w/(2*width),h/(2*height));
    ctx.scale(ratio,ratio); ctx.translate(w/2+dx,h/2+dy); ctx.scale(scale,scale);
    function line(points,color,size,fill) {
      ctx.beginPath();
      for (const p of points) ctx.lineTo(p[0],p[1]);
      if (fill) {ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
      ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke();
    }
    for (const edge of model.edges) {
      const a=edge.from.p,b=edge.to.p, live=current.edges.includes(edge);
      ctx.globalAlpha=live?1:edge.first<=at?.5:.15;
      const ink=edge.to.standard?standardInk:live?accent:fg;
      line([a,b],ink,live?4:1.5);
      ctx.save();ctx.translate((a[0]+b[0])/2,(a[1]+b[1])/2);
      ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
      line([[7,0],[-6,-5],[-6,5]],ink,1,ink);ctx.restore();
    }
    for (const n of model.nodes.slice().sort((a,b)=>a.p[2]-b.p[2])) {
      const active=current.path.includes(n), ink=n.standard?standardInk:active?accent:fg;
      const visits=n.visits.filter(i=>i<=at).length;
      const top=-Math.min(36,8+visits*5);
      const face=z=>[[-81,-26],[81,-26],[81,26],[-81,26]].map(([x,y])=>project(n.x+x,n.y+y,n.z+z));
      const base=face(13), lid=face(top);
      ctx.globalAlpha=visits?1:.4;
      for (const j of [0,1,3,2]) {
        const k=(j+1)%4;
        line([base[j],base[k],lid[k],lid[j]],ink,1,bg);
        ctx.save();ctx.globalAlpha*=j===2?.28:.13;
        line([base[j],base[k],lid[k],lid[j]],ink,1,ink);ctx.restore();
      }
      line(lid,ink,n===leaf?4:1.5,bg);
      if(active){ctx.globalAlpha=n===leaf?.34:.12;line(lid,ink,1,ink);ctx.globalAlpha=1;}
      const [x,y]=project(n.x,n.y,n.z+top);
      ctx.fillStyle=n.standard?standardInk:fg;ctx.textAlign="center";ctx.font="bold 13px monospace";
      ctx.fillText(n.owner,x,y-3,150);ctx.font="12px monospace";
      ctx.fillText(n.unit+" ×"+visits,x,y+13,150);
      hits.push({n,x:w/2+dx+x*scale,y:h/2+dy+y*scale,scale});
    }
  }
  function hit(e) {
    return hits.slice().reverse().find(t=>Math.abs(e.offsetX-t.x)<82*t.scale&&Math.abs(e.offsetY-t.y)<26*t.scale);
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,yaw,pitch,dx,dy,pan:e.shiftKey};
  };
  canvas.onpointermove=e=>{
    if(!drag){
      const t=hit(e);
      canvas.title=t?t.n.owner+" · "+t.n.unit:"Drag to rotate · Shift + drag to pan";
      canvas.style.cursor=t?"pointer":"grab";return;
    }
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(drag.pan){dx=drag.dx+x;dy=drag.dy+y;}
    else{yaw=drag.yaw+x*.005;pitch=Math.min(1,Math.max(.15,drag.pitch+y*.005));}
    paint();
  };
  canvas.onpointercancel=()=>{drag=null;};
  canvas.onpointerup=e=>{
    const click=drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4;
    drag=null;
    const t=click&&hit(e);
    if(t){const v=t.n.visits;replay(v.find(i=>i>at)??v[0]);}
  };
  canvas.onwheel=e=>{e.preventDefault();zoom=Math.min(20,Math.max(.4,zoom*Math.exp(-e.deltaY*.001)));paint();};
  new ResizeObserver(paint).observe(canvas);
  fit();
  function update(timeline, index, includeStandard = true) {
    const recordingChanged = source !== timeline || model.paths.length !== timeline.length;
    if (recordingChanged && depthInput) {
      const showAll = depthInput.value === depthInput.max;
      let deepest = 0;
      for (const step of timeline) {
        (step.stack || []).forEach((frame, i, stack) => {
          deepest = Math.max(deepest, stackLevel(frame, i, stack));
        });
      }
      depthInput.max = Math.max(1, deepest);
      depthInput.disabled = deepest <= 1;
      if (showAll) depthInput.value = depthInput.max;
    }
    const limit = depthInput && depthInput.value !== depthInput.max ? Number(depthInput.value) : Infinity;
    if (depthOutput) depthOutput.value = Number.isFinite(limit) ? String(limit) : "all";
    if (recordingChanged || showStandard !== includeStandard || maxDepth !== limit) {
      model = callSpace(timeline, poolName, isStandard, includeStandard, limit);
      source = timeline;
      showStandard = includeStandard;
      maxDepth = limit;
    }
    at = index == null ? timeline.length - 1 : index;
    paint();
  }
  if (depthInput) {
    let pending;
    depthInput.oninput = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => update(source, at, showStandard));
    };
  }
  return {fit, update};
}

var api={space:space,callSpace:callSpace,build:build,palette:palette,routineColor:routineColor};
if(typeof module!=="undefined"&&module.exports){module.exports=api;}else{root.vertexFlowGraph=api;}
})(typeof window!=="undefined"?window:this);
