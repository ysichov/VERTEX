/* 3D view of recorded and analyzed calls for the VS Code and ADT Smart Debugger pages.
   A class, function group or program is a glass sphere seen from inside; its routines are glass plates with their
   source. The camera stands still: the running routine is always the front window of a stack, its callers stand
   behind it, dimmer with each level. The page owns the steps: it calls sync() from the recording's slider or from the static one.
   A page that browses code instead of steps gives onCode, onChoose and onOpen and keeps the trail of its jumps as the stack. */
(function (root) {
  "use strict";

  const ROWS = 24, PLATE = 5, DEEP = 0.16, MAX_PLATES = 60, MIRRORED = 12;
  // the stack of windows: rows of a window, its greatest height, the callers shown behind it and the distance between them
  const STACK_ROWS = 20, TALL = 3.5, CALLERS = 4, APART = 0.9, LIT = [1, 0.5, 0.36, 0.26, 0.18], CLEAR = [1, 0.8, 0.6, 0.45, 0.3];

  // ---------- plain functions, tested without a canvas

  /* The routine a line stands in: { first, lines }, first counted from 1. An event has no closing statement: it ends
     where the next routine or event begins. */
  function routineAt(lines, line) {
    if (!lines || !lines.length || !(line > 0) || line > lines.length) return null;
    const opens = /^\s*(?:METHOD|FORM|FUNCTION|MODULE)\s+[\w/~<>]/i, closes = /^\s*END(?:METHOD|FORM|FUNCTION|MODULE)\s*\./i;
    const event = /^\s*(?:START-OF-SELECTION|END-OF-SELECTION|INITIALIZATION|LOAD-OF-PROGRAM|TOP-OF-PAGE|END-OF-PAGE|AT\s+(?:SELECTION-SCREEN|LINE-SELECTION|USER-COMMAND|PF\d+))\b/i;
    const outside = /^\s*(?:CLASS\s+\S+\s+(?:DEFINITION|IMPLEMENTATION)|ENDCLASS)\b/i;
    let first = line - 1;
    for (; first > 0; first--) {
      if (opens.test(lines[first]) || event.test(lines[first])) break;
      if (first < line - 1 && (closes.test(lines[first]) || outside.test(lines[first]))) { first++; break; }
    }
    const routine = opens.test(lines[first]);
    let last = line - 1;
    if (!closes.test(lines[last])) for (last++; last < lines.length; last++) {
      if (closes.test(lines[last])) { if (!routine) last--; break; }
      if (!routine && (opens.test(lines[last]) || event.test(lines[last]) || outside.test(lines[last]))) { last--; break; }
    }
    last = Math.min(last, lines.length - 1);
    return { first: first + 1, lines: lines.slice(first, last + 1) };
  }

  /* The column of a source line, counted from 0, at the character AT of the line as a plate draws it: a tab is two wide there. */
  function columnAt(text, at) {
    let shown = 0;
    for (let i = 0; i < text.length; i++) { shown += text[i] === "\t" ? 2 : 1; if (at < shown) return i; }
    return text.length;
  }

  /* The row of a plate a source line stands in. A static plate holds only the analyzed statements, so its line numbers
     have gaps: the statement the line belongs to is the last one that starts at or before it. */
  function rowOf(source, line) {
    if (!source || !(line > 0)) return -1;
    if (!source.numbers) return line >= source.first && line < source.first + source.lines.length ? line - source.first : -1;
    let row = -1;
    source.numbers.forEach((n, i) => { if (n <= line) row = i; });
    return row;
  }

  /* Places for n plates round the viewer, the nearest to the front first, and the radius that holds them without
     overlap. Rows of plates stand on circles of latitude. */
  function arrange(n) {
    for (let radius = 5.4; ; radius += 0.4) {
      const cells = [], tilt = 2 * Math.atan(4.5 / 2 / radius) * 180 / Math.PI, rows = Math.floor(62 / tilt);
      for (let r = -rows; r <= rows; r++) {
        const at = r * tilt, half = Math.abs(at) + (r ? tilt / 2 : 0), width = 2 * Math.atan(5.7 / 2 / (radius * Math.cos(Math.min(half, 80) * Math.PI / 180))) * 180 / Math.PI;
        const count = Math.floor(360 / width), shift = r % 2 ? 0.5 : 0;
        for (let i = 0; i < count; i++) { const yaw = (((i + shift) * 360 / count + 180) % 360) - 180; cells.push({ yaw, tilt: at }); }
      }
      if (cells.length < n) continue;
      const far = (c) => Math.acos(Math.cos(c.yaw * Math.PI / 180) * Math.cos(c.tilt * Math.PI / 180));
      cells.sort((a, b) => far(a) - far(b) || a.tilt - b.tilt || a.yaw - b.yaw);
      return { radius, cells: cells.slice(0, n) };
    }
  }

  /* The visible routines of a stop, outermost first. */
  function stackOf(model, stop) {
    return (stop && stop.stack || []).map((f) => ({ method: model.methodOf(f), line: Number(f.line) || 0, frame: f })).filter((x) => x.method).reverse();
  }

  /* The top left corner of the window K levels behind the front one, for an eye at (EYE.x, EYE.y, EYE.d) before the front
     window's plane. Each level shows its heading and one line of code above the window before it, whatever the distance. */
  function stackPlace(k, eye) {
    const ratio = (j) => eye.d / (eye.d + APART * j); let x = -PLATE / 2, y = TALL / 2;
    for (let j = 1; j <= k; j++) { y += 0.58 * ratio(j); x += 0.14; }
    return { x: eye.x + (x - eye.x) / ratio(k), y: eye.y + (y - eye.y) / ratio(k), z: -APART * k, ratio: ratio(k) };
  }

  // ---------- shaders
  const NOISE = `
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
`;
  // env: soft lights the glass mirrors. fin: light on a dark theme becomes ink on a light one, both premultiplied.
  const GLASS = `uniform float lt;uniform vec3 paper,fg;
vec3 env(vec3 d){vec3 c=mix(vec3(.006,.012,.03),vec3(.02,.05,.09),smoothstep(-.6,.9,d.y));float a=atan(d.x,-d.z);
 c+=vec3(.55,.8,1.)*1.4*smoothstep(.07,.0,abs(a-1.9))*smoothstep(.75,.3,abs(d.y-.1));
 c+=vec3(.35,.7,1.)*.8*smoothstep(.16,.0,abs(a+2.2))*smoothstep(.8,.2,abs(d.y));return lt>.5?c*vec3(.15,.2,.25):c;}
vec4 fin(vec3 e,float a){if(lt<.5)return vec4(e,a);float m=max(e.r,max(e.g,e.b));vec3 h=m>0.?e/m:vec3(1.);
 float s=1.-min(h.r,min(h.g,h.b)),c=1.-exp(-m*2.6);vec3 ink=mix(fg,pow(h,vec3(1.5))*.6,smoothstep(.08,.4,s));a*=.7;return vec4(ink*c+paper*a*(1.-c),c+a*(1.-c));}
`;
  const VERT = `varying vec2 u;varying vec3 nn,wp,tv;void main(){u=uv;nn=normalize(mat3(modelMatrix)*normal);wp=(modelMatrix*vec4(position,1.)).xyz;tv=transpose(mat3(modelMatrix))*(cameraPosition-wp);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`;

  const PLATE_FACE = GLASS + `uniform sampler2D code,head;uniform vec2 size;uniform float hh,row,N,n,top,base,held,r,k,th,hover,run,a,solid;uniform vec3 col,cur;varying vec2 u;varying vec3 nn,wp,tv;
    float box(vec2 q){vec2 e=abs(q)-size*.5+r;return length(max(e,0.))+min(max(e.x,e.y),0.)-r;}
    vec4 txt(vec2 q,float b){float x=q.x/size.x+.5,y=size.y*.5-q.y;vec4 a=texture2D(head,vec2(x,1.-y/hh),b);float l=(y-hh)/row,t=(l+top-base)/held;
      vec4 c=texture2D(code,vec2(x,1.-t),b);return y<hh?a:(l<n&&t>0.&&t<1.?c:vec4(0.));}
    void main(){vec2 q=(u-.5)*size;float d=box(q),aa=fwidth(d),m=smoothstep(aa,-aa,d);if(m<=0.)discard;
      vec3 v=normalize(cameraPosition-wp),Nn=normalize(nn);if(dot(Nn,v)<0.)Nn=-Nn;float f=.035+.965*pow(1.-clamp(dot(Nn,v),0.,1.),5.);
      vec2 off=tv.xy/max(tv.z,.2)*th;float d2=box(q-off);
      vec3 c=env(reflect(-v,Nn))*f*1.6+vec3(.004,.010,.017);
      c+=mix(col,vec3(.6,.9,1.),.25)*(exp(-abs(d2)*70.)*.5+exp(-abs(d+.035)*120.)*.3)*k;float e=exp(d*2.6);c+=col*e*e*.13*k;
      float st=dot(q,vec2(.88,.48))+tv.x*.25-size.x*.1;if(lt<.5)c+=vec3(.5,.8,1.)*(.026*smoothstep(0.,.25,st)*smoothstep(.95,.7,st)+.016*smoothstep(1.1,1.16,st)*smoothstep(1.4,1.3,st));
      float y=size.y*.5-q.y,l=(y-hh)/row,ln=l+top,i=floor(ln),lit=0.;
      c+=vec3(.5,.8,.9)*.25*smoothstep(.006,.0,abs(y-hh+.01))*step(abs(q.x),size.x*.5-.15);
      if(l>0.&&l<n){lit=smoothstep(cur.x-.06,cur.x+.02,ln)*smoothstep(cur.y+1.06,cur.y+.98,ln)*cur.z;c+=col*lit*(.10+.30*u.x*u.x);
        float near=ln-clamp(ln,cur.x,cur.y+1.);c+=col*exp(-near*near*.2)*.05*cur.z;c+=vec3(.3,.6,.7)*.10*step(abs(i-hover),.1);}
      vec4 t=txt(q,0.),g=txt(q-off,1.);vec4 o=fin(c,mix(mix(.42,.72,k),.96,solid));if(lt>.5&&solid>0.){o.rgb+=paper*(1.-o.a)*solid;o.a+=(1.-o.a)*solid;}
      if(lt<.5){o.rgb+=t.rgb*t.a*mix(.5,1.08,k)*(1.+.8*lit)+g.rgb*g.a*.05;}
      else{float a=pow(t.a,.6)*mix(.65,1.,min(k,1.));o=vec4(t.rgb*a+o.rgb*(1.-a),a+o.a*(1.-a));}
      gl_FragColor=o*m*a;}`;
  const PLATE_RIM = NOISE + GLASS + `uniform vec3 col;uniform float k,a;varying vec2 u;varying vec3 nn,wp;void main(){vec3 v=normalize(cameraPosition-wp);float s=.35+1.4*pow(ns(wp*1.7+3.),2.);
    gl_FragColor=fin(mix(col,vec3(.55,.85,1.),.12)*s*(.5+.9*pow(abs(u.y),6.))*k*1.15+env(reflect(-v,normalize(nn)))*.4,.7)*a;}`;
  // The longitude turns behind the sphere, where its derivative jumps: the smaller of two has no jump.
  const GRID = `float lon(float l){float x=l*24.,f=min(fwidth(l),fwidth(fract(l)))*24.;if(f>.4)return 0.;return smoothstep(f*1.4,0.,abs(fract(x-.5)-.5))*clamp(.09/f,0.,1.);}
    float ln(float x){float f=fwidth(x);if(f>.4)return 0.;return smoothstep(f*1.4,0.,abs(fract(x-.5)-.5))*clamp(.09/f,0.,1.);}
    vec2 globe(vec3 n){return vec2(atan(n.x,-n.z)/6.2831853,asin(clamp(n.y,-1.,1.))/3.14159265);}`;
  const SHELL_IN = GLASS + GRID + `uniform sampler2D name;uniform mat4 inv[${MIRRORED}];uniform vec2 sz[${MIRRORED}];uniform vec3 pc[${MIRRORED}];uniform float pk[${MIRRORED}];uniform int count;uniform vec3 cool;varying vec3 wp;
    void main(){vec3 N=-normalize(wp),v=normalize(cameraPosition-wp),r=reflect(-v,N);float cs=clamp(dot(N,v),0.,1.),f=.05+.95*pow(1.-cs,4.);vec3 g=vec3(0.);
      for(int i=0;i<${MIRRORED};i++){if(i>=count)break;vec3 o=(inv[i]*vec4(wp,1.)).xyz,d=mat3(inv[i])*r;float t=-o.z/d.z;vec2 q=o.xy+d.xy*t,e=sz[i]*.5-abs(q);float b=min(e.x,e.y);if(t>0.&&b>-.25)g+=pc[i]*(.10*step(0.,b)*(.6+.4*sin(q.y*40.))+1.2*exp(-abs(b)*22.))*(.3+pk[i]);}
      vec3 c=env(r)*(f*1.3+.10)+g*(f*1.5+.03);vec2 l=globe(-N);c+=cool*max(lon(l.x),ln(l.y*12.+.5))*(.075+.7*f);
      float k=floor(l.x*3.+.5);vec2 u=vec2((l.x-k/3.)/.205+.5,(l.y+.137)/.0262+.5);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.)c+=vec3(.55,.9,1.)*textureLod(name,u,0.).a*.36;
      if(lt<.5)c+=cool*.4*pow(1.-cs,1.7)*.25;gl_FragColor=fin(c,lt>.5?0.:.1+.35*f);}`;
  const SHELL_OUT = GLASS + GRID + `uniform sampler2D name;uniform vec3 cool;varying vec3 wp;
    void main(){vec3 n=normalize(wp),v=normalize(cameraPosition-wp);float cs=clamp(dot(n,v),0.,1.),f=pow(1.-cs,3.2);vec3 c=env(reflect(-v,n))*(.10+f*.9)+cool*f*.75+vec3(.7,1.,1.)*pow(1.-cs,9.)*.5;
      vec2 l=globe(n);c+=cool*max(lon(l.x),ln(l.y*12.+.5))*.10;float k=floor(l.x*3.);vec2 u=vec2(-(l.x-(k+.5)/3.)/.26+.5,(l.y+.20)/.036+.5);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.)c+=vec3(.6,.95,1.)*textureLod(name,u,1.).a*.6;
      gl_FragColor=fin(c,lt>.5?.12*f:.05+.4*f);}`;
  const STAR = GLASS + `uniform vec3 c;varying vec3 nn,wp;void main(){vec3 v=normalize(cameraPosition-wp),N=normalize(nn);float f=pow(1.-max(dot(N,v),0.),3.);gl_FragColor=fin(c*(f*1.1+.02)+env(reflect(-v,N))*(.05+f*.7),.12+.3*f);}`;
  const STAR_PAGE = GLASS + `uniform vec3 c;uniform float s;varying vec2 u;float h(float x){return fract(sin(x*91.7+s*13.1)*4375.5);}void main(){float l=u.y*11.,i=floor(l),t=step(.12+.2*h(i),u.x)*step(u.x,.3+.6*h(i+9.))*step(.35,fract(l))*step(fract(l),.75);vec2 e=min(u,1.-u);gl_FragColor=fin(c*(.03+t*.4+.6*(1.-smoothstep(0.,.03,min(e.x,e.y)))),0.);}`;
  const BEAM_V = `uniform vec3 a,b,c,d;uniform float rad;varying float u;varying vec3 n,v;void main(){float t=position.x,s=1.-t,w=position.y*6.2831853;u=t;
    vec3 p=s*s*s*a+3.*s*s*t*b+3.*s*t*t*c+t*t*t*d,k=normalize(3.*s*s*(b-a)+6.*s*t*(c-b)+3.*t*t*(d-c)+1e-5),x=normalize(cross(k,vec3(.13,.98,.11))),y=cross(k,x);vec3 q=x*cos(w)+y*sin(w);vec4 m=modelViewMatrix*vec4(p+q*rad,1.);n=normalMatrix*q;v=-m.xyz;gl_Position=projectionMatrix*m;}`;
  const BEAM_F = GLASS + `uniform vec3 col;uniform float g,p,rev;varying float u;varying vec3 n,v;void main(){float f=pow(abs(dot(normalize(n),normalize(v))),1.5),x=rev>.5?1.-u:u,t=p-x,w=p<0.?0.:exp(-abs(t)*60.)*9.+(t>0.?exp(-t*5.)*1.6:0.);
    gl_FragColor=fin((col*(.5+w)+vec3(1.,.9,.75)*(p<0.?0.:exp(-abs(t)*100.)*8.)*step(lt,.5))*f*g*(lt>.5?2.2:1.),0.);}`;
  const CARD = GLASS + `uniform sampler2D map;uniform vec2 size;uniform vec3 col;uniform float k,a;varying vec2 u;varying vec3 nn,wp,tv;
    float box(vec2 q){vec2 e=abs(q)-size*.5+.07;return length(max(e,0.))+min(max(e.x,e.y),0.)-.07;}
    void main(){vec2 q=(u-.5)*size;float d=box(q),aa=fwidth(d),m=smoothstep(aa,-aa,d)*a;if(m<=0.)discard;vec3 v=normalize(cameraPosition-wp),N=normalize(nn);
      float d2=box(q-tv.xy/max(tv.z,.2)*.06);vec4 t=texture2D(map,u);
      vec3 c=env(reflect(-v,N))*.12+vec3(.004,.011,.018)+col*(exp(-abs(d+.008)*160.)*.9+exp(-abs(d2)*110.)*.35+exp(d*14.)*.10+.02)*k;vec4 o=fin(c,lt>.5?1.35:.93);
      if(lt<.5)o.rgb+=t.rgb*t.a*mix(.45,1.1,k);else{float x=pow(t.a,.6)*mix(.7,1.,min(k,1.));o=vec4(t.rgb*x+o.rgb*(1.-x),x+o.a*(1.-x));}gl_FragColor=o*m;}`;

  // ---------- the view
  function mount(host, THREE, options) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, calm = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
    const doc = host.ownerDocument, canvas = doc.createElement("canvas");
    canvas.tabIndex = 0; canvas.setAttribute("aria-label", "Inside the running class. Drag to look around, scroll the code, use Zoom to fly out of the sphere.");
    host.prepend(canvas);
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" }); }
    catch (e) { canvas.remove(); throw new Error("3D needs WebGL, which this window does not offer: " + (e.message || e)); }
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const anis = Math.min(8, renderer.capabilities.getMaxAnisotropy()), cam = new THREE.PerspectiveCamera(55, 1, 0.05, 900), events = new AbortController();
    const on = (el, type, fn, extra) => el.addEventListener(type, fn, Object.assign({ signal: events.signal }, extra));

    // ---------- theme: every colour comes from the window's own variables
    let look;
    function readTheme() {
      const css = getComputedStyle(host), probe = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgb = (value, fallback) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = fallback; if (value && value.trim()) probe.fillStyle = value.trim(); probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
      const v = (name, fallback) => rgb(css.getPropertyValue(name), fallback), paper = v("--vscode-editor-background", css.backgroundColor && css.backgroundColor !== "rgba(0, 0, 0, 0)" ? css.backgroundColor : "#1e1e1e");
      const light = (paper[0] * 0.299 + paper[1] * 0.587 + paper[2] * 0.114) > 140, hex = (c) => "rgb(" + c.join(",") + ")", lin = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
      const vivid = (c) => { const x = lin(c), m = Math.max(x.r, x.g, x.b, 0.01), lo = Math.min(x.r, x.g, x.b) * 0.7; return new THREE.Color((x.r - lo) / (m - lo), (x.g - lo) / (m - lo), (x.b - lo) / (m - lo)).multiplyScalar(0.9); };
      const text = v("--vscode-editor-foreground", light ? "#1f1f1f" : "#e6edf3");
      look = { light, paper: lin(paper), fg: lin(text), warm: vivid(v("--vscode-charts-orange", "#e58a2b")), cool: vivid(v("--vscode-terminal-ansiCyan", "#22b8b0")), blue: vivid(v("--vscode-charts-blue", "#3b82f6")),
        font: css.getPropertyValue("--vscode-editor-font-family").trim() || "monospace", text: hex(text), dim: hex(v("--vscode-descriptionForeground", light ? "#6a6a6a" : "#9fb4c2")), number: hex(v("--vscode-editorLineNumber-foreground", light ? "#7a7a7a" : "#7f96a5")),
        keyword: hex(v("--vscode-terminal-ansiBlue", light ? "#0451a5" : "#6cb6ff")),
        string: hex(v("--vscode-terminal-ansiGreen", light ? "#107c10" : "#8fdc8c")), literal: hex(v("--vscode-terminal-ansiYellow", light ? "#8a6100" : "#f0c674")), call: hex(v("--vscode-terminal-ansiCyan", light ? "#05707a" : "#6fe3d6")), comment: hex(v("--vscode-descriptionForeground", light ? "#5f6f5f" : "#8aa394")) };
      shared.lt.value = light ? 1 : 0; shared.paper.value.copy(look.paper); shared.fg.value.copy(look.fg);
    }
    const shared = { lt: { value: 0 }, paper: { value: new THREE.Color() }, fg: { value: new THREE.Color() } };
    const over = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    const glass = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial(Object.assign({}, over, { uniforms: Object.assign(uniforms, shared), vertexShader: VERT, fragmentShader }, extra));
    const texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anis; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
    const drop = (o) => { o.removeFromParent(); o.traverse((x) => { if (x.geometry && !x.geometry.userData.keep) x.geometry.dispose(); if (x.material) { for (const u of Object.values(x.material.uniforms || {})) if (u.value && u.value.isTexture && !u.value.userData.keep) u.value.dispose(); if (x.material.map) x.material.map.dispose(); x.material.dispose(); } }); };

    // ---------- what is shown
    const scene = new THREE.Scene(), outer = new THREE.Group(); scene.add(outer);
    let model = null, callsBy = new Map(), worlds = new Map(), world = null, stack = [], flowKey = "", alive = true;
    const put = (parent, o, n) => { o.renderOrder = n; parent.add(o); return o; };
    const dir = (yaw, tilt) => { const a = yaw * Math.PI / 180, b = tilt * Math.PI / 180; return V(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)); };
    const bend = (x) => 0.035 * x * x;
    const RANK = { PUBLIC: 1.5, PROTECTED: 0.75 }; // a public method hangs nearer to the shell than a private one

    /* Text of a plate: a window of its rows, sharp on the running plate and small on the others. */
    function paintCode(p, sharp) {
      const N = p.source.lines.length, cols = p.cols, held = Math.min(N, sharp ? 72 : p.n + 2), base = N <= held ? 0 : clamp(Math.floor(p.topTo - (held - p.n) / 2), 0, N - held), w = sharp ? 1792 : 720;
      const c = p.canvas || (p.canvas = doc.createElement("canvas")), fs = w * 0.92 / ((cols + 6) * 0.61), lh = w * p.row / p.w, pad = w * 0.035;
      c.width = w; c.height = Math.ceil(lh * held);
      const g = c.getContext("2d"); g.textBaseline = "middle"; g.font = "400 " + fs + "px " + look.font; const cw = g.measureText("0000000000").width / 10, gx = pad + cw * 5.4; p.gx = gx / w; p.cw = cw / w;
      for (let i = 0; i < held; i++) {
        const y = (i + 0.5) * lh, row = base + i, t = String(p.source.lines[row] || "").replace(/\t/g, "  ").slice(p.indent, p.indent + cols), number = p.source.numbers ? p.source.numbers[row] : p.source.first + row;
        g.fillStyle = look.number; g.textAlign = "right"; if (number) g.fillText(number, gx - cw * 1.2, y); g.textAlign = "left";
        const re = /(^\*.*$|".*$)|('(?:''|[^'])*'|`[^`]*`|\|[^|]*\|)|(\b\d+\b)|([\w~]+(?=\())|([A-Za-z_][\w-]*)|(\s+)|(.)/g; let m;
        while ((m = re.exec(t))) if (!m[6]) { g.fillStyle = m[1] ? look.comment : m[2] ? look.string : m[3] ? look.literal : m[4] ? look.call : m[5] && KEYWORDS.has(m[5].toUpperCase()) ? look.keyword : look.text; g.fillText(m[0], gx + m.index * cw, y); }
      }
      if (p.u.code.value) p.u.code.value.dispose(); p.u.code.value = texture(c); p.u.base.value = base; p.u.held.value = held; p.sharp = sharp;
    }
    function heading(m, owner) {
      const c = doc.createElement("canvas"); c.width = 1536; c.height = 110; const g = c.getContext("2d"); g.textBaseline = "middle"; let size = 54; do g.font = "600 " + size + "px " + look.font; while (g.measureText(m.m).width > 1080 && (size -= 3) > 24);
      g.fillStyle = look.text; g.fillText(m.m, 54, 60, 1180); g.font = "400 32px " + look.font; g.fillStyle = look.dim; g.textAlign = "right"; g.fillText(owner ? m.group.c : m.kind === "METHOD" ? (m.access && m.access !== "UNKNOWN" ? m.access : "METHOD") : m.kind, 1482, 62, 420); return texture(c);
    }
    function makePlate(parent, m, place, radius, rows) {
      const source = options.source(m) || { first: 0, numbers: [0], lines: ["Source not read"] }, N = source.lines.length;
      const used = source.lines.filter((l) => l.trim()), indent = used.length ? Math.max(0, Math.min(8, Math.min(...used.map((l) => l.length - l.trimStart().length)))) : 0, longest = Math.max(20, ...source.lines.map((l) => l.length - indent)), cols = clamp(longest, rows ? 70 : 56, 104);
      const w = cols < 70 ? 3.8 : PLATE, row = w * 0.92 / ((cols + 6) * 0.61) * 1.5 * 0.98, n = Math.min(rows || ROWS, N), headH = w / 14, h = headH + n * row + 0.14, r = 0.14;
      const u = { code: { value: null }, head: { value: heading(m, !!rows) }, size: { value: new THREE.Vector2(w, h) }, hh: { value: headH }, row: { value: row }, N: { value: N }, n: { value: n }, top: { value: 0 }, base: { value: 0 }, held: { value: N }, r: { value: r }, th: { value: DEEP }, col: { value: look.cool.clone() }, k: { value: 0.4 }, cur: { value: V(-9, -9, 0) }, hover: { value: -9 }, run: { value: 0 }, a: { value: 1 }, solid: { value: 0 } };
      const g = new THREE.Group(); g.position.copy(dir(place.yaw, place.tilt)).multiplyScalar(radius + (RANK[m.access] || 0)); g.lookAt(0, 0, 0);
      const pg = new THREE.PlaneGeometry(w, h, 32, 1), q = pg.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, DEEP / 2 + bend(q.getX(i))); pg.computeVertexNormals();
      const face = new THREE.Mesh(pg, glass(u, PLATE_FACE, { side: THREE.DoubleSide }));
      const P = [], T = [], U = [], I = [], pts = [], cx = w / 2 - r, cy = h / 2 - r;
      [[cx, cy], [-cx, cy], [-cx, -cy], [cx, -cy]].forEach(([x, y], s) => { for (let i = 0; i <= 8; i++) { const a = (s + i / 8) * Math.PI / 2; pts.push([x + r * Math.cos(a), y + r * Math.sin(a), Math.cos(a), Math.sin(a)]); } if (s % 2 === 0) for (let i = 1; i < 24; i++) pts.push([x - 2 * x * i / 24, y + Math.sign(y) * r, 0, Math.sign(y)]); }); pts.push(pts[0]);
      pts.forEach(([x, y, a, b], i) => { for (const s of [-1, 1]) { P.push(x, y, s * DEEP / 2 + bend(x)); T.push(a, b, 0); U.push(i / pts.length, s); } if (i) { const z = i * 2; I.push(z - 2, z, z - 1, z - 1, z, z + 1); } });
      const rg = new THREE.BufferGeometry(); [["position", P, 3], ["normal", T, 3], ["uv", U, 2]].forEach(([k, a, s]) => rg.setAttribute(k, new THREE.Float32BufferAttribute(a, s))); rg.setIndex(I);
      const rim = new THREE.Mesh(rg, glass({ col: u.col, k: u.k, a: u.a }, PLATE_RIM, { side: THREE.DoubleSide })); g.add(face, rim); parent.add(g); g.updateMatrixWorld(true);
      const p = { m, g, face, rim, u, w, h, row, n, headH, source, indent, cols, topTo: 0, line: -1, end: -1, on: 0, warm: 0, kNow: 0.4, radius: g.position.length(),
        port(at, side, out) { const y = at < 0 ? h / 2 - headH / 2 : h / 2 - headH - clamp(at + 0.5 - u.top.value, 0, n) * row; return g.localToWorld(out.set(side * w / 2, y, DEEP / 2 + bend(w / 2))); } };
      paintCode(p, false); return p;
    }

    const strip = new THREE.BufferGeometry(); { const P = [], I = [], A = 8, S = 60; for (let i = 0; i <= S; i++) for (let j = 0; j <= A; j++) { P.push(i / S, j / A, 0); if (i && j) { const a = i * (A + 1) + j; I.push(a, a - 1, a - A - 1, a - 1, a - A - 2, a - A - 1); } } strip.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); strip.setIndex(I); strip.userData.keep = true; }
    function beam(parent, rad) {
      const u = { a: { value: V(0, 0, 0) }, b: { value: V(0, 0, 0) }, c: { value: V(0, 0, 0) }, d: { value: V(0, 0, 0) }, col: { value: look.cool.clone() }, g: { value: 0.3 }, p: { value: -1 }, rev: { value: 0 }, rad: { value: rad } };
      const m = put(parent, new THREE.Mesh(strip, glass(u, BEAM_F, { vertexShader: BEAM_V, side: THREE.DoubleSide })), 5.5); m.frustumCulled = false; return { m, u, warm: 0, warmTo: 0, pulse: -1, row: null };
    }
    const nA = V(0, 0, 0), nB = V(0, 0, 0);
    function place(e) {
      const { u } = e; if (e.a) { e.a.port(e.row ?? -1, e.side, u.a.value); nA.set(e.side * 0.5, 0, 1).transformDirection(e.a.g.matrixWorld); } else { u.a.value.copy(e.from); nA.copy(e.from).normalize().negate(); }
      if (e.b) { e.b.port(-1, e.sideB, u.d.value); nB.set(e.sideB * 0.5, 0, 1).transformDirection(e.b.g.matrixWorld); } else { u.d.value.copy(e.to); nB.copy(e.to).normalize().negate(); }
      const l = u.a.value.distanceTo(u.d.value) * 0.28; u.b.value.copy(u.a.value).addScaledVector(nA, l); u.c.value.copy(u.d.value).addScaledVector(nB, l);
    }

    /* One class: its plates, its shell, the calls between its routines and the classes it talks to. */
    function buildWorld(group) {
      const g = new THREE.Group(), all = group.ms.slice().sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9)), shown = all.slice(0, MAX_PLATES);
      for (const f of stack) if (f.method.group === group && !shown.includes(f.method)) shown[shown.length - 1] = f.method;
      const spot = arrange(shown.length), w = { group, g, R: spot.radius + 4.6, plates: new Map(), beams: new Map(), near: new Map(), hidden: all.length - shown.length, key: worldKey(group) };
      shown.forEach((m, i) => w.plates.set(m, makePlate(g, m, spot.cells[i], spot.radius))); w.list = [...w.plates.values()];
      const c = doc.createElement("canvas"); c.width = 4096; c.height = 256; const x = c.getContext("2d"); let size = 190; do x.font = "500 " + size + "px " + look.font; while (x.measureText(group.c).width > 3900 && (size -= 8) > 60); x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff"; x.fillText(group.c, 2048, 134);
      const name = new THREE.CanvasTexture(c); name.anisotropy = anis; name.userData.keep = false; const fill = (n, make) => Array.from({ length: MIRRORED }, (_, i) => make(w.list[i], i)), ball = new THREE.SphereGeometry(w.R, 96, 64);
      w.mirror = { inv: { value: fill(0, (p) => p ? p.g.matrixWorld.clone().invert() : new THREE.Matrix4()) }, sz: { value: fill(0, (p) => p ? p.u.size.value : new THREE.Vector2()) }, pc: { value: fill(0, (p) => p ? p.u.col.value : new THREE.Color(0, 0, 0)) }, pk: { value: fill(0, () => 0.4) }, count: { value: Math.min(MIRRORED, w.list.length) }, name: { value: name }, cool: { value: look.cool } };
      put(g, new THREE.Mesh(ball, glass(w.mirror, SHELL_IN, { side: THREE.BackSide })), 5); w.hull = put(g, new THREE.Mesh(ball, glass({ name: { value: name }, cool: { value: look.cool } }, SHELL_OUT, { side: THREE.FrontSide })), 10); w.hull.visible = false;
      // neighbours keep their direction from class to class: they stand on one map
      const near = []; for (const [k, n] of callsBy) { const [a, b] = k; if (a.group !== b.group && (a.group === group || b.group === group)) near.push([a.group === group ? b.group : a.group, n]); }
      const weight = new Map(); for (const [o, n] of near) weight.set(o, (weight.get(o) || 0) + n); let i = 0;
      for (const [o] of [...weight].sort((a, b) => b[1] - a[1]).slice(0, 16)) {
        const d = map.get(o).clone().sub(map.get(group)).normalize(), at = d.clone().multiplyScalar(w.R * 4.4), r = w.R * 0.34, col = { value: o.zcode ? look.cool : look.blue }; w.near.set(o, { d, at, r });
        put(g, new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), glass({ c: col }, STAR)), 3).position.copy(at);
        for (let j = 0; j < 5; j++) { const pg = put(g, new THREE.Mesh(new THREE.PlaneGeometry(r * 0.62, r * 0.42), glass({ c: col, s: { value: j + i * 7 } }, STAR_PAGE, { side: THREE.DoubleSide })), 2); pg.position.copy(at).add(V(Math.sin(j * 2.4 + i), Math.cos(j * 1.7 + i), Math.sin(j * 3.1)).normalize().multiplyScalar(r * 0.5)); pg.lookAt(0, 0, 0); pg.rotateY(Math.sin(j * 5 + i) * 0.7); }
        const nc = doc.createElement("canvas"); nc.width = 1024; nc.height = 96; const y = nc.getContext("2d"); y.font = "500 46px " + look.font; y.textAlign = "center"; y.textBaseline = "middle"; y.fillStyle = look.text; y.fillText(o.c, 512, 48, 1000);
        const nt = new THREE.CanvasTexture(nc); nt.colorSpace = THREE.SRGBColorSpace; const s = put(g, new THREE.Sprite(new THREE.SpriteMaterial({ map: nt, transparent: true, depthWrite: false, depthTest: false })), 3); s.position.copy(at).addScaledVector(V(0, 1, 0), -r * 1.3); s.scale.set(w.R * 1.2, w.R * 0.1125, 1);
        const line = beam(g, w.R * 0.0035); line.u.a.value.copy(d).multiplyScalar(w.R); line.u.d.value.copy(d).multiplyScalar(w.R * 4.4 - r); line.u.b.value.lerpVectors(line.u.a.value, line.u.d.value, 0.33); line.u.c.value.lerpVectors(line.u.a.value, line.u.d.value, 0.67); line.u.col.value.copy(col.value); line.u.g.value = 0.5; line.m.renderOrder = 2; i++;
      }
      let cold = 0; for (const [k] of callsBy) { const [a, b] = k; if (a !== b && w.plates.has(a) && w.plates.has(b) && cold++ < 90) link(w, a, b); }
      return w;
    }
    function link(w, a, b) {
      const key = a.k + "\n" + b.k; let e = w.beams.get(key); if (e) return e; const pa = w.plates.get(a), pb = w.plates.get(b); if (a === b || !pa && !pb) return null;
      e = beam(w.g, 0.016); e.a = pa; e.b = pb; if (!pa) { const n = w.near.get(a.group); if (!n) return drop(e.m), null; e.from = n.d.clone().multiplyScalar(w.R * 4.4 - n.r); e.far = true; } if (!pb) { const n = w.near.get(b.group); if (!n) return drop(e.m), null; e.to = n.d.clone().multiplyScalar(w.R * 4.4 - n.r); e.far = true; }
      const side = (p, at) => p.g.worldToLocal(at.clone()).x >= 0 ? 1 : -1; if (pa) e.side = side(pa, pb ? pb.g.position : e.to); if (pb) e.sideB = side(pb, pa ? pa.g.position : e.from); w.beams.set(key, e); place(e); return e;
    }
    const order = new Map(), map = new Map(), worldKey = (group) => { const near = new Set(); for (const [a, b] of callsBy.keys()) if (a.group !== b.group && (a.group === group || b.group === group)) near.add(a.group === group ? b.group.c : a.group.c); return [...near].sort().join() + "\n" + group.ms.map((m) => { const s = options.source(m); return m.k + "|" + (m.access || "") + "|" + (s ? s.lines.length : 0); }).join("\n"); };
    function enter(group) {
      let w = worlds.get(group.c); if (w && (w.group !== group || w.key !== worldKey(group) || stack.some((f) => f.method.group === group && !w.plates.has(f.method)))) { drop(w.g); worlds.delete(group.c); if (world === w) world = null; w = null; }
      if (!w) { w = buildWorld(group); }
      worlds.delete(group.c); worlds.set(group.c, w); while (worlds.size > 4) { const [k, old] = worlds.entries().next().value; if (old === w) break; drop(old.g); worlds.delete(k); }
      if (world !== w) { if (world) world.g.removeFromParent(); veil = world && !held() && !calm ? 0 : 1; world = w; scene.add(w.g); if (sky) sky.scale.setScalar(w.R / 10); w.hull.visible = false; }
    }

    // ---------- space outside
    let sky = null, dust = null;
    const time = { value: 0 };
    function buildSky() {
      while (outer.children.length) drop(outer.children[0]); sky = new THREE.Group(); outer.add(sky);
      put(sky, new THREE.Mesh(new THREE.SphereGeometry(180, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: Object.assign({ t: { value: bakeSky() } }, shared), vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform samplerCube t;varying vec3 d;void main(){gl_FragColor=textureCube(t,vec3(-d.x,d.yz));}" })), 0);
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, points = (n, far, size, gain, pw) => {
        const p = [], k = []; for (let i = 0; i < n; i++) { const q = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(far()); p.push(q.x, q.y, q.z); k.push(Math.pow(rnd(), pw) * 0.9 + 0.08); }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("k", new THREE.Float32BufferAttribute(k, 1));
        const m = new THREE.Points(g, new THREE.ShaderMaterial(Object.assign({}, over, { uniforms: Object.assign({ s: { value: 1 }, g: { value: gain }, t: time }, shared), vertexShader: "attribute float k;uniform float s,t;varying float a;void main(){a=k;vec3 p=position+.12*sin(t*.25+position.yzx*3.);vec4 m=modelViewMatrix*vec4(p,1.);gl_PointSize=max(1.5,s*(.4+k)/-m.z);gl_Position=projectionMatrix*m;}", fragmentShader: GLASS + "uniform float g;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=fin(vec3(.7,.85,1.)*g*a*exp(-d*d*4.)*(lt>.5?.35:1.),0.);}" }))); m.userData.size = size; m.frustumCulled = false; return m; };
      if (!look.light) put(sky, points(1800, () => 150, 0.55, 1.1, 5), 1); dust = put(sky, points(260, () => Math.cbrt(rnd()) * 9, 0.022, 0.5, 3), 9); size();
    }
    let skyTarget = null;
    function bakeSky() {
      if (skyTarget) skyTarget.dispose(); const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: Object.assign({ cool: { value: look.cool }, warm: { value: look.warm } }, shared), vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: NOISE + "uniform float lt;uniform vec3 paper,cool,warm;varying vec3 d;void main(){vec3 n=normalize(d);float a=fbm(n*2.2+4.),b=fbm(n*4.5+a*2.),w=smoothstep(.42,.8,a*.6+b*.5);if(lt>.5){gl_FragColor=vec4(mix(paper,paper*mix(vec3(1.),cool,.35),w*.35),1.);return;}gl_FragColor=vec4(paper*.35+mix(cool*.04+vec3(0.,0.,.05),cool*.15,b)*w*.8+warm*.13*smoothstep(.6,.0,length(n-normalize(vec3(-.9,.35,-.3))))*b,1.);}" }));
      s.add(m); skyTarget = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); skyTarget.texture.userData.keep = true; new THREE.CubeCamera(0.1, 50, skyTarget).update(renderer, s); m.geometry.dispose(); m.material.dispose(); return skyTarget.texture;
    }

    // ---------- variables: glass cards beside the running routine, the latest change in front
    const CW = 1.75, CH = 0.35, SLOTS = 8, cards = new Map(); let vars = [], own = [], cardTop = 0, tie = null, thread = null, hoverCard = null;
    function clearCards() { for (const c of cards.values()) drop(c.m); cards.clear(); tie = null; if (thread) { drop(thread.m); thread = null; } }
    function paintCard(c, v) {
      const g = c.canvas.getContext("2d"), cut = (t) => { t = t.slice(0, 80); if (g.measureText(t).width <= 880) return t; while (t && g.measureText(t + "…").width > 880) t = t.slice(0, -1); return t + "…"; };
      g.clearRect(0, 0, 960, 192); g.textBaseline = "middle"; g.font = "400 50px " + look.font; g.fillStyle = look.dim; g.fillText(cut(v.name), 42, 56); g.font = "600 60px " + look.font; g.fillStyle = look.text; g.fillText(cut(v.text), 42, 130); c.u.map.value.needsUpdate = true; c.text = v.text;
    }
    /* The cards show the variables of the level of the stack in front, as a debugger does when another level is chosen:
       the running routine's from the page's step, a caller's as the page knows them. */
    function showVars() {
      vars = frontDepth < 0 ? [] : frontDepth === stack.length - 1 ? own : options.varsOf && options.varsOf(stack[frontDepth]) || [];
      for (const v of vars) v.row = v.from && front ? rowOf(front.source, v.from) : -1; deal();
    }
    function deal() {
      const p = front, from = Math.round(cardTop = clamp(cardTop, 0, Math.max(0, vars.length - SLOTS))); for (const c of cards.values()) c.slot = -1; tie = null; if (!p) return;
      vars.slice(from, from + SLOTS).forEach((v, i) => {
        // a card belongs to the variable's name and stands beside the stack: a variable both routines have only changes its text
        const id = v.name; let c = cards.get(id); const home = V(PLATE / 2 + 0.3 + CW / 2, TALL / 2 - CH / 2 - i * (CH + 0.045), 0.3);
        if (!c) { const canvas2 = doc.createElement("canvas"); canvas2.width = 960; canvas2.height = 192; const u = { map: { value: texture(canvas2) }, size: { value: new THREE.Vector2(CW, CH) }, col: { value: look.cool.clone() }, k: { value: 0.4 }, a: { value: 0 } }; c = { canvas: canvas2, u, k: 0, m: new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), glass(u, CARD, { side: THREE.DoubleSide })) }; c.m.rotation.y = -0.2; c.m.position.copy(home); stage.add(c.m); cards.set(id, c); }
        if (c.text !== v.text) paintCard(c, v); Object.assign(c, { home, slot: i, fresh: v.fresh, old: (i + from) / (SLOTS + 4), v }); if (v.fresh) { c.flash = 1; if (!tie) tie = { c, p, row: v.row }; }
      });
      if (tie && tie.row >= 0) { if (!thread) thread = beam(stage, 0.012); thread.pulse = calm ? -1 : 0; } else tie = null;
    }
    function moveCards(s, dt) {
      for (const [id, c] of cards) { const shown = c.slot >= 0; c.k += ((shown ? 1 : 0) - c.k) * s; c.flash = Math.max(0, (c.flash || 0) - dt * 0.9); c.m.position.lerp(c.home, s * 0.8); c.u.a.value = c.k * cardsLit; c.u.col.value.lerp(c.fresh ? look.warm : look.cool, s); c.u.k.value += ((shown ? Math.max(0.42, 1 - c.old * 0.8) + (c.fresh ? 0.25 : 0) + (c === hoverCard ? 0.35 : 0) : 0.2) + c.flash * 0.6 - c.u.k.value) * s; c.m.renderOrder = 8.2 + (shown ? (SLOTS - c.slot) * 0.02 : 0); if (!shown && c.k < 0.02) { drop(c.m); cards.delete(id); } }
      if (!thread) return; thread.m.visible = !!tie && cardsLit > 0.5; if (!thread.m.visible) return; const U = thread.u; tie.p.port(tie.row, 1, U.a.value); tie.c.m.updateWorldMatrix(true, false); tie.c.m.localToWorld(U.d.value.set(-CW / 2, 0, 0)); stage.worldToLocal(U.a.value); stage.worldToLocal(U.d.value); nA.set(0.2, 0, 1); U.b.value.copy(U.a.value).addScaledVector(nA, 0.22); U.c.value.copy(U.d.value).addScaledVector(nA, 0.12); if (thread.pulse >= 0 && (thread.pulse += dt / 0.5) > 1.6) thread.pulse = -1; U.p.value = thread.pulse; U.col.value.copy(look.warm); U.g.value = 0.9; thread.m.renderOrder = 8.1;
    }

    // ---------- state from the page
    const wall = () => stack.length && world ? world.plates.get(stack[stack.length - 1].method) || null : null, current = () => front;

    // ---------- the stack: windows of their own before a camera that stands still, so a call moves a window and not the view
    const stage = new THREE.Group(), windows = new Map(), wires = [], side = { left: null, right: null }; stage.position.z = -1.5; scene.add(stage);
    let front = null, frontDepth = -1, lit = 1, cardsLit = 0, veil = 1, valued = false, drag = null, eyeAt = { x: 0, y: 0, d: 6, s: 1 };
    const windowKey = (d) => d + "\n" + stack[d].method.k, sizeOf = (m) => { const c = options.source(m); return m.k + "|" + (m.access || "") + "|" + (c ? c.first + "|" + c.lines.length : 0); };
    function clearStack() { clearCards(); for (const p of windows.values()) drop(p.g); windows.clear(); for (const e of wires) drop(e.m); wires.length = 0; side.left = side.right = front = drag = null; }
    /* The camera holds the front window at its greatest size, the callers above it, the variables and the windows pulled
       aside. None of it depends on the running routine, so stepping never moves the camera. */
    function frameStack() {
      const left = side.left ? side.left.w + 0.35 : 0, cardRoom = valued && vw > 420 ? CW + 0.5 : 0, right = cardRoom + (side.right ? side.right.w + 0.35 : 0), up = 1.55, w = PLATE + left + right, h = TALL + up, t2 = 2 * Math.tan(cam.fov * Math.PI / 360), d = Math.max(h * 1.06, w * 1.1 * vh / vw) / t2, s = Math.min(1, 10.4 / d);
      eyeAt = { x: (right - left) / 2, y: up / 2, d, s, cardRoom }; stage.scale.setScalar(s);
    }
    const stackPose = () => { const p = V(eyeAt.x * eyeAt.s, eyeAt.y * eyeAt.s, stage.position.z + eyeAt.d * eyeAt.s); return { p, t: V(p.x, p.y, p.z - 1) }; };
    const home = (p, k) => { const c = stackPlace(k, eyeAt); return V(c.x + p.w / 2, c.y - p.h / 2, c.z); };
    const besideHome = (p) => p === side.left ? V(-PLATE / 2 - 0.35 - p.w / 2, TALL / 2 - p.h / 2, 0.1) : V(PLATE / 2 + eyeAt.cardRoom + 0.35 + p.w / 2, TALL / 2 - p.h / 2, 0.1);
    function windowOf(key, m) {
      const want = sizeOf(m); let p = windows.get(key);
      if (p && p.want !== want) { drop(p.g); windows.delete(key); p = null; }
      if (!p) { p = makePlate(stage, m, { yaw: 0, tilt: 0 }, 1, STACK_ROWS); p.want = want; p.key = key; p.a = 0; p.u.a.value = 0; p.u.solid.value = 0.9; p.fresh = true; p.g.rotation.set(0, 0, 0); }
      p.m = m; windows.delete(key); windows.set(key, p); return p;
    }
    /* Which window stands where: the chosen routine in front, its callers behind it, what it called faded out before it. */
    function arrangeStack() {
      frameStack(); const live = new Set(), levels = stack.map((f, d) => ({ key: windowKey(d), m: f.method, line: f.line, warm: true })); let at = levels.length - 1;
      if (focus) { const d = levels.findIndex((l) => l.key === focus.key); if (d >= 0) at = d; else { levels.push({ key: "look\n" + focus.m.k, m: focus.m, line: 0 }); at = levels.length - 1; } }
      front = null; frontDepth = at < stack.length ? at : -1;
      levels.forEach((l, d) => {
        const k = at - d; if (k > CALLERS || k < -1) return; const p = windowOf(l.key, l.m), was = p.level; live.add(p); p.level = k; p.lineNo = l.line; p.warmTo = l.warm ? 1 : 0;
        const row = l.line ? rowOf(p.source, l.line) : -1; p.line = row; p.end = row < 0 ? -1 : statementEnd(p.source, row);
        // a caller shows its call right under its heading: the rest of it is behind the window it called
        if (k > 0) p.topTo = row < 0 ? 0 : row; else if (k === 0) { if (was > 0) p.topTo = clamp(p.topTo, 0, Math.max(0, p.source.lines.length - p.n)); if (row >= 0) aim(p, row); front = p; }
        p.home = home(p, Math.max(0, k)); if (k < 0) p.home.z = 0.9; p.aTo = k < 0 ? 0 : CLEAR[k];
        if (p.fresh || p.a < 0.02) { p.g.position.copy(p.home); if (k === 0) p.g.position.z += calm ? 0 : 0.7; p.u.top.value = p.topTo; p.fresh = false; }
        if (k === 0 && (!p.sharp || outOfWindow(p))) paintCode(p, true); else if (outOfWindow(p)) paintCode(p, p.sharp);
      });
      for (const p of [side.left, side.right]) if (p) { live.add(p); p.home = besideHome(p); p.aTo = 1; let f = null; for (const x of stack) if (x.method.k === p.m.k) { f = x; p.m = x.method; } const row = f ? rowOf(p.source, f.line) : -1; p.warmTo = f ? 1 : 0; p.line = row; p.end = row < 0 ? -1 : statementEnd(p.source, row); }
      for (const p of windows.values()) if (!live.has(p) && !(drag && drag.p === p)) { if (p.level === 0 || p.level === -1) p.home = p.g.position.clone().setZ(0.9); p.aTo = 0; p.level = -2; }
      // windows gone from the stack are kept for the next call of the same routine
      for (const [key, p] of windows) { if (windows.size <= 24) break; if (p.level === -2 && p.a < 0.02) { drop(p.g); windows.delete(key); } }
      // the wires from a call to the window it opened
      while (wires.length < CALLERS) { const e = beam(stage, 0.014); e.side = e.sideB = -1; wires.push(e); }
      wires.forEach((e, k) => { const d = at - k, a = levels[d - 1], b2 = levels[d]; e.a = a && b2 && a.warm && b2.warm ? windows.get(a.key) : null; e.b = e.a ? windows.get(b2.key) : null; e.row = e.a ? e.a.line : null; e.level = k; });
    }
    function placeWire(e) {
      const { u } = e; e.a.port(e.row ?? -1, -1, u.a.value); stage.worldToLocal(u.a.value); e.b.port(-1, -1, u.d.value); stage.worldToLocal(u.d.value);
      u.b.value.copy(u.a.value); u.b.value.x -= 0.32; u.b.value.z += 0.1; u.c.value.copy(u.d.value); u.c.value.x -= 0.32; u.c.value.z += 0.1;
    }
    /* A window pulled aside is one more window of that routine: it keeps its place and its own scroll while the stack goes on. */
    function putAside(p, where) {
      const old = side[where]; if (old && old !== p) { old.level = -2; old.aTo = 0; } for (const s of ["left", "right"]) if (side[s] === p) side[s] = null; if (where) side[where] = p; else { p.level = -2; p.aTo = 0; }
      arrangeStack(); if (!overview && !held()) flyTo(stackPose(), true); wake();
    }

    let focus = null, overview = false, playing = false, zoom = 0, zoomNow = 0;
    function setModel(next) {
      if (next.staticAnalysis) valued = false;
      model = next; order.clear(); callsBy = new Map(); map.clear(); const pairs = new Map();
      for (const e of next.events) { const k = e.u.k + "\n" + e.v.k; let p = pairs.get(k); if (!p) { pairs.set(k, p = [e.u, e.v]); callsBy.set(p, 0); } callsBy.set(p, callsBy.get(p) + 1); }
      let i = 0; for (const e of next.events) { if (!order.has(e.u)) order.set(e.u, i++); if (!order.has(e.v)) order.set(e.v, i++); }
      // one map of all classes: points spread evenly, so every pair has its own direction
      next.groups.forEach((g, j) => { const h = 1 - (2 * j + 1) / next.groups.length, r = Math.sqrt(1 - h * h), a = j * 2.399963; map.set(g, V(r * Math.cos(a), h * 0.7 + 0.001 * j, r * Math.sin(a) - 0.002 * j)); });
      // a recording that grows brings new objects for the same routines: a class that did not change keeps its plates
      const groups = new Map(next.groups.map((g) => [g.c, g]));
      for (const k of ["left", "right"]) { const p = side[k]; if (!p) continue; const m = next.groups.flatMap((g) => g.ms).find((x) => x.k === p.m.k); if (m) p.m = m; else { side[k] = null; p.level = -2; p.aTo = 0; } }
      for (const [c, w] of [...worlds]) {
        const g = groups.get(c); if (!g || worldKey(g) !== w.key) { if (w === world) world = null; drop(w.g); worlds.delete(c); continue; }
        const ms = new Map(g.ms.map((m) => [m.k, m])); w.group = g; w.plates = new Map(w.list.map((p) => [p.m = ms.get(p.m.k), p])); w.near = new Map([...w.near].filter(([o]) => groups.has(o.c)).map(([o, n]) => [groups.get(o.c), n]));
      }
    }
    function sync(state) {
      const was = stack; playing = !!state.playing; focus = null; stack = state.stack; own = state.vars || []; if (own.length) valued = true; const key = stack.map((f) => f.method.k).join("\n"), moved = key !== flowKey; if (moved) cardTop = 0; flowKey = key;
      if (!stack.length) { wake(); return; }
      const single = state.step != null && lastStep != null && Math.abs(state.step - lastStep) === 1; lastStep = state.step;
      enter(stack[stack.length - 1].method.group); settle(was, single && was.length > 0, moved);
    }
    let lastStep = null;
    function settle(was, animate, moved) {
      const w = world; for (const p of w.list) { p.on = 0; p.warmTo = 0; p.line = -1; } for (const e of w.beams.values()) { e.warmTo = 0; if (!e.far) e.row = null; }
      stack.forEach((f, d) => { const p = w.plates.get(f.method); if (!p) return; const row = rowOf(p.source, f.line); p.on = d === stack.length - 1 ? 1 : 0.7; p.warmTo = 1; p.line = row; p.end = row < 0 ? -1 : statementEnd(p.source, row); if (row >= 0) aim(p, row); });
      stack.forEach((f, d) => { if (!d) return; const a = stack[d - 1], e = link(w, a.method, f.method); if (!e) return; e.warmTo = 1; e.row = e.a ? rowOf(e.a.source, a.line) : null; });
      if (animate && !calm && was.length !== stack.length) { const deeper = stack.length > was.length, long2 = deeper ? stack : was, e = long2.length > 1 && w.beams.get(long2[long2.length - 2].method.k + "\n" + long2[long2.length - 1].method.k); if (e) { e.pulse = 0; e.u.rev.value = deeper ? 0 : 1; } }
      for (const p of w.list) if (outOfWindow(p)) paintCode(p, false);
      arrangeStack(); if (animate && !calm && was.length !== stack.length && wires[0].a) { wires[0].pulse = 0; wires[0].u.rev.value = stack.length > was.length ? 0 : 1; }
      showVars();
      if (!overview && !held()) flyTo(stackPose(), moved); wake();
    }
    const outOfWindow = (p) => p.topTo < p.u.base.value || Math.min(p.source.lines.length, p.topTo + p.n) > p.u.base.value + p.u.held.value;
    function statementEnd(source, row) { if (source.numbers) return row; let i = row; while (i < source.lines.length - 1 && i - row < 14 && !/[.]\s*$/.test(source.lines[i].replace(/".*$/, ""))) i++; return i; }
    function aim(p, row) { const max = p.source.lines.length - p.n; let t = p.topTo; if (row < t + 3 || row > t + p.n - 6) t = row - Math.floor(p.n * 0.4); p.topTo = clamp(t, 0, Math.max(0, max)); }
    function scrollTo(p, t) { p.topTo = clamp(t, 0, Math.max(0, p.source.lines.length - p.n)); if (outOfWindow(p)) paintCode(p, p.sharp); wake(); }

    // ---------- camera
    // zoomed out by hand, the view keeps the direction it was turned to: another class is seen from the same place of its sphere
    const held = () => zoom < -0.04;
    const eye = { p: V(0, 0.2, 6), q: new THREE.Quaternion() }, a0 = { p: V(0, 0, 0), q: new THREE.Quaternion() }, a1 = { p: V(0, 0, 0), q: new THREE.Quaternion() }, UP = V(0, 1, 0), X = V(1, 0, 0), mat = new THREE.Matrix4(); let first = true, flight = 1, flightT = 1, yaw = 0, pitch = 0, yaw0 = 0, pitch0 = 0, vw = 1, vh = 1;
    const facing = (p, t) => new THREE.Quaternion().setFromRotationMatrix(mat.lookAt(p, t, Math.abs(V(0, 0, 0).subVectors(t, p).normalize().y) > 0.995 ? X : UP));
    const wide = () => ({ p: V(0, 0.2, world.R * 0.66), t: V(0, -0.1, 0) });
    function flyTo(o, long, time2) { const at = flight < 1 ? a1.p.clone() : eye.p; if (first) { first = false; eye.p.copy(o.p); eye.q.copy(facing(o.p, o.t)); flight = 1; return; }
       if (o.p.distanceTo(at) < 0.01 && (!long || Math.abs(yaw) + Math.abs(pitch) < 0.02)) return; a1.p.copy(o.p); a1.q.copy(facing(o.p, o.t)); a0.p.copy(eye.p); a0.q.copy(eye.q); yaw0 = yaw; pitch0 = pitch; flight = 0; flightT = calm ? 0.001 : time2 || 0.6; wake(); }
    function bringForward(p) {
      const d = stack.length - 1, k = p.key ? p.key : (() => { for (let i = d; i >= 0; i--) if (stack[i].method === p.m) return windowKey(i); return ""; })(), was = overview;
      focus = d >= 0 && k === windowKey(d) ? null : { key: k, m: p.m }; overview = false; cardTop = 0; if (world) { arrangeStack(); showVars(); } if (zoom < -0.25) setZoom(0); else if (was) flyTo(stackPose(), true); wake();
    }
    function setZoom(v, snap) { const was = held(); zoom = clamp(v, -1, 1); if (snap && Math.abs(zoom) < 0.04) zoom = 0; if (options.onZoom) options.onZoom(zoom); if (was && !held() && world && !outside && !overview) flyTo(stackPose(), true); wake(); }

    // ---------- pointer
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null, hovered = null;
    const cast = (e) => { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ndc, cam); };
    function pickCard(e) { if (!world || cardsLit < 0.5) return null; cast(e); const list = [...cards.values()].filter((c) => c.slot >= 0), h = ray.intersectObjects(list.map((c) => c.m))[0]; return h ? list.find((c) => c.m === h.object) : null; }
    const shownWindows = () => lit < 0.5 ? [] : [...windows.values()].filter((p) => p.aTo > 0.1).sort((a, b) => a.level - b.level);
    function pick(e) {
      if (!world) return null; cast(e); const front2 = shownWindows(), list = front2.concat(world.list), hits = ray.intersectObjects(list.map((p) => p.face)); if (!hits.length) return null;
      const p = list.find((x) => hits.some((h) => h.object === x.face)), h = hits.find((x) => x.object === p.face), l = ((1 - h.uv.y) * p.h - p.headH) / p.row; return { p, inStack: front2.includes(p), at: h.point, char: (h.uv.x - p.gx) / p.cw + p.indent, head: l < 0, row: l >= 0 && l < p.n && l + p.u.top.value < p.source.lines.length ? Math.floor(l + p.u.top.value) : -1 };
    }
    const readable = (p) => p === current() || p === side.left || p === side.right, plane = new THREE.Plane(), pulled = V(0, 0, 0);
    const pullTo = (e) => { cast(e); plane.setFromNormalAndCoplanarPoint(V(0, 0, 1), V(0, 0, stage.position.z + 0.3 * eyeAt.s)); return ray.ray.intersectPlane(plane, pulled) ? stage.worldToLocal(pulled) : null; };
    // pulled by its heading a window follows the pointer; the stack keeps its own window of the routine
    function pull(e, h) {
      if (h.p === side.left || h.p === side.right) drag = { p: h.p }; else { let i = 0; while (windows.has("side" + i)) i++; const p = windowOf("side" + i, h.p.m); p.topTo = p.u.top.value = clamp(h.p.topTo, 0, Math.max(0, p.source.lines.length - p.n)); p.line = h.p.line; p.end = h.p.end; p.warmTo = h.p.warmTo; paintCode(p, true); p.g.position.copy(h.p.g.position); p.fresh = false; p.a = 0.6; p.level = -1; drag = { p }; }
      drag.p.aTo = 1; const at = pullTo(e); drag.dx = at ? drag.p.g.position.x - at.x : 0; drag.dy = at ? drag.p.g.position.y - at.y : 0;
    }
    const numberOf = (p, row) => p.source.numbers ? p.source.numbers[row] : p.source.first + row;
    on(canvas, "pointerdown", (e) => { canvas.focus({ preventScroll: true }); canvas.setPointerCapture(e.pointerId); const h = pickCard(e) ? null : pick(e); down = { x: e.clientX, y: e.clientY, yaw, pitch, moved: false, head: h && h.inStack && h.head ? h : null }; });
    on(canvas, "pointermove", (e) => {
      if (down) { const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 5) down.moved = true; if (down.moved && down.head) { if (!drag) pull({ clientX: down.x, clientY: down.y }, down.head); const at = pullTo(e); if (at) drag.p.home = V(at.x + drag.dx, at.y + drag.dy, 0.3); canvas.style.cursor = "grabbing"; wake(); } else if (down.moved && flight >= 1) { canvas.style.cursor = "grabbing"; yaw = down.yaw + dx * 0.0028; pitch = clamp(down.pitch + dy * 0.0028, -1.3, 1.3); wake(); } return; }
      hoverCard = pickCard(e); const h = hoverCard ? null : pick(e), p = h && h.row >= 0 && readable(h.p) ? h.p : null; if (hovered && hovered !== p) hovered.u.hover.value = -9; if (p) p.u.hover.value = h.row; hovered = p; canvas.style.cursor = h && h.inStack && h.head ? "move" : h || hoverCard ? "pointer" : "grab"; canvas.title = hoverCard ? hoverCard.v.name + " = " + hoverCard.v.text.slice(0, 300) : h ? options.onCode && h.row >= 0 && readable(h.p) ? String(h.p.source.lines[h.row] || "").trim() : options.onCode ? h.p.m.group.c + " " + h.p.m.m : h.p.m.k : ""; wake();
    });
    on(canvas, "pointerup", (e) => {
      const d = down, g = drag; down = drag = null; canvas.style.cursor = "grab"; if (g) { const x = g.p.home.x; putAside(g.p, x < -PLATE * 0.45 ? "left" : x > PLATE * 0.45 ? "right" : null); return; } if (!d || d.moved || !world) return; const c = pickCard(e); if (c) { if (options.onVariable) options.onVariable(c.v); return; } const h = pick(e); if (!h) return;
      if (options.onCode && h.inStack && readable(h.p)) { if (h.row >= 0) options.onCode(h.p.m, numberOf(h.p, h.row), columnAt(h.p.source.lines[h.row] || "", h.char), e.ctrlKey || e.metaKey); }
      else if (options.onChoose && !readable(h.p)) options.onChoose(h.p.m, h.inStack ? Number(h.p.key.split("\n")[0]) : -1);
      else if (h.row >= 0 && h.inStack && readable(h.p)) { if (options.onLine) options.onLine(h.p.m, numberOf(h.p, h.row)); } else if (!readable(h.p)) bringForward(h.p);
    });
    if (options.onOpen) on(canvas, "dblclick", (e) => { const h = pick(e); if (h && h.row >= 0 && h.inStack && readable(h.p)) options.onOpen(h.p.m, numberOf(h.p, h.row), columnAt(h.p.source.lines[h.row] || "", h.char)); });
    on(canvas, "pointercancel", () => { const g = drag; down = drag = null; if (g) putAside(g.p, null); canvas.style.cursor = "grab"; });
    on(canvas, "wheel", (e) => {
      e.preventDefault(); if (!world) return; if (!e.ctrlKey && pickCard(e)) { cardTop += e.deltaY * 0.02; for (const v of vars) v.fresh = false; deal(); wake(); return; } const h = pick(e), p = h && h.inStack && readable(h.p) ? h.p : null;
      if (!e.ctrlKey && p && p.source.lines.length > p.n) scrollTo(p, p.topTo + e.deltaY * 0.03); else setZoom(zoom - e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    }, { passive: false });

    // ---------- drawing: scene in high range, a soft bloom on dark themes, then the film curve
    const RT = (o) => new THREE.WebGLRenderTarget(4, 4, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, o)), beauty = RT({ samples: 4 }), bl = [4, 8, 24].map((k) => ({ k, a: RT(), b: RT() }));
    const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), qm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); qs.add(qm); qm.frustumCulled = false;
    const pass = (frag, uniforms) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: "varying vec2 u;" + frag }), blit = (m, t) => { qm.material = m; renderer.setRenderTarget(t); renderer.render(qs, qc); };
    const blur = pass("uniform sampler2D a;uniform vec2 d;uniform float th;void main(){vec3 s=vec3(0.);float k=0.;for(int i=-8;i<=8;i++){float g=exp(-float(i*i)/24.);s+=max(min(texture2D(a,u+d*float(i)).rgb,vec3(12.))-th,0.)*g;k+=g;}gl_FragColor=vec4(s/k,1.);}", { a: { value: null }, d: { value: new THREE.Vector2() }, th: { value: 0 } });
    const film = pass("uniform float lt;uniform sampler2D a,b0,b1,b2;vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}void main(){vec3 c=texture2D(a,u).rgb;if(lt>.5){gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);return;}vec2 q=u-.5;c+=texture2D(b0,u).rgb*.28+texture2D(b1,u).rgb*.28+texture2D(b2,u).rgb*.3;c=pow(aces(c*(1.-dot(q,q)*.7)*1.05),vec3(1./2.2));gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)*.012,1.);}", { lt: shared.lt, a: { value: beauty.texture }, b0: { value: bl[0].b.texture }, b1: { value: bl[1].b.texture }, b2: { value: bl[2].b.texture } });
    let ratio = Math.min(root.devicePixelRatio || 1, 2), slow = 0;
    function size() {
      vw = host.clientWidth || 1; vh = host.clientHeight || 1; renderer.setPixelRatio(ratio); renderer.setSize(vw, vh, false); const w = Math.max(1, Math.round(vw * ratio)), h = Math.max(1, Math.round(vh * ratio)); beauty.setSize(w, h); bl.forEach((b) => { const x = Math.max(1, w / b.k | 0), y = Math.max(1, h / b.k | 0); b.a.setSize(x, y); b.b.setSize(x, y); });
      if (sky) sky.children.forEach((c) => { if (c.isPoints) c.material.uniforms.s.value = c.userData.size * h * (world ? world.R / 10 : 1); }); cam.aspect = vw / vh; cam.updateProjectionMatrix();
    }
    function draw() {
      renderer.setRenderTarget(beauty); renderer.render(scene, cam); if (!look.light) { let from = beauty.texture; bl.forEach((b, i) => { const U = blur.uniforms; U.a.value = from; U.th.value = i ? 0 : 0.6; U.d.value.set(1 / b.a.width, 0); blit(blur, b.a); U.a.value = b.a.texture; U.th.value = 0; U.d.value.set(0, 1 / b.a.height); blit(blur, b.b); from = b.b.texture; }); } blit(film, null);
    }
    const qy = new THREE.Quaternion(), qp = new THREE.Quaternion(), fwd = V(0, 0, 0), spot = V(0, 0, 0), spotNow = V(0, 0, 0), outQ = new THREE.Quaternion(), baseQ = new THREE.Quaternion(); let outside = false;
    function tick(dt) {
      time.value += dt; if (!world) return; const s = 1 - Math.exp(-dt * 9), calmly = calm ? 1 : 1 - Math.exp(-dt * 6);
      if (playing && flight < 1) { const f = 1 - Math.exp(-dt * 6); eye.p.lerp(a1.p, f); eye.q.slerp(a1.q, f); if (!outside) { yaw *= 1 - f; pitch *= 1 - f; } if (eye.p.distanceTo(a1.p) < 0.01) flight = 1; }
      else if (flight < 1) { flight = Math.min(1, flight + dt / flightT); const e = flight < 0.5 ? 4 * flight ** 3 : 1 - (-2 * flight + 2) ** 3 / 2; eye.p.lerpVectors(a0.p, a1.p, e); eye.q.slerpQuaternions(a0.q, a1.q, e); if (!outside) { yaw = yaw0 * (1 - e); pitch = pitch0 * (1 - e); } }
      const w = world, now = wall(); lit = overview ? 0 : 1 - THREE.MathUtils.smoothstep(-zoomNow, 0.2, 0.45); veil = Math.min(1, veil + dt / 0.35); const back = veil * (1 - 0.72 * lit);
      const paint = (p, k) => { p.warm += ((p.warmTo ? 1 : 0) - p.warm) * s; p.u.col.value.lerpColors(look.cool, look.warm, p.warm); p.kNow += (k - p.kNow) * s; p.u.k.value = p.kNow; p.u.top.value += (p.topTo - p.u.top.value) * s;
        const c = p.u.cur.value; if (p.line < 0) c.z += -c.z * s; else { if (c.z < 0.02 || calm) { c.x = p.line; c.y = p.end; } c.x += (p.line - c.x) * Math.min(1, s * 2); c.y += (p.end - c.y) * Math.min(1, s * 2); c.z += (1 - c.z) * s; } };
      w.list.forEach((p, i) => { paint(p, p === now ? 1 : p.on ? 0.72 : 0.42); p.u.a.value = p.on ? back * (1 - lit) : back; p.g.visible = p.u.a.value > 0.01; if (i < MIRRORED) w.mirror.pk.value[i] = p.kNow * p.u.a.value; });
      for (const p of windows.values()) {
        const aside = p === side.left || p === side.right || drag && drag.p === p, k = aside ? 0 : Math.max(0, p.level); p.a += (p.aTo - p.a) * calmly; if (p.home) p.g.position.lerp(p.home, drag && drag.p === p ? 1 : calmly);
        paint(p, aside ? 0.85 : p.level < 0 ? 0.5 : LIT[k]); p.u.a.value = p.a * lit; p.u.solid.value += ((k === 0 ? 1 : 0.35) - p.u.solid.value) * s; p.g.visible = p.a * lit > 0.01;
        const o = aside ? 8.6 + (drag && drag.p === p ? 0.1 : 0) : p.level === -1 ? 8 : 7.9 - k * 0.1; if (p.level > -2 || aside) { p.rim.renderOrder = o; p.face.renderOrder = o + 0.02; }
      }
      cardsLit += ((front && frontDepth >= 0 ? 1 : 0) * lit - cardsLit) * s; stage.updateMatrixWorld(true);
      wires.forEach((e) => { const on2 = !!e.a && lit > 0.05; e.m.visible = on2; if (!on2) return; placeWire(e); if (e.pulse >= 0 && (e.pulse += dt / 0.7) > 1.6) e.pulse = -1; e.u.p.value = e.pulse; e.u.col.value.copy(look.warm); e.u.g.value = (e.level ? 0.3 : 0.6) * lit * Math.min(e.a.a, e.b.a); e.m.renderOrder = 7.9 - e.level * 0.1 + 0.03; });
      for (const e of w.beams.values()) { e.warm += ((e.warmTo || 0) - e.warm) * s; if (e.pulse >= 0 && (e.pulse += dt / 0.85) > 1.6) { e.pulse = -1; e.rest = 0; } else if (e.pulse < 0 && e.warmTo && !calm && (e.rest = (e.rest || 0) + dt) > 0.9) { e.pulse = 0; e.u.rev.value = 0; } e.u.p.value = e.pulse; const hot = Math.max(e.warm, e.pulse >= 0 ? 1 : 0); e.u.col.value.lerpColors(look.cool, look.warm, hot); e.u.g.value = ((e.far ? 0.02 : 0.28) + 0.6 * Math.max(e.warm, e.pulse >= 0 ? 0.8 : 0)) * back * (1 - hot * lit); if (hot > 0.01 || !e.placed) { place(e); e.placed = true; } e.m.renderOrder = hot > 0.1 ? 7 : 5.5; }
      moveCards(s, dt); zoomNow += (zoom - zoomNow) * s; qy.setFromAxisAngle(UP, yaw); qp.setFromAxisAngle(X, pitch);
      { const t = Math.max(0, -zoomNow), was = outside; outside = t > 0.45; if (!outside) { if (was && zoom > -0.45) flyTo(overview ? wide() : stackPose(), true); if (!was) outQ.copy(eye.q); } baseQ.slerpQuaternions(eye.q, outQ, THREE.MathUtils.smoothstep(t, 0.45, 0.65)); }
      cam.quaternion.copy(qy).multiply(baseQ).multiply(qp); fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); cam.position.copy(eye.p);
      { const p = current(), z = zoomNow * (flight < 1 && zoomNow > 0 ? 1 - Math.sin(Math.PI * flight) : 1);
        if (z > 0 && !overview && p) { const l = p.line < 0 ? p.n / 2 : clamp(p.line + 0.5 - p.u.top.value, 0, p.n); spot.set(-p.w * 0.12, p.h / 2 - p.headH - l * p.row, 1.9); if (p.home) stage.localToWorld(spot.add(p.home)); spotNow.lerp(spot, flight < 1 ? 1 : s); cam.position.lerp(spotNow, z); } else if (z > 0) { cam.position.addScaledVector(fwd, z * 5); spotNow.copy(spot); }
        else { const t = -zoomNow, D = Math.max(w.R * 3.1, w.R * 1.15 / Math.sin(Math.atan(Math.tan(cam.fov * Math.PI / 360) * Math.min(1, vw / vh)))); cam.position.lerp(spot.copy(fwd).multiplyScalar(-D), t * t * (3 - 2 * t)); spotNow.copy(cam.position); }
        if (zoomNow > -0.01 && cam.position.length() > w.R - 0.4) cam.position.setLength(w.R - 0.4); }
      w.hull.visible = cam.position.length() > w.R; cam.updateMatrixWorld();
      [...w.list].sort((a, b) => b.g.position.distanceToSquared(cam.position) - a.g.position.distanceToSquared(cam.position)).forEach((p, i, l) => { p.rim.renderOrder = 6 + i / l.length; p.face.renderOrder = 6 + (i + 0.5) / l.length; });
    }
    // frames are drawn only while something moves, then the view rests
    let awake = 0, last = 0, frame = 0, visible = true;
    function wake() { awake = performance.now() + (calm ? 1200 : 20000); if (!frame && alive && visible && !options.still) { last = performance.now(); frame = requestAnimationFrame(loop); } }
    function loop(t) {
      frame = 0; if (!alive || !visible) return; const raw = (t - last) / 1000; last = t; tick(clamp(raw, 0.001, 0.05)); draw();
      if (raw > 0.034 && raw < 0.5) { if (++slow > 25 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.8); slow = 0; size(); } } else slow = Math.max(0, slow - 1);
      if ((performance.now() < awake || playing || flight < 1) && !doc.hidden) frame = requestAnimationFrame(loop);
    }
    const watch = new ResizeObserver(() => { if (!host.clientWidth) return; size(); if (world && stack.length) { arrangeStack(); if (!overview && !held()) flyTo(stackPose(), true); } if (options.still) return; wake(); }); watch.observe(host);
    let themed = "", themeTimer = 0; const themeKey = () => { const c = getComputedStyle(host); return ["--vscode-editor-background", "--vscode-editor-foreground", "--vscode-charts-orange", "--vscode-terminal-ansiCyan", "--vscode-editor-font-family"].map((n) => c.getPropertyValue(n)).join("|") + c.backgroundColor; };
    function repaint() { const m = model, st = stack, v = own; themed = themeKey(); readTheme(); renderer.setClearColor(look.paper, 1); buildSky(); const aside = ["left", "right"].filter((k) => side[k]).map((k) => ({ k, m: side[k].m, top: side[k].topTo })); clearStack(); for (const w of worlds.values()) drop(w.g); worlds.clear(); world = null; if (m) { setModel(m); stack = st; own = v; if (st.length) { enter(st[st.length - 1].method.group);
      for (const o of aside) { const p = windowOf("side" + (o.k === "left" ? 0 : 1), o.m); p.topTo = p.u.top.value = clamp(o.top, 0, Math.max(0, p.source.lines.length - p.n)); p.fresh = false; paintCode(p, true); side[o.k] = p; } settle([], false, false); } } wake(); }
    const themes = new MutationObserver(() => { clearTimeout(themeTimer); themeTimer = setTimeout(() => { if (alive && themeKey() !== themed) repaint(); }, 60); }); for (const el of [doc.documentElement, doc.body]) themes.observe(el, { attributes: true, attributeFilter: ["class", "style", "data-vscode-theme-id"] });
    on(doc, "visibilitychange", () => { if (!doc.hidden) wake(); });
    size(); repaint();

    return {
      setModel, sync, setZoom: (v) => setZoom(v, true),
      overview() { overview = !overview; focus = null; if (world) { arrangeStack(); showVars(); flyTo(overview ? wide() : stackPose(), true); } return overview; },
      /* The sources read since: only a class or a window whose text would change is built again. */
      refresh() { if (world && stack.length) { if (worldKey(world.group) !== world.key) enter(world.group); settle([], false, false); } },
      info: () => world ? { group: world.group.c, plates: world.list.length, hidden: world.hidden } : null,
      pause() { visible = false; }, resume() { visible = true; if (host.clientWidth) size(); wake(); },
      settle() { for (let i = 0; i < 80; i++) tick(0.05); draw(); }, advance(sec) { for (let t = 0; t < sec; t += 0.03) tick(0.03); draw(); },
      dispose() { alive = false; events.abort(); watch.disconnect(); themes.disconnect(); clearTimeout(themeTimer); cancelAnimationFrame(frame); clearStack(); for (const w of worlds.values()) drop(w.g); while (outer.children.length) drop(outer.children[0]); if (skyTarget) skyTarget.dispose(); beauty.dispose(); bl.forEach((b) => { b.a.dispose(); b.b.dispose(); }); strip.dispose(); renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); canvas.remove(); },
    };
  }

  const KEYWORDS = new Set(("ABAP_FALSE ABAP_TRUE ADD AND APPEND APPENDING AS ASCENDING ASSIGN ASSIGNING AT AUTHORITY-CHECK BASE BEGIN BETWEEN BY CALL CASE CATCH CHANGING CHECK CLASS CLASS-DATA CLASS-METHODS CLEANUP CLEAR CLOSE COLLECT COMMIT COMPARING CONCATENATE COND CONDENSE CONSTANTS CONTINUE CONV CORRESPONDING CP CREATE CS CURSOR DATA DEFAULT DEFINITION DELETE DESCENDING DESCRIBE DESTINATION DIV DO DUPLICATES ELSE ELSEIF END ENDAT ENDCASE ENDCLASS ENDDO ENDFORM ENDFUNCTION ENDIF ENDLOOP ENDMETHOD ENDMODULE ENDSELECT ENDTRY ENDWHILE EQ EXCEPTION EXCEPTIONS EXIT EXPORT EXPORTING FETCH FIELD FIELD-SYMBOLS FIELD-SYMBOL FILTER FIND FIRST FOR FORM FREE FROM FUNCTION GE GET GROUP GT HASHED HAVING ID IF IMPLEMENTATION IMPORT IMPORTING IN INDEX INITIAL INNER INSERT INTO IS JOIN KEY LE LEFT LENGTH LET LIKE LINE LINES LOOP LT MESSAGE METHOD METHODS MOD MODIFY MODULE MOVE MOVE-CORRESPONDING NE NEW NEXT NO NOT NULL OCCURRENCES OF ON OPEN OR ORDER OTHERS PERFORM PROGRAM RAISE RAISING RANGE READ RECEIVING REDEFINITION REDUCE REF REFERENCE REFRESH REGEX REPLACE REPORT RESULT RESULTS RETURN RETURNING ROLLBACK ROWS SELECT SET SINGLE SORT SORTED SPLIT STANDARD STATIC SUBMIT SWITCH TABLE TABLES THEN TIMES TO TRANSLATE TRANSPORTING TRY TYPE TYPES UNIQUE UNTIL UP UPDATE USING VALUE VARYING WHEN WHERE WHILE WITH WORK WRITE XSDBOOL").split(" "));

  const api = { mount, routineAt, rowOf, columnAt, arrange, stackOf, stackPlace };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.vertexClass3d = api;
})(typeof window === "undefined" ? globalThis : window);
