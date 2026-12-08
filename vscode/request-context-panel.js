"use strict";

const BLOCKS = {
  host: "Environment and host rules", code: "Code Agent", build: "Build rules",
  agent: "VERTEX agent", history: "Previous conversation", workspace: "Current workspace",
  rules: "Project rules", logs: "Current VERTEX log context", tabs: "Open editor tabs"
};

function historyExcludedSize(text, excludedHistory) {
  let messages;
  try { messages = JSON.parse(text); } catch (_) { return 0; }
  if (!Array.isArray(messages)) return 0;
  const excluded = new Set(Array.isArray(excludedHistory) ? excludedHistory : []);
  const length = value => (typeof value === "string" ? value : JSON.stringify(value, null, 2) || "").length;
  return messages.reduce((total, item) => {
    if (!item || typeof item !== "object") return total;
    const { tool_history, ...message } = item;
    if (excluded.has("m:" + JSON.stringify(message))) total += length(message);
    for (const call of Array.isArray(tool_history) ? tool_history : []) {
      if (excluded.has("t:" + JSON.stringify(call))) total += length(call?.result ?? "");
    }
    return total;
  }, 0);
}

// A measurement taken while a turn runs. Only the history block can still change, and the
// other blocks read project rules, open tabs and logs from disk, so they are kept as measured.
function liveSnapshot(ask, previous, {edits, topicView, checks}) {
  if (!Array.isArray(previous) || !previous.length) return null;
  return previous.map(row => {
    if (row.key !== "history" || typeof edits?.history === "string") return row;
    let text;
    try { text = ask.previewRequestContext("history", {}, topicView); }
    catch (error) { return {...row, size:0, text:"", error:error.message}; }
    return { ...row, size: text.length, text, edited:false,
      excludedSize: historyExcludedSize(text, checks?.__excludedHistory) };
  });
}

async function snapshot(ask, toolContext, {edits, topicView, checks}) {
  const state = await Promise.resolve().then(() => toolContext()).catch(() => ({}));
  return Object.entries(BLOCKS).map(([key, label]) => {
    let text;
    try {
      text = typeof edits?.[key] === "string" ? edits[key] : ask.previewRequestContext(key, state, topicView);
    } catch (error) {
      return {key, label, size:0, text:"", error:error.message};
    }
    return { key, label, size: text.length, text, edited:typeof edits?.[key] === "string",
      ...(key === "history" ? { excludedSize: historyExcludedSize(text, checks?.__excludedHistory) } : {}) };
  });
}

const panelRows = new WeakMap();

function open(vscode, panel, rows, checks, settings, changed, disposed) {
  if (!panel) {
    panel = vscode.window.createWebviewPanel("vertex.requestContext", "VERTEX Request context",
      vscode.ViewColumn.Active, {enableScripts:true, retainContextWhenHidden:true});
    panel.onDidDispose(disposed);
    panel.webview.onDidReceiveMessage(async message => {
      if (Number.isInteger(message.openSource?.message) && Number.isInteger(message.openSource?.call)) {
        try {
          const history = panelRows.get(panel)?.find(row => row.key === "history");
          const call = JSON.parse(history?.text || "[]")[message.openSource.message]?.tool_history?.[message.openSource.call];
          if (!call || !["read_sap_object", "read_sap_method"].includes(call.tool)) return;
          const result = call.result;
          const source = typeof result === "string" ? result : result?.source ?? result?.code ?? result?.content;
          const content = typeof source === "string" ? source : JSON.stringify(result, null, 2);
          if (typeof content !== "string") return;
          await vscode.commands.executeCommand("vertex.openContextSnapshot", content,
            call.arguments?.object_name || "SAP source", typeof source === "string" ? "abap" : "json");
        } catch (error) {
          vscode.window.showErrorMessage("VERTEX: " + error.message);
        }
        return;
      }
      if (typeof message.openRule === "string") {
        const rules = panelRows.get(panel)?.find(row => row.key === "rules");
        try {
          const known = !rules?.edited ? JSON.parse(rules?.text || "[]") : [];
          if (!Array.isArray(known) || !known.some(rule => rule.path === message.openRule)) return;
          const document = await vscode.workspace.openTextDocument(vscode.Uri.file(message.openRule));
          await vscode.window.showTextDocument(document, {viewColumn:vscode.ViewColumn.Beside, preserveFocus:true, preview:true});
        } catch (error) {
          vscode.window.showErrorMessage("VERTEX: " + error.message);
        }
        return;
      }
      if (message.ready) panel.webview.postMessage({rows, checks, settings});
      if (Object.hasOwn(BLOCKS, message.key) && typeof message.included === "boolean") {
        changed({key:message.key,included:message.included});
      }
      if (Object.hasOwn(BLOCKS, message.key) && (typeof message.text === "string" || message.reset === true)) changed(message);
      if (Array.isArray(message.excludedHistory)) changed({excludedHistory:message.excludedHistory});
      if (message.toggleMode === true || ["add","primary","toggle","remove"].includes(message.operation)) changed(message);
    });
    panel.webview.html = html();
  } else {
    panel.reveal();
    panel.webview.postMessage({rows, checks, settings});
  }
  panelRows.set(panel, rows);
  return panel;
}

// Same area layout as the Metrics Visual view.
 function metricTreemap(rows,key,width,height){
 var positive=rows.map(function(row){return Number(row[key]);}).filter(function(value){return value>0;});
 var floor=positive.length?Math.min.apply(null,positive)*.03:1;
 var items=rows.map(function(row){return {row:row,weight:Math.max(Number(row[key]),floor)};}).sort(function(a,b){return b.weight-a.weight;});
 var total=items.reduce(function(sum,item){return sum+item.weight;},0),unit=width*height/total;
 items.forEach(function(item){item.area=item.weight*unit;});
 var box={x:0,y:0,w:width,h:height},rectangles=new Map();
 function worst(row,side){var sum=row.reduce(function(n,item){return n+item.area;},0),largest=Math.max.apply(null,row.map(function(item){return item.area;})),smallest=Math.min.apply(null,row.map(function(item){return item.area;}));return Math.max(side*side*largest/(sum*sum),sum*sum/(side*side*smallest));}
 function place(row){var sum=row.reduce(function(n,item){return n+item.area;},0);if(box.w>=box.h){var rw=sum/box.h,y=box.y;row.forEach(function(item){var rh=item.area/rw;rectangles.set(item.row,{x:box.x,y:y,w:rw,h:rh});y+=rh;});box.x+=rw;box.w-=rw;}else{var rh=sum/box.w,x=box.x;row.forEach(function(item){var rw=item.area/rh;rectangles.set(item.row,{x:x,y:box.y,w:rw,h:rh});x+=rw;});box.y+=rh;box.h-=rh;}}
 var row=[];while(items.length){var next=items[0],side=Math.min(box.w,box.h);if(!row.length||worst(row.concat(next),side)<=worst(row,side)){row.push(items.shift());}else{place(row);row=[];}}if(row.length)place(row);
 return rectangles;
}

function formatContextSize(value) {
  const kb = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  return (value > 0 && value < 102.4 ? "<" + kb.format(0.1) : kb.format(value / 1024)) + " KB";
}

function browser(layout, number, excludedSizeOfHistory) {
  const api = acquireVsCodeApi();
  const map = document.getElementById("map");
  const toggles = document.getElementById("toggles");
  const inspector = document.getElementById("inspector");
  const caption = document.getElementById("caption");
  const total = document.getElementById("total");
  const editor = document.getElementById("editor");
  const edit = document.getElementById("edit");
  const reset = document.getElementById("reset");
  const editError = document.getElementById("edit-error");
  edit.onclick = () => {
    const row = trail.at(-1);
    if(editor.hidden){
      editor.value=row.text;editor.hidden=false;editor.focus();edit.textContent="Save";
      return;
    }
    if(row.key==="rules"){
      try {
        const rules=JSON.parse(editor.value);
        if(!Array.isArray(rules)||rules.some(rule=>typeof rule?.path!=="string"||typeof rule?.text!=="string")) throw new Error();
      } catch {
        editError.textContent="Enter a JSON array of project rules with path and text fields.";
        return;
      }
    }
    row.text=editor.value;row.size=row.text.length;row.edited=true;
    api.postMessage({key:row.key,text:row.text});
    renderToggles();render();
  };
  reset.onclick = () => api.postMessage({key:trail.at(-1).key,reset:true});
  const folders = document.getElementById("folders");
  let settings = {};
  function renderFolders() {
    folders.replaceChildren();
    const select = document.createElement("select");
    select.setAttribute("aria-label","Primary folder");
    select.append(new Option(settings.contextFolder || "Select a folder", settings.contextFolder || ""));
    const references = (settings.referenceFolders || []).filter(entry=>entry.path!==settings.contextFolder);
    for (const entry of references) select.append(new Option(entry.path,entry.path));
    select.onchange=()=>api.postMessage({operation:"primary",folder:select.value});
    folders.append("Primary folder ",select);
    const button = (label, action) => {
      const control = document.createElement("button");
      control.textContent = label;
      control.onclick = action;
      return control;
    };
    folders.append(button("Add reference folder",()=>api.postMessage({operation:"add"})),
      button(settings.contextMode==="zero"?"Restore selection":"Disable all",()=>api.postMessage({toggleMode:true})));
    for (const entry of references) {
      const row=document.createElement("label"), input=document.createElement("input");
      input.type="checkbox";input.checked=entry.enabled;
      input.onchange=()=>api.postMessage({operation:"toggle",folder:entry.path});
      row.append(input,entry.path+" · Read only",button("Remove",()=>api.postMessage({operation:"remove",folder:entry.path})));
      folders.append(row);
    }
  }
  const back = document.getElementById("back");
  let rows = [], checks = {}, trail = [], selectedGroup = null, viewMode = "graphic", excludedHistory = new Set();
  const serialize = value => typeof value === "string" ? value : JSON.stringify(value, null, 2);
  function node(label, value, children = []) {
    const text = serialize(value);
    return {label, text, size:text.length, children};
  }
  const childCache = new WeakMap();
  function children(row) {
    const cached = childCache.get(row);
    if (cached && cached.text === row.text) return cached.items;
    const items = parseChildren(row);
    childCache.set(row, {text: row.text, items});
    return items;
  }
  function parseChildren(row) {
    if (row.children) return row.children;
    let value;
    try { value = JSON.parse(row.text); } catch { return []; }
    if (!value || typeof value !== "object") return [];
    return Object.entries(value).flatMap(([key, item], index) => {
      if (row.key === "history" && item && typeof item === "object") {
        const {tool_history, ...message} = item;
        const tools = (Array.isArray(tool_history) ? tool_history : []).map((call, callIndex) => {
          const child = node(call?.arguments?.object_name || call?.arguments?.file_path || call?.tool || "Tool call", call?.result ?? "");
          child.isToolResult = true;
          child.exclusionId = "t:"+JSON.stringify(call);
          if (["read_sap_object", "read_sap_method"].includes(call?.tool) && call.result != null) {
            child.sourceRef = {message:index, call:callIndex};
          }
          return child;
        });
        const messageNode=node("Message " + (index + 1) + " · " + (item.role || ""), message);
        messageNode.exclusionId="m:"+JSON.stringify(message);
        return [messageNode, ...tools];
      }
      const child = node(item?.path || item?.name || item?.title || key, row.key === "rules" ? item?.text ?? item : item);
      if (row.key === "rules" && !row.edited && typeof item?.path === "string") child.rulePath = item.path;
      return child;
    });
  }
  function openNode(item) {
    if (item.sourceRef) {
      api.postMessage({openSource:item.sourceRef});
      return;
    }
    const entries = item.key === "rules" ? children(item) : [];
    const file = item.rulePath || (entries.length === 1 ? entries[0].rulePath : null);
    if (file) {
      api.postMessage({openRule:file});
      return;
    }
    trail.push(item);
    render();
    (map.hidden && !inspector.hidden ? inspector : back).focus();
  }
  function fitTileText(tile, item) {
    const label = item.label + " · " + number(item.size);
    tile.textContent = label;
    tile.title = item.sectionLabel ? item.sectionLabel + " / " + label : label;
    const baseSize = parseFloat(getComputedStyle(tile).fontSize) || 13;
    const minimumSize = Math.min(baseSize, 10);
    for (let size = baseSize - 1; size >= minimumSize && (tile.scrollHeight > tile.clientHeight || tile.scrollWidth > tile.clientWidth); size--) {
      tile.style.fontSize = Math.max(minimumSize, size) + "px";
    }
    if (tile.scrollHeight > tile.clientHeight || tile.scrollWidth > tile.clientWidth) {
      tile.textContent = number(item.size);
      if (tile.scrollHeight > tile.clientHeight || tile.scrollWidth > tile.clientWidth) tile.textContent = "";
    }
  }
  function render() {
    const current = trail.at(-1);
    renderToggles();
    editor.hidden=true;edit.hidden=!current?.key;reset.hidden=!current?.edited;edit.textContent="Edit block";editError.textContent="";
    const enabled = rows.filter(row => checks[row.key] !== false);
    const sectionColors = ["blue", "purple", "orange", "yellow", "green", "blue", "purple", "orange", "yellow"];
    const sectionTiles = row => {
      const entries = children(row);
      const color = sectionColors[rows.findIndex(section => section.key === row.key)];
      return (entries.length ? entries : [row]).map(item => ({...item, sectionColor:color, sectionLabel:row.label}));
    };
    const contextRows = rows.filter(row => row.key !== "history").map(row => ({...row, sectionColor:sectionColors[rows.findIndex(section => section.key === row.key)]}));
    const history = rows.find(row => row.key === "history");
    const historyItems = history ? children(history) : [];
    const messages = historyItems.filter(item=>!item.isToolResult);
    const toolResults = historyItems.filter(item=>item.isToolResult);
    function setItem(item, included) {
      if (item.exclusionId) {
        if (included && checks.history===false) {checks.history=true;api.postMessage({key:"history",included:true});}
        if (included) excludedHistory.delete(item.exclusionId); else excludedHistory.add(item.exclusionId);
        api.postMessage({excludedHistory:[...excludedHistory]});
      } else if (item.key) {
        checks[item.key]=included;api.postMessage({key:item.key,included});
      }
      renderToggles();render();
    }
    function itemEnabled(item) { return item.exclusionId ? checks.history!==false && !excludedHistory.has(item.exclusionId) : !item.key || checks[item.key]!==false; }
    const group = (label, entries) => ({label, size:entries.reduce((sum,item)=>sum+item.size,0), children:entries, isSystemContext:true});
    const groups = [group("System Context", contextRows), group("Questions and answers", messages),
      group("Tool results", toolResults)].sort((a,b)=>b.size-a.size);
    if (!groups.some(item=>item.label===selectedGroup)) selectedGroup=groups[0]?.label;
    for (const button of toggles.querySelectorAll("[data-group]")) button.setAttribute("aria-pressed",String(button.dataset.group===selectedGroup));
    const items = current ? (current.key ? sectionTiles(current).filter(item => item.key !== current.key) : children(current)) : (groups.find(item=>item.label===selectedGroup)?.children || []);
    const excludedSize = checks.history!==false && history ? excludedSizeOfHistory(history.text, [...excludedHistory]) : 0;
    const selected = Math.max(0,enabled.reduce((sum,row)=>sum+row.size,0)-excludedSize);
    const percent = (selected * 100 / 1048576).toFixed(1);
    const all = rows.reduce((sum,row)=>sum+row.size,0);
    total.textContent = "Enabled " + number(selected) + " / " + number(1048576) + " · " + percent + "% · All blocks " + number(all);
    total.dataset.overflow = String(selected > 1048576);
    caption.textContent = current ? trail.map(row=>row.label).join(" / ") + " · " + number(current.size)
      : number(selected) + " / " + number(1048576) + " · enabled block estimate";
    back.disabled = !current;
    inspector.hidden = !current || current.isOthers || current.isSystemContext || (items.length > 0 && ["history","rules"].includes(current.key));
    const inspectedText = inspector.hidden ? "" : current?.error || current?.text || "";
    if (inspector.textContent !== inspectedText) inspector.textContent = inspectedText;
    map.replaceChildren();
    const list = document.getElementById("context-list");
    list.replaceChildren();
    document.getElementById("view-graphic").setAttribute("aria-pressed",String(viewMode === "graphic"));
    document.getElementById("view-list").setAttribute("aria-pressed",String(viewMode === "list"));
    document.getElementById("view-graphic").classList.toggle("active",viewMode === "graphic");
    document.getElementById("view-list").classList.toggle("active",viewMode === "list");
    const overview = viewMode === "graphic" && !current;
    toggles.hidden = false;
    map.hidden = (overview ? !groups.some(group=>group.children.length) : !items.length) || viewMode !== "graphic";
    list.hidden = !items.length || viewMode !== "list";
    if (!items.length && !overview) return;
    if (viewMode === "list") {
      const listItems = [...items];
      if (selectedGroup !== "Questions and answers") listItems.sort((a,b)=>b.size-a.size || a.label.localeCompare(b.label));
      for (const item of listItems) {
        const button=document.createElement("button");
        button.type="button";
        const itemName=document.createElement("span"), itemSize=document.createElement("span");
        itemName.textContent=item.label;itemSize.className="item-size";itemSize.textContent=number(item.size);
        button.append(itemName,itemSize);
        button.title=(item.sectionLabel ? item.sectionLabel+" / " : "")+item.label+" · "+number(item.size);
        button.onclick=()=>openNode(item);
        button.classList.toggle("arrived",justArrived(item));
        if (item.exclusionId || item.key) {
          button.setAttribute("aria-pressed",String(itemEnabled(item)));
          button.oncontextmenu=event=>{event.preventDefault();setItem(item,!itemEnabled(item));};
          const check=document.createElement("input");check.type="checkbox";check.checked=itemEnabled(item);
          check.setAttribute("aria-label","Include "+item.label);check.onclick=event=>event.stopPropagation();
          check.onchange=()=>setItem(item,check.checked);button.prepend(check);
        }
        list.appendChild(button);
      }
      return;
    }
    const width = Math.max(1,map.clientWidth), height = map.clientHeight;
    if (overview) {
      const nonempty=groups.filter(group=>group.children.length);
      const framed=nonempty;
      const groupBounds=layout(framed,"size",width,height);
      for(const group of framed){
        const box=groupBounds.get(group), frame=document.createElement("div");
        frame.className="group";Object.assign(frame.style,{left:box.x+"px",top:box.y+"px",width:box.w+"px",height:box.h+"px"});
        const inner=document.createElement("div");inner.className="group-inner";frame.appendChild(inner);map.appendChild(frame);
        const rects=layout(group.children,"size",Math.max(1,inner.clientWidth),Math.max(1,inner.clientHeight));
        for(const item of group.children){
          const rect=rects.get(item), tile=document.createElement("button");tile.type="button";
          Object.assign(tile.style,{left:rect.x+"px",top:rect.y+"px",width:rect.w+"px",height:rect.h+"px"});
          if(item.sectionColor)tile.style.setProperty("--section-border","var(--vscode-charts-"+item.sectionColor+", var(--vscode-panel-border))");
          tile.onclick=()=>openNode(item);tile.classList.toggle("excluded",!itemEnabled(item));
          tile.classList.toggle("arrived",justArrived(item));
          if(item.exclusionId || item.key)tile.oncontextmenu=event=>{event.preventDefault();setItem(item,!itemEnabled(item));};
          inner.appendChild(tile);fitTileText(tile,item);
        }
      }
      return;
    }
    let displayed = items, bounds;
    if (!current || current?.isOthers) {
      bounds = layout(displayed,"size",width,height);
    } else {
      let visible = items.slice(), hidden = [];
      while (visible.length) {
        bounds = layout(visible,"size",width,height);
        const small = visible.filter(item => { const box = bounds.get(item); return box.w < 96 || box.h < 24; });
        if (!small.length) break;
        hidden.push(...small);
        visible = visible.filter(item => !small.includes(item));
      }
      if (hidden.length) {
        const group = {label:"Others", size:hidden.reduce((sum,item)=>sum+item.size,0), children:hidden, isOthers:true};
        // Reserve enough space to keep the group accessible even when its true area is tiny.
        let weight = Math.max(group.size, items.reduce((sum,item)=>sum+item.size,0) * .02, 1);
        for (let attempt=0; attempt<20; attempt++) {
          group.layoutWeight = weight;
          displayed = [...visible.map(item=>({...item, layoutWeight:item.size, original:item})), group];
          bounds = layout(displayed,"layoutWeight",width,height);
          const small = displayed.filter(item => item !== group && (bounds.get(item).w < 96 || bounds.get(item).h < 24));
          if (small.length) {
            hidden.push(...small.map(item=>item.original)); visible = visible.filter(item=>!small.some(entry=>entry.original===item));
            group.size = hidden.reduce((sum,item)=>sum+item.size,0);
            weight = Math.max(weight, group.size);
          }
          const box = bounds.get(group);
          if (!small.length && box.w >= Math.min(96,width) && box.h >= Math.min(24,height)) break;
          weight *= 2;
        }
      } else displayed = visible;
    }
    for (const item of displayed) {
      const box = bounds?.get(item);
      const tile = document.createElement("button");
      tile.type = "button";
      if (item.sectionColor) tile.style.setProperty("--section-border", "var(--vscode-charts-" + item.sectionColor + ", var(--vscode-panel-border))");
      if (box) Object.assign(tile.style,{left:box.x+"px",top:box.y+"px",width:box.w+"px",height:box.h+"px"});
      tile.onclick = () => openNode(item);
      tile.classList.toggle("arrived",justArrived(item));
      if (item.exclusionId || item.key) {
        tile.classList.toggle("excluded",!itemEnabled(item));
        tile.oncontextmenu=event=>{event.preventDefault();setItem(item,!itemEnabled(item));};
      }
      map.appendChild(tile);
      fitTileText(tile, item);
    }
  }
  back.onclick = () => {trail.pop();render();};
  document.getElementById("view-graphic").onclick = () => {viewMode="graphic";render();};
  document.getElementById("view-list").onclick = () => {viewMode="list";render();};
  let resizeFrame;
  window.addEventListener("resize", () => {
    if (resizeFrame !== undefined) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = undefined;
      if (!document.hidden && map.clientWidth > 1) render();
    });
  });
  window.addEventListener("message", event => {
    if(event.data.settings){settings=event.data.settings;renderFolders();}
    if(event.data.checks&&!event.data.rows){checks=event.data.checks;renderToggles();render();return;}
    if(!event.data.rows)return;
    ({rows, checks = {}} = event.data);
    excludedHistory = new Set(Array.isArray(checks.__excludedHistory) ? checks.__excludedHistory : []);
    markArrivals();
    trail = restoreTrail(trail.map(item=>item.label));renderToggles();render();
  });
  // With a live reading arriving every second and a half, what the turn has just added is
  // worth seeing: the items whose identity was not in the measurement before this one.
  let seenItems = null, arrived = new Set();
  function markArrivals(){
    const history = rows.find(row => row.key === "history");
    const current = new Set(children(history || {}).map(item => item.exclusionId).filter(Boolean));
    arrived = seenItems ? new Set([...current].filter(id => !seenItems.has(id))) : new Set();
    seenItems = current;
  }
  const justArrived = item => !!item.exclusionId && arrived.has(item.exclusionId);
  function contextGroups(){
    const systemRows=rows.filter(row=>row.key!=="history");
    const history=rows.find(row=>row.key==="history");
    const entries=history ? children(history) : [];
    const groups=[
      {name:"System Context",items:systemRows,size:systemRows.reduce((sum,row)=>sum+row.size,0)},
      {name:"Questions and answers",items:entries.filter(item=>!item.isToolResult)},
      {name:"Tool results",items:entries.filter(item=>item.isToolResult)}
    ];
    for(const group of groups) if(group.size===undefined) group.size=group.items.reduce((sum,item)=>sum+item.size,0);
    groups.sort((a,b)=>b.size-a.size);
    return groups;
  }
  // A measurement arrives whenever this window is open, so the open tile is kept:
  // the trail is resolved again by label against the new rows and cut where a label is gone.
  function restoreTrail(labels){
    if(!labels.length) return [];
    const groups=contextGroups().map(group=>
      ({label:group.name,size:group.size,children:group.items,isSystemContext:true,isOthers:true}));
    let available=[...groups,...(groups.find(group=>group.label===selectedGroup)?.children||[])];
    const restored=[];
    for(const label of labels){
      const found=available.find(item=>item.label===label);
      if(!found) break;
      restored.push(found);
      available=found.key ? sectionTiles(found).filter(item=>item.key!==found.key) : children(found);
    }
    return restored;
  }
  function renderToggles(){
    toggles.replaceChildren();
    const groups=contextGroups();
    for(const group of groups){
      const label=document.createElement("label"), input=document.createElement("input"), button=document.createElement("button"), size=document.createElement("span");
      input.type="checkbox";input.disabled=settings.contextMode==="zero" || !group.items.length;
      const enabled=item=>group.name==="System Context" ? checks[item.key]!==false : checks.history!==false && !excludedHistory.has(item.exclusionId);
      input.checked=group.items.length>0 && group.items.every(enabled);
      input.indeterminate=group.items.some(enabled) && !input.checked;
      input.onchange=()=>{
        if(group.name==="System Context") for(const item of group.items){checks[item.key]=input.checked;api.postMessage({key:item.key,included:input.checked});}
        else {
          if(input.checked && checks.history===false){checks.history=true;api.postMessage({key:"history",included:true});}
          for(const item of group.items){if(input.checked)excludedHistory.delete(item.exclusionId);else excludedHistory.add(item.exclusionId);}
          api.postMessage({excludedHistory:[...excludedHistory]});
        }
        trail=[];renderToggles();render();
      };
      button.type="button";button.textContent=group.name;button.dataset.group=group.name;
      button.onclick=()=>{selectedGroup=group.name;trail=viewMode==="graphic" ? [{label:group.name,size:group.size,children:group.items,isSystemContext:true,isOthers:true}] : [];render();};
      size.textContent=number(group.size);
      label.append(input,button,size);toggles.appendChild(label);
    }
  }
  api.postMessage({ready:true});
}

function html() {
  const nonce = require("node:crypto").randomBytes(16).toString("hex");
  const path = require("node:path"), fs = require("node:fs");
  const controlsPath = path.join(__dirname,"resources","vertex-controls.css");
  const controls = require("./vertex-logo").fill(fs.readFileSync(fs.existsSync(controlsPath) ? controlsPath : path.join(__dirname,"..","org.vertex.abap.ui","resources","vertex-controls.css"),"utf8"));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>
body{color:var(--vscode-foreground);background:var(--vscode-editor-background);padding:16px}
fieldset{display:flex;flex-wrap:wrap;gap:8px 16px;border:1px solid var(--vscode-panel-border)}
label{display:flex;align-items:center;gap:8px}
#toggles{display:flex;flex-wrap:wrap;gap:4px 6px;width:100%}
#toggles label{gap:5px;max-width:100%;padding:2px 6px;border:1px solid var(--vscode-panel-border);border-radius:4px;background:var(--vscode-editorWidget-background,var(--vscode-editor-background))}
#toggles input{margin:0;flex:none}
#toggles button{padding:0;border:0;background:transparent;color:var(--vscode-textLink-foreground);text-align:start;overflow-wrap:anywhere}
#toggles button:hover{text-decoration:underline}
#toggles span{color:var(--vscode-descriptionForeground);font-size:.9em;font-variant-numeric:tabular-nums;white-space:nowrap}  #total[data-overflow="true"]{color:var(--vscode-errorForeground)} #folders{margin:12px 0} select{color:var(--vscode-dropdown-foreground);background:var(--vscode-dropdown-background);border:1px solid var(--vscode-dropdown-border)}
nav{display:flex;gap:10px;align-items:center;margin:12px 0}
button{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-panel-border);cursor:pointer}
button:hover{background:var(--vscode-button-secondaryHoverBackground)}
button:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:-2px}
#view-selector{margin:0 0 6px}
#toggles button[aria-pressed="true"]{text-decoration:underline;font-weight:bold}
#context-list:not([hidden]){display:flex;flex-wrap:wrap;align-content:flex-start;gap:4px} #context-list button{text-align:left;padding:3px 6px}
#context-list .item-size{margin-left:6px;color:var(--vscode-descriptionForeground);font-size:.85em;font-variant-numeric:tabular-nums}
#map{position:relative;height:clamp(250px,48vh,600px)}
#map button{position:absolute;box-sizing:border-box;border-color:var(--section-border,var(--vscode-panel-border));overflow:hidden;white-space:normal;overflow-wrap:anywhere;text-align:left}
#map button.excluded,#context-list button[aria-pressed="false"]{opacity:.4;text-decoration:line-through}
#map button.arrived,#context-list button.arrived{background:var(--vscode-diffEditor-insertedTextBackground,var(--vscode-diffEditor-insertedLineBackground,var(--vscode-editor-background)))}
#map .group{position:absolute;box-sizing:border-box;border:1px solid var(--vscode-panel-border);display:flex;flex-direction:column;overflow:hidden}
#map .group-header{flex:none;width:100%;height:26px;overflow:hidden;white-space:nowrap} #map .group-header label{display:flex;height:100%;gap:4px;overflow:hidden} #map .group-header button{position:static;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border:0;background:transparent;padding:0} #map .group-header span{white-space:nowrap}
#map .group-inner{position:relative;flex:1;min-height:0;overflow:hidden}
#map[hidden]{display:none}
#editor{width:100%;color:var(--vscode-input-foreground);background:var(--vscode-input-background)} #inspector{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;background:var(--vscode-textCodeBlock-background)}
</style><style>${controls}</style></head><body>
<div id="view-selector" class="vertex-segment-toggle" role="group" aria-label="Context display"><button id="view-graphic" class="active" type="button">Graphic</button><button id="view-list" type="button">List</button></div><fieldset><legend>Request context</legend><div id="toggles"></div><strong id="total"></strong></fieldset><div id="folders"></div>
<nav><button id="back" disabled>Back</button><span id="caption" role="status"></span></nav>
<div id="map" aria-label="Context by size"></div><div id="context-list" aria-label="Context items" hidden></div><div><button id="edit" hidden>Edit block</button> <button id="reset" hidden>Reset</button></div><textarea id="editor" rows="12" aria-label="Context block text" hidden></textarea><p id="edit-error" role="status"></p><pre id="inspector" tabindex="0" hidden></pre>
<script nonce="${nonce}">(${browser.toString()})(${metricTreemap.toString()},${formatContextSize.toString()},${historyExcludedSize.toString()});</script></body></html>`;
}

module.exports = {snapshot, liveSnapshot, open, formatContextSize};
