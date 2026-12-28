"use strict";
// Git History of a local folder: its commits as a table in a window of its own, beside the Tools window,
// as Session Logs opens. Read with `git log` in that folder; a folder outside a git repository says so.
const { execFile } = require("child_process");
const crypto = require("crypto");
const gitDialogs = require("./git-dialogs");

const SEP = "\x1f", END = "\x1e";
const SMALL_DIFF_LINES = 30;

async function readCommits(folder, filter = {}) {
  // Only hashes and dates for numbering/months; load descriptions for visible rows only.
  const index = (await git(folder, ["log", "--date=iso-strict", "--pretty=format:%H" + SEP + "%ad" + SEP + "%an" + END, "--", "."]))
    .split(END).map(line => line.replace(/^\r?\n/, "")).filter(Boolean).map(line => {
      const [hash, date, author] = line.split(SEP); return { hash, date, author };
    });
  index.forEach((entry, i) => { entry.number = index.length - i; });
  const refs = new Map();
  const refText = await git(folder, ["for-each-ref", "--format=%(objectname)" + SEP + "%(refname:short)", "refs/heads", "refs/remotes"]);
  for (const line of refText.split(/\r?\n/).filter(Boolean)) {
    const [hash, name] = line.split(SEP);
    if (!name || name.endsWith("/HEAD")) continue;
    if (!refs.has(hash)) refs.set(hash, []);
    refs.get(hash).push(name);
  }
  index.forEach(entry => { entry.branches = refs.get(entry.hash) || []; });
  
  // Mark unpushed commits: those present locally but not in the tracked remote branch.
  let unpushedHashes = new Set();
  try {
    const currentBranch = (await git(folder, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
    if (currentBranch && currentBranch !== "HEAD") {
      const upstream = (await git(folder, ["rev-parse", "--abbrev-ref", currentBranch + "@{upstream}"])).trim();
      if (upstream) {
        const unpushedLog = await git(folder, ["log", upstream + "..HEAD", "--pretty=format:%H"]);
        unpushedHashes = new Set(unpushedLog.split("\n").map(h => h.trim()).filter(Boolean));
      }
    }
  } catch (_) {
    // Without an upstream, commits absent from every known remote are still local.
    const local = await git(folder, ["log", "HEAD", "--not", "--remotes", "--pretty=format:%H"]);
    unpushedHashes = new Set(local.split("\n").map(h => h.trim()).filter(Boolean));
  }
  index.forEach(entry => { entry.unpushed = unpushedHashes.has(entry.hash); });
  
  const valid = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  const from = valid(filter.from), to = valid(filter.to);
  const byAuthor = filter.author ? index.filter(entry => entry.author === filter.author) : index;
  const selected = from || to ? byAuthor.filter(entry => {
    const day = entry.date.slice(0, 10); return (!from || day >= from) && (!to || day <= to);
  }) : byAuthor.slice(0, 10);
  const details = await readCommitDetails(folder, selected);
  const commits = selected.map(entry => ({ ...details.get(entry.hash), number: entry.number, unpushed: entry.unpushed, branches: entry.branches }));
  commits.branch = (await git(folder, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => "")).trim();
  commits.months = [...new Set(index.map(entry => entry.date.slice(0, 7)))].sort().reverse();
  commits.authors = [...new Set(index.map(entry => entry.author))].sort((a,b)=>a.localeCompare(b));
  commits.timeline = index.map(({hash,date,author}) => ({hash,day:date.slice(0,10),author}));
  return commits;
}

async function readCommitDetails(folder, entries) {
  const details = new Map();
  for (let i = 0; i < entries.length; i += 100) {
    const text = await git(folder, ["log", "--no-walk=unsorted", "--date=iso-strict", "--pretty=format:%H" + SEP + "%h" + SEP + "%ad" + SEP + "%an" + SEP + "%s" + SEP + "%b" + END,
      ...entries.slice(i, i + 100).map(entry => entry.hash), "--"]);
    for (const line of text.split(END).map(line => line.replace(/^\r?\n/, "")).filter(Boolean)) {
      const [hash, short, date, author, subject, ...body] = line.split(SEP);
      details.set(hash, { hash, short, date, author, subject, description: body.join(SEP).trimEnd() });
    }
  }
  return details;
}

function git(folder, args, encoding = "utf8", signal) {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd: folder, encoding, signal, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error) { reject(new Error(String(stderr || error.message).trim() || "git " + args[0] + " failed")); return; }
      resolve(stdout);
    });
  });
}

/* The files a commit changed inside FOLDER, each with its text before and after. A file that holds a NUL byte is
   binary and gets no line diff. */
async function readCommitChanges(folder, hash, onlyFile) {
  if (!/^[0-9a-f]{7,64}$/i.test(String(hash))) throw new Error("Not a commit: " + hash);
  const parent = (await git(folder, ["rev-list", "--parents", "-n", "1", hash])).trim().split(/\s+/)[1] || "";
  const revisions = onlyFile && parent ? [parent, hash] : [hash];
  const paths = onlyFile ? [":(literal)" + onlyFile] : ["."];
  const list = (await git(folder, ["diff-tree", "-r", "--root", "--no-commit-id", "--relative", "--no-renames", "--name-status", "-z", ...revisions, "--", ...paths])).split("\0").filter(Boolean);
  const show = async (rev, file) => { const b = await git(folder, ["show", rev + ":./" + file], "buffer"); return b.includes(0) ? null : b.toString("utf8"); };
  const changes = [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    const status = list[i][0], file = list[i + 1];
    const before = status === "A" || !parent ? "" : await show(parent, file);
    const after = status === "D" ? "" : await show(hash, file);
    changes.push({ file, status, binary: before === null || after === null, before: before || "", after: after || "" });
  }
  await markGenerated(folder, changes);
  return changes;
}

async function readDayFiles(folder, entries) {
  const files = new Map();
  for (const { hash, author } of entries) {
    const parent = (await git(folder, ["rev-list", "--parents", "-n", "1", hash])).trim().split(/\s+/)[1];
    const stats = await git(folder, ["diff-tree", "-r", "--root", "--no-commit-id", "--relative", "--no-renames", "--numstat", "-z", ...(parent ? [parent, hash] : [hash]), "--", "."]);
    for (const record of stats.split("\0").filter(Boolean)) {
      const [, added, removed, file] = /^([^\t]+)\t([^\t]+)\t([\s\S]+)$/.exec(record);
      if (!files.has(file)) files.set(file, []);
      files.get(file).push({hash,author,added,removed});
    }
  }
  return [...files].sort(([a], [b]) => a.localeCompare(b));
}

async function readLineTotals(folder, entries, cache, signal, onProgress) {
  const missing = entries.filter(entry => !cache.has(entry.hash));
  for (let i = 0; i < missing.length; i += 25) {
    const hashes = missing.slice(i, i + 25).map(entry => entry.hash);
    const output = await git(folder, ["log", "--no-walk=unsorted", "--root", "--diff-merges=first-parent",
      "--no-renames", "--no-ext-diff", "--no-textconv", "--pretty=format:%x00%H%x00", "--numstat", "-z",
      ...hashes, "--", "."], "utf8", signal);
    const batch = new Map(hashes.map(hash => [hash, { hash, added: 0, removed: 0 }]));
    let current;
    for (const record of output.split("\0")) {
      if (/^[0-9a-f]{40,64}$/.test(record)) {
        current = batch.get(record);
      } else {
        const match = /^\n?(\d+)\t(\d+)\t/.exec(record);
        if (!current || !match) continue;
        current.added += Number(match[1]);
        current.removed += Number(match[2]);
      }
    }
    for (const [hash, total] of batch) cache.set(hash, total);
    onProgress(entries.length - missing.length + i + hashes.length, entries.length);
  }
  return entries.map(entry => cache.get(entry.hash));
}

async function readStatPatch(folder, hash, file) {
  const parent = (await git(folder, ["rev-list", "--parents", "-n", "1", hash])).trim().split(/\s+/)[1];
  const revisions = parent ? [parent, hash] : [hash];
  const patch = await git(folder, ["diff-tree", "-r", "--root", "--no-commit-id", "--relative", "--no-renames",
    "--no-color", "--no-ext-diff", "--no-textconv", "--unified=2", ...revisions, "--", ":(literal)" + file]);
  const start = patch.indexOf("\n@@ ");
  if (start < 0 || patch.length - start > 12000) return "";
  const preview = patch.slice(start + 1).replace(/\r?\n$/, "");
  const changes = preview.split("\n").filter(line => line.startsWith("+") || line.startsWith("-"));
  return changes.length <= SMALL_DIFF_LINES ? preview : "";
}

/* Compare the working folder with HEAD, including staged and untracked files. */
async function readWorkingChanges(folder) {
  const fs = require("fs/promises"), path = require("path");
  const list = (await git(folder, ["diff", "HEAD", "--no-renames", "--relative", "--name-status", "-z", "--", "."])).split("\0").filter(Boolean);
  const untracked = (await git(folder, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."])).split("\0").filter(Boolean);
  const entries = new Map();
  for (let i = 0; i + 1 < list.length; i += 2) entries.set(list[i + 1], list[i][0]);
  for (const file of untracked) entries.set(file, "A");
  const changes = [];
  for (const [file, status] of entries) {
    const before = status === "A" ? Buffer.alloc(0) : await git(folder, ["show", "HEAD:./" + file], "buffer");
    let after = Buffer.alloc(0);
    try {
      const filename = path.join(folder, file), stat = await fs.lstat(filename);
      if (stat.isDirectory()) continue; // Submodule contents have their own history.
      after = stat.isSymbolicLink() ? Buffer.from(await fs.readlink(filename)) : await fs.readFile(filename);
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    if (before.equals(after) && status === "M") continue;
    changes.push({ file, status: status === "A" ? "A" : after.length === 0 && status === "D" ? "D" : status,
      digest: crypto.createHash("sha256").update(before).update("\0").update(after).digest("hex"), afterDigest: crypto.createHash("sha256").update(after).digest("hex"),
      binary: before.includes(0) || after.includes(0), before: before.toString("utf8"), after: after.toString("utf8") });
  }
  await markGenerated(folder, changes);
  return changes;
}

/* Files the repository marks generated (.gitattributes linguist-generated): a copy or bundle of sources that sit
   elsewhere. Their diff only repeats those sources, so the review snapshot names them instead of showing it. */
async function markGenerated(folder, changes) {
  const files = changes.map(c => c.file);
  for (let i = 0; i < files.length; i += 200) {
    let out = "";
    try { out = await git(folder, ["check-attr", "-z", "linguist-generated", "--", ...files.slice(i, i + 200)]); } catch { return changes; }
    const parts = out.split("\0");
    for (let j = 0; j + 2 < parts.length; j += 3) {
      if (parts[j + 2] === "true" || parts[j + 2] === "set") { const c = changes.find(x => x.file === parts[j]); if (c) c.generated = true; }
    }
  }
  return changes;
}

let commitPanels = new Map();
const reviewSnapshots = new Map();

// The exact snapshot rendered by the visible Git review, not a fresh git read.
function reviewContext() {
  return [...reviewSnapshots].reverse().find(([panel]) => panel.visible)?.[1] || null;
}

function reviewSnapshot(changes, title, folder, limit = 180000) {
  const review = require("./code-review");
  // Code before documentation: when the snapshot is cut at LIMIT, prose is what is lost, not a program change.
  const prose = c => /\.(?:md|markdown|txt|rst|adoc)$/i.test(c.file);
  changes = changes.filter(c => !c.binary).map((c, i) => ({ c, i })).sort((x, y) => prose(x.c) - prose(y.c) || x.i - y.i).map(x => x.c);
  const manifest = changes.map(c => c.status + " " + c.file + (c.generated ? " (generated)" : "")).join("\n");
  const generated = changes.filter(c => c.generated);
  const sections = changes.filter(c => !c.generated).map(c => {
    const header = c.status + " " + c.file;
    if (c.binary) return header + "\nBinary file; no text diff.";
    const blocks = review.askContext(review.hunks(c.before, c.after), null, c.after, "local", c.file).blocks;
    return header + "\n" + JSON.stringify(blocks);
  });
  const text = title + "\nFolder: " + folder + "\nFiles:\n" + manifest
    + (generated.length ? "\n\nGenerated files (marked linguist-generated in .gitattributes): copies or bundles rebuilt from sources elsewhere in the repository. Their diff is omitted; a change here repeats its sources and is not a new feature by itself:\n" + generated.map(c => c.status + " " + c.file).join("\n") : "")
    + "\n\nChanged blocks (before = removed, after = added; context_before/context_after = unchanged):\n" + sections.join("\n\n");
  const truncated = text.length > limit;
  return { title, folder, file_count: changes.length, truncated,
    text: truncated ? text.slice(0, Math.max(0, limit - 50)) + "\n[Git review context truncated]" : text };
}
/* A commit of the history on VERTEX's review page, read only: ASK AI on a block, a file or the whole commit. */
// Per folder for this session: whether the hidden extensions are shown on the Uncommitted changes page.
const showHidden=new Map();
function jevContext(files,message,title,task="") {
  const review=require("./code-review"),scope=message.scope==="review"?"review":message.scope==="file"?"file":"block";
  const selected=scope==="review"?files:files.filter(item=>item.id===message.file);
  if(!selected.length||scope==="block"&&!Number.isInteger(message.hunk))return null;
  const blocks=selected.filter(item=>!item.binary).flatMap(item=>review.askContext(item.parts,scope==="block"?[message.hunk]:null,item.after,"local",item.path).blocks.map(block=>({...block,file:item.path})));
  return {scope,object:scope==="review"?title:selected[0].path,blocks,task};
}
async function openCommit(vscode, folder, commit) {
  try{return await openCommitReview(vscode,folder,commit);}
  catch(error){
    const key=folder+"|"+(commit.working===true?"working":commit.hash)+(commit.file?"|"+commit.file:""),view=commitPanels.get(key);
    if(view)view.webview.html=require('./code-review').waitingHtml(commit.working===true?'Uncommitted changes':'Commit '+commit.short,error.message,true);
    throw error;
  }
}
async function openCommitReview(vscode, folder, commit) {
  const working = commit.working === true;
  const key = folder + "|" + (working ? "working" : commit.hash) + (commit.file ? "|" + commit.file : "");
  if (commitPanels.has(key)) {
    commitPanels.get(key).reveal(vscode.ViewColumn.Active);
    return;
  }
  const path = require("path"), review = require("./code-review");
  const title = working ? "Uncommitted changes" : "Commit " + commit.short + (commit.file ? " · " + path.basename(commit.file) : "");
  const panel = vscode.window.createWebviewPanel("vertex.commitReview", title, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  require("./ai-availability").attach(panel);
  let disposed=false,untrackLinks=()=>{};
  commitPanels.set(key,panel);
  panel.onDidDispose(()=>{disposed=true;untrackLinks();if(commitPanels.get(key)===panel)commitPanels.delete(key);reviewSnapshots.delete(panel);});
  panel.webview.html=review.waitingHtml(title,"Reading files and preparing the diff…");
  let changes,expectedHead;
  try{
    changes=working?await readWorkingChanges(folder):await readCommitChanges(folder,commit.hash,commit.file);
    if(!changes.length&&!working)throw new Error("Commit "+commit.short+" changed nothing in this folder.");
    expectedHead=working?(await git(folder,["rev-parse","HEAD"])).trim():"";
  }catch(error){if(disposed)return;panel.webview.html=review.waitingHtml(title,error.message,true);throw error;}
  if(disposed)return;
  const makeFiles = changes => changes.map((c, i) => ({ id: "f" + (i + 1), path: c.file, label: path.basename(c.file), binary: c.binary,
    kind: c.status === "A" ? "new" : c.status === "D" ? "deleted" : "changed",
    openInEditor: c.status === "A" && !c.binary && (c.after.length>256*1024 || c.after.split('\n').length>1000),
    parts: c.binary ? [] : review.hunks(c.before, c.after), before:c.before, after: c.after, abap: /\.abap$/i.test(c.file) }));
  // Files of the hidden extensions (vertex.git.hiddenExtensions, .md and .log by default) are left out of the
  // page and of the AI snapshot until "Show" is on; the commit still takes every change.
  const hiddenExts=()=>{const list=vscode.workspace?.getConfiguration?vscode.workspace.getConfiguration("vertex.git",vscode.Uri?.file?vscode.Uri.file(folder):undefined).get("hiddenExtensions",["md","log"]):["md","log"];
    return (Array.isArray(list)?list:[]).map(x=>String(x).trim().replace(/^\*?\./,"").toLowerCase()).filter(Boolean);};
  const isHidden=file=>working&&hiddenExts().includes(path.extname(file).slice(1).toLowerCase());
  const visible=()=>showHidden.get(folder)?changes:changes.filter(c=>!isHidden(c.file));
  const hiddenCount=()=>changes.filter(c=>isHidden(c.file)).length;
  let files = makeFiles(visible());
  require("./review-jev").bind(vscode,panel,async message=>{
    const context=jevContext(files,message,title);
    if(!context)return null;
    if(message._topicTask===undefined){
      const paths=message.scope==="review"?files.map(file=>file.path):[files.find(file=>file.id===message.file)?.path].filter(Boolean);
      message._topicTask=await require("./review-topic").fromLogs(vscode,folder,paths);
    }
    context.task=message._topicTask;
    return context;
  });
  untrackLinks = require("./file-links").register(panel,()=>files.map(f=>({id:f.id,path:path.resolve(folder,f.path),relative:f.path})));
  const shownChanges=()=>visible();
  let snapshot = shownChanges().length ? reviewSnapshot(shownChanges(), title, folder) : null;
  if(snapshot)reviewSnapshots.set(panel, snapshot);
  panel.onDidChangeViewState(event => {
    if (event.webviewPanel.active) { reviewSnapshots.delete(panel); if(snapshot)reviewSnapshots.set(panel, snapshot); }
  });
  const render = () => { panel.webview.html = review.filesReviewHtml(files, { readonly: { title: title + (working ? "" : " · " + (commit.subject || "")),
    commit: working && changes.length > 0, refresh: working, hidden: working ? { exts: hiddenExts(), count: hiddenCount(), shown: showHidden.get(folder) === true } : null, subtitle: working ? folder : [commit.author, formatDate(commit.date), commit.hash].filter(Boolean).join(" · ") } }); };
  render();
  const name = working ? "uncommitted changes" : "commit " + commit.short;
  let commitBusy=false, committed=false;
  panel.webview.onDidReceiveMessage(async message => {
    // Open / a line number: the file at that line - the working file, or the file as this commit has it (read-only,
    // through VS Code's Git extension).
    if(message?.action==='openCode'){
      const file=files.find(f=>f.id===message.file),line=Number(message.line);
      if(!file||!Number.isSafeInteger(line)||line<1)return;
      try{
        const absolute=path.resolve(folder,file.path);
        const uri=working?vscode.Uri.file(absolute):vscode.Uri.file(absolute).with({scheme:'git',query:JSON.stringify({path:absolute,ref:commit.hash})});
        const at=new vscode.Position(line-1,0);
        await vscode.commands.executeCommand('vscode.open',uri,{viewColumn:vscode.ViewColumn.Beside,selection:new vscode.Range(at,at),preview:true});
      }catch(error){vscode.window.showErrorMessage('VERTEX: cannot open '+file.path+' at line '+line+': '+error.message);}
      return;
    }
    if(message?.action==='openEditor'){
      const file=files.find(f=>f.id===message.file);if(!file?.openInEditor)return;
      try{
        const document=await vscode.workspace.openTextDocument(working?vscode.Uri.file(path.resolve(folder,file.path)):{content:file.after});
        await vscode.window.showTextDocument(document,{viewColumn:vscode.ViewColumn.Beside,preview:true});
      }catch(error){vscode.window.showErrorMessage('VERTEX: '+error.message);}
      return;
    }
    if(message?.action==="fileView"){await review.sendFileView(panel,message,files.find(f=>f.id===message.file),true);return;}
    if(working && ["loadBranches","switchBranch","deleteBranch","preparePR","openPR","generatePR"].includes(message?.action)){
      const kind=message.action.endsWith("PR")?"prError":"branchError";
      if(commitBusy){await panel.webview.postMessage({[kind]:"Another Git operation is running. Try again when it finishes."});return;}
      commitBusy=true;
      try{
        const helper=require("./git-branches");
        if(message.action==="loadBranches"){
          const [branchInfo,reviewActions]=await Promise.all([helper.info(folder),helper.reviewActions(folder)]);
          await panel.webview.postMessage({branchInfo,reviewActions});
        }
        else if(message.action==="deleteBranch"){
          await panel.webview.postMessage({branchInfo:await helper.deleteBranch(folder,message),branchDeleted:message.branch});
        }
        else if(message.action==="switchBranch"){
          await helper.switchBranch(folder,message);
          changes=await readWorkingChanges(folder);expectedHead=(await git(folder,["rev-parse","HEAD"])).trim();files=makeFiles(visible());snapshot=visible().length?reviewSnapshot(visible(),title,folder):null;
          reviewSnapshots.delete(panel);if(snapshot)reviewSnapshots.set(panel,snapshot);committed=false;panel.title=title;render();
        }else if(message.action==="preparePR")await panel.webview.postMessage({prInfo:await helper.prInfo(folder)});
        else if(message.action==="generatePR"){
          const result=await vscode.commands.executeCommand("vertex.generatePullRequest",await helper.prSnapshot(folder,message),{summary:message.title,description:message.body});
          if(!result)throw new Error("No pull request description returned.");
          await panel.webview.postMessage(result.error?{prError:result.error,prGeneration:result.generation||null}:{prDraft:result});
        }
        else{const url=await helper.prUrl(folder,message);if(!await vscode.env.openExternal(vscode.Uri.parse(url)))throw new Error("Could not open the browser.");await panel.webview.postMessage({prOpened:true});}
      }catch(error){await panel.webview.postMessage({[kind]:error.message});}finally{commitBusy=false;}return;
    }
    if(working && (message?.action==="preparePush"||message?.action==="pushChanges")){
      if(commitBusy){await panel.webview.postMessage({pushError:"Another Git operation is running. Try again when it finishes."});return;}
      commitBusy=true;
      try{const helper=require("./git-push");if(message.action==="preparePush")await panel.webview.postMessage({pushInfo:await helper.info(folder)});else await panel.webview.postMessage({pushDone:await helper.push(folder,message)});}
      catch(error){await panel.webview.postMessage({pushError:error.message});}finally{commitBusy=false;}return;
    }
    if (working && message?.action === "toggleHidden") {
      showHidden.set(folder,!showHidden.get(folder));files=makeFiles(visible());
      snapshot=visible().length?reviewSnapshot(visible(),title,folder):null;
      reviewSnapshots.delete(panel);if(snapshot)reviewSnapshots.set(panel,snapshot);render();return;
    }
    if (working && message?.action === "refresh") {
      if(committed)return;
      if(commitBusy){await panel.webview.postMessage({reviewRefreshError:"Another Git operation is running. Try again when it finishes."});return;}
      commitBusy=true;
      try {
        const next=await readWorkingChanges(folder);
        const head=(await git(folder,["rev-parse","HEAD"])).trim();
        changes=next;expectedHead=head;files=makeFiles(visible());
        snapshot=visible().length?reviewSnapshot(visible(),title,folder):null;
        reviewSnapshots.delete(panel);if(snapshot)reviewSnapshots.set(panel,snapshot);
        render();
      }catch(error){await panel.webview.postMessage({reviewRefreshError:error.message});}finally{commitBusy=false;}return;
    }
    if (working && message?.action === "generateCommit") {
      // The page shows its indicator until an answer comes: a refused request is answered too.
      if(committed){await panel.webview.postMessage({commitError:"These changes are already committed."});return;}
      if(commitBusy){await panel.webview.postMessage({commitError:"Another Git operation is running. Try again when it finishes."});return;}
      commitBusy=true;
      try {
        if(!snapshot?.file_count)throw new Error("No text changes to send to AI. Enter the commit message manually.");
        const result=await vscode.commands.executeCommand("vertex.generateCommitMessage",snapshot,{summary:message.summary,description:message.description});
        if(!result)throw new Error("No commit message returned.");
        if(result.error){await panel.webview.postMessage({commitError:result.error,...(result.generation?{commitGeneration:result.generation}:{})});return;}
        await panel.webview.postMessage({commitDraft:result});
      }catch(error){await panel.webview.postMessage({commitError:error.message,...(error.generation?{commitGeneration:error.generation}:{})});}finally{commitBusy=false;}return;
    }
    if (working && message?.action === "commitChanges") {
      // The page shows its indicator until an answer comes: a refused request is answered too.
      if(committed){await panel.webview.postMessage({commitError:"These changes are already committed."});return;}
      if(commitBusy){await panel.webview.postMessage({commitError:"Another Git operation is running. Try again when it finishes."});return;}
      commitBusy=true;
      try {
        const result=await require("./git-commit").commit(folder,expectedHead,changes,message);committed=true;
        snapshot=null;reviewSnapshots.delete(panel);panel.title="Commit "+result.hash;await panel.webview.postMessage({commitDone:result});
        vscode.window.showInformationMessage("VERTEX: committed "+result.hash+(result.warning?". "+result.warning:""));
      }catch(error){await panel.webview.postMessage({commitError:error.message});}finally{commitBusy=false;}return;
    }
    if (message?.action === "promptFile") {
      let answer;try{answer=await require("./git-prompt-bar").promptFileAnswer(message);}catch(error){answer={error:error.message};}
      await panel.webview.postMessage({promptFile:answer});return;
    }
    if (!message || (message.action !== "ask" && message.action !== "copyPrompt")) return;
    const copying = message.action === "copyPrompt";
    let context;
    if (message.all || copying) {
      // The whole commit: every file's blocks, numbered through, each naming its file - less the files unticked in the tree.
      const blocks = [], excluded = new Set(Array.isArray(message.exclude) ? message.exclude : []);
      const included = files.filter(f => !f.binary && !excluded.has(f.id));
      included.forEach(f => review.askContext(f.parts, null, f.after, "local", f.path).blocks.forEach(b => blocks.push({ ...b, file: f.path })));
      blocks.forEach((b, i) => { b.block = i + 1; });
      context = { system: "local", object: name, total: blocks.length, all: true, blocks, files: included.map(f => f.path) };
    } else {
      const f = files.find(x => x.id === message.file);
      if (!f || f.binary) return;
      context = review.askContext(f.parts, Number.isInteger(message.hunk) ? [message.hunk] : null, f.after, "local", name + " " + f.path);
      context.files = [f.path];
    }
    context.logContext = { mode: "folder", folder };
    if(!context.blocks.length){vscode.window.showInformationMessage("No text changes to send to AI.");return;}
    const status=(text,state)=>panel.webview.postMessage({promptStatus:{text,state}});
    try{
      if(message.jev===true)await status("Sorting "+context.blocks.length+" block"+(context.blocks.length===1?"":"s")+" with Jev…","working");
      context=await require("./git-prompts").prepare(vscode,context,message,{progress:(n,total)=>{void status("Jev: block "+n+" of "+total+"…","working");}});
    }catch(error){await status((message.jev===true?"Jev sorting failed, nothing was sent: ":"Prompt: ")+error.message,"error");return;}
    if(copying){
      await vscode.env.clipboard.writeText(require("./git-prompts").copyText(context.instruction,context));
      await status(context.prompt_label+" prompt copied with "+context.blocks.length+" block"+(context.blocks.length===1?"":"s")+(message.jev===true?", sorted by Jev":"")+".","success");return;
    }
    if(message.jev===true)await status("Blocks sorted by Jev and sent to the chat.","success");
    await vscode.commands.executeCommand("vertex.askReviewBlock", context);
  });
}

function formatDate(value) {
  return String(value || "").replace(/^(\d{4})-(\d{2})-(\d{2})/, "$3-$2-$1").replace("T", " ").replace(/([+-]\d\d:\d\d|Z)$/, "");
}

function page(nonce) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);background:var(--vscode-editor-background);margin:0;padding:8px 12px}
h1{font-size:1.2em;margin:4px 0 2px}#folder{color:var(--vscode-descriptionForeground);margin-bottom:8px;word-break:break-all}
#filters{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0}#filters[hidden]{display:none}
#filters label{display:flex;align-items:center;gap:4px}
input,select{font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,var(--vscode-panel-border));padding:3px 6px}
input{width:105px}input:focus,select:focus{outline:1px solid var(--vscode-focusBorder)}
button { --accent: var(--vscode-focusBorder); font: inherit; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); border: 1px solid var(--vscode-input-border,var(--vscode-panel-border)); border-radius: 6px; padding: 3px 10px; cursor: pointer; white-space: nowrap; transition: box-shadow .12s,border-color .12s; }
button:hover:not(:disabled) { border-color: var(--accent); box-shadow: 0 0 6px -1px var(--accent); }
.fold { padding: 1px 6px; margin-right: 6px; }
.description { white-space: pre-wrap; overflow-wrap: anywhere; margin: 6px 0 3px; color: var(--vscode-descriptionForeground); }
#error{color:var(--vscode-errorForeground)}
.history-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.history-head h1{margin-right:4px}
body.stat #filters label:not(:last-child),body.stat #history-table{display:none}
#stat-path{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}
#stat-line-status{margin-top:8px;color:var(--vscode-descriptionForeground)}
#stat-bars{display:flex;align-items:stretch;gap:4px;overflow-x:auto;padding:4px}
#stat-bars button{display:grid;justify-items:center;gap:4px;min-width:48px;padding:6px}
.stat-column{display:grid;grid-template-rows:42px 1px 42px;justify-items:center;width:100%;min-width:42px}
.stat-column i{width:100%;background:var(--vscode-descriptionForeground)}
.stat-column progress{appearance:none;writing-mode:vertical-lr;width:14px;height:42px;border:0;background:transparent}
.stat-column progress::-webkit-progress-bar{background:transparent}
.stat-column .stat-added{direction:rtl}
.stat-column .stat-added::-webkit-progress-value{background:var(--vscode-charts-green,var(--vscode-gitDecoration-addedResourceForeground))}
.stat-column .stat-removed::-webkit-progress-value{background:var(--vscode-charts-red,var(--vscode-gitDecoration-deletedResourceForeground))}
#stat-files{margin-top:12px}
#stat-files details{padding:6px;border-bottom:1px solid var(--vscode-panel-border)}
#stat-files summary{cursor:pointer;overflow-wrap:anywhere}
#stat-files ul{list-style:none;padding:0}
#stat-files li{margin:6px 0;padding:8px;border:1px solid var(--vscode-panel-border,transparent);border-radius:6px;background:var(--vscode-editorWidget-background)}
#stat-files li>div{margin-top:4px}
.stat-patch{margin:6px 0 0;padding:4px 0;font-family:var(--vscode-editor-font-family);font-size:.9em;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--vscode-textCodeBlock-background,var(--vscode-editor-background))}
.stat-patch span{display:block;padding:0 8px}
.stat-patch .removed{color:var(--vscode-editorError-foreground,var(--vscode-charts-red));background:var(--vscode-diffEditor-removedTextBackground,transparent)}
.stat-patch .added{color:var(--vscode-gitDecoration-addedResourceForeground,var(--vscode-charts-green));background:var(--vscode-diffEditor-insertedTextBackground,transparent)}
.stat-patch .range{color:var(--vscode-descriptionForeground)}
table{border-collapse:collapse;width:100%}
th,td{text-align:left;padding:3px 8px;border-bottom:1px solid var(--vscode-panel-border,transparent);vertical-align:top}
th{position:sticky;top:0;background:var(--vscode-editor-background);color:var(--vscode-descriptionForeground);font-weight:600}
tr:hover td{background:var(--vscode-list-hoverBackground)}
td.hash{font-family:var(--vscode-editor-font-family);white-space:nowrap}td.hash a{color:var(--vscode-textLink-foreground);cursor:pointer;text-decoration:none}td.hash a:hover{color:var(--vscode-textLink-activeForeground);text-decoration:underline}td.date{white-space:nowrap}
td.hash.uncommitted a,td.hash.uncommitted a:hover{color:var(--vscode-gitDecoration-addedResourceForeground,var(--vscode-charts-green,var(--vscode-foreground)));font-weight:600}
.unpushed-marker{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--vscode-charts-blue);margin-right:6px;vertical-align:middle}
.branch-label{display:inline-block;margin-left:6px;padding:1px 5px;border:1px solid var(--vscode-panel-border);border-radius:5px;color:var(--vscode-descriptionForeground);font-family:var(--vscode-font-family);font-size:.85em}
.branch-label.current{color:var(--vscode-charts-blue);border-color:var(--vscode-charts-blue)}
${require("./code-review").controlsCss}
${require("./code-review").OPERATION_STATUS_CSS}
${gitDialogs.css}
${require("./task-visual").css}
</style></head><body>
<header class="history-head"><h1>Git History</h1><span id="current-branch"></span><button id="refresh" title="Refresh Git history" aria-label="Refresh Git history">↻</button><button type="button" id="stat-toggle" class="vertex-toggle" aria-pressed="false" aria-controls="stat-view" title="Show commit activity over time">Stat</button><button id="push-open" class="neutral" hidden title="Push committed changes to a remote">Push…</button><button id="pr-open" class="neutral" hidden title="Open GitHub pull request creation">PR…</button></header><div id="folder"></div><div id="error" role="alert"></div>
<div id="filters" hidden><label>From <input id="from" placeholder="dd-mm-yyyy" aria-label="From date, dd-mm-yyyy" maxlength="10"></label><label>To <input id="to" placeholder="dd-mm-yyyy" aria-label="To date, dd-mm-yyyy" maxlength="10"></label><label>Month <select id="month"><option value="">Last 10 commits</option></select></label><label>Author <select id="author"><option value="">All authors</option></select></label></div>
<table id="history-table" hidden><thead><tr><th>#</th><th>Commit</th><th>Date</th><th>Author</th><th>Message</th></tr></thead><tbody></tbody></table>
<section id="stat-view" hidden aria-label="Commit activity">
  <nav id="stat-path" aria-label="Timeline zoom"></nav>
  <div id="stat-line-status" role="status" hidden></div>
  <div id="stat-bars" aria-label="Activity per period"></div>
  <div id="stat-files" aria-live="polite"></div>
</section>
${gitDialogs.html}
<script nonce="${nonce}">
const vscode=acquireVsCodeApi(),api=vscode;
const formatDate=${formatDate.toString()};
let commits=[],dirty=true,currentBranch="";
const expandedDescriptions=new Set();
const from=document.getElementById("from"),to=document.getElementById("to"),month=document.getElementById("month"),author=document.getElementById("author"),error=document.getElementById("error");
const statToggle=document.getElementById("stat-toggle"),statView=document.getElementById("stat-view");
const statPath=document.getElementById("stat-path"),statBars=document.getElementById("stat-bars"),statFiles=document.getElementById("stat-files");
const statLineStatus=document.getElementById("stat-line-status");
let timeline=[],period="",dayRequest=0,historyError="";
const lineTotals=new Map();
let linesRequest=0,linesKey=null,linesPending=false,linesError="",linesProgress="";
const statPeriods=new Map();
const patchCards=new Map();
let patchRequest=0;
function statButton(label,action){
  const button=document.createElement("button");
  button.type="button";
  button.textContent=label;
  button.onclick=action;
  return button;
}
function zoomTo(value,step=0){
  period=value;
  renderStat();
  const arrow=step&&statPath.children[statPath.children.length-(step<0?2:1)];
  (arrow&&!arrow.disabled?arrow:statBars.querySelector("button:not(:disabled)")||statPath.lastElementChild)?.focus();
}
function cancelLines(){
  if(!linesPending)return;
  linesPending=false;
  linesRequest++;
  vscode.postMessage({action:"cancelStatLines"});
}
function lineColumn(){
  const column=document.createElement("span");
  column.className="stat-column";
  column.setAttribute("aria-hidden","true");
  const up=document.createElement("progress"),down=document.createElement("progress");
  up.className="stat-added";down.className="stat-removed";
  up.value=down.value=0;
  column.append(up,document.createElement("i"),down);
  return {column,up,down};
}
function adjacentScope(scope,step){
  const width=scope.length;
  const date=new Date((width===4?scope+"-01":scope)+"-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth()+step*(width===4?12:1));
  return date.toISOString().slice(0,width);
}
function updateStatLines(){
  const scope=period.slice(0,7);
  const entries=timeline.filter(({day,author:name})=>day.startsWith(scope)&&(!author.value||name===author.value));
  statLineStatus.hidden=!entries.length;
  if(entries.some(({hash})=>!lineTotals.has(hash))){
    const key=JSON.stringify([scope,author.value]);
    if(key!==linesKey){
      linesKey=key;
      linesPending=false;
      linesError="";
      linesProgress="";
    }
    if(!linesPending&&!linesError){
      linesPending=true;
      linesProgress="";
      vscode.postMessage({action:"statLines",scope,author:author.value,request:++linesRequest});
    }
    statLineStatus.textContent=linesError||linesProgress||"Loading changed lines…";
    return;
  }
  cancelLines();
  if(!entries.length)return;
  const width=scope.length===7?10:scope?7:4;
  const volumes=new Map();
  for(const {day,hash} of entries){
    const key=day.slice(0,width);
    if(!volumes.has(key))volumes.set(key,{added:0,removed:0});
    const total=volumes.get(key),change=lineTotals.get(hash);
    total.added+=change.added;
    total.removed+=change.removed;
  }
  const max=Math.max(1,...[...volumes.values()].map(({added,removed})=>Math.max(added,removed)));
  statLineStatus.textContent="Common scale ±"+max.toLocaleString()+" lines · green added / red removed";
  for(const [key,{button,up,down,tooltip}] of statPeriods){
    const {added,removed}=volumes.get(key)||{added:0,removed:0};
    up.max=down.max=max;
    up.value=added;
    down.value=removed;
    button.title=tooltip+" · +"+added.toLocaleString()+" / −"+removed.toLocaleString()+" lines";
    button.setAttribute("aria-label",button.title);
  }
}
function renderStat(){
  const request=++dayRequest;
  patchCards.clear();
  const stats=timeline.filter(entry=>!author.value||entry.author===author.value);
  const scope=period.slice(0,7);
  const year=scope.slice(0,4);
  const parent=period.length===10?scope:scope.length===7?year:"";
  const back=statButton("← Back",()=>zoomTo(parent));
  back.disabled=!period;
  back.title=parent?"Back to "+parent:"Back to all years";
  statPath.replaceChildren(back,statButton("All years",()=>zoomTo("")));
  if(year)statPath.append(statButton(year,()=>zoomTo(year)));
  if(scope.length===7)statPath.append(statButton(scope,()=>zoomTo(scope)));
  if(period.length===10)statPath.append(statButton(period,()=>zoomTo(period)));
  statPath.lastElementChild.setAttribute("aria-current","true");
  if(scope){
    const first=timeline.reduce((min,{day})=>day<min?day:min,"9999-12-31").slice(0,scope.length);
    const last=timeline.reduce((max,{day})=>day>max?day:max,"").slice(0,scope.length);
    for(const step of [-1,1]){
      const target=adjacentScope(scope,step);
      const direction=step<0?"Previous":"Next",unit=scope.length===4?"year":"month";
      const button=statButton(step<0?"←":"→",()=>zoomTo(target,step));
      button.title=direction+" "+unit+" · "+target;
      button.setAttribute("aria-label",button.title);
      button.disabled=target<first||target>last;
      statPath.append(button);
    }
  }
  statBars.replaceChildren();
  statPeriods.clear();
  statFiles.replaceChildren();
  if(!stats.length){
    statFiles.textContent="No commits to show.";
    updateStatLines();
    return;
  }
  const width=scope.length===7?10:scope?7:4;
  const counts=new Map();
  let firstYear=Infinity,lastYear=0;
  for(const {day} of stats){
    const commitYear=Number(day.slice(0,4));
    firstYear=Math.min(firstYear,commitYear);
    lastYear=Math.max(lastYear,commitYear);
    if(!day.startsWith(scope))continue;
    const key=day.slice(0,width);
    counts.set(key,(counts.get(key)||0)+1);
  }
  const monthNames=new Intl.DateTimeFormat(undefined,{month:"short",timeZone:"UTC"});
  const days=scope.length===7?new Date(scope+"-01T00:00:00Z"):null;
  if(days)days.setUTCMonth(days.getUTCMonth()+1,0);
  const start=scope?1:firstYear;
  const end=days?days.getUTCDate():scope?12:lastYear;
  for(let i=start;i<=end;i++){
    const suffix=String(i).padStart(2,"0");
    const key=scope?scope+"-"+suffix:String(i).padStart(4,"0");
    const count=counts.get(key)||0;
    const label=days?suffix:scope?monthNames.format(new Date(key+"-01T00:00:00Z")):key;
    const button=statButton(label,()=>zoomTo(key));
    button.disabled=!count;
    const tooltip=key+" · "+quantity(count,"commit");
    button.title=tooltip;
    button.setAttribute("aria-label",button.title);
    if(key===period)button.setAttribute("aria-current","date");
    const {column,up,down}=lineColumn();
    button.append(column,String(count));
    statPeriods.set(key,{button,up,down,tooltip});
    statBars.append(button);
  }
  updateStatLines();
  if(period.length===10){
    statFiles.textContent="Loading changed files for "+period+"…";
    vscode.postMessage({action:"statDay",day:period,author:author.value,request});
  }
}
function quantity(count,unit){
  return count+" "+unit+(count===1?"":"s");
}
function renderDay(message){
  if(statView.hidden||message.request!==dayRequest)return;
  statFiles.textContent=message.error||"";
  if(message.error)return;
  const heading=document.createElement("h2");
  const commitsByHash=new Map(message.details.map(commit=>[commit.hash,commit]));
  heading.textContent=period+" · "+quantity(commitsByHash.size,"commit")+" · "+quantity(message.files.length,"file");
  statFiles.append(heading);
  for(const [file,changes] of message.files){
    const item=document.createElement("details"),summary=document.createElement("summary"),list=document.createElement("ul");
    const textChanges=changes.filter(change=>change.added!=="-");
    const added=textChanges.reduce((sum,change)=>sum+Number(change.added),0);
    const removed=textChanges.reduce((sum,change)=>sum+Number(change.removed),0);
    summary.textContent=file+" · "+(textChanges.length?("+"+added+" / −"+removed):"Binary")+" · "+quantity(changes.length,"commit");
    const ordered=changes.slice().sort((a,b)=>Date.parse(commitsByHash.get(b.hash).date)-Date.parse(commitsByHash.get(a.hash).date));
    for(const change of ordered){
      const row=document.createElement("li"),commit=commitsByHash.get(change.hash);
      const open=statButton(commit.short,()=>vscode.postMessage({action:"commit",commit:{...commit,file}}));
      open.title="Open file diff for "+commit.short;
      const date=document.createElement("time");
      date.dateTime=commit.date;
      date.title=commit.date;
      date.textContent=formatDate(commit.date);
      row.append(open," ",date," · "+change.author+" · "+(change.added==="-"?"Binary":"+"+change.added+" / −"+change.removed));
      const text=document.createElement("div");
      appendCommitMessage(text,commit,JSON.stringify([file,change.hash]));
      row.append(text);
      const lines=Number(change.added)+Number(change.removed);
      if(lines>0&&lines<=${SMALL_DIFF_LINES}){
        const preview=document.createElement("pre");
        preview.className="stat-patch";
        preview.hidden=true;
        row.append(preview);
        const load=()=>{
          if(!item.open||statView.hidden)return;
          item.removeEventListener("toggle",load);
          const id=++patchRequest;
          patchCards.set(id,preview);
          vscode.postMessage({action:"statPatch",id,hash:change.hash,file});
        };
        item.addEventListener("toggle",load);
      }
      list.append(row);
    }
    item.append(summary,list);
    statFiles.append(item);
  }
}
function renderPatch({id,patch}){
  const preview=patchCards.get(id);
  patchCards.delete(id);
  if(!preview||!patch||statView.hidden)return;
  for(const line of patch.split("\\n")){
    const row=document.createElement("span");
    row.className=line.startsWith("+")?"added":line.startsWith("-")?"removed":line.startsWith("@@")?"range":"";
    row.textContent=line;
    preview.appendChild(row);
  }
  preview.hidden=false;
}
function appendCommitMessage(target,commit,key=commit.hash){
  const subject=document.createElement("span");
  subject.textContent=commit.subject||"";
  if(!commit.description?.trim()){target.appendChild(subject);return;}
  const fold=document.createElement("button"),description=document.createElement("div");
  fold.type="button";fold.className="fold";
  description.className="description";description.textContent=commit.description;
  const paint=()=>{
    const expanded=expandedDescriptions.has(key);
    description.hidden=!expanded;fold.textContent=expanded?"▾":"▸";
    fold.title=expanded?"Hide description":"Show description";
    fold.setAttribute("aria-label",fold.title);fold.setAttribute("aria-expanded",String(expanded));
  };
  fold.onclick=()=>{
    if(expandedDescriptions.has(key))expandedDescriptions.delete(key);
    else expandedDescriptions.add(key);
    paint();
  };
  paint();
  target.appendChild(fold);target.appendChild(subject);target.appendChild(description);
}
statToggle.onclick=()=>{
  const enabled=statView.hidden;
  statToggle.classList.toggle("on",enabled);
  statToggle.setAttribute("aria-pressed",String(enabled));
  document.body.classList.toggle("stat",enabled);
  statView.hidden=!enabled;
  if(!enabled)cancelLines();
  else linesError="";
  render();
};
function parseDate(input){
  const value=input.value.trim();
  if(!value)return "";
  const m=/^(\\d{2})-(\\d{2})-(\\d{4})$/.exec(value);
  if(!m)return null;
  const iso=m[3]+"-"+m[2]+"-"+m[1],date=new Date(iso+"T00:00:00Z");
  return !isNaN(date)&&date.toISOString().slice(0,10)===iso?iso:null;
}
function render(){
  if(historyError){error.textContent=historyError;return;}
  if(!statView.hidden){error.textContent="";renderStat();return;}
  const table=document.querySelector("table"),body=table.querySelector("tbody");body.replaceChildren();
  if(dirty){const row=document.createElement("tr"),cell=document.createElement("td"),link=document.createElement("a");
  cell.colSpan=5;cell.className="hash uncommitted";link.textContent="Uncommitted changes";link.tabIndex=0;link.title="Review staged, unstaged and untracked changes";
  const go=()=>vscode.postMessage({action:"commit",commit:{working:true}});
  link.onclick=go;link.onkeydown=e=>{if(e.key==="Enter")go();};cell.appendChild(link);row.appendChild(cell);body.appendChild(row);}
  const start=parseDate(from),end=parseDate(to);
  from.setAttribute("aria-invalid",String(start===null));to.setAttribute("aria-invalid",String(end===null));
  if(start===null||end===null){error.textContent="Enter dates as dd-mm-yyyy.";return;}
  if(start&&end&&start>end){error.textContent="From date must be on or before To date.";return;}
  const visible=commits.filter(c=>{const day=String(c.date||"").slice(0,10);return (!start||day>=start)&&(!end||day<=end)&&(!author.value||c.author===author.value);});
  error.textContent=visible.length?"":commits.length?"No commits match these dates.":"No commits in this folder.";
  visible.forEach(c=>{
    const tr=document.createElement("tr");
    [["number",c.number],["hash",c.short],["date",formatDate(c.date)],["author",c.author],["subject",c.subject]].forEach(([k,v])=>{
      const td=document.createElement("td");td.className=k;
      if(k==="hash"){
        if(c.unpushed){const marker=document.createElement("span");marker.className="unpushed-marker";marker.title="Not pushed to remote";td.appendChild(marker);}
        const a=document.createElement("a");a.textContent=v||"";a.title="Review commit "+c.hash;a.tabIndex=0;
        const go=()=>vscode.postMessage({action:"commit",commit:c});a.onclick=go;a.onkeydown=e=>{if(e.key==="Enter")go();};td.appendChild(a);
        for(const name of c.branches||[]){const label=document.createElement("span");label.className="branch-label"+(name===currentBranch?" current":"");label.textContent=name;label.title="Branch tip: "+name;td.appendChild(label);}}
      else if(k==="subject"&&c.description?.trim())appendCommitMessage(td,c);
      else td.textContent=v||"";tr.appendChild(td);});
    body.appendChild(tr);
  });
}
let filterTimer;
function requestPeriod(){
  const start=parseDate(from),end=parseDate(to);
  if(start===null||end===null||(start&&end&&start>end))return;
  vscode.postMessage({action:"filter",from:start,to:end,author:author.value});
}
[from,to].forEach(input=>input.addEventListener("input",()=>{month.value="";render();clearTimeout(filterTimer);filterTimer=setTimeout(requestPeriod,350);}));
author.addEventListener("change",()=>{render();requestPeriod();});
month.addEventListener("change",()=>{
  if(month.value){
    const [year,m]=month.value.split("-");
    from.value="01-"+m+"-"+year;
    to.value=new Date(Date.UTC(Number(year),Number(m),0)).getUTCDate()+"-"+m+"-"+year;
  }else{from.value="";to.value="";}
  render();requestPeriod();
});
window.addEventListener("message",e=>{
  const m=e.data||{};
  if(m.pushDone)vscode.postMessage({action:"refresh"});
  if(m.statDay){renderDay(m.statDay);return;}
  if(m.statPatch){renderPatch(m.statPatch);return;}
  if(m.statLines){
    if(m.statLines.request!==linesRequest)return;
    if(m.statLines.progress){
      const {done,total}=m.statLines.progress;
      linesProgress="Loading changed lines… "+done+" / "+total;
      statLineStatus.textContent=linesProgress;
      return;
    }
    linesPending=false;
    linesError=m.statLines.error||"";
    for(const total of m.statLines.totals||[])lineTotals.set(total.hash,total);
    if(!statView.hidden)updateStatLines();
    return;
  }
  if(!("folder" in m))return;
  const folderChanged=document.getElementById("folder").textContent!==m.folder;
  if(folderChanged||currentBranch!==(m.branch||"")){period="";dayRequest++;}
  if(folderChanged){expandedDescriptions.clear();lineTotals.clear();from.value="";to.value="";month.value="";author.value="";}
  document.getElementById("folder").textContent=m.folder||"";
  dirty=m.dirty!==false;
  currentBranch=m.branch||"";
  document.getElementById("current-branch").textContent=currentBranch?"Branch: "+currentBranch:"Detached HEAD";
  document.getElementById("push-open").hidden=!m.reviewActions?.push;
  document.getElementById("pr-open").hidden=!m.reviewActions?.pr;
  document.getElementById("push-open").title=currentBranch?"Push branch "+currentBranch+" to a remote":"Push requires a named branch";
  commits=(m.commits||[]).map((c,i)=>({...c,number:c.number ?? m.commits.length-i}));
  document.querySelector("table").hidden=!m.commits;
  document.getElementById("filters").hidden=!m.commits;
  const selected=month.value;month.replaceChildren(new Option("Last 10 commits",""));
  (m.months||[...new Set(commits.map(c=>String(c.date||"").slice(0,7)))].sort().reverse()).forEach(value=>{
    month.add(new Option(value.slice(5)+"-"+value.slice(0,4),value));
  });
  month.value=selected;
  const selectedAuthor=author.value;author.replaceChildren(new Option("All authors",""));
  (m.authors||[...new Set(commits.map(c=>c.author).filter(Boolean))]).forEach(value=>author.add(new Option(value,value)));
  author.value=selectedAuthor;
  const nextTimeline=m.timeline||[];
  if(folderChanged||timeline.length!==nextTimeline.length||timeline.some((entry,i)=>entry.hash!==nextTimeline[i].hash)){
    cancelLines();
    linesError="";
  }
  timeline=nextTimeline;
  historyError=m.error||"";
  if(historyError){dayRequest++;statBars.replaceChildren();statFiles.replaceChildren();}
  render();
});
document.getElementById("refresh").onclick=()=>vscode.postMessage({action:"refresh"});
${require("./code-review").OPERATION_STATUS_FUNCTION}
${gitDialogs.script}
vscode.postMessage({action:"ready"});
</script></body></html>`;
}

// Push and pull request actions of the Git History page: the same helpers and messages as the uncommitted-changes review.
let remoteBusy = false;
async function remoteAction(vscode, panel, folder, message) {
  const push = message.action === "preparePush" || message.action === "pushChanges";
  const kind = push ? "pushError" : "prError";
  if (remoteBusy) { await panel.webview.postMessage({ [kind]: "Another Git operation is running. Try again when it finishes." }); return; }
  remoteBusy = true;
  try {
    const helper = require(push ? "./git-push" : "./git-branches");
    if (message.action === "preparePush") await panel.webview.postMessage({ pushInfo: await helper.info(folder) });
    else if (message.action === "pushChanges") await panel.webview.postMessage({ pushDone: await helper.push(folder, message) });
    else if (message.action === "preparePR") await panel.webview.postMessage({ prInfo: await helper.prInfo(folder) });
    else if (message.action === "generatePR") {
      const result = await vscode.commands.executeCommand("vertex.generatePullRequest", await helper.prSnapshot(folder, message), { summary: message.title, description: message.body });
      if (!result) throw new Error("No pull request description returned.");
      await panel.webview.postMessage(result.error ? { prError: result.error, prGeneration: result.generation || null } : { prDraft: result });
    } else {
      const url = await helper.prUrl(folder, message);
      if (!await vscode.env.openExternal(vscode.Uri.parse(url))) throw new Error("Could not open the browser.");
      await panel.webview.postMessage({ prOpened: true });
    }
  } catch (error) { await panel.webview.postMessage({ [kind]: error.message }); }
  finally { remoteBusy = false; }
}

let panel, shown = "", refreshId = 0, lastFilter = {}, timelineSnapshot = [];
let lineJob, lineCache = new Map();
function open(vscode, folder) {
  const target = String(folder || "");
  if (!target) throw new Error("Choose a folder first.");
  if (target !== shown) {
    shown = target;
    lastFilter = {};
    timelineSnapshot = [];
    lineJob?.abort();
    lineCache = new Map();
  }
  const refresh = async (filter = lastFilter) => {
    lastFilter = filter;
    const id = ++refreshId, folder = shown;
    try {
      const [commits, dirty, reviewActions] = await Promise.all([
        readCommits(folder, filter),
        git(folder, ["status", "--porcelain", "--untracked-files=normal", "--", "."]).then(status => Boolean(status.trim()), () => true),
        require("./git-branches").reviewActions(folder)
      ]);
      if (id !== refreshId || folder !== shown) return;
      timelineSnapshot = commits.timeline;
      await panel?.webview.postMessage({ folder, commits, dirty, reviewActions, branch: commits.branch, months: commits.months, authors: commits.authors, timeline: timelineSnapshot });
    }
    catch (error) {
      if (id !== refreshId || folder !== shown) return;
      timelineSnapshot = [];
      await panel?.webview.postMessage({ folder, error: error.message });
    }
  };
  if (panel) { panel.reveal(vscode.ViewColumn.Beside, false); return refresh(); }
  panel = vscode.window.createWebviewPanel("vertex.gitHistory", "VERTEX: Git History", vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
  panel.webview.html = page(crypto.randomBytes(16).toString("hex"));
  panel.onDidChangeViewState?.(event => { if (event.webviewPanel.visible) refresh(); });
  panel.webview.onDidReceiveMessage(async message => {
    if (message?.action === "ready" || message?.action === "refresh") refresh();
    if (["preparePush", "pushChanges", "preparePR", "openPR", "generatePR"].includes(message?.action)) await remoteAction(vscode, panel, shown, message);
    if (message?.action === "filter") refresh({from:message.from,to:message.to,author:message.author});
    if (message?.action === "cancelStatLines") lineJob?.abort();
    if (message?.action === "statLines") {
      lineJob?.abort();
      const job = lineJob = new AbortController();
      const folder = shown, { scope, author, request } = message;
      const entries = timelineSnapshot.filter(entry => entry.day.startsWith(scope || "") && (!author || entry.author === author));
      const send = result => {
        if (job === lineJob && !job.signal.aborted) return panel?.webview.postMessage({ statLines: { request, ...result } });
      };
      let result;
      try {
        result = { totals: await readLineTotals(folder, entries, lineCache, job.signal, (done,total) => send({progress:{done,total}})) };
      }
      catch (error) { result = { error: error.message }; }
      await send(result);
      if (job === lineJob) lineJob = undefined;
    }
    if (message?.action === "statDay") {
      const folder = shown, snapshot = timelineSnapshot;
      const { day, author, request } = message;
      const entries = snapshot.filter(entry => entry.day === day && (!author || entry.author === author));
      let result;
      try {
        const [files, details] = await Promise.all([readDayFiles(folder, entries), readCommitDetails(folder, entries)]);
        result = { files, details: [...details.values()] };
      }
      catch (error) { result = { error: error.message }; }
      if (folder === shown && snapshot === timelineSnapshot) {
        await panel?.webview.postMessage({ statDay: { request, ...result } });
      }
    }
    if (message?.action === "statPatch") {
      const { id, hash, file } = message;
      const folder = shown, snapshot = timelineSnapshot;
      if (!snapshot.some(entry => entry.hash === hash) || typeof file !== "string" || !file || file.includes("\0")) return;
      const patch = await readStatPatch(folder, hash, file).catch(() => "");
      if (folder === shown && snapshot === timelineSnapshot) await panel?.webview.postMessage({ statPatch: { id, patch } });
    }
    if (message?.action === "commit" && message.commit) {
      try { await openCommit(vscode, shown, message.commit); }
      catch (error) { vscode.window.showErrorMessage("VERTEX Git History: " + error.message); }
    }
  });
  panel.onDidDispose(() => {
    panel = undefined;
    shown = "";
    timelineSnapshot = [];
    lineJob?.abort();
    lineCache = new Map();
    refreshId++;
  });
}

module.exports = { open, markGenerated, readCommits, readCommitChanges, readWorkingChanges, openCommit, reviewContext, reviewSnapshot, jevContext };
