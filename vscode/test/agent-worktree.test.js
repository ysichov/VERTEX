"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const worktree = require("../agent-worktree");

const made = [];
function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-repo-"));
  made.push(dir);
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  git("config", "core.autocrlf", "false");
  fs.writeFileSync(path.join(dir, "a.txt"), "one\n");
  fs.writeFileSync(path.join(dir, ".gitignore"), "build/\n");
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "start");
  return dir;
}
test.after(() => made.forEach(dir => fs.rmSync(dir, { recursive: true, force: true })));

test("the copy starts from the folder as it is: uncommitted and new files in, ignored ones out", async () => {
  const dir = repo();
  fs.writeFileSync(path.join(dir, "a.txt"), "one\nuncommitted\n");
  fs.writeFileSync(path.join(dir, "new.txt"), "fresh\n");
  fs.mkdirSync(path.join(dir, "build"));
  fs.writeFileSync(path.join(dir, "build", "out.bin"), "x");
  const copy = await worktree.open(dir);
  try {
    assert.equal(fs.readFileSync(path.join(copy.dir, "a.txt"), "utf8"), "one\nuncommitted\n");
    assert.equal(fs.readFileSync(path.join(copy.dir, "new.txt"), "utf8"), "fresh\n");
    assert.equal(fs.existsSync(path.join(copy.dir, "build")), false);
    assert.deepEqual(await copy.changes(), [], "nothing changed yet");
  } finally { await copy.remove(); }
  assert.equal(fs.existsSync(copy.dir), false, "removed");
});

test("changes are listed per file; approved ones are carried over and not listed again", async () => {
  const dir = repo();
  const copy = await worktree.open(dir);
  try {
    fs.writeFileSync(path.join(copy.dir, "a.txt"), "one\ntwo\n");
    fs.writeFileSync(path.join(copy.dir, "b.txt"), "bee\n");
    const changes = await copy.changes();
    assert.deepEqual(changes.map(c => [c.file, c.status, c.conflict]), [["a.txt", "changed", false], ["b.txt", "added", false]]);
    assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "one\n", "the user's folder is untouched");
    await copy.apply(changes[0]);
    assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "one\ntwo\n");
    copy.keep(changes[1]);
    assert.deepEqual(await copy.changes(), []);
    fs.writeFileSync(path.join(copy.dir, "b.txt"), "bee reworked\n");
    assert.deepEqual((await copy.changes()).map(c => c.file), ["b.txt"], "a reworked file shows again");
  } finally { await copy.remove(); }
});

test("a file the user changed meanwhile is a conflict and is not overwritten; revert puts the user's version back", async () => {
  const dir = repo();
  const copy = await worktree.open(dir);
  try {
    fs.writeFileSync(path.join(copy.dir, "a.txt"), "assistant\n");
    fs.writeFileSync(path.join(dir, "a.txt"), "user\n");
    const [change] = await copy.changes();
    assert.equal(change.conflict, true);
    await assert.rejects(copy.apply(change), /overlap/);
    assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "user\n");
    await copy.revert(change);
    assert.equal(fs.readFileSync(path.join(copy.dir, "a.txt"), "utf8"), "user\n");
    assert.deepEqual(await copy.changes(), []);
  } finally { await copy.remove(); }
});

test("changes that do not overlap are merged; the merged file goes to the folder and the copy", async () => {
  const dir = repo();
  fs.writeFileSync(path.join(dir, "m.txt"), "1\n2\n3\n4\n5\n6\n7\n8\n");
  execFileSync("git", ["add", "-A"], { cwd: dir });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "m"], { cwd: dir });
  const copy = await worktree.open(dir);
  try {
    fs.writeFileSync(path.join(copy.dir, "m.txt"), "1\nassistant\n3\n4\n5\n6\n7\n8\n");
    fs.writeFileSync(path.join(dir, "m.txt"), "1\n2\n3\n4\n5\n6\n7\nuser\n");
    const [change] = await copy.changes();
    assert.equal(change.conflict, false);
    assert.equal(change.merged, true);
    assert.equal(change.after, "1\nassistant\n3\n4\n5\n6\n7\nuser\n");
    assert.equal(change.before, "1\n2\n3\n4\n5\n6\n7\nuser\n", "the review compares with the folder as it is");
    await copy.apply(change);
    assert.equal(fs.readFileSync(path.join(dir, "m.txt"), "utf8"), "1\nassistant\n3\n4\n5\n6\n7\nuser\n");
    assert.equal(fs.readFileSync(path.join(copy.dir, "m.txt"), "utf8"), "1\nassistant\n3\n4\n5\n6\n7\nuser\n");
    assert.deepEqual(await copy.changes(), []);
    // The next edit of the same file is measured against what the folder holds now: no stale conflict.
    fs.writeFileSync(path.join(copy.dir, "m.txt"), "1\nassistant\n3\nmore\n5\n6\n7\nuser\n");
    const [next] = await copy.changes();
    assert.equal(next.conflict, false);
    assert.equal(next.merged, false);
  } finally { await copy.remove(); }
});

test("a declined overlap leaves the folder's version in the copy, and the redone change is not a conflict", async () => {
  const dir = repo();
  const copy = await worktree.open(dir);
  try {
    fs.writeFileSync(path.join(copy.dir, "a.txt"), "assistant\n");
    fs.writeFileSync(path.join(dir, "a.txt"), "user\n");
    const [change] = await copy.changes();
    assert.equal(change.conflict, true);
    await copy.keep(change);
    assert.equal(fs.readFileSync(path.join(copy.dir, "a.txt"), "utf8"), "user\n");
    fs.writeFileSync(path.join(copy.dir, "a.txt"), "user\nassistant\n");
    const [redone] = await copy.changes();
    assert.equal(redone.conflict, false);
    await copy.apply(redone);
    assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "user\nassistant\n");
  } finally { await copy.remove(); }
});

test("a folder outside git has no copy", async () => {
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-plain-"));
  made.push(plain);
  assert.equal(await worktree.open(plain), null);
});

test("refresh: what the user changed in the folder reaches the copy before the assistant works again", async () => {
  const dir = repo();
  const copy = await worktree.open(dir);
  try {
    assert.deepEqual(await copy.refresh(), [], "nothing changed yet");
    // A file the assistant has not touched takes the folder's version.
    fs.writeFileSync(path.join(dir, "a.txt"), "one\nby hand\n");
    fs.writeFileSync(path.join(dir, "new.txt"), "made by hand\n");
    assert.deepEqual((await copy.refresh()).sort(), ["a.txt", "new.txt"]);
    assert.equal(fs.readFileSync(path.join(copy.dir, "a.txt"), "utf8"), "one\nby hand\n");
    assert.equal(fs.readFileSync(path.join(copy.dir, "new.txt"), "utf8"), "made by hand\n");
    assert.deepEqual(await copy.changes(), [], "the user's own edits are not the assistant's changes");
    assert.deepEqual(await copy.refresh(), [], "brought once");
  } finally { await copy.remove(); }
});

test("refresh: a change still waiting for review is merged with the user's, and an overlap stops the turn", async () => {
  const dir = repo();
  fs.writeFileSync(path.join(dir, "a.txt"), "one\ntwo\nthree\nfour\nfive\n");
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "five"], { cwd: dir });
  const copy = await worktree.open(dir);
  try {
    fs.writeFileSync(path.join(copy.dir, "a.txt"), "ONE\ntwo\nthree\nfour\nfive\n");     // the assistant, undecided
    fs.writeFileSync(path.join(dir, "a.txt"), "one\ntwo\nthree\nfour\nFIVE\n");          // the user, by hand
    assert.deepEqual(await copy.refresh(), ["a.txt"]);
    assert.equal(fs.readFileSync(path.join(copy.dir, "a.txt"), "utf8"), "ONE\ntwo\nthree\nfour\nFIVE\n");
    const [change] = await copy.changes();
    assert.equal(change.conflict, false);
    assert.equal(change.before, "one\ntwo\nthree\nfour\nFIVE\n", "measured against the user's version");
    fs.writeFileSync(path.join(dir, "a.txt"), "uno\ntwo\nthree\nfour\nFIVE\n");          // overlaps the assistant's line
    await assert.rejects(copy.refresh(), /a\.txt changed in your folder .* overlap/);
    assert.equal(fs.readFileSync(path.join(copy.dir, "a.txt"), "utf8"), "ONE\ntwo\nthree\nfour\nFIVE\n", "the copy is left as it was");
  } finally { await copy.remove(); }
});

// Git keeps LF and the folder has CRLF, as Windows checks files out.
async function crlfCopy(lines) {
  const dir = repo(), run = args => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  run(["config", "core.autocrlf", "true"]);
  fs.writeFileSync(path.join(dir, "h.md"), lines.join("\r\n") + "\r\n"); run(["add", "h.md"]);
  run(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "crlf"]);
  return { dir, copy: await worktree.open(dir) };
}
test("line ends are not changes: a CRLF file merges with the assistant's LF lines and keeps its CRLF", async () => {
  const { dir, copy } = await crlfCopy(["## Old", "", "text", "", "end"]);
  try {
    const file = path.join(dir, "h.md"), copied = path.join(copy.dir, "h.md");
    fs.writeFileSync(copied, "## New\n\n" + fs.readFileSync(copied, "utf8"));       // as the VSIX version entry is put on top
    fs.writeFileSync(file, "## Old\r\n\r\ntext by hand\r\n\r\nend\r\n");
    const [shown] = await copy.changes();
    assert.deepEqual([shown.conflict, shown.merged], [false, true]);
    assert.deepEqual(await copy.refresh(), ["h.md"], "the chat goes on");
    const [change] = await copy.changes();
    assert.equal(change.conflict, false);
    await copy.apply(change);
    assert.equal(fs.readFileSync(file, "utf8"), "## New\r\n\r\n## Old\r\n\r\ntext by hand\r\n\r\nend\r\n");
    assert.deepEqual(await copy.changes(), []);
  } finally { await copy.remove(); }
});
test("a CRLF file the assistant wrote anew with LF merges; the same line changed twice is still a conflict", async () => {
  const { dir, copy } = await crlfCopy(["1", "2", "3", "4", "5", "\u0436"]);
  try {
    const file = path.join(dir, "h.md"), copied = path.join(copy.dir, "h.md");
    fs.writeFileSync(copied, "1\n2\n3\n4\nassistant\n\u0436\n");
    fs.writeFileSync(file, "1\r\nuser\r\n3\r\n4\r\n5\r\n\u0436\r\n");
    const [change] = await copy.changes();
    assert.equal(change.after, "1\r\nuser\r\n3\r\n4\r\nassistant\r\n\u0436\r\n");
    fs.writeFileSync(file, "1\r\n2\r\n3\r\n4\r\nuser\r\n\u0436\r\n");
    assert.equal((await copy.changes())[0].conflict, true);
    await assert.rejects(copy.refresh(), /h\.md changed in your folder .* overlap/);
  } finally { await copy.remove(); }
});

test("snapshot uses a private index even while the source index is locked; stages and stash stay untouched", async () => {
  const dir = repo(), run = args => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  fs.writeFileSync(path.join(dir, "a.txt"), "staged\n"); run(["add", "a.txt"]);
  fs.writeFileSync(path.join(dir, "a.txt"), "working\n");
  fs.mkdirSync(path.join(dir, "build"));
  fs.writeFileSync(path.join(dir, "build", "tracked.txt"), "staged ignored\n"); run(["add", "-f", "build/tracked.txt"]);
  fs.writeFileSync(path.join(dir, "build", "tracked.txt"), "current ignored\n");
  fs.writeFileSync(path.join(dir, "build", "ignored.txt"), "excluded\n");
  fs.writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  const index = fs.readFileSync(path.join(dir, ".git", "index")), head = run(["rev-parse", "HEAD"]);
  const refs = run(["show-ref"]);
  fs.writeFileSync(path.join(dir, ".git", "index.lock"), "owned by another process");
  const copy = await worktree.open(dir);
  try {
    assert.equal(fs.readFileSync(path.join(copy.dir, "a.txt"), "utf8"), "working\n");
    assert.equal(fs.readFileSync(path.join(copy.dir, "build", "tracked.txt"), "utf8"), "current ignored\n");
    assert.equal(fs.existsSync(path.join(copy.dir, "build", "ignored.txt")), false);
    assert.equal(fs.readFileSync(path.join(copy.dir, "new.txt"), "utf8"), "untracked\n");
    assert.deepEqual(fs.readFileSync(path.join(dir, ".git", "index")), index);
    assert.equal(run(["rev-parse", "HEAD"]), head); assert.equal(run(["show-ref"]), refs);
    assert.equal(fs.readFileSync(path.join(dir, ".git", "index.lock"), "utf8"), "owned by another process");
    assert.deepEqual(await copy.changes(), []);
  } finally { await copy.remove(); }
});

test("snapshot preserves tracked deletions, renames and symlinks", async () => {
  const dir = repo(), run = args => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  fs.writeFileSync(path.join(dir, "remove.txt"), "remove\n");run(["add", "remove.txt"]);
  run(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "deletion fixture"]);
  fs.unlinkSync(path.join(dir, "remove.txt"));fs.renameSync(path.join(dir, "a.txt"), path.join(dir, "renamed.txt"));
  if (process.platform !== "win32") fs.symlinkSync("renamed.txt", path.join(dir, "link"));
  const copy = await worktree.open(dir);
  try {
    assert.equal(fs.existsSync(path.join(copy.dir, "remove.txt")), false);
    assert.equal(fs.existsSync(path.join(copy.dir, "a.txt")), false);
    assert.equal(fs.readFileSync(path.join(copy.dir, "renamed.txt"), "utf8"), "one\n");
    if (process.platform !== "win32") assert.equal(fs.readlinkSync(path.join(copy.dir, "link")), "renamed.txt");
    assert.deepEqual(await copy.changes(), []);
  } finally { await copy.remove(); }
});


test("unresolved merge conflicts are reported before creating a snapshot", async () => {
  const dir = repo(), run = args => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  const branch = run(["branch", "--show-current"]).trim();
  run(["checkout", "-qb", "other"]);fs.writeFileSync(path.join(dir, "a.txt"), "other\n");
  run(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "other"]);
  run(["checkout", branch]);fs.writeFileSync(path.join(dir, "a.txt"), "main\n");
  run(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "main"]);
  assert.throws(() => run(["merge", "other"]));
  const index = fs.readFileSync(path.join(dir, ".git", "index"));
  await assert.rejects(worktree.open(dir), /Resolve the Git merge conflicts/);
  assert.deepEqual(fs.readFileSync(path.join(dir, ".git", "index")), index);
});
