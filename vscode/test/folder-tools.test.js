"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const tools = require("../folder-tools");

function fixture(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-local-tools-"));
  const page = {}, asked = [];
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => key === 'logPath' ? root : fallback }) }, ViewColumn: { Beside: 2 }, window: {
    showWarningMessage: options.showWarningMessage || (async (text, details) => { asked.push(text + "\n" + (details?.detail || "")); return options.allow ? "Allow" : undefined; }),
    createWebviewPanel: () => ({ webview: { html: "", onDidReceiveMessage: fn => { page.send = fn; }, postMessage: async () => {} },
      onDidDispose: fn => { page.close = fn; }, dispose: () => page.close(), reveal() {} }) } };
  const steps = [];
  const agent = tools.create(vscode, { cwd: root, reviewAfter: true, onStep: step => steps.push(step), ...options });
  t.after(() => { agent.dispose(); fs.rmSync(root, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(root, "a.txt"), "one\ntwo\n");
  return { root, agent, page, steps, asked };
}
test("repeated edits count actual Unicode changes and local result bytes independently", async t => {
  const { agent, root, steps } = fixture(t);
  fs.writeFileSync(path.join(root, "a.txt"), "a😀 a😀");
  const read = await agent.call("Read", { file_path: "a.txt" });
  await agent.call("Edit", { file_path: "a.txt", old_string: "😀", new_string: "é", replace_all: true });
  await agent.call("Edit", { file_path: "a.txt", old_string: "é", new_string: "😀", replace_all: true });
  const results = steps.filter(step => step.kind === "result");
  assert.equal(results[0].resultBytes, Buffer.byteLength(JSON.stringify(read)));
  assert.deepEqual(results.slice(1).map(step => [step.changeCounts.added, step.changeCounts.removed,
    step.changeCounts.addedBytes, step.changeCounts.removedBytes]), [[2, 2, 4, 8], [2, 2, 8, 4]]);
  await assert.rejects(agent.call("Edit", { file_path: "a.txt", old_string: "missing", new_string: "x" }));
  assert.equal(steps.at(-1).changeCounts, undefined);
});
test("Read without a target reports the missing path and accepts a corrected call", async t => {
  const { agent, steps } = fixture(t);
  for (const args of [{}, { offset: 2 }, { file_path: " " }]) {
    await assert.rejects(agent.call("Read", args), /Read requires a non-empty file_path/);
    assert.equal(steps.at(-1).is_error, true);
  }
  const result = await agent.call("Read", { file_path: "a.txt", offset: 2, limit: 1 });
  assert.equal(result.text, "2: two");
});

test("Edit and Write report an error when the resulting content is unchanged", async t => {
  const { agent, steps } = fixture(t);
  await agent.call("Read", { file_path: "a.txt" });
  await assert.rejects(agent.call("Edit", { file_path: "a.txt", old_string: "one", new_string: "one" }), /No changes/);
  assert.equal(steps.at(-1).is_error, true);
  await assert.rejects(agent.call("Write", { file_path: "a.txt", content: "one\ntwo\n" }), /No changes/);
  assert.equal(steps.at(-1).is_error, true);
  assert.deepEqual(agent.changes(), []);
});

test("Write without a target reports the missing path before preparing a worktree", async t => {
  const { agent, steps } = fixture(t, {
    reviewAfter: false,
    prepareEdit: async () => assert.fail("Invalid Write must not prepare a worktree")
  });
  await assert.rejects(agent.call("Write", { content: "# Test\n" }), /requires a non-empty file_path/);
  assert.equal(steps.at(-1).is_error, true);
});

test("Write measures UTF-8 bytes for inserted, removed and replaced Unicode text", async t => {
  const { agent, steps } = fixture(t);
  await agent.call("Read", { file_path: "a.txt" });
  await agent.call("Write", { file_path: "a.txt", content: "😀é" });
  await agent.call("Write", { file_path: "a.txt", content: "😀" });
  await agent.call("Write", { file_path: "new.txt", content: "é😀" });
  const counts = steps.filter(step => step.kind === "result" && step.name === "Write").map(step => step.changeCounts);
  assert.deepEqual(counts.map(c => [c.added, c.removed, c.addedBytes, c.removedBytes]),
    [[2, 8, 6, 8], [0, 1, 0, 2], [2, 0, 6, 0]]);
  const previews = steps.filter(step => step.kind === "result" && step.name === "Write").map(step => step.changePreview);
  assert.deepEqual(previews[0], { removed: ["one", "two"], added: ["😀é"] });
  assert.deepEqual(previews[2], { removed: [], added: ["é😀"] });
});
test("a Glob pattern ending in / lists folders, not files", async t => {
  const { agent, root } = fixture(t);
  fs.mkdirSync(path.join(root, "docs", "img"), { recursive: true });
  fs.mkdirSync(path.join(root, "src"));
  fs.mkdirSync(path.join(root, "node_modules"));
  fs.writeFileSync(path.join(root, "docs", "x.md"), "x");
  assert.deepEqual((await agent.call("Glob", { pattern: "*/" })).matches, ["docs/", "src/"]);
  assert.deepEqual((await agent.call("Glob", { pattern: "**/" })).matches, ["docs/", "docs/img/", "src/"]);
  assert.deepEqual((await agent.call("Glob", { pattern: "*" })).matches, ["a.txt"]);
});
test("Edit tells the model when VERTEX safely normalizes escaped quotes",async t=>{
 const {agent,root,steps}=fixture(t);
 fs.writeFileSync(path.join(root,"a.txt"),'<span id="folder-name">Folder</span>');
 await agent.call("Read",{file_path:"a.txt"});
 const result=await agent.call("Edit",{file_path:"a.txt",old_string:'<span id=\\"folder-name\\">Folder</span>',new_string:'<a id=\\"folder-name\\">Project</a>'});
  assert.match(result.edit_normalization,/removing literal JSON quote escapes/);
 assert.equal(fs.readFileSync(path.join(root,"a.txt"),"utf8"),'<a id="folder-name">Project</a>');
  assert.deepEqual(steps.filter(step=>step.kind==="result").map(step=>[step.name,step.is_error]),[["Read",false],["Edit",true],["VERTEX Edit retry",false]]);
});
test("a failed VERTEX Edit retry is logged and returned to the model",async t=>{
 let root;const events=[];
 const fixtureResult=fixture(t,{onStep:step=>{events.push(step);if(step.name==="VERTEX Edit retry"&&step.kind==="use")fs.writeFileSync(path.join(root,"a.txt"),"changed meanwhile");}});
 root=fixtureResult.root;
 fs.writeFileSync(path.join(root,"a.txt"),'<span id="folder-name">Folder</span>');
 await fixtureResult.agent.call("Read",{file_path:"a.txt"});
 await assert.rejects(fixtureResult.agent.call("Edit",{file_path:"a.txt",old_string:'<span id=\\"folder-name\\">Folder</span>',new_string:'<a id=\\"folder-name\\">Project</a>'}),/Read the current file before changing it/);
 assert.deepEqual(events.filter(step=>step.kind==="result").map(step=>[step.name,step.is_error]),[["Read",false],["Edit",true],["VERTEX Edit retry",true]]);
});
const tick = () => new Promise(resolve => setImmediate(resolve));

test("a read-only folder turn creates a review copy only on Edit and overlays changed files", async t => {
  const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-lazy-project-"));
  const copy=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-lazy-copy-"));
  t.after(()=>{fs.rmSync(project,{recursive:true,force:true});fs.rmSync(copy,{recursive:true,force:true});});
  fs.writeFileSync(path.join(project,"a.txt"),"before\n");
  fs.writeFileSync(path.join(project,"b.txt"),"original\n");
  let prepared=0;
  const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},
    {cwd:project,projectFolder:project,prepareEdit:async()=>{
      prepared++;
      fs.copyFileSync(path.join(project,"a.txt"),path.join(copy,"a.txt"));
      fs.copyFileSync(path.join(project,"b.txt"),path.join(copy,"b.txt"));
      return {cwd:copy,pendingChanges:async()=>[]};
    }});
  t.after(()=>agent.dispose());
  assert.match((await agent.call("Read",{file_path:"a.txt"})).text,/before/);
  assert.equal(prepared,0);
  await agent.call("Edit",{file_path:"a.txt",old_string:"before",new_string:"after"});
  assert.equal(prepared,1);
  assert.equal(fs.readFileSync(path.join(project,"a.txt"),"utf8"),"before\n");
  assert.match((await agent.call("Read",{file_path:"a.txt"})).text,/after/);
  fs.writeFileSync(path.join(project,"b.txt"),"updated in project\n");
  assert.match((await agent.call("Read",{file_path:"b.txt"})).text,/updated in project/);
  assert.equal((await agent.call("Grep",{pattern:"after",glob:"*.txt"})).matches[0].file,"a.txt");
});
test("review copy line endings do not make a previously read file look stale", async t => {
  const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-lf-project-"));
  const copy=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-crlf-copy-"));
  t.after(()=>{fs.rmSync(project,{recursive:true,force:true});fs.rmSync(copy,{recursive:true,force:true});});
  fs.writeFileSync(path.join(project,"a.txt"),"one\ntwo\n");
  fs.writeFileSync(path.join(copy,"a.txt"),"one\r\ntwo\r\n");
  const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},
    {cwd:project,projectFolder:project,prepareEdit:async()=>({cwd:copy,pendingChanges:async()=>[]})});
  t.after(()=>agent.dispose());
  await agent.call("Read",{file_path:"a.txt"});
  await agent.call("Edit",{file_path:"a.txt",old_string:"one",new_string:"changed"});
  assert.match(fs.readFileSync(path.join(copy,"a.txt"),"utf8"),/^changed/);
});
test("generated VS Code page paths edit their tracked source in the review copy", async t => {
  const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-pages-project-"));
  const copy=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-pages-copy-"));
  t.after(()=>{fs.rmSync(project,{recursive:true,force:true});fs.rmSync(copy,{recursive:true,force:true});});
  const source=path.join("org.vertex.abap.ui","resources","versions.html");
  const generated=path.join("vscode","resources","versions.html");
  fs.mkdirSync(path.dirname(path.join(project,source)),{recursive:true});
  fs.mkdirSync(path.dirname(path.join(project,generated)),{recursive:true});
  fs.mkdirSync(path.dirname(path.join(copy,source)),{recursive:true});
  fs.writeFileSync(path.join(project,source),"original");
  fs.writeFileSync(path.join(project,generated),"stale copy");
  fs.writeFileSync(path.join(copy,source),"original");
  const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},
    {cwd:project,projectFolder:project,prepareEdit:async()=>({cwd:copy,pendingChanges:async()=>[]})});
  t.after(()=>agent.dispose());
  const generatedPath=path.join(project,generated);
  assert.equal((await agent.call("Read",{file_path:generatedPath})).text,"1: original");
  await agent.call("Edit",{file_path:generatedPath,old_string:"original",new_string:"updated"});
  assert.equal(fs.readFileSync(path.join(copy,source),"utf8"),"updated");
  assert.equal(fs.readFileSync(generatedPath,"utf8"),"stale copy");
  assert.equal(agent.changes()[0].file,source.replace(/\\/g,"/"));
});
test("in-place sed prepares the copy before Bash can execute",async t=>{
  const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-sed-project-"));
  const copy=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-sed-copy-"));
  t.after(()=>{fs.rmSync(project,{recursive:true,force:true});fs.rmSync(copy,{recursive:true,force:true});});
  fs.writeFileSync(path.join(project,"a.txt"),"before\n");
  let prepared=0;
  const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},
    {cwd:project,projectFolder:project,shellWithoutAsking:true,prepareEdit:async()=>{
      prepared++;fs.copyFileSync(path.join(project,"a.txt"),path.join(copy,"a.txt"));
      return {cwd:copy,pendingChanges:async()=>[]};
    }});
  t.after(()=>agent.dispose());
  const result=await agent.call("Bash",{command:"sed -i 's/before/after/' '"+path.join(project,"a.txt")+"'",purpose:"command",target:"project"});
  assert.equal(prepared,1);
  assert.equal(result.cwd,fs.realpathSync(copy));
  assert.equal(fs.readFileSync(path.join(project,"a.txt"),"utf8"),"before\n");
});
test("in-place sed cannot edit a folder without a review copy",async t=>{
  const {agent,root}=fixture(t,{reviewAfter:false,allow:true});
  await assert.rejects(agent.call("Bash",{command:"sed -i 's/one/changed/' a.txt"}),/review copy/);
  assert.equal(fs.readFileSync(path.join(root,"a.txt"),"utf8"),"one\ntwo\n");
});

test("successful VSIX build returns compact artifact proof while retaining its log",t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-vsix-proof-"));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,"vscode","vertex-abap-0.9.99.vsix");fs.mkdirSync(path.dirname(file));fs.writeFileSync(file,"archive");
 const result=tools.compactVerifiedVsix({purpose:"build",code:0,verified_vsix_line:"Verified VSIX: "+file,
   output_file:path.join(root,"output.log"),output_bytes:417314,stdout:"noise".repeat(1000),stderr:"warnings",highlights:["noise"]},root);
 assert.deepEqual(result.verified_vsix,{file});
 assert.equal(result.stdout,undefined);assert.equal(result.stderr,undefined);assert.equal(result.output_bytes,417314);
 assert.equal(tools.compactVerifiedVsix({purpose:"build",code:1,verified_vsix_line:"Verified VSIX: "+file,stdout:"failure"},root).stdout,"failure");
});

test("noisy shell commands finish without a buffer limit and their persistent logs can only be read",async t=>{
 const {agent,root}=fixture(t,{allow:true});
 fs.writeFileSync(path.join(root,'noisy.js'),"process.stdout.write('PREFIX\\n'+'x'.repeat(200000)+'\\nSUFFIX\\n');process.stderr.write('diagnostic\\n');");
 const result=await agent.call('Bash',{command:(process.platform==='win32'?'& ':'')+'"'+process.execPath+'" noisy.js'});
 assert.equal(result.code,0);assert.equal(result.output_truncated,true);assert.match(fs.readFileSync(result.output_file,'utf8'),/PREFIX/);
 assert.match((await agent.call('Read',{file_path:result.output_file,limit:1})).text,/PREFIX/);
 await assert.rejects(agent.call('Write',{file_path:result.output_file,content:'replace'}),/read-only/i);
 const second=tools.create({window:{},workspace:{getConfiguration:()=>({get:(key,fallback)=>key==='logPath'?root:fallback})}},{cwd:root});t.after(()=>second.dispose());
 assert.match((await second.call('Read',{file_path:result.output_file,limit:1})).text,/PREFIX/);
 fs.rmSync(path.dirname(result.output_file),{recursive:true,force:true});
});

test("common tools search, page, edit and create files, and log every step", async t => {
  const { agent, root, steps } = fixture(t);
  assert.deepEqual((await agent.call("Glob", { pattern: "**/*.txt" })).matches, ["a.txt"]);
  assert.equal((await agent.call("Grep", { pattern: "TWO", ignore_case: true })).matches[0].line, 2);
  await assert.rejects(agent.call("Edit", { file_path: "a.txt", old_string: "one", new_string: "new" }), /Read the current/);
  assert.equal((await agent.call("Read", { file_path: "a.txt", offset: 2, limit: 1 })).text, "2: two");
  await agent.call("Edit", { file_path: "a.txt", old_string: "one", new_string: "new" });
  await agent.call("Write", { file_path: "sub/new.js", content: "export const x = 1;" });
  assert.equal(fs.readFileSync(path.join(root, "a.txt"), "utf8"), "new\ntwo\n");
  assert.deepEqual(agent.changes().map(c => [c.file, c.before, c.after, c.status]), [
    ["a.txt", "one\ntwo\n", "new\ntwo\n", "changed"], ["sub/new.js", "", "export const x = 1;", "added"]
  ]);
  assert.ok(steps.some(step => step.is_error));
  assert.equal(steps.filter(step => step.kind === "use").length, 6);
  assert.equal(steps.filter(step => step.kind === "result").length, 6);
});

test("local paths cannot escape, access .git or follow directory links", async t => {
  const { agent, root } = fixture(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-outside-"));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, "secret.txt"), "untouched");
  for (const file_path of ["../outside.txt", path.join(outside, "secret.txt"), ".git/config", "a.txt:stream"]) {
    await assert.rejects(agent.call("Write", { file_path, content: "bad" }), /outside|metadata|streams/);
  }
  fs.symlinkSync(outside, path.join(root, "link"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(agent.call("Read", { file_path: "link/secret.txt" }), /Symbolic/);
  await assert.rejects(agent.call("Write", { file_path: "link/new.txt", content: "bad" }), /Symbolic/);
  assert.equal(fs.existsSync(path.join(outside, "new.txt")), false);
  assert.deepEqual((await agent.call("Glob", { pattern: "**" })).matches, ["a.txt"]);
});

test("stale edits are rejected and concurrent mutations are serialized", async t => {
  const { agent, root } = fixture(t);
  await agent.call("Read", { file_path: "a.txt" });
  fs.writeFileSync(path.join(root, "a.txt"), "user edit");
  await assert.rejects(agent.call("Write", { file_path: "a.txt", content: "lost" }), /changed/);
  await agent.call("Read", { file_path: "a.txt" });
  await Promise.all([
    agent.call("Edit", { file_path: "a.txt", old_string: "user", new_string: "first" }),
    agent.call("Edit", { file_path: "a.txt", old_string: "first", new_string: "second" })
  ]);
  assert.equal(fs.readFileSync(path.join(root, "a.txt"), "utf8"), "second edit");
});

test("outside Git, a write waits for review; cancellation or concurrent user edits prevent it", async t => {
  const { agent, root, page } = fixture(t, { reviewAfter: false });
  await agent.call("Read", { file_path: "a.txt" });
  const request = agent.call("Edit", { file_path: "a.txt", old_string: "one", new_string: "approved" });
  await tick();
  assert.equal(fs.readFileSync(path.join(root, "a.txt"), "utf8"), "one\ntwo\n");
  await page.send({ action: "apply", approved: ["f1"], declined: [] });
  await request;
  assert.equal(fs.readFileSync(path.join(root, "a.txt"), "utf8"), "approved\ntwo\n");
  const next = agent.call("Write", { file_path: "a.txt", content: "overwrite" });
  await tick();
  fs.writeFileSync(path.join(root, "a.txt"), "user");
  await page.send({ action: "apply", approved: ["f2"], declined: [] });
  await assert.rejects(next, /changed while waiting/);
  const pending = agent.call("Write", { file_path: "new.txt", content: "cancelled" });
  await tick(); agent.dispose();
  await assert.rejects(pending, /no longer active/);
  assert.equal(fs.existsSync(path.join(root, "new.txt")), false);
});

test("shell commands require permission and never execute after denial", async t => {
  const { agent, root } = fixture(t);
  await assert.rejects(agent.call("Bash", { command: "echo forbidden" }), /denied/);
  agent.dispose();
  await assert.rejects(agent.call("Write", { file_path: "new.txt", content: "bad" }), /no longer active/);
  assert.equal(fs.existsSync(path.join(root, "new.txt")), false);
});

test("a late Allow cannot start Bash after the model request has ended", async t => {
  let allow, shown;
  const waiting = new Promise(resolve => { shown = resolve; });
  const { agent, root } = fixture(t, { showWarningMessage: () => { shown(); return new Promise(resolve => { allow = resolve; }); } });
  const marker = path.join(root, "stale.txt");
  const command = process.platform === "win32" ? "Set-Content -LiteralPath stale.txt -Value stale" : "printf stale > stale.txt";
  const pending = agent.call("Bash", { command });
  await waiting;
  assert.equal(agent.closeApprovals(), 1);
  await assert.rejects(pending, /model request ended/);
  await agent.settled();
  allow("Allow");
  await tick();
  assert.equal(fs.existsSync(marker), false);
});

test("non-ASCII reads stay below the model tool-result byte budget", async t => {
  const { agent, root } = fixture(t);
  fs.writeFileSync(path.join(root, "unicode.txt"), ("界".repeat(1000) + "\n").repeat(100));
  const result = await agent.call("Read", { file_path: "unicode.txt", limit: 500 });
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 24000);
  assert.ok(result.next_offset > 1);
});

test("approved commands run in the selected folder and report failed exits", async t => {
  const { agent, root, steps } = fixture(t, { allow: true });
  const result = await agent.call("Bash", { command: process.platform === "win32" ? "(Get-Location).Path" : "pwd" });
  assert.equal(result.code, 0);
  assert.equal(fs.realpathSync(result.stdout.trim()), fs.realpathSync(root));
  assert.equal((await agent.call("Bash", { command: "exit 7" })).code, 7);
  assert.equal(steps.at(-1).is_error, true);
});

test("Windows shell parsing failure explains that Git did not run", {skip:process.platform!=='win32'}, async t => {
 const {agent}=fixture(t,{allow:true});
 const result=await agent.call('Bash',{command:'git --version && git --version'});
 assert.notEqual(result.code,0);assert.match(result.hint,/Git did not run/);
});

test('environment identifies the executing host and separates bundled runtime from PATH', () => {
 const text=tools.environment('test folder');
 const data=JSON.parse(text.slice(text.indexOf('{')));
 assert.equal(data.platform,process.platform);assert.equal(data.architecture,process.arch);
 assert.equal(data.workingDirectory,'test folder');assert.equal(data.cwdAlreadySelected,true);
 assert.match(data.dependencyStatus,/not verified/);assert.match(data.dependencyStatus,/does not imply node is on PATH/);
 assert.equal(tools.environment('').includes('"workingDirectory":null'),true);
 assert.equal(text.includes(process.env.PATH||'impossible env value'),false);
});

test('commands default to the copy, builds default to the real project, and explicit targets report their actual cwd',async t=>{
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-real-project-'));
 const elsewhere=fs.mkdtempSync(path.join(os.tmpdir(),'vertex requested folder '));
 t.after(()=>{fs.rmSync(project,{recursive:true,force:true});fs.rmSync(elsewhere,{recursive:true,force:true});});
 const {agent,root,asked,steps}=fixture(t,{projectFolder:project,shellWithoutAsking:true,allow:true,pendingChanges:async()=>[{file:'unapplied.txt'}]});
 const command=process.platform==='win32'?'(Get-Location).Path':'pwd';
 const diagnostic=await agent.call('Bash',{command,purpose:'command'});
 assert.equal(diagnostic.cwd,fs.realpathSync(root));assert.equal(diagnostic.target,'working_copy');assert.equal(asked.length,0);
 await assert.rejects(agent.call('Bash',{command,purpose:'build'}),/unapplied working-copy edits/);
 assert.equal(asked.length,0);
 const projectCommand=await agent.call('Bash',{command,purpose:'command',target:'project'});
 assert.equal(projectCommand.cwd,fs.realpathSync(project));assert.equal(projectCommand.target,'project');
 assert.deepEqual(projectCommand.unapplied_changes,['unapplied.txt']);assert.match(projectCommand.warning,/unapplied/);
 assert.equal(asked.length,0);
 const copyBuild=await agent.call('Bash',{command,purpose:'build',target:'working_copy'});
 assert.equal(copyBuild.cwd,diagnostic.cwd);assert.equal(asked.length,0);
 const custom=await agent.call('Bash',{command,purpose:'build',target:'directory',directory:elsewhere});
 assert.equal(custom.cwd,fs.realpathSync(elsewhere));assert.equal(fs.realpathSync(custom.stdout.trim()),custom.cwd);assert.equal(custom.target,'directory');assert.equal(asked.length,1);
 assert.equal(steps.filter(step=>step.kind==='use').at(-1).input.cwd,custom.cwd);
 fs.writeFileSync(path.join(project,'source.txt'),'real source');
 // A file the working copy has not changed is read from the project itself; no other folder is.
 assert.match((await agent.call('Read',{file_path:path.join(project,'source.txt')})).text,/real source/);
 fs.writeFileSync(path.join(elsewhere,'other.txt'),'not of the project');
 await assert.rejects(agent.call('Read',{file_path:path.join(elsewhere,'other.txt')}),/outside/);
 for(const args of [{target:'unknown'},{target:'directory'},{target:'directory',directory:'relative'},{target:'project',directory:elsewhere},{purpose:'unknown'}])await assert.rejects(agent.call('Bash',{command,...args}),/target|purpose|directory/);
});

test('Bash log and execution use the resolved working-copy target after review begins',async t=>{
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-command-project-'));
 const copy=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-command-copy-'));
 t.after(()=>{fs.rmSync(project,{recursive:true,force:true});fs.rmSync(copy,{recursive:true,force:true});});
 fs.writeFileSync(path.join(project,'source.txt'),'original\n');
 let prepared=0;
 const steps=[];
 const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},
  {cwd:project,projectFolder:project,shellWithoutAsking:true,onStep:step=>steps.push(step),prepareEdit:async()=>{
   prepared++;
   fs.copyFileSync(path.join(project,'source.txt'),path.join(copy,'source.txt'));
   return {cwd:copy,pendingChanges:async()=>[]};
  }});
 t.after(()=>agent.dispose());
 await agent.call('Read',{file_path:'source.txt'});
 await agent.call('Edit',{file_path:'source.txt',old_string:'original',new_string:'review copy'});
 const command=process.platform==='win32'?'(Get-Location).Path':'pwd';
 const result=await agent.call('Bash',{command,purpose:'command',target:'working_copy'});
 const use=steps.filter(step=>step.kind==='use'&&step.name==='Bash').at(-1);
 assert.equal(result.cwd,fs.realpathSync(copy));
 assert.equal(use.input.cwd,fs.realpathSync(copy));
 assert.equal(use.input.target,'working_copy');
 assert.equal(fs.realpathSync(result.stdout.trim()),fs.realpathSync(copy));
 assert.equal(prepared,1);
});

test('a build denied in the real project never executes when autoapproval is off',async t=>{
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-build-denied-'));
 t.after(()=>fs.rmSync(project,{recursive:true,force:true}));
 const {agent,asked}=fixture(t,{projectFolder:project,shellWithoutAsking:false,allow:false});
 await assert.rejects(agent.call('Bash',{command:'exit 0',purpose:'build'}),/denied/);
 assert.equal(asked.length,1);assert.ok(asked[0].includes(fs.realpathSync(project)));
});

test('autoapproval covers project builds and commands before a review copy exists, not external directories',async t=>{
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-auto-project-'));
 const elsewhere=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-auto-external-'));
 t.after(()=>{fs.rmSync(project,{recursive:true,force:true});fs.rmSync(elsewhere,{recursive:true,force:true});});
 for(const reviewAfter of [false,true]){
  const {agent,asked}=fixture(t,{projectFolder:project,shellWithoutAsking:true,reviewAfter,allow:false});
  for(const args of [{purpose:'command'},{purpose:'build'},{purpose:'artifact'},{purpose:'command',target:'project'},{purpose:'command',target:'directory',directory:project}]){
   const result=await agent.call('Bash',{command:'exit 0',...args});
   assert.equal(result.code,0);assert.equal(asked.length,0);
  }
  await assert.rejects(agent.call('Bash',{command:'exit 0',purpose:'command',target:'directory',directory:elsewhere}),/denied/);
  assert.equal(asked.length,1);
 }
 const {agent,asked}=fixture(t,{cwd:project,projectFolder:project,reviewAfter:false,shellWithoutAsking:true,allow:false});
 assert.equal((await agent.call('Bash',{command:'exit 0',purpose:'build'})).code,0);
 assert.equal(asked.length,0);
});

test('an ignored binary build output can be transferred to the project without source review',async t=>{
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-artifact-target-'));
 t.after(()=>fs.rmSync(project,{recursive:true,force:true}));
 const {agent,root}=fixture(t,{projectFolder:project,allow:true});
 fs.writeFileSync(path.join(root,'example.zip'),Buffer.from([0,1,2,255]));
 fs.writeFileSync(path.join(project,'copy-artifact.js'),"require('fs').copyFileSync(process.argv[2],'example.zip');");
 const prefix=process.platform==='win32'?'& ':'';
 const result=await agent.call('Bash',{purpose:'artifact',command:prefix+'"'+process.execPath+'" copy-artifact.js "'+path.join(root,'example.zip')+'"'});
 assert.equal(result.code,0,result.stderr);assert.equal(result.target,'project');
 assert.deepEqual(fs.readFileSync(path.join(project,'example.zip')),fs.readFileSync(path.join(root,'example.zip')));
});

test('project rules are supplied in full with inherited rules before nearer rules; incomplete reads are explicit',t=>{
 const {root}=fixture(t),sub=path.join(root,'src');fs.mkdirSync(sub);
 const text=Array.from({length:620},(_,i)=>'rule '+i).join('\n');
 fs.writeFileSync(path.join(root,'AGENTS.md'),text);fs.writeFileSync(path.join(sub,'CLAUDE.md'),'Nested rule');
 const rules=tools.projectRules(sub,root);
 assert.equal(rules.length,2);assert.equal(rules[0].text,text);assert.equal(rules[0].complete,true);assert.equal(rules[1].text,'Nested rule');
 fs.writeFileSync(path.join(root,'AGENTS.md'),'x'.repeat(65537));
 const large=tools.projectRules(sub,root)[0];assert.equal(large.complete,false);assert.equal(large.text,undefined);assert.match(large.error,/complete file in pages/);
 assert.throws(()=>tools.projectRules(path.dirname(root),root),/outside/);
});
test("Grep rejects binaries whatever their first bytes and leaves the generated resources copy out", async t => {
  const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-grep-scan-"));
  t.after(()=>fs.rmSync(project,{recursive:true,force:true}));
  fs.mkdirSync(path.join(project,"org.vertex.abap.ui","resources"),{recursive:true});
  fs.mkdirSync(path.join(project,"vscode","resources"),{recursive:true});
  fs.writeFileSync(path.join(project,"org.vertex.abap.ui","resources","page.html"),"<p>needle</p>\n");
  fs.writeFileSync(path.join(project,"vscode","resources","page.html"),"<p>needle</p>\n");
  fs.writeFileSync(path.join(project,"source.txt"),"needle\n");
  // Caught by the 8 KB prefix probe, and caught only by the full read: both stay out of the result.
  fs.writeFileSync(path.join(project,"early.bin"),Buffer.concat([Buffer.from([0]),Buffer.from("needle\n".repeat(2000))]));
  fs.writeFileSync(path.join(project,"late.bin"),Buffer.concat([Buffer.from("text\n".repeat(3000)),Buffer.from([0]),Buffer.from("needle\n")]));
  const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},{cwd:project,projectFolder:project});
  t.after(()=>agent.dispose());
  const grep=await agent.call("Grep",{pattern:"needle"});
  assert.deepEqual(grep.matches.map(item=>item.file.split(path.sep).join("/")).sort(),
    ["org.vertex.abap.ui/resources/page.html","source.txt"]);
  assert.equal(grep.truncated,false);
  const listed=await agent.call("Glob",{pattern:"**/page.html"});
  assert.deepEqual(listed.matches,["org.vertex.abap.ui/resources/page.html"]);
});

test("a search stopped by the result limit names the file it reached", async t => {
  const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-grep-bound-"));
  t.after(()=>fs.rmSync(project,{recursive:true,force:true}));
  for(let index=0;index<120;index++) fs.writeFileSync(path.join(project,"file-"+String(index).padStart(3,"0")+".txt"),"needle one");
  const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},{cwd:project,projectFolder:project});
  t.after(()=>agent.dispose());
  const grep=await agent.call("Grep",{pattern:"needle"});
  assert.equal(grep.truncated,true);
  assert.equal(grep.matches.length,100);
  assert.ok(grep.truncated_note.startsWith("Stopped at file-099.txt on the result limit."),grep.truncated_note);
  assert.ok(grep.truncated_note.includes("were not examined"),grep.truncated_note);
});

test("a search that spends its byte budget says the rest of the project is unsearched", async t => {
  const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-grep-budget-"));
  t.after(()=>fs.rmSync(project,{recursive:true,force:true}));
  const bulk=Buffer.alloc(2*1000*1000,0x61);
  for(let index=0;index<17;index++) fs.writeFileSync(path.join(project,"bulk-"+String(index).padStart(2,"0")+".txt"),bulk);
  fs.writeFileSync(path.join(project,"zz-last.txt"),"needle");
  const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},{cwd:project,projectFolder:project});
  t.after(()=>agent.dispose());
  const grep=await agent.call("Grep",{pattern:"needle"});
  assert.equal(grep.truncated,true);
  assert.deepEqual(grep.matches,[]);
  assert.ok(grep.truncated_note.startsWith("Stopped at bulk-16.txt after reading 32 MB of text."),grep.truncated_note);
});

for (const [title, stop] of [["a timeout", null], ["a stopped request", agent => agent.dispose()]]) {
  test(title + " ends the whole pipeline of a command, not only its shell", { skip: process.platform === "win32" }, async t => {
    const project=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-bash-group-"));
    t.after(()=>fs.rmSync(project,{recursive:true,force:true}));
    const agent=tools.create({workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback})}},
      {cwd:project,projectFolder:project,shellWithoutAsking:true});
    t.after(()=>agent.dispose());
    const started=Date.now();
    const run=agent.call("Bash",{command:"sleep 12 | cat",purpose:"command",target:"project",description:"Slow pipeline",timeout:stop?60000:1000}).catch(error=>({error:error.message}));
    if(stop)setTimeout(()=>stop(agent),700);
    const result=await run;
    assert.ok(Date.now()-started<8000,"took "+(Date.now()-started)+" ms");
    assert.match(String(result.error),stop?/stopped|no longer active/:/timed out after 1000 ms/);
    await agent.settled();
    assert.equal(agent.pending(),0);
  });
}
