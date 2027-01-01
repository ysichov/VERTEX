"use strict";

// Provider-independent local tools. Mutations are serialized and confined to the selected
// folder; a Git copy is reviewed after the turn, other folders before each write.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const approval = require("./folder-approval");
const commandOutput = require("./command-output");
const MAX_FILE = 2 * 1024 * 1024;
const MAX_TEXT = 16000;
const BINARY_PROBE = 8 * 1024;
const SKIP = new Set([".git", "node_modules", ".next", "dist", "build", "target"]);
const str = description => ({ type: "string", description });

// What a bounded Glob or Grep result leaves out, in the terms the next call needs.
function truncationNote(reason, stopped) {
  const rest = "The listing is sorted, so files after that name were not examined: ";
  if (reason === "size_budget") return "Stopped at " + stopped + " after reading 32 MB of text. " + rest + "narrow path or glob and search again.";
  if (reason === "result_limit") return "Stopped at " + stopped + " on the result limit. " + rest + "narrow the pattern, or give path or glob.";
  return "This folder holds more entries than one listing covers, so part of it was never listed. Give path to search a subdirectory.";
}

function compactVerifiedVsix(result, project) {
  if (result.purpose !== "build" || result.code !== 0 || typeof result.verified_vsix_line !== "string") return result;
  const match = /^Verified VSIX:\s*(.+\.vsix)\s*$/i.exec(result.verified_vsix_line);
  if (!match) return result;
  const file = path.resolve(match[1]), expected = path.resolve(project, "vscode", path.basename(file));
  if ((process.platform === "win32" ? file.toLowerCase() !== expected.toLowerCase() : file !== expected)
    || !/^vertex-abap-\d+\.\d+\.\d+\.vsix$/i.test(path.basename(file))) return result;
  let size;
  try { const stat = fs.statSync(file); if (stat.isFile()) size = stat.size; } catch (_) { return result; }
  if (!size) return result;
  const { stdout, stderr, highlights, output_note, ...brief } = result;
  return { ...brief, verified_vsix: { file }, output_note: (brief.output_file ? "Full build output remains in output_file and VERTEX Build." : "Full build output remains in VERTEX Build.") + " This summary is valid only with exit code 0." };
}
const integer = description => ({ type: "integer", description });
const schema = (name, description, properties, required) => ({ name, description,
  annotations: { readOnlyHint: ["Read", "Glob", "Grep"].includes(name),
    destructiveHint: !["Read", "Glob", "Grep"].includes(name), openWorldHint: name === "Bash" },
  inputSchema: { type: "object", properties, required, additionalProperties: false } });
const schemas = [
  schema("Read", "Read a UTF-8 project file or a recorded command output_file with line numbers. Read existing files before changing them. Use offset/limit for paging; command logs are read-only.",
    { file_path: str("Path relative to the working folder."), offset: integer("First line, starting at 1."), limit: integer("Maximum lines, default 200, at most 500.") }, ["file_path"]),
  schema("Glob", "List project files. Supports *, ** and ? in a relative glob; a pattern ending in / lists directories instead (*/ the top-level folders, **/ all folders). Skips symlinks, .git and generated dependency/build directories. Results are bounded.",
    { pattern: str("For example **/*.js, **/AGENTS.md, or */ for folders."), path: str("Optional subdirectory, default working folder.") }, ["pattern"]),
  schema("Grep", "Search project files for literal text (not a regular expression). Returns file, line and text. Results are bounded; narrow path/glob when truncated.",
    { pattern: str("Literal text to find."), path: str("Optional file or subdirectory."), glob: str("Optional file glob, e.g. **/*.js."), ignore_case: { type: "boolean" } }, ["pattern"]),
  schema("Edit", "Replace exact text in a previously read file. An ambiguous match needs replace_all or a more specific old_string. Changes are reviewed by the user.",
    { file_path: str("File path."), old_string: str("Exact existing text."), new_string: str("Replacement text."), replace_all: { type: "boolean" } }, ["file_path", "old_string", "new_string"]),
  schema("Write", "Create a UTF-8 file or replace a previously read file. Changes are reviewed by the user.",
    { file_path: str("File path."), content: str("Complete file contents.") }, ["file_path", "content"]),
  schema("Bash", "Run a command with an explicit purpose and execution target. purpose=command defaults to working_copy; purpose=build or artifact defaults to project (the real project folder). Use target=directory with an absolute directory only when the user names another folder; use target=working_copy when the user explicitly requests a build in the copy. Never use shell commands to edit source files; generated build outputs and requested artifact copies are allowed. A project build does not include unapplied changes from the copy. On Windows this runs in PowerShell 5.1: one command per call, no && or ||. Elsewhere use POSIX sh. shellWithoutAsking permits commands in the working copy and selected project without prompting; other directories still require command approval. The result reports the actual cwd and target. Respect requests to skip optional tests; keep packaging integrity checks.",
    { command: str("Command to run."), purpose: { type: "string", enum: ["command", "build", "artifact"], description: "command for diagnostics or other work; build for building, packaging or build prerequisites; artifact for copying a completed package." },
      target: { type: "string", enum: ["working_copy", "project", "directory"], description: "Optional execution target. Defaults to project for build/artifact, working_copy otherwise." },
      directory: str("Absolute existing directory; required only with target=directory, as requested by the user. Do not use cd to conceal a different target."),
      description: str("Purpose of the command. Short output is returned in full. Large output is saved to output_file; use Read with offset/limit for details. A preview or diagnostic highlight alone does not prove success."), timeout: integer("Timeout in milliseconds, default 120000 for diagnostics and 900000 (15 minutes) for builds; at most 900000.") }, ["command", "purpose"])

];

function glob(pattern) {
  if (typeof pattern !== "string" || !pattern || pattern.length > 500) throw new Error("A nonempty glob of at most 500 characters is required.");
  let source = "";
  const text = pattern.replace(/\\/g, "/");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "*" && text[i + 1] === "*") {
      i++;
      if (text[i + 1] === "/") { i++; source += "(?:.*/)?"; } else source += ".*";
    } else if (c === "*") source += "[^/]*";
    else if (c === "?") source += "[^/]";
    else source += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + source + "$", process.platform === "win32" ? "i" : "");
}

function create(vscode, options) {
  const outputDirectory = commandOutput.directory(vscode);
  let root = fs.realpathSync(options.cwd);
  const project = fs.realpathSync(options.projectFolder || options.cwd);
  let reviewAfter = !!options.reviewAfter;
  let pendingChanges = options.pendingChanges;
  const changedFiles = new Map((options.overlayFiles || []).map(file => [path.normalize(file).toLowerCase(), path.normalize(file)]));
  const relativeToProject = given => {
    const absolute = path.isAbsolute(given) ? path.resolve(given) : path.resolve(project, given);
    let relative = path.relative(project, absolute);
    if (root !== project && (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)))
      relative = path.relative(root, absolute);
    // vscode/resources is a generated, ignored copy of the tracked Eclipse pages.
    // Its files exist in the project but not in a Git review worktree.
    const parts = relative.split(path.sep);
    if (parts.length === 3 && parts[0].toLowerCase() === "vscode" && parts[1].toLowerCase() === "resources") {
      const source = path.join("org.vertex.abap.ui", "resources", parts[2]);
      if (fs.existsSync(path.join(project, source))) relative = source;
    }
    return relative;
  };
  function commandLocation(args) {
    const purpose = args.purpose || "command";
    if (!["command", "build", "artifact"].includes(purpose)) throw new Error("Unknown command purpose.");
    const target = args.target || (purpose === "command" ? "working_copy" : "project");
    if (!["working_copy", "project", "directory"].includes(target)) throw new Error("Unknown command target.");
    if (target !== "directory" && args.directory) throw new Error("directory is only valid with target=directory.");
    if (target === "directory" && (typeof args.directory !== "string" || args.directory.includes("\0") || !path.isAbsolute(args.directory))) throw new Error("target=directory requires an absolute existing directory requested by the user.");
    const cwd = target === "directory" ? fs.realpathSync(args.directory) : target === "project" ? project : root;
    if (!fs.statSync(cwd).isDirectory()) throw new Error("Command target is not a directory.");
    if (target === "directory" && readOnlyFolders.some(folder=>folder!==project && contains(folder,cwd))) throw new Error("This folder is available for reading only.");
    return { purpose, target, cwd };
  }
  const approve = approval.set(vscode);
  const seen = new Map();
  const written = new Map();
  const sameText = (a, b) => a === b || typeof a === "string" && typeof b === "string" && a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");
  const inPlaceSed = command => /(?:^|[\s;&|])sed(?:\.exe)?\s+(?:[^\r\n;&|]*?\s)?(?:-i\b|--in-place\b)/i.test(String(command||""));
  const switchToReview = async () => {
    if (reviewAfter || !options.prepareEdit) return;
    const prepared = await options.prepareEdit();
    const next = fs.realpathSync(prepared.cwd);
    for (const [file, text] of seen) {
      const relative = path.relative(root, file);
      if (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))
        seen.set(path.join(next, relative), text);
    }
    root = next;
    reviewAfter = true;
    pendingChanges = prepared.pendingChanges;
  };
  const controller = new AbortController();
  let approvalsClosed = false;
  let serial = Promise.resolve();
  let outstanding = 0;
  const completed = [];
  let changeCounts = null, changePreview = null;
  const active = () => {
    if (controller.signal.aborted || options.isActive && !options.isActive()) throw new Error("This local-tool request is no longer active.");
  };
  const within = (file, base = root) => {
    const rel = path.relative(base, file);
    if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) throw new Error("Path is outside the working folder.");
    if (rel.split(path.sep).some(part => part.toLowerCase() === ".git" || part.includes(":"))) throw new Error("Repository metadata and alternate streams are unavailable.");
  };
  const displayPath=file=>{
    if (readOnlyFolders.some(folder=>folder!==project && contains(folder,file))) return file;
    const relative=path.relative(project,file);
    return relative!==".."&&!relative.startsWith(".."+path.sep)&&!path.isAbsolute(relative)
      ? relative:path.relative(root,file);
  };
  const readOnlyFolders = (options.readOnlyFolders || []).flatMap(folder => {
    try { return [fs.realpathSync(folder)]; } catch (_) { return []; }
  });
  const contains = (base, file) => {
    const relative = path.relative(base,file);
    return relative !== ".." && !relative.startsWith(".."+path.sep) && !path.isAbsolute(relative);
  };
  function resolve(given = ".", reading = false, checked = null) {
    if (typeof given !== "string" || given.includes("\0")) throw new Error("Invalid project path.");
    const requested = path.resolve(project,given);
    const reference = readOnlyFolders.find(folder=>folder!==project && contains(folder,requested) && !contains(folder,project));
    const relative = relativeToProject(given);
    if (!reading && (reference || readOnlyFolders.some(folder=>folder!==project && !contains(folder,project) && contains(folder,path.resolve(project,relative))))) throw new Error("This folder is available for reading only.");
    const base = reference || (reading && !changedFiles.has(path.normalize(relative).toLowerCase()) ? project : root);
    const file = reference ? requested : path.resolve(base, relative);
    within(file, base);
    // Check every ancestor, including dangling links. New files must not escape through a symlink.
    // A directory walk passes `checked`, a memo of the ancestors it already verified in this one
    // call, so a scan of thousands of files does not lstat the same folders over and over.
    let current = base;
    const parts = path.relative(base, file).split(path.sep).filter(Boolean);
    for (const [index, part] of parts.entries()) {
      current = path.join(current, part);
      const ancestor = index < parts.length - 1;
      if (ancestor && checked?.has(current)) continue;
      let stat;
      try { stat = fs.lstatSync(current); } catch (error) { if (error.code === "ENOENT") continue; throw error; }
      if (stat.isSymbolicLink()) throw new Error("Symbolic links are unavailable to local tools.");
      within(current, base);
      if (ancestor) checked?.add(current);
    }
    return file;
  }
  // A search reads every file it lists. Reading a whole binary only to reject it on its first
  // NUL byte cost more than the text scan itself, so the check runs on a prefix first.
  function readSearchable(file) {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_FILE) throw new Error("Only text files up to 2 MB are supported.");
    if (stat.size > BINARY_PROBE) {
      const probe = Buffer.alloc(BINARY_PROBE);
      let descriptor, count = 0;
      try { descriptor = fs.openSync(file, "r"); count = fs.readSync(descriptor, probe, 0, BINARY_PROBE, 0); }
      finally { if (descriptor !== undefined) try { fs.closeSync(descriptor); } catch (_) {} }
      if (probe.subarray(0, count).includes(0)) throw new Error("Binary files are not supported.");
    }
    return read(file);
  }
  function read(file) {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_FILE) throw new Error("Only text files up to 2 MB are supported.");
    const bytes = fs.readFileSync(file);
    if (bytes.includes(0)) throw new Error("Binary files are not supported.");
    return bytes.toString("utf8");
  }
  // vscode/resources is a generated copy of the Eclipse bundle's resources, as relativeToProject
  // records. Listing both scans the same content twice and spends the search budget on the copy.
  const samePath = (one, other) => process.platform === "win32"
    ? one.toLowerCase() === other.toLowerCase() : one === other;
  const generatedCopy = fs.existsSync(path.join(project, "org.vertex.abap.ui", "resources"))
    ? path.join(project, "vscode", "resources") : "";
  function listing(start) {
    const files = [], dirs = [], pending = [start];
    let visited = 0;
    while (pending.length && visited < 10000) {
      active();
      const file = pending.pop(); visited++;
      const stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        if (file !== start) dirs.push(file);
        for (const item of fs.readdirSync(file, { withFileTypes: true })) {
          const child = path.join(file, item.name);
          if (SKIP.has(item.name.toLowerCase()) || item.isSymbolicLink()) continue;
          if (generatedCopy && item.isDirectory() && samePath(child, generatedCopy)) continue;
          pending.push(child);
        }
      } else if (stat.isFile()) files.push(file);
    }
    return { files: files.sort(), dirs: dirs.sort(), truncated: pending.length > 0 };
  }
  async function permission(name, input) {
    if (approvalsClosed) throw new Error("The model request ended before this approval; the command was not started.");
    const result = await approve.call(null, approval.TOOL, { tool_name: name, input });
    active();
    if (approvalsClosed) throw new Error("The model request ended before this approval; the command was not started.");
    const decision = JSON.parse(result.content[0].text);
    if (decision.behavior !== "allow") throw new Error(decision.message || "The user declined this action.");
  }
  async function execute(name, args) {
    active();
    if ((name === "Write" || name === "Edit") && commandOutput.owns(args.file_path)) throw new Error("Command output logs are read-only.");
    if (name === "Read" || name === "Edit" || name === "Write") {
      if (typeof args.file_path !== "string" || !args.file_path.trim()) {
        throw new Error(name + " requires a non-empty file_path, for example test.md. Retry with the target file path.");
      }
    }
    if (name === "Read") {
      if (commandOutput.owns(args.file_path)) return commandOutput.readPage(args.file_path, args.offset, args.limit);
      const file = resolve(args.file_path, true), text = read(file);
      seen.set(file, text);
      const lines = text.split(/\r?\n/), offset = Math.max(1, Number(args.offset) || 1);
      const limit = Math.min(500, Math.max(1, Number(args.limit) || 200));
      const selected = []; let size = 0;
      for (let i = offset - 1; i < Math.min(lines.length, offset - 1 + limit); i++) {
        const line = lines[i].slice(0, 4000);
        if (size + Buffer.byteLength(JSON.stringify(line)) + 16 > MAX_TEXT) break;
        selected.push((i + 1) + ": " + line); size += Buffer.byteLength(JSON.stringify(line)) + 16;
      }
      return { file_path: file, text: selected.join("\n"), total_lines: lines.length,
        next_offset: offset + selected.length <= lines.length ? offset + selected.length : null,
        truncated: selected.length < Math.min(limit, lines.length - offset + 1) || lines.some(line => line.length > 4000) };
    }
    if (name === "Glob" || name === "Grep") {
      const start = resolve(args.path || ".", true);
      // A Glob pattern ending in / asks for directories: */ the top-level folders, **/ all of them.
      const folders = name === "Glob" && typeof args.pattern === "string" && /[\\/]$/.test(args.pattern);
      const listed = listing(start), matches = [], checked = new Set();
      if(root!==project){
        for(const relative of changedFiles.values()){
          const virtual=path.join(project,relative), actual=path.join(root,relative);
          if(fs.existsSync(actual) && !listed.files.includes(virtual) &&
             (virtual===start || virtual.startsWith(start+path.sep)))listed.files.push(virtual);
        }
      }
      const filter = glob(name === "Glob" ? (folders ? args.pattern.replace(/[\\/]+$/, "") : args.pattern) : args.glob || "**");
      // A bounded result is useless without its boundary: say why the scan stopped and where,
      // since the listing is sorted and everything after that name went unexamined.
      let truncated = listed.truncated, scanned = 0, size = 0, stopped = null, reason = null;
      const base = fs.statSync(start).isDirectory() ? start : path.dirname(start);
      if (name === "Grep" && (typeof args.pattern !== "string" || !args.pattern)) throw new Error("Grep needs nonempty literal text.");
      for (const file of folders ? listed.dirs : listed.files) {
        const relative = path.relative(base, file).replace(/\\/g, "/");
        if (!filter.test(relative)) continue;
        if (name === "Glob") matches.push(displayPath(file).replace(/\\/g, "/") + (folders ? "/" : ""));
        else {
          let text;
          try { text = readSearchable(resolve(file,true,checked)); } catch (_) { continue; }
          scanned += Buffer.byteLength(text);
          if (scanned > 32 * 1024 * 1024) { truncated = true; stopped = displayPath(file); reason = "size_budget"; break; }
          const needle = args.ignore_case ? args.pattern.toLowerCase() : args.pattern;
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (!(args.ignore_case ? lines[i].toLowerCase() : lines[i]).includes(needle)) continue;
            const match = { file: displayPath(file), line: i + 1, text: lines[i].slice(0, 300) };
            matches.push(match); size += Buffer.byteLength(JSON.stringify(match));
            if (matches.length >= 100 || size >= 12000) { truncated = true; break; }
          }
        }
        if (matches.length >= 100 || size >= 12000) {
          truncated = true;
          if (!reason) { stopped = displayPath(file); reason = "result_limit"; }
          break;
        }
      }
      if (!reason && listed.truncated) reason = "listing_limit";
      return { matches, truncated, ...(truncated ? { truncated_note: truncationNote(reason, stopped) } : {}) };
    }
    if (name === "Edit" || name === "Write") {
      await switchToReview();
      const file = resolve(args.file_path);
      const before = fs.existsSync(file) ? read(file) : null;
      if (!seen.has(file)) seen.set(file, seen.get(path.join(project, relativeToProject(args.file_path))));
      if (before !== null && !sameText(seen.get(file), before)) throw new Error("Read the current file before changing it; it is unread or has changed.");
      if (name === "Write" && typeof args.content !== "string" || name === "Edit" && (typeof args.old_string !== "string" || typeof args.new_string !== "string")) throw new Error("File contents must be strings.");
      const input = { ...args, file_path: file };
      const change = approval.change(name, input, read);
      if (change.error) throw new Error(change.error);
      if (change.after === before) throw new Error("No changes: the resulting file content is identical. Retry with a change to the file.");
      if (Buffer.byteLength(change.after) > MAX_FILE) throw new Error("File exceeds the 2 MB limit.");
      if (!reviewAfter) await permission(name, input);
      active(); resolve(args.file_path);
      const current = fs.existsSync(file) ? read(file) : null;
      if (current !== before) throw new Error("File changed while waiting for review; read it again.");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, change.after);
      // Keep only a bounded preview of the actual Write change; the logger applies localCode policy.
      changePreview = null;
      if (name === "Write") {
        const oldLines = before === null || before === "" ? [] : before.split(/\r?\n/);
        const newLines = change.after === "" ? [] : change.after.split(/\r?\n/);
        let start = 0, oldEnd = oldLines.length, newEnd = newLines.length;
        while (start < oldEnd && start < newEnd && oldLines[start] === newLines[start]) start++;
        while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) { oldEnd--; newEnd--; }
        changePreview = { removed: oldLines.slice(start, Math.min(oldEnd, start + 2)).map(line => line.slice(0, 240)),
          added: newLines.slice(start, Math.min(newEnd, start + 2)).map(line => line.slice(0, 240)) };
      }
      // Compare the actual states, not the requested replacement (which may be normalized or repeated).
      // The existing character LCS has quadratic cost, so large changes are left unmeasured.
      changeCounts = null;
      try {
        const oldChars = Array.from(before || ""), newChars = Array.from(change.after);
        let start = 0, endOld = oldChars.length, endNew = newChars.length;
        while (start < endOld && start < endNew && oldChars[start] === newChars[start]) start++;
        while (endOld > start && endNew > start && oldChars[endOld - 1] === newChars[endNew - 1]) { endOld--; endNew--; }
        const oldMiddle = oldChars.slice(start, endOld), newMiddle = newChars.slice(start, endNew);
        if (!oldMiddle.length || !newMiddle.length) {
          changeCounts = { added: newMiddle.length, removed: oldMiddle.length,
            addedBytes: Buffer.byteLength(newMiddle.join(""), "utf8"), removedBytes: Buffer.byteLength(oldMiddle.join(""), "utf8"),
            unit: "unicode_code_points", method: "character_lcs" };
        } else if ((oldMiddle.length + 1) * (newMiddle.length + 1) <= 1000000) {
          const diff = require("./ave-diff").computeDiff(oldMiddle, newMiddle, false);
          const added = diff.filter(item => item.op === "+"), removed = diff.filter(item => item.op === "-");
          changeCounts = { added: added.length, removed: removed.length,
            addedBytes: Buffer.byteLength(added.map(item => item.text).join(""), "utf8"),
            removedBytes: Buffer.byteLength(removed.map(item => item.text).join(""), "utf8"),
            unit: "unicode_code_points", method: "character_lcs" };
        }
      } catch (_) { /* Metrics must never turn a successful write into a failed tool. */ }
      const relative=path.normalize(relativeToProject(args.file_path));
      changedFiles.set(relative.toLowerCase(),relative);
      if (!written.has(file)) written.set(file, before);
      seen.set(file, change.after);
      return { file_path: file, changed: true, review: reviewAfter ? "pending after this turn" : "approved",
        ...(change.normalizedWhitespace ? { edit_normalization: "VERTEX trimmed leading/trailing spaces or tabs in old_string and new_string to match the source. Your boundary whitespace was inaccurate; use the exact source whitespace on the next edit. The change is applied and awaits review." } : {}) };
    }
    if (name === "Bash") {
      if (typeof args.command !== "string" || !args.command.trim()) throw new Error("A command is required.");
      const location = commandLocation(args);
      const unapplied = location.cwd !== root && pendingChanges ? (await pendingChanges()).map(change => change.file) : [];
      if (location.purpose === "build" && location.cwd === project && unapplied.length)
        throw new Error("The project build would omit unapplied working-copy edits. Finish this turn so VERTEX can show Review, then build the project after Apply. Pending files: " + unapplied.join(", "));
      const details = { ...args, ...location, ...(unapplied.length ? { unapplied_changes: unapplied, warning: "This command runs outside the working copy and does not include its unapplied changes." } : {}) };
      if (options.shellWithoutAsking !== true || (location.cwd !== root && location.cwd !== project)) await permission(name, details);
      active();
      const projectDiff = reviewAfter && root !== project ? require("./project-command-diff") : null;
      let projectBefore, projectSnapshotError;
      if (projectDiff) {
        try { projectBefore = await projectDiff.snapshot(project); }
        catch (error) { projectSnapshotError = error.message; }
      }
      const win = process.platform === "win32";
      const commandResult = await new Promise(resolveCommand => {
        let failure;
        const capture = commandOutput.collect({ directory: outputDirectory });
        const output = vscode.window?.createOutputChannel ? require("./build-runner").output(vscode) : null;
        output?.show(true);
        output?.appendLine("> " + args.command + "    (" + location.cwd + ")");
        const limit = Math.min(900000, Math.max(1000, Number(args.timeout) || (location.purpose === "build" ? 900000 : 120000)));
        const child = spawn(win ? "powershell.exe" : "/bin/sh",
        win ? ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding; $OutputEncoding = [Console]::OutputEncoding; " + args.command] : ["-lc", args.command],
        { cwd: location.cwd, env: require("./assistant").nodeEnv(), windowsHide: true, detached: !win });
        // The shell leads its own process group. Killing only the shell leaves its pipeline running with the
        // output pipes open, so "close" never comes and the chat waits for the command without end.
        let forceTimer;
        const killTree = signal => {
          if (!child.pid) return;
          if (win) { spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on("error", () => child.kill()); return; }
          try { process.kill(-child.pid, signal); } catch (_) { /* The group has already ended. */ }
        };
        const stop = error => {
          if (failure) return;
          failure = error;
          killTree("SIGTERM");
          forceTimer = setTimeout(() => killTree("SIGKILL"), 2000);
        };
        const onAbort = () => stop(Object.assign(new Error("The command was stopped."), { code: "ABORT_ERR" }));
        const limitTimer = setTimeout(() => stop(Object.assign(new Error("The command timed out after " + limit + " ms and was stopped."), { code: "ETIMEDOUT" })), limit);
        if (controller.signal.aborted) onAbort();
        else controller.signal.addEventListener("abort", onAbort, { once: true });
        child.stdout?.setEncoding("utf8"); child.stderr?.setEncoding("utf8");
        child.stdout?.on("data", text => { capture.write("stdout", text); output?.append(text); });
        child.stderr?.on("data", text => { capture.write("stderr", text); output?.append(text); });
        child.on("error", error => { failure = error; });
        child.on("close", (code, signal) => {
          clearTimeout(limitTimer); clearTimeout(forceTimer);
          controller.signal.removeEventListener("abort", onAbort);
          output?.appendLine("[exit " + code + (signal ? ", " + signal : "") + "]");
          const captured = capture.finish();
          resolveCommand({ ...location, ...(unapplied.length ? { unapplied_changes: unapplied, warning: details.warning } : {}),
            code: code === null ? -1 : code, ...(failure?.code ? { error_code: failure.code } : {}), ...captured,
            ...(output ? { output_channel: "VERTEX Build" } : {}),
            ...(signal ? { signal } : {}), ...(failure ? { error: failure.message.slice(0, 2000) } : {}),
            ...(win && /InvalidEndOfLine/.test(captured.stderr) ? { hint: "Windows PowerShell 5.1 does not support && or ||. The project folder is already cwd; retry the single command directly, e.g. git log -1 --oneline. Git did not run. Do not substitute a changelog for Git output." } : {}) });
        });
      });
      if (projectBefore) {
        try {
          const changed = projectDiff.show(vscode, project, projectBefore, await projectDiff.snapshot(project));
          if (changed.length) { commandResult.project_changed_files = changed; commandResult.project_diff = "Shown in Bash changes in project; these changes are already in the real project and need no Apply."; }
        } catch (error) { projectSnapshotError = error.message; }
      }
      if (projectSnapshotError) commandResult.project_diff_error = "Could not verify changes in the real project: " + projectSnapshotError;
      if(reviewAfter && pendingChanges && location.cwd===root){
        for(const change of await pendingChanges()){
          const relative=path.normalize(change.file);
          changedFiles.set(relative.toLowerCase(),relative);
        }
      }
      return compactVerifiedVsix(commandResult, project);
    }
    throw new Error("Unknown local tool: " + name);
  }
  return {
    schemas,
    changes() { return [...written].map(([file, before]) => ({ file: path.relative(root, file).replace(/\\/g, "/"), before: before || "", after: read(file), status: before === null ? "added" : "changed" })); },
    dispose() { controller.abort(); approve.dispose(); },
    closeApprovals() { approvalsClosed = true; return approve.cancelPending(); },
    settled() { return serial; },
    pending() { return outstanding; },
    completed() { return completed.slice(); },
    call(name, args = {}) {
      outstanding++;
      const run = serial.then(async () => {
        active();
        if(name==="Bash"&&inPlaceSed(args.command)&&!reviewAfter&&!options.prepareEdit)
          throw new Error("In-place shell edits need a review copy. Use Edit or Write for this folder.");
        if(name==="Bash"&&inPlaceSed(args.command)&&options.prepareEdit)await switchToReview();
        if(name==="Bash"&&inPlaceSed(args.command)&&reviewAfter){
          const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
          let command=args.command;
          for(const [from,to] of [[project,root],[project.replace(/\\/g,"/"),root.replace(/\\/g,"/")]])
            command=command.replace(new RegExp(escape(from),process.platform==="win32"?"gi":"g"),to);
          args={...args,command,target:"working_copy",directory:undefined};
        }
        const id = "local_" + crypto.randomBytes(8).toString("hex");
        const loggedArgs = name === "Bash" ? { ...args, ...commandLocation(args) } : args;
        const input = { ...loggedArgs };
        for (const key of ["file_path", "path"]) if (input[key] && !(name === "Read" && commandOutput.owns(input[key]))) input[key] = resolve(input[key], name === "Read" || name === "Glob" || name === "Grep");
        if(options.beforeTool&&await options.beforeTool(name,args)===false)return {skipped:true,reason:"Not started because the user supplied new instructions; reconsider this call under the updated request."};
        options.onToolStart?.(name,args);
        if (options.onStep) options.onStep({ kind: "use", id, name, input, provider: "local" });
        try {
          changeCounts = null; changePreview = null;
          const result = await execute(name, args);
          if (name === "Bash") { completed.push({ command: args.command, result }); if (completed.length > 8) completed.shift(); }
          if (options.onStep) options.onStep({ kind: "result", id, name, content: name === "Read" ? result.text : JSON.stringify(result), historyResult: result, is_error: name === "Bash" && result.code !== 0, provider: "local", resultBytes: Buffer.byteLength(JSON.stringify(result), "utf8"), ...(changeCounts ? { changeCounts } : {}), ...(changePreview ? { changePreview } : {}) });
          return result;
        } catch (error) {
          if (options.onStep) options.onStep({ kind: "result", id, name, content: error.message, is_error: true, provider: "local" });
          if(name!=="Edit"||!/^The edit's old_string is not in /.test(error.message)||args.replace_all||!args.old_string?.includes('\\"'))throw error;
          const retryArgs={...args,old_string:args.old_string.replace(/\\"/g,'"'),new_string:args.new_string.replace(/\\"/g,'"')};
          const probe=approval.change("Edit",{...retryArgs,file_path:resolve(args.file_path)},read);
          if(probe.error)throw error;
          const retryId="vertex_edit_retry_"+crypto.randomBytes(8).toString("hex"),retryName="VERTEX Edit retry";
          if(options.onStep)options.onStep({kind:"use",id:retryId,name:retryName,input:{file_path:resolve(args.file_path),reason:"Remove literal JSON quote escapes after one exact match"},provider:"vertex"});
          try{
            const retried=await execute("Edit",retryArgs);
            retried.edit_normalization="VERTEX retried Edit after removing literal JSON quote escapes from old_string and new_string. The retry succeeded.";
            if(options.onStep)options.onStep({kind:"result",id:retryId,name:retryName,content:JSON.stringify(retried),is_error:false,provider:"vertex",...(changeCounts?{changeCounts}:{})});
            return retried;
          }catch(retryError){
            if(options.onStep)options.onStep({kind:"result",id:retryId,name:retryName,content:retryError.message,is_error:true,provider:"vertex"});
            throw retryError;
          }
        } finally {
          options.onToolEnd?.(name,args);
        }
      });
      const finished = run.finally(() => { outstanding--; });
      serial = finished.catch(() => {});
      return finished;
    }
  };
}


// Reuse the selected source tree: inherited root rules come before nearer directory rules.
// Oversized/unreadable rules are explicit, never silently presented as fully read.
function projectRules(cwd, boundary = cwd) {
  const root = path.resolve(boundary), current = path.resolve(cwd), relative = path.relative(root, current);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) throw new Error("Rule directory is outside the source tree.");
  const directories = [root];
  for (const part of relative.split(path.sep).filter(Boolean)) directories.push(path.join(directories.at(-1), part));
  const rules = [];
  for (const directory of directories) for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    const file = path.join(directory, name);
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink()) { rules.push({ path: file, complete: false, error: "Not a regular rule file; inspect before editing." }); continue; }
      if (stat.size > 65536) { rules.push({ path: file, complete: false, bytes: stat.size, error: "Read the complete file in pages before editing; it was not embedded." }); continue; }
      rules.push({ path: file, complete: true, text: fs.readFileSync(file, "utf8") });
    } catch (error) { if (error.code !== "ENOENT") rules.push({ path: file, complete: false, error: error.message }); }
  }
  return rules;
}

// Report the extension host, which also executes VERTEX local tools (including remote VS Code hosts).
function environment(cwd) {
  const os = require("node:os");
  const win = process.platform === "win32";
  return "Execution environment (actual extension host):\n" + JSON.stringify({
    platform: process.platform, os: os.type(), release: os.release(), architecture: process.arch,
    localToolShell: win ? "Windows PowerShell 5.1 (powershell.exe), not Bash or PowerShell 7" : "/bin/sh (not necessarily Bash or the user's interactive shell)",
    workingDirectory: cwd || null, cwdAlreadySelected: Boolean(cwd),
    extensionNodeVersion: process.version,
    dependencyStatus: "External git, node, python, Java and build tools are not verified. Check the required executable and version before relying on it. The extension's Node runtime does not imply node is on PATH.",
    shellRules: win ? "Use native Windows paths and one command per call. No &&, || or /c/... paths. Invoke git directly from cwd." : "Use POSIX sh syntax and quote paths; do not assume Bash features.",
    nativeProviderShell: "CLI providers may use their own shell; verify it before applying shell-specific syntax."
  }) + "\n\n";
}

module.exports = { schemas, create, environment, projectRules, glob, compactVerifiedVsix };
