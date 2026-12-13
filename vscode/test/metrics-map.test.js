"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const page=require("./tools-page").toolsPage("metrics.html");
const source=page.slice(page.indexOf("function includedMetricUnits("),page.indexOf("function selectedMetricTotals("))+page.slice(page.indexOf("function visiblePackageMetricRows("),page.indexOf("function setMetricMapZoom("))+
 page.slice(page.indexOf("function metricMapRisk("),page.indexOf("function updateMetricView("));

test("Metrics map shows names and values and opens the selected method",()=>{
 const element=tag=>({tag,children:[],style:{},dataset:{},clientWidth:560,textContent:"",
  append(...children){this.children.push(...children);},appendChild(child){this.children.push(child);},prepend(child){this.children.unshift(child);},
  replaceChildren(...children){this.children=children;},addEventListener(event,handler){this[event]=handler;}});
 const root=element("root"),legend=element("legend"),opened=[];
 const context=vm.createContext({document:{getElementById:id=>id==="root"?root:legend,createElement:element},
  window:{},excludedUnits:new Set(),units:[{unit_name:"ZCL_AVE_POPUP=>ADD_CR_DIAG",cyclomatic:4,loc:7},{unit_name:"ZCL_AVE_POPUP=>ADD_CR_TIMING",cyclomatic:2,loc:34}],
  metricMapKey:"cyclomatic",packageMetrics:null,threeRenderer:null,chosenKey:"",partKeyOf:name=>name.split("=>").pop(),
  metricMapZoom:1,
  cellValue:unit=>unit.unit_name.split("=>").pop(),classMetrics:()=>true,rounded:value=>value,
  publishContext:()=>{},markMetricRow:()=>{},openMetricSource:unit=>opened.push(unit.unit_name),
  sdePartShown:()=>{}});
 vm.runInContext(source,context);
 vm.runInContext(page.slice(page.indexOf("function setMetricMapZoom("),page.indexOf("function requestThree(")),context);
 assert.equal(context.metricMapRisk("cyclomatic",4,[4,20,38]),0);
 assert.equal(context.metricMapRisk("cyclomatic",20,[4,20,38]),1);
 assert.equal(context.metricMapRisk("cyclomatic",38,[4,20,38]),2);
 assert.equal(context.metricMapRisk("mi",114.34,[114.34,65.65,15.62]),0);
 assert.equal(context.metricMapRisk("mi",15.62,[114.34,65.65,15.62]),3);
 context.renderMetricMap();
 const tiles=root.children.filter(child=>child.tag==="button");
 assert.equal(tiles.length,2);
 assert.deepEqual(tiles.map(tile=>tile.children.map(child=>child.textContent)),[["ADD_CR_DIAG","4"],["ADD_CR_TIMING","2"]]);
 assert.ok(Math.abs(Number(tiles[0].dataset.area)/Number(tiles[1].dataset.area)-2)<.001,"CC 4 must occupy twice the area of CC 2");
 tiles[1].click();
 assert.deepEqual(opened,[],"single click selects without opening source");
 assert.equal(context.chosenKey,"ADD_CR_TIMING");
 tiles[1].dblclick();
 assert.deepEqual(opened,["ZCL_AVE_POPUP=>ADD_CR_TIMING"]);
 context.setMetricMapZoom(2);
 assert.equal(root.style.zoom,"2","Zoom must scale the existing map without changing tile areas");
 assert.equal(root.style.fontSize,"6px","Text must keep its 12 px screen size at 200% map scale");
 context.metricMapKey="loc";context.renderMetricMap();
 const locTiles=root.children.filter(child=>child.tag==="button");
 assert.ok(Number(locTiles[1].dataset.area)>Number(locTiles[0].dataset.area),"Selecting LOC must resize the tiles");
 context.excludedUnits.add(context.units[1]);
 context.window.THREE = { WebGLRenderer() { assert.fail("Map should not initialize a WebGL renderer"); } };
 context.renderMetricMap();
 assert.deepEqual(root.children.filter(child=>child.tag==="button").map(tile=>tile.dataset.key),["ADD_CR_DIAG"]);
});

test("Map zoom reveals tile details without enlarging text",()=>{
 const flags={},properties={},tile={dataset:{baseWidth:"50",baseHeight:"30"},classList:{toggle(name,on){flags[name]=on;}}};
 const root={style:{setProperty(name,value){properties[name]=value;}},querySelectorAll:()=>[tile]};
 const context=vm.createContext({metricMapZoom:1});vm.runInContext(source,context);
 context.applyMetricMapScale(root);
 assert.equal(flags.compact,true);assert.equal(flags.micro,false);
 context.metricMapZoom=3;context.applyMetricMapScale(root);
 assert.equal(flags.compact,false,"method name appears when its tile grows");
 assert.equal(3*parseFloat(root.style.fontSize),12);
 assert.equal(3*parseFloat(properties["--map-frame-width"]),2);
 assert.equal(3*parseFloat(properties["--map-line-width"]),1,"ordinary borders stay thin while zooming");
 context.metricMapZoom=.4;context.applyMetricMapScale(root);
 assert.equal(flags.micro,true,"tiny tiles show colour without unreadable text");
 assert.equal(.4*parseFloat(root.style.fontSize),12);
});

test("package Map nests methods and forms within area-scaled objects",()=>{
 const element=tag=>({tag,children:[],style:{},dataset:{},clientWidth:560,textContent:"",
  append(...children){this.children.push(...children);},appendChild(child){this.children.push(child);},prepend(child){this.children.unshift(child);},
  replaceChildren(...children){this.children=children;},addEventListener(event,handler){this[event]=handler;}});
 const root=element("root"),legend=element("legend"),block={dataset:{object:"ZREP"},open:false,scrollIntoView(){}},shownTotals=[];
 const context=vm.createContext({document:{getElementById:id=>id==="root"?root:legend,createElement:element,querySelectorAll:()=>[block]},
  window:{},units:[],packageMetrics:{object:"ZPACK",objects:[
   {object:"ZCL_A",object_type:"CLAS",unit_rows:[{unit_name:"ZCL_A=>RUN",cyclomatic:2,loc:7}],units:1,cyclomatic:2,avg_cyclomatic:2,loc:7},
   {object:"ZREP",object_type:"PROG",unit_rows:[{unit_name:"FORM BUILD",cyclomatic:2,loc:10},{unit_name:"FORM OUTPUT",cyclomatic:6,loc:30}],units:2,cyclomatic:8,avg_cyclomatic:4,loc:40},
   {object:"ZDEMO",object_type:"PROG",unit_rows:[{unit_name:"START-OF-SELECTION",cyclomatic:1,loc:64}],units:1,cyclomatic:1,avg_cyclomatic:1,loc:64}]},
  metricMapKey:"loc",metricMapZoom:1,threeRenderer:null,chosenKey:"",rounded:value=>value,
  metricMapTypes:{CLAS:true,PROG:true,INTF:true},metricMapExcluded:new Set(),totals:{loc:111,cyclomatic:11},renderTotals:value=>shownTotals.push(value),
  unitTotal:rows=>({cyclomatic:rows.reduce((n,r)=>n+r.cyclomatic,0),loc:rows.reduce((n,r)=>n+r.loc,0)}),
  partKeyOf:name=>name,cellValue:row=>row.unit_name,loadedType:"CLAS",publishContext:()=>{},updateMetricView:()=>{},openMetricSource:(row,ctx)=>opened.push([row.unit_name,ctx.type])});
 const opened=[];
 vm.runInContext(source,context);
 context.renderMetricMap();
 const objects=root.children.filter(child=>child.className==="metric-map-object");
 const packageHead=root.children.find(child=>child.className==="metric-map-package-head");
 assert.deepEqual(packageHead.children.map(child=>child.textContent),["ZPACK · LOC","111"]);
 assert.deepEqual(objects.map(object=>object.dataset.type),["CLAS","PROG","PROG"]);
 assert.deepEqual(objects.map(object=>object.children[0].children[0].textContent),["ZCL_A","ZREP","ZDEMO"]);
 assert.ok(Number(objects[1].dataset.area)>Number(objects[0].dataset.area));
 const forms=objects[1].children.slice(1);
 assert.deepEqual(forms.map(tile=>tile.children[0].textContent),["FORM BUILD","FORM OUTPUT"]);
 assert.ok(Number(forms[1].dataset.area)>Number(forms[0].dataset.area));
 assert.equal(objects[2].children[1].dataset.risk,"3","a lone LOC 64 unit must rank against the whole package");
 assert.equal(objects[0].children[1].dataset.risk,"0","LOC 7 must keep the same rank in every object");
 forms[1].click();assert.deepEqual(opened,[]);
 forms[1].dblclick();assert.deepEqual(opened,[["FORM OUTPUT","PROG"]]);
 objects[1].children[0].click();
 assert.equal(context.metricView,"table");
 assert.equal(block.open,true);
 context.metricMapTypes.PROG=false;context.renderMetricMap();
 assert.deepEqual(root.children.filter(child=>child.className==="metric-map-object").map(object=>object.dataset.key),["ZCL_A"],"type filter hides all programs");
 assert.deepEqual(root.children.find(child=>child.className==="metric-map-package-head").children.map(child=>child.textContent),["Visible · ZPACK · LOC","7"]);
 assert.equal(shownTotals.at(-1).loc,7,"package summary follows visible objects");
 context.metricMapTypes.PROG=true;context.metricMapExcluded.add("ZREP");context.renderMetricMap();
 assert.deepEqual(root.children.filter(child=>child.className==="metric-map-object").map(object=>object.dataset.key),["ZCL_A","ZDEMO"],"object filter hides one object");
 assert.equal(shownTotals.at(-1).loc,71,"package summary follows object exclusion");
 context.metricMapExcluded.add("ZCL_A");context.metricMapExcluded.add("ZDEMO");context.renderMetricMap();
 assert.equal(root.textContent,"No objects selected.");
 assert.equal(shownTotals.at(-1).loc,0,"empty filter clears the summary");
});

test("package Map object list excludes one object and can search names",()=>{
 const element=tag=>({tag,children:[],dataset:{},textContent:"",checked:false,
  append(...children){this.children.push(...children);},appendChild(child){this.children.push(child);},replaceChildren(...children){this.children=children;},
  setAttribute(){},addEventListener(event,handler){this[event]=handler;}});
 const summary=element("summary"),search=element("input"),list=element("div"),types=["CLAS","PROG","INTF"].map(type=>({...element("input"),dataset:{metricType:type}}));search.value="";
 const context=vm.createContext({packageMetrics:{objects:[{object:"ZCL_A",object_type:"CLAS",unit_rows:[]},{object:"ZREP",object_type:"PROG",unit_rows:[]}]},
  metricMapTypes:{CLAS:true,PROG:true,INTF:true},metricMapExcluded:new Set(),metricView:"table",unitTotal:()=>({}),
  document:{getElementById:id=>({"metric-map-filter-summary":summary,"metric-map-filter-search":search,"metric-map-filter-objects":list})[id],querySelectorAll:()=>types,createElement:element}});
 vm.runInContext(source,context);
 context.updateMetricMapFilter();
 assert.equal(summary.textContent,"Objects 2/2");
 assert.equal(list.children.length,2);
 list.children[1].children[0].checked=false;list.children[1].children[0].change();
 assert.equal(summary.textContent,"Objects 1/2");
 assert.ok(context.metricMapExcluded.has("ZREP"));
 search.value="ZREP";context.updateMetricMapFilter();
 assert.equal(list.children.length,1);
 assert.equal(list.children[0].children[1].textContent,"ZREP · PROG");
});

test("package indicator selector and totals omit derived counts and averages",()=>{
 const element=tag=>({tag,children:[],textContent:"",appendChild(child){this.children.push(child);},replaceChildren(...children){this.children=children;}});
 const totals=element("div"),select=element("select");
 const context=vm.createContext({packageMetrics:{objects:[]},metricMapKey:"avg_cyclomatic",mode:"metrics",COLUMNS:[],rounded:value=>value,
  document:{getElementById:id=>id==="totals"?totals:select,createElement:element,createTextNode:text=>({textContent:text})}});
 vm.runInContext(page.slice(page.indexOf("var OBJECT_COLUMNS ="),page.indexOf("var units =")),context);
 vm.runInContext(page.slice(page.indexOf("function renderTotals("),page.indexOf("function compareMetricRows(")),context);
 vm.runInContext(page.slice(page.indexOf("function refreshMetricMapChoices("),page.indexOf("function refreshMetricSortChoices(")),context);
 context.refreshMetricMapChoices();
 context.renderTotals({units:5,cyclomatic:8,avg_cyclomatic:1.6,loc:30,lloc:20,cloc:0,volume:10,effort:10,time_t:1,bugs:0});
 assert.equal(context.metricMapKey,"cyclomatic");
 assert.ok(!select.children.some(option=>["units","avg_cyclomatic"].includes(option.value)));
 assert.ok(!totals.children.some(item=>/units|avg CC/.test(item.children[0].textContent)));
});

test("package table checkboxes share exclusions with Map and recalculate totals",()=>{
 const element=tag=>({tag,children:[],dataset:{},style:{},textContent:"",
  appendChild(child){this.children.push(child);},setAttribute(){},addEventListener(event,handler){this[event]=handler;}});
 const root=element("div"),shownTotals=[];
 const objects=[
  {object:"ZPROG",object_type:"PROG",cyclomatic:5,loc:13,unit_rows:[{lloc:8,volume:20,time_t:7}]},
  {object:"ZCL_A",object_type:"CLAS",cyclomatic:2,loc:7,unit_rows:[{lloc:4,volume:10,time_t:3}]}
 ];
 const totals={cyclomatic:7,loc:20,lloc:12,volume:30,time_t:10};
 const data={objects};
 const context=vm.createContext({packageMetrics:data,totals,metricMapTypes:{},metricMapExcluded:new Set(),
  renderTotals:value=>shownTotals.push(value),makeTable:()=>element("table"),updateMetricMapFilter:()=>{},
  status:()=>{},CLASS_COLUMNS:[],COLUMNS:[],
  document:{getElementById:()=>root,createElement:element,createTextNode:text=>({textContent:text})}});
 vm.runInContext(page.slice(page.indexOf("function unitTotal("),page.indexOf("function labelForUnitType(")),context);
 vm.runInContext(page.slice(page.indexOf("function visiblePackageMetricRows("),page.indexOf("function updateMetricMapFilter(")),context);
 vm.runInContext(page.slice(page.indexOf("function packageMetricRows("),page.indexOf("function openPackageMethods(")),context);
 vm.runInContext(page.slice(page.indexOf("function renderPackageTable("),page.indexOf("function render(data)")),context);
 context.renderPackageTable(data);
 const [heading,scroll]=root.children[0].children;
 assert.deepEqual(scroll.children.map(block=>block.dataset.object),["ZCL_A","ZPROG"]);
 assert.deepEqual(objects.map(object=>object.object),["ZPROG","ZCL_A"]);
 const [first,second]=scroll.children.map(block=>block.children[0].children[0]);
 assert.equal(heading.children[0].textContent,"Objects (2)");
 assert.ok(first.checked&&second.checked);
 second.checked=false;second.change();
 assert.equal(heading.children[0].textContent,"Objects (1/2)");
 assert.equal(scroll.children.length,2,"the excluded object's checkbox remains available");
 assert.deepEqual(scroll.children.map(block=>block.dataset.object),["ZCL_A","ZPROG"]);
 assert.deepEqual(Array.from(context.visiblePackageMetricRows(),row=>row.object),["ZCL_A"]);
 assert.equal(shownTotals.at(-1).loc,7);
 assert.equal(shownTotals.at(-1).lloc,4);
 assert.equal(shownTotals.at(-1).time_t,3);
 first.checked=false;first.change();
 assert.equal(shownTotals.at(-1).loc,0);
 first.checked=true;first.change();
 second.checked=true;second.change();
 assert.equal(shownTotals.at(-1),totals);
});

test("Map Fit scales the whole map to the pane without changing its layout",()=>{
 const root={className:"metric-map",style:{width:"600px",height:"1200px"}},list={clientWidth:600,clientHeight:600,scrollTop:80,scrollLeft:20};
 const input={value:"100"},output={textContent:"100%"};
 const frames=[];
 const context=vm.createContext({metricMapZoom:1,metricMapZoomFrame:0,performance:{now:()=>0},
  requestAnimationFrame:callback=>{frames.push(callback);return frames.length;},cancelAnimationFrame:()=>{},
  document:{getElementById:id=>({root,list,"metric-map-zoom-input":input,"metric-map-zoom-value":output})[id]}});
 vm.runInContext(source,context);
 vm.runInContext(page.slice(page.indexOf("function setMetricMapZoom("),page.indexOf("function requestThree(")),context);
 context.fitMetricMap();
 frames.shift()(110);
 assert.ok(context.metricMapZoom<1&&context.metricMapZoom>584/1200,"Fit animates through an intermediate scale");
 frames.shift()(220);
 assert.ok(Math.abs(context.metricMapZoom-584/1200)<.001);
 assert.equal(root.style.width,"600px");assert.equal(root.style.height,"1200px");
 assert.equal(list.scrollTop,0);assert.equal(list.scrollLeft,0);
 assert.equal(output.textContent,"49%");
});

test("Map and UML use the same Ctrl-wheel zoom direction",()=>{
 const context=vm.createContext({});
 vm.runInContext(page.slice(page.indexOf("function zoomFactorForWheel("),page.indexOf("function visiblePackageMetricRows(")),context);
 assert.ok(context.zoomFactorForWheel(-1)>1);
 assert.ok(context.zoomFactorForWheel(1)<1);
 assert.match(page,/setZoom\(zoom\*zoomFactorForWheel\(e\.deltaY\)\)/);
 assert.match(page,/setMetricMapZoom\(metricMapZoom\*zoomFactorForWheel\(event\.deltaY\)\)/);
});

test("City keeps the LOC base while the indicator changes height and colour",()=>{
 const context=vm.createContext({packageMetrics:null});vm.runInContext(source,context);
 const rows=[{unit_name:"LONG",loc:200,cyclomatic:2,mi:100},{unit_name:"TANGLED",loc:20,cyclomatic:60,mi:40}];
 const cc=context.metricCityLayout(rows,"cyclomatic",false,140,100),loc=context.metricCityLayout(rows,"loc",false,140,100);
 const [long,tangled]=cc.towers;
 assert.ok(long.w*long.d>tangled.w*tangled.d,"the longer unit has the larger base");
 assert.ok(tangled.h>long.h,"the more complex unit is taller");
 assert.equal(long.risk,0);assert.equal(tangled.risk,3);
 assert.equal(JSON.stringify(loc.towers.map(({x,z,w,d})=>[x,z,w,d])),JSON.stringify(cc.towers.map(({x,z,w,d})=>[x,z,w,d])),"changing the indicator does not move the towers");
 const mi=context.metricCityLayout(rows,"mi",false,140,100).towers;
 assert.ok(mi[1].h>mi[0].h,"a low MI is bad and stands taller");
 assert.equal(context.metricCityLayout([{unit_name:"A",cyclomatic:1}],"cyclomatic",false,140,100).skipped,1,"a unit without LOC is reported, not drawn");
});

test("City heights are logarithmic for Volume, Effort and Time only",()=>{
 const context=vm.createContext({packageMetrics:null});vm.runInContext(source,context);
 const heights=(key,values)=>Array.from(context.metricCityHeights(key,values));
 assert.deepEqual(heights("cyclomatic",[0,5,10]),[0,.5,1]);
 for(const key of ["volume","effort","time_t"]){const [zero,low,middle,top]=heights(key,[0,10,1000,100000]);assert.equal(zero,0);assert.equal(low,0);assert.ok(Math.abs(middle-.5)<1e-9);assert.equal(top,1);}
 assert.deepEqual(heights("effort",[7,7]),[1,1],"equal values stand equally tall");
 assert.deepEqual(heights("mi",[100,50,0]),[0,.5,0],"zero MI is ungraded and stays flat");
 assert.deepEqual(heights("cyclomatic",[0,0]),[0,0]);
 assert.deepEqual(heights("cyclomatic",[]),[]);
});

test("City places every unit of a package inside its object's plot",()=>{
 const context=vm.createContext({packageMetrics:null});vm.runInContext(source,context);
 const objects=[{object:"ZCL_A",object_type:"CLAS",loc:30,cyclomatic:3,unit_rows:[{unit_name:"ZCL_A=>RUN",loc:30,cyclomatic:3}]},
  {object:"ZREP",object_type:"PROG",loc:90,cyclomatic:9,unit_rows:[{unit_name:"FORM A",loc:40,cyclomatic:4},{unit_name:"FORM B",loc:50,cyclomatic:5}]},
  {object:"ZIF_A",object_type:"INTF",loc:0,cyclomatic:0,unit_rows:[]}];
 const {plots,towers}=context.metricCityLayout(objects,"cyclomatic",true,140,100);
 assert.deepEqual(Array.from(plots,plot=>plot.object.object),["ZCL_A","ZREP","ZIF_A"]);
 assert.equal(towers.length,3);
 for(const tower of towers){const plot=plots.find(item=>item.object===tower.object);assert.ok(tower.x>=plot.x&&tower.z>=plot.z&&tower.x+tower.w<=plot.x+plot.w+1e-9&&tower.z+tower.d<=plot.z+plot.d+1e-9);}
});

test("City writes a name on the wall that faces the camera and only where it stays readable",()=>{
 const context=vm.createContext({packageMetrics:null});vm.runInContext(source,context);
 const camera={x:0,y:20,z:100},scale=()=>5;
 const places=(w,h,d,edge)=>context.metricCityPlaces(0,0,0,w,h,d,camera,edge);
 const walls=places(20,10,20,0).filter(place=>!place.normal[1]);
 assert.equal(JSON.stringify(walls.map(place=>place.normal)),"[[0,0,1],[0,0,1]]","walls turned away carry no text");
 const best=context.metricCityPlace(walls,5,17,9,camera,scale);
 assert.ok(best.width<=20&&best.height<=10);
 assert.ok(Math.abs(best.height*5-17)<1e-9,"from afar the text grows to a readable size");
 const close=unit=>context.metricCityPlace(walls,5,17,9,camera,()=>unit);
 assert.ok(Math.abs(close(50).height-2.8)<1e-9,"up close the text is in proportion to its wall");
 assert.equal(close(100).height,close(50).height,"and grows on screen together with it");
 assert.equal(context.metricCityPlace(walls,20,17,9,camera,scale),null,"a name too long for the wall is left to the hover");
 const roofs=places(20,10,20,0).filter(place=>place.normal[1]),far=context.metricCityHalves(roofs,1)[0],near=context.metricCityHalves(roofs,-1)[0];
 assert.equal(far.h,10);assert.equal(far.at[2],-5);assert.equal(near.at[2],5);
 const border=places(40,2,40,3).filter(place=>place.normal[1])[0];
 assert.equal(border.h,3);assert.equal(border.at[2],18.5,"the object's name lies on the platform's free border");
});

test("City moves an object's name to where no tower hides it",()=>{
 const context=vm.createContext({packageMetrics:null});vm.runInContext(source,context);
 const camera={x:0,y:30,z:100},scale=()=>5,places=context.metricCityPlaces(0,-2,0,60,2,40,camera,3);
 const find=(boxes,last)=>context.metricCityClear(places,5,20,camera,scale,boxes,last);
 const open=find([]);
 assert.equal(open.place.at[0],0,"with nothing in front the name is in the middle");
 const middle={x0:-12,x1:12,y0:0,y1:60,z0:30,z1:40},moved=find([middle]);
 assert.notEqual(moved.place.at[0],0);
 for(const part of [-.5,0,.5])assert.equal(context.metricCityHidden(camera,moved.place.at.map((value,axis)=>value+moved.place.right[axis]*moved.width*part),[middle]),false);
 assert.equal(find([],moved.key).key,moved.key,"a clear place is kept instead of jumping back");
 assert.ok(find([{x0:-200,x1:200,y0:-5,y1:90,z0:50,z1:60}]),"a name hidden everywhere still has a place");
});

test("City writes a long name along a tall narrow tower",()=>{
 const context=vm.createContext({packageMetrics:null});vm.runInContext(source,context);
 const camera={x:0,y:20,z:100},walls=(w,h)=>context.metricCityPlaces(0,0,0,w,h,w,camera,0).filter(place=>!place.normal[1]);
 const tall=context.metricCityPlace(walls(4,40),8,14,7,camera,()=>5);
 assert.equal(JSON.stringify(tall.place.right),"[0,1,0]");
 assert.ok(tall.width<=40&&tall.height<=4);
 const wide=context.metricCityPlace(walls(40,40),8,14,7,camera,()=>5);
 assert.equal(JSON.stringify(wide.place.up),"[0,1,0]","with room for both the name is horizontal");
});

test("City full window hides the rows around it and is left with the view",()=>{
 const classes=new Set(),told=[],button={setAttribute(){}};
 const context=vm.createContext({packageMetrics:null,sdeFullWindow:on=>told.push(on),document:{getElementById:()=>button,
  body:{classList:{contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)}}}});
 vm.runInContext(source,context);
 context.setMetricFull(true);context.setMetricFull(true);
 assert.ok(classes.has("metric-full"));assert.equal(button.textContent,"⤡");
 context.setMetricFull(false);
 assert.ok(!classes.has("metric-full"));assert.equal(button.textContent,"⤢");
 assert.deepEqual(told,[true,false],"the Tools window is told once per change");
 assert.match(page,/if\(!showing\|\|metricView!=="3d"\)setMetricFull\(false\)/);
});
