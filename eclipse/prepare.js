"use strict";
// Run before PDE export: bundle the same implementation used by VS Code.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const target = path.join(root, "org.vertex.abap.ui", "assistant");
fs.mkdirSync(target, { recursive: true });
for (const file of ["assistant.js", "mcp.js", "selector.js", "versions.js", "task-visual.js", "session-log.js", "context-protection.js", "direct-search.js", "anthropic.js", "anthropic-pricing.js", "chat-progress.js", "tool-result.js", "model-budget.js", "antigravity.js"]) {
  fs.copyFileSync(path.join(root, "vscode", file), path.join(target, file));
}
for (const file of ["bridge.js", "chat.js"]) {
  fs.copyFileSync(path.join(__dirname, file), path.join(target, file));
}
fs.mkdirSync(path.join(target,"resources"),{recursive:true});
fs.copyFileSync(path.join(root,"org.vertex.abap.ui","resources","vertex-controls.css"),path.join(target,"resources","vertex-controls.css"));
console.log("Prepared Eclipse assistant runtime.");
fs.copyFileSync(path.join(root, "org.vertex.abap.ui", "resources", "object-tools.js"), path.join(target, "object-tools.js"));
// Value origin runs in the plugin's browser: the VS Code analysis and page as one script, its stylesheet, and the
// Eclipse page that hosts them.
fs.writeFileSync(path.join(target, "value-origin.js"), require("./value-origin-bundle").bundle(root));
fs.writeFileSync(path.join(target, "abaplint.js"), require("./frontend-bundle").abaplint(root));
fs.copyFileSync(path.join(root, "vscode", "value-origin.css"), path.join(target, "value-origin.css"));
// The pages that ask their view carry its one-request bridge (eclipse-calls.js), put in by eclipse/pages.js.
fs.copyFileSync(path.join(root, "vscode", "log-flow.js"), path.join(target, "log-flow.js"));
const { page } = require("./pages");
fs.writeFileSync(path.join(target, "value-origin.html"), page("value-origin.html"));
console.log("Prepared Eclipse Value origin.");
// Path to This Line: its page; the path itself is built in the analysis worker (vertex-frontend.js below).
fs.writeFileSync(path.join(target, "reach-path.html"), page("reach-path.html"));
// Run Select: its page; the SELECT is decided in the analysis worker (select-query.run in vertex-frontend.js).
fs.copyFileSync(path.join(__dirname, "run-select.html"), path.join(target, "run-select.html"));
// Session Logs: VS Code's log reading as one browser script, and the page that hosts the report.
fs.writeFileSync(path.join(target, "logs.js"), require("./logs-bundle").bundle(root));
fs.writeFileSync(path.join(target, "session-logs.html"), page("session-logs.html"));

// Review before activation runs the shared reviewer in SWT's browser.
const reviewControls = require("../vscode/vertex-logo").fill(fs.readFileSync(
  path.join(root, "org.vertex.abap.ui", "resources", "vertex-controls.css"), "utf8"));
fs.writeFileSync(path.join(target, "code-review.js"), 'var __dirname = "";\n' + require("./frontend-bundle").build(
  root, [["vertexCodeReview", "vscode/code-review.js"]], { externals: {
    crypto: "{ randomBytes: n => Buffer.from(window.crypto.getRandomValues(new Uint8Array(n))) }",
    path: "{ join: (...parts) => parts.join('/') }",
    fs: "{ existsSync: () => true, readFileSync: () => " + JSON.stringify(reviewControls) + " }",
    "./vertex-logo": "{ fill: text => text }",
    "./task-visual": "(() => { const module = { exports: {} };\n"
      + require("../vscode/task-visual").source() + "\nreturn module.exports; })()",
    ...Object.fromEntries(["./prompt-files", "./git-commit", "./git-prompts"].map(name =>
      [name, "new Proxy({}, {get: () => () => {throw new Error('Git prompt editing belongs to the host');}})"])),
  } }));

// The statement rules are org.vertex.abap.ui/resources/vertex-abap-control.js itself; vscode/abap-control.js only
// finds that file. Copying it over the rules - as this script did - left a finder where the rules belong.

fs.writeFileSync(path.join(root,'org.vertex.abap.ui/resources/vertex-frontend.js'),require('./frontend-bundle').bundle(root));

fs.copyFileSync(path.join(root,"vscode/licenses/abaplint-MIT.txt"),path.join(root,"org.vertex.abap.ui/resources/abaplint-MIT.txt"));

// VERTEX Smart Debugger is the same page in both editors; only its host bridge differs.
fs.copyFileSync(path.join(root, 'vscode/pages/visual-debug.html'), path.join(target, 'visual-debug.html'));
fs.copyFileSync(path.join(__dirname, 'visual-debug-host.js'), path.join(target, 'visual-debug-host.js'));
// The VERTEX logo the debugger turns while it analyses: vscode/images/logo.png, the one file, put in the bundle for the
// build (git ignores the copy). PageView puts it where a page marks VERTEX_LOGO.
fs.copyFileSync(path.join(root, 'vscode/images/logo.png'), path.join(target, 'vertex-logo.png'));
