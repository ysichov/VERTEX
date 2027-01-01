# VERTEX DevTools

AI coding agent, ABAP development tools and SAP MCP integration.

**Version: 0.9.168**


[**VERTEX DevTools**](https://github.com/ysichov/VERTEX) is a new set of plugins for VS Code and Eclipse ADT.

**Standalone AI Code Agent for local Git projects — any programming language (VS Code).**

VERTEX can work as an AI coding agent for an ordinary local Git repository: Python, JavaScript, TypeScript, Java, C#, Go, ABAP or another language. Open the project folder in VS Code, choose a provider and a model that supports tool calls, and give the agent a task in the VERTEX chat. No SAP system or ABAP project is required.

- Search and read project files, explain code, implement changes and work with Git diffs.
- Review the agent's edits in an isolated Git working copy, then approve files and **Apply** them to your folder; decline files to discard their changes, or use **Delete Declined** / **Delete All Changes**.
- Run the project's own build and test commands after Apply; failures can be sent back to the agent for correction.
- Use Claude Code, Codex / ChatGPT subscription, Google Antigravity, EPAM CodeMie, GitHub Copilot or a supported API provider, with optional session logs.

**Quick start:** open a local Git folder → open the VERTEX panel → choose a provider/model in **LLM Providers** → ask for a change → review the diff → **Apply**.

**Quick start in SAP GUI (Windows):** the agent runs a report in your SAP GUI, records it with Smart Debugger and explains the result with steps you can replay. See [Quick start: an AI agent in SAP GUI](#quick-start-an-ai-agent-in-sap-gui).

**Serverless, in VS Code** - the ABAP transpiler runs ABAP on your machine:

- runs a report (its selection screen, then the list), a method of a local class or a function module; for a method or a function module the panel asks the parameters, and their values can be saved as named variants to run again
- only SELECTs go to the SAP system, read through ADT; the logic runs locally
- every step and every value change recorded: step, set breakpoints, replay the run to any step
- a value followed back to a clickable formula of how it was calculated, each part opening the line that produced it

**Against SAP:**

- AI assistant over any SAP system, and an MCP server for Claude Code, Codex and Copilot
- enhanced ABAP editor: ABAP Unit, ATC, block-by-block review before activation
- AI-driven ADT debugger: conditions SAP evaluates, a verdict naming the line
- VERTEX Smart Debugger with recording and replay
- forward and backward usage analysis, down to the formula of a value (BSE)
- the path to a line: the conditions inside its METHOD or FORM under which it runs
- version history, diff and transport review
- code explorer: metrics, UML, Logic and Calls diagrams
- data explorer (SelecTor): tables, joins, pivots

Several of them grew out of earlier SAP GUI tools.

![VERTEX architecture: VS Code and Eclipse ADT connect to shared VERTEX Web UI tools, with an MCP server for AI assistants and an optional SAP backend](https://raw.githubusercontent.com/ysichov/VERTEX/main/docs/architecture2.png)

The ABAP side, this repository's [`src/`](https://github.com/ysichov/VERTEX/tree/main/src), is
optional: everything works over ADT alone. With it, a transport's review can also be saved to SAP,
in the `ZAVE_REVIEW` table AVE uses; without it, reviews are saved to files. The last column says
what needs it.

| Tool | Grew out of | What it does | ABAP backend |
|---|---|---|---|
| **Enhanced Code Editor** | — | Hover with a data element's domain resolved, Go to (F12) with SAP-resolved interface method implementations, Outline, Save & Activate and block-by-block Review & Activate, ABAP Unit into the Test Explorer (Ctrl+Shift+F10), ATC into Problems (Ctrl+Shift+F2), where-used (Shift+F12), SAP's keyword documentation (F1) | not needed |
| **AI-driven ADT debugger** | [Smart Debugger](https://github.com/ysichov/Smart-Debugger) | Breakpoints with conditions SAP evaluates, ADT variable watchpoints with optional value conditions, the run started in WebGUI, the stops, a short dump reported instead of silence, a verdict naming the line and the values; the VERTEX chat has it built in, Claude Code and Codex reach it over MCP as `vertex-debug` | not needed |
| **VERTEX Smart Debugger** | — | The same session on screen: source, breakpoints, stack, every variable, tables as grids, and the flow chart and player for a recorded run. The first recorded SAP stop includes Globals such as selection-screen values. SAP & Transpiler Logs lists SAP recordings and available transpiler runs for replay or deletion; SAP recordings can also be renamed. | not needed |
| **Value Origin** | [ACE](https://github.com/ysichov/ACE) | Forward Usage Analysis - how a value is computed, down from a line across calls: the static call stack, the derivation as *FLOW*, *Formula* or *Expression*, each as a tree or a diagram; Backward Usage Analysis - where the values of a routine go in its callers, by SAP's where-used | not needed |
| **Path to This Line** | — | The conditions inside a METHOD or FORM under which the line at the cursor runs - enclosing branches, earlier branches that must be false or must not be taken because they leave, CHECKs - written as in the code; in the Diagram the Reachability toggle lights up that path | not needed |
| **Block folding** | — | IF, CASE, LOOP, TRY, METHOD, FORM and other ABAP blocks and their branches fold by the code's structure, so unformatted code folds too | not needed |
| **AI Assistant** | [ABAP-AI-Code](https://github.com/ysichov/ABAP-AI-Code) | Chat over any configured SAP system: reads, explains and changes code — the change lands in the tab, reviewed block by block before activation — runs the tests and ATC on an object, and drives the debugger | not needed |
| **Versions / Reviewer** | [AVE](https://github.com/ysichov/AVE) | Version history, the diff between two versions, the review of a whole transport with approve, decline and comments, each block's author and, with Blame, the developer who wrote each changed line, and the two MCP transport tools | to save reviews in SAP |
| **Code Explorer** | [ACE](https://github.com/ysichov/ACE) | Metrics (McCabe, Halstead, maintainability), UML, the Calls diagram of an object and the Logic diagram of one method, report event, FORM or MODULE; a method opened from Calls draws its Logic diagram in the same picture | not needed |
| **Data Explorer (SelecTor)** | [Simple Data Explorer](https://github.com/ysichov/Simple-Data-Explorer) | Tables, views and CDS with select-options, a join built from the dictionary's foreign keys, a pivot over either | not needed |

**Grew out of** names where a tool's ideas were worked out first; those projects are not developed
further. VERTEX does not depend on them: nothing from Simple Data Explorer, ACE, AVE, Smart
Debugger or ABAP-AI-Code has to be installed, and none of their code is called. Code Explorer,
Value Origin and VERTEX Smart Debugger read ADT source and analyse it with abaplint in the editor; SelecTor
builds its statements and reads them through ADT's standard data preview; the version history and its diff
come from ADT's revision feed, as in Eclipse's Revision History, and the review of a transport is
built from them in the window. Saving a review to SAP needs one resource of VERTEX's own ABAP,
`src/`, because ADT's data preview can read a table but not write it; the AVE repository itself is
not needed.


## Getting started

### Git and external tools (VS Code)

Install Git and make the `git` executable available on the VS Code extension host's `PATH` for Git History, diffs, commits and isolated local Git history/working copies. Isolated storage is still real Git: a folder without `.git` does not remove this dependency.

GitHub access, a remote repository and publishing are not required for local Git operations. For GitHub HTTPS operations, authenticate on the VS Code extension host (including the remote host for SSH, WSL or containers): run `gh auth login --hostname github.com --git-protocol https --web`, complete browser sign-in, then run `gh auth setup-git --hostname github.com`. Retry the operation in VERTEX. Install GitHub CLI first if `gh` is unavailable, or configure a Git credential manager. VERTEX runs Git without interactive credential prompts; GitHub account passwords are not accepted for Git authentication.

Check `git --version` in the environment where VERTEX runs, then fully restart VS Code after installing Git or changing `PATH`. On Windows, make Git available from other programs; on macOS/Linux, install Git through the system tools or package manager. With Remote SSH, WSL or a container, Git must be installed on that extension host, not only on the desktop computer.

Ordinary API chat needs the configured provider credentials and network access; it does not require Git, SAP, Python or a separate Node.js installation. Claude Code, Codex and CodeMie modes require their installed client and authentication. Project builds/tests require that project's own toolchain. VERTEX local commands use Windows PowerShell 5.1 on Windows and `/bin/sh` elsewhere; commands and paths must match that host. The bundled Node runtime does not mean an external `node` command is installed. Taking the chat's SAP tools from ARC-1 or mcp-abap-adt (the panel's MCP list) needs Node.js installed, for `npx`; vibing-steampunk needs its `vsp` executable.


Recommended companion extension:
[ABAP by Lars Hvam](https://marketplace.visualstudio.com/items?itemName=larshp.vscode-abap)
(`larshp.vscode-abap`). It is optional; VERTEX registers ABAP independently.

Open Welcome with **VERTEX: Get Started** in the Command Palette.

## Code Agent and Git

Use **SAP** and **Folder** at the top of the chat to enable those sources. Click the **context bar** beside the model selector to choose the primary folder. Right-click **Folder** or press Shift+F10 while it has focus to add reference folders for reading. **Disable all** clears active system sources and **Restore selection** restores them. Use the **Request context** checkboxes to turn blocks on or off. Click a block name to preview and edit it. **Save** uses the edited text for requests from this panel, and **Reset** restores the generated text. The context bar shows the estimated size of enabled blocks in KB against 1,024 KB, including at the start of a new conversation. Click it to open the context diagram in a separate editor tab. Use the checkboxes to select blocks and click tiles to inspect messages and available tool results. Check **SAP** as well to enable both sources together: local project files and Git reviews stay available alongside the selected SAP system, editor and MCP tools. Check only one to use that source alone. Follow-up requests retain source-code tool history from selected previous exchanges; non-source tool details, including Bash output and logs, are omitted. Ask the agent to read them again when needed. Source is identified by supported file extensions and SAP source-read tools, so other formats may also be omitted. Jev assigns a topic to chat requests whenever the selected decision model is enabled and available, regardless of context mode or history setting. With **Auto (Jev)**, topic selection and a relevance check can exclude exchanges from the next request. The relevance check compares earlier prompts and answers with the current request; source tool results and image attachments are not assessed by that check, so their exchanges are retained at that stage. Topic selection can still exclude them. With **Full history**, Jev still tags the request and the chat sends all earlier exchanges unless a specific conversation topic or Git review is selected. Source can become stale and large histories can exceed provider limits. Tool history is kept in the active conversation, not reconstructed from Session Logs. The local **GUI<->ABAP Script** server requires Windows. With **SAP** off, the picker offers SAP GUI servers and **VERTEX Orchestrator**. On macOS and Linux, the picker stays hidden unless a compatible GUI server is configured or **SAP** is enabled with an active ADT system. To have your own `vertex.chat.mcpServers` entry treated as a SAP GUI server, add `"sapGui": true` to it; it logs on with the system active in VERTEX. **Void** sends your message and attached images without project or SAP context; its only tools are those of a SAP GUI server or the orchestrator, when chosen. It uses the selected topic’s history when a topic is chosen and otherwise sends the complete chat history. Explicit web searches use the separate Web search path described below.

**Builds on Windows.** In **Folder** mode, click the folder name at the top of the chat to choose a project without changing the VS Code workspace. The picker lists workspace folders and folders recently chosen in VERTEX; **Browse** adds another, and **Follow active file / workspace** restores automatic selection. Ask the agent to build the selected project. Local file and command tools stay available even when the SAP toolset is VERTEX Orchestrator. Commands use Windows PowerShell 5.1 and require command approval; builds default to the real project folder and exclude unapplied working-copy edits. For VERTEX itself, run `node vscode/package.js` from the repository root with Node.js and npm on PATH.

**Agent.** The agent reads your folder directly. On its first edit, VERTEX prepares an isolated Git working copy; changed files are read from that copy while unchanged files remain current in your folder. Review edits file by file: **Approve** the files to copy into your folder, **Decline** those to discard, then select **Apply**. To discard only marked files while leaving the others pending, select **Delete Declined**. **Decline All** marks every file; **Delete All Changes** discards every pending edit after confirmation. When closing a review, you can delete all edits or choose specific files to delete. Declining or deleting does not send a rework request to the model. After Apply it can run the project's own build and test commands and fix failures.

In an assistant change review, **ASK Jev** at the top assesses the whole text diff; the file header assesses that file, and a block button assesses one block. Jev compares the visible change with the user requests assigned to the conversation topic, including later refinements. Its advice does not run the program or apply the change.

**Automatic checks.** After edits, before review, VERTEX checks changed JavaScript (`.js`, `.cjs`, `.mjs`) for syntax and undefined names, JSON for parsing errors, and inline scripts in HTML and JavaScript HTML templates. Project code is parsed, never executed by these built-in checks. Existing diagnostics are counted separately from new ones. The answer and Logs & Cost show **PASSED**, **FAILED** or **UNVERIFIED**; these describe the checks performed, not proof that every feature works. Generated script interpolations, unsupported languages and unavailable checks are disclosed. A failure goes back to the selected model for one repair attempt, followed by another check; persistent failures remain visible when you review the files.

For project linters and tests, add `vertex.ai.verification.commands` to the project's `.vscode/settings.json`, for example:

```json
{
  "vertex.ai.verification.commands": [
    { "glob": "**/*.py", "command": "python -m compileall ." },
    { "glob": "**/*.js", "command": "npm test" }
  ]
}
```

Each matching command runs once per verification pass in the agent's working folder, with a two-minute timeout and the existing shell permission setting. In Git projects with review, the assistant can run Bash commands and builds. Host checks run in its copy; Bash changes in the real project open a read-only Git diff immediately, while changes in the copy go through Apply. Globs match repository-relative paths; commands in a selected subfolder run from that subfolder. Dependencies ignored by Git are absent from the copy: install them there when needed, or the check cannot pass. A declined command is **UNVERIFIED**. Choose commands that check rather than rewrite source. Runtime behavior, data contracts and generated code require suitable tests; a successful static check or VSIX build does not establish those. Checks describe the working copy before Apply, including any pending changes from earlier turns.

**Git History** (VERTEX panel, beside **Folder**) lists the folder's commits with date, author and message, filtered by date range, month or author. **Uncommitted changes** at the top opens the working changes against HEAD. **Push…** in the header pushes the current branch to a remote; **PR…** opens GitHub's pull request page for a pushed branch. Commits not yet pushed are marked with a dot before the hash.

Turn on **Stat** next to refresh to see commit counts by year. Select a year, month and day to see changed files and line counts. Expand a file to see dated commit cards, newest first, with messages and small text diffs. Select a commit hash to open the full file diff. Use **Author** to view one contributor and **Back** to return one level.

The timeline shows commit counts immediately and draws added and removed lines on a common scale when the calculation finishes. Hover over a period for exact totals. Use the arrows to move to the previous or next year or month.
In **Uncommitted changes**, **Commit…** appears while there are changes to commit. Both Git views show **Push…** when the current branch can be sent to its default destination and **PR…** when the published branch has commits ahead of the default GitHub base. These checks use the last known remote branch state.

**Git review.** A commit or the uncommitted changes open as a file tree beside the diff of the selected file, in **Compact** (changed blocks) or **Full** view. **Open** on a block, or a line number in the diff, opens the file at that line: the working file for uncommitted changes, the file as the commit has it (read-only) for a commit. **ASK AI** asks about a block, a file or the whole change. **ASK Jev** assesses a block, file or the whole visible text diff. It finds each file's latest Edit, Write or approved Review in saved logs, reads the topic recorded there, and sends all user requests in that topic, including earlier refinements. A whole-diff assessment includes the topics linked to all its files. This also works when the current chat is empty. Files hidden by `vertex.git.hiddenExtensions` (by default `.md`, `.log`) and files marked `linguist-generated` in `.gitattributes` are kept out of the AI context.

**Review prompts.** A dropdown above the blocks chooses what **ASK AI** and **Copy prompt** ask for: **Technical review** (bug hunt), **Business review** (against requirements pasted one per line), **Documentation**, **Test plan** or **Release notes**. A question typed in the chat refines the chosen prompt. With TypeSafe Jev set up, **Sort blocks with Jev** puts the most significant blocks first and, for a business review, points at the blocks that likely implement each requirement. Right-click **Copy prompt** and choose **Edit Prompts** to edit the prompt texts, including the commit message and pull request generators; user versions are saved in `~/.vertex/prompts/`.

**Commit, Push, PR.** **Commit** opens Summary and Description fields; **Generate with AI** drafts them from the reviewed diff. The branch selector switches branches. Open the **Branch** menu to create a branch or delete a local branch already merged into the default branch. **Push** previews what it sends and sends committed changes only, never with force. **PR** (github.com remotes) opens GitHub's comparison page with a generated title and description; you publish it on GitHub.

**Large classes and programs:** a question about a class or report of more than about 24 KB does not send its whole source to the model. The model first gets the class definition and the list of methods with their lines and callers, or a map of the program's classes, methods and forms, and then reads only the methods it needs. The map covers the INCLUDE programs of a report and the includes and modules of a function group; for a class, ask about its local or test classes by name. Ask as usual, for example "which methods call REFRESH?" A change is made the same way: only the changed methods are sent back, and the result appears unsaved in the editor tab.

**Web search:** in any context mode, including **Void**, Jev decides whether the request needs fresh public information before the model starts. Claude Code and CodeMie use their built-in `WebSearch` and `WebFetch` tools, Codex uses native live search, Antigravity uses its built-in `search_web` (it finds pages but does not open them), Gemini API uses Google Search grounding, and OpenAI API uses Responses API `web_search`. Other API providers report that Web search is unavailable. Search may incur charges and does not accept screenshots.

**Logs & Cost** (the **$** icon in the VERTEX title bar; the former Session Logs and Usage & Cost windows are now one) has a **Logs | Flow | Usage & Cost** switch and a shared date range, **Today** by default. Usage & Cost shows tokens and USD cost by date, activity, provider and model; conversation rows show Model and Jev costs separately, and ≈ marks estimates (for example CodeMie's list-price estimate), not the service bill. Anthropic API costs in the chat panel and Session Logs are calculated from actual tokens at published list prices, including caching; account discounts are not included. Existing logs are calculated when opened. Screenshot recognition and Jev topic routing/tagging appear inside their parent conversation in Session Logs; conversation totals include these calls, and ≈ marks totals that include estimated Jev costs.

In Logs & Cost, requests matched to a skill are hidden from the conversation list and its prompt rows by default. Select **Skill requests** above the list to show them; usage totals still include hidden requests. Older entries without a recorded skill match remain visible.

Enable `vertex.ai.log.answers` to retain complete model responses in Logs, including code generated only in chat. Secret values are still masked.

In Logs or Flow, **Open recorded tool result** opens the saved result of a tool call in an editor. It contains what the session log retained, which can be masked or incomplete. In a Bash card's details, **Open recorded Bash output** opens the saved stdout and stderr in an editor; a larger command may instead offer **Open full command output file**. The link marks partial output when the command exceeded the inline limit without a saved file.

For new folder sessions, enable `vertex.ai.log.tools` to see measured local-result sizes and successful Edit/Write counts on Flow cards. `C` counts UTF-8 bytes of the serialized local result before provider encoding; it is not the CLI's complete model request. Read contents are not logged by `vertex.ai.log.tools` alone. With `vertex.ai.log.request` enabled, historical tool calls, arguments and results embedded in follow-up requests are saved, including source code and potentially sensitive plain text; keep the logs private. Structured credential masking still applies, but arbitrary secrets in plain text may remain. Enable `vertex.ai.log.request` to save every serialized chat request body sent by direct API providers, with its exact UTF-8 byte size; complete `Read` tool results are replaced by size markers, and program source and secrets are sanitized. This records VERTEX's outgoing body, not provider-added processing. Claude Code/Codex subscription and Copilot request bodies are not exposed through their host interfaces. `vertex.ai.log.toolResults` is on by default and saves each complete VERTEX or MCP tool result, including Read contents, while program source is replaced with object references. Log size therefore follows the size of the results returned by the tools. Turn it off to keep summaries only; tool calls still appear in Flow when result logging is on. Open the prepared request card for sizes of supplied project-rule texts (`AGENTS.md` / `CLAUDE.md`) and named editor source or selected fragments, measured as JSON-encoded UTF-8 bytes within the protected prepared prompt; partial texts and all fragments are marked. These sizes overlap the prepared total and may overlap each other when a fragment and its document are both sent. They are not a breakdown of all context files. Prepared context bytes and recorded result totals are separate, and code counts are Unicode code points and UTF-8 bytes from measured edits, not the final accepted diff. The user-card byte total covers only edits with byte measurements (the count is shown); very large changes may be unmeasured and older logs may lack byte measurements.

Choose **Flow** in **Logs | Flow | Usage & Cost** to replace the table with a graphical conversation view. Within Flow, **Step | Steps | Context** switches between a selected request as a left-to-right action flow, all recorded actions, and the prior messages Jev included or excluded for each request. **Step** shows one prompt as a left-to-right action flow; use the prompt list beside the mode buttons to choose any request in the conversation. Its cards follow user action → model step → tool call and result → response, including the image-recognition result when recorded. Directional connections show recorded step order within and between actor columns, not inferred dependencies. In **Step**, tool-calling rounds share one VERTEX column headed **Round N**: a compact processing card shows the panel model name and tool-call count above the individual calls, without duplicating their requests. Round headers show recorded model cost, total Read result bytes and Edit/Write change totals where available; measured counts identify partial totals. Round 0 sums available costs of preparation services such as Jev and screenshot recognition; missing costs are omitted and known incomplete sums are marked partial. CLI run cost cannot be attributed to individual rounds when the provider did not report it. New local Write calls show a bounded preview of the actual change when `vertex.ai.log.tools` and `vertex.ai.log.localCode` are enabled; older logs or other providers may not contain the previous file state. Consecutive Edit-only rounds without recorded Thinking appear as an **Edit group**, not as a claim of one model request. Select its header for the recorded rounds and their metadata, or an individual edit for its details. Select other header cards or tools for their complete logged details. Text-only rounds retain their response previews. In **Steps**, **LLM processing** cards retain the round number, tool-purpose or response preview, response type and recorded input/output tokens. Metadata-only rounds are marked explicitly. Each Flow column names its prompt number, topic and question at the top. The prepared LLM request is a separate unnumbered block in Steps. Consecutive tool calls in Steps sit inside a Thinking block as compact operation cards; select a card to inspect its recorded call and result. Context numbers included blocks and identifies their source prompt. Excluded history is summarized as a percentage without individual cards. A summary above the graph totals estimated LLM context tokens saved across requests with recorded selections and separates topic-selection savings from duplicate-attempt savings. Reconstructed older records show an unattributed estimate because they did not record duplicate checks. Each column shows included context blocks and summarizes excluded history by percentage in its saved-token comparison bar. Context uses theme colors to identify included topics; excluded blocks are hidden. Block height compares estimated token counts across the visible requests, with the number printed on each block. The current question is always included, so the first request shows 100% of its conversation context and zero savings. Savings compare the selected history plus that question with the full history plus that question, estimated as characters / 4. When a selected topic has several completed exchanges, one additional Jev check evaluates which prior results are verified successes and which attempts they can replace. For binary Jev answers, the Yes probability is the confidence measure; no separate confidence field is required. A failed attempt resolved by a strongly verified result may be removed at 65% duplicate probability; other exchanges require 80%. The retained representative is the verified result with the fewest recorded tool steps when known, otherwise the latest verified result; distinct requirements and unresolved failures stay. Incomplete attempts and legacy untagged exchanges are considered too. A local replay tool (`node vscode/test/context-dedup-replay.js <jev-audit.jsonl> --oracle`) diagnoses the saved VSIX-build case without copying log text into the repository; `--live` requires `VERTEX_JEV_KEY` and makes a new Jev call. The summary counts duplicate savings without drawing each omitted block. Older logs with saved routing indices and complete matching history show a reconstructed view; other requests show that context selection is unavailable. Select a conversation from the dropdown above the graph or use its previous/next buttons; the existing search, date and folder/SAP filters still apply. User requests form columns from left to right; Flow numbers only tool calls within each request, while model rounds retain their own numbers. Other events are unnumbered. A tool result is paired with its call as in Logs. In Logs, opening a conversation lists user requests numbered in the current sort order, continuing across pages of 30 with Previous/Next controls above and below the table; recognition and topic routing open inside their linked request by ID for new logs, with a time fallback for older logs. Flow uses the same request grouping: technical calls appear as blocks inside the request column. Prompt is first with its T topic badge; tools are indented beneath the model response that called them. Each numbered log event has its own block, with tool results paired to their calls; the column scrolls vertically for long requests. Topic headers and stage accents use the current VS Code theme. Absent stages are omitted. Click a stage to open its original details below the graph, including verification output and review decisions. **− / + / Fit** control zoom; the percentage is shown beside them, and **Ctrl + wheel** (or trackpad pinch) zooms around the pointer from 8% to 300%. Flow shows up to 48 requests in one horizontal strip; page arrows appear only for longer conversations. **Logs** shows the selected conversation's table. The graph groups stages for navigation; open **LLM steps** for the actual recorded tool/model sequence. Each Flow prompt lane shows its recorded new input, cache read, output tokens and reported cost, including linked Jev calls. A successful VSIX build returns a compact verified artifact path while the full packaging output remains in VERTEX Build and its output file. If Codex CLI does not report a price, the lane says so; a known Jev amount is labelled partial. Codex turns do not expose internal model-call counts. If WebGL is unavailable, the same clickable blocks remain readable. When an answer used several report runs, in SAP GUI or the ABAP transpiler, each run's calls stand under their own card; click the card to open the recording.


In the chat, streamed model thoughts and answer text appear in one chronological flow: thoughts use the theme reasoning color and answer text stays green. Codex requests a reasoning summary when the model provides one; the summary is labeled separately from raw model thoughts. To see the recorded Claude Code/CodeMie parts later, configure `vertex.ai.logPath` and enable `vertex.ai.log.answers`. Open **$ → Logs**, expand the conversation and request, then **Steps (chronological)**: **Thinking** and **Assistant text** parts appear between tool steps. Parts are saved during generation and before each new tool; received partial output remains after Stop or a provider error. Only reasoning actually supplied by the provider is available. Keep **Logs & Cost** open to see newly saved parts automatically: the visible report checks for log changes about every 1.5 seconds and keeps the conversation and open prompt sections. Hidden panels catch up when shown again; **↻** still refreshes manually. While a chat request is running, click its animated VERTEX logo to open its live Flow, including screenshot recognition. If selected before the log is ready, it opens when the session becomes available. The history mode controls sit below the message field, and **Stop** replaces **New conversation** during a request. The live view follows the first logged prompt after **New chat**; explicitly opened historical conversations remain pinned.

Session Logs numbers tool calls and shows query results as tables. Click a SELECT to reopen it in SelecTor with its joins and filters; this reads current SAP data. Click a revision link to read that historical source through the original SAPRead toolset and open it read-only. Codex turn totals are labelled separately from individual API model calls. Jev results in a conversation, its chronological steps and technical Jev logs offer **Rerun** and **Test in Jev chat** when the saved decision input is available. Rerun sends that same input to the recorded provider/model again; normal provider charges may apply. Test in Jev chat loads the saved input for editing. Older logs without a saved input show the controls disabled. In a context optimization's **Jev input**, expand an exchange to see its Jev questions and recorded answers together; its heading shows whether VERTEX kept it or excluded it in favor of another exchange. Older or incomplete logs may not contain enough information to show the outcome.

`vertex.chat.queryMaxRows` controls query rows sent to the LLM (default **100**) and the default fetch size. A larger explicit fetch reports provider totals, fetched rows and rows sent to the model separately. Narrow WHERE clauses, necessary columns and server-side aggregates avoid transferring unnecessary data. This setting does not change interactive SelecTor.

## Local ABAP execution

VERTEX runs ABAP on your machine with the bundled abaplint transpiler: open a local `.abap` report, choose **Run with ABAP Transpiler**, fill in the selection screen and read the output. With a breakpoint set the same panel is the debugger, and every step is recorded for replay. Only SELECTs go to the SAP system; an SAP program, class method or function module can run the same way.

Setup, what runs and the debugger: [Local ABAP execution](https://github.com/ysichov/VERTEX/blob/main/vscode/docs/local-execution.md).

## The ABAP backend

The [repository's `src/`](https://github.com/ysichov/VERTEX/tree/main/src) is needed for what ADT
cannot do: saving a transport's review to SAP, and the versions of data elements, domains and tables
on releases where ADT keeps none of them. It carries the `ZAVE_REVIEW` table, which AVE uses too,
`ZCL_VX_ADT_RES_STORE`, which writes a review into it, and `ZCL_VX_ADT_RES_DDIC`, which gives the
text of a dictionary object's version and of a method's own version; pull it with [abapGit](https://abapgit.org) and activate
it. On a system without it, reviews are saved to files (see *Code review of a transport*), and a
data element, domain or table ADT keeps no versions of is listed as needing the backend. With it, a
method in a review or in Versions has its own versions, as SE80 and AVE list them; without it, it is cut from the
versions of its class. The extension updates itself, the ABAP does not: a backend older than 0.9.46 reads no
method versions, so the method is cut from its class's versions, and Versions and the review's Build log say so and
ask for `src/` to be pulled with abapGit.
Everything else - Code Explorer, Value Origin, SelecTor, the version history, its diff and building
a review - reads SAP over ADT and needs no backend.

## First run

1. **Install the extension** from the Marketplace and reload the window.
2. **To save reviews in SAP, install the ABAP backend**: pull the
   [VERTEX repository's `src/`](https://github.com/ysichov/VERTEX/tree/main/src) with
   [abapGit](https://abapgit.org) on the SAP system and activate it. Nothing else waits for this
   step; without it, reviews are saved to files.
3. **Name your system**: **Ctrl+Shift+P → Preferences: Open User Settings (JSON)**, and add
   `vertex.systems` and `vertex.active` as in *Settings* below. The `url` is the ICM port, not the
   one SAP GUI connects to.
4. **Open VERTEX** from its icon in the Activity Bar, or **Ctrl+Shift+P → VERTEX: Open Panel**.
   The top line shows the active system; **VERTEX: Switch System** picks another.
5. **Open an object**: enable **SAP**, select **SAP Tools** on the second row of the panel header, pick a type, type a name - `Z*` lists what
   matches - and pick a function. For basic, VERTEX asks for the password once per system and keeps it in the
   operating system's credential store; SNC logs on through Secure Login Client without a prompt. Or just ask the chat: *open table SFLIGHT*, or type the name alone - a single word such as `SCARR` is looked up in the system first and opened without a model (an exact name is found among programs, classes, interfaces, packages and tables; a table opens on its data); only a word the system does not know goes to the model. When a name resolves to one object, the answer links its name and package to their SAP tabs; opening a source uses the current editor group.

## Settings

In the VERTEX panel's title, the server icon opens the **SAP Systems** table, the sparkle opens **LLM Providers**, and the gear opens every VERTEX setting in the Settings editor.

### Animations

`vertex.animations` sets the turning VERTEX logo and the waiting scenes (chat, VERTEX Smart Debugger, Tools):
`auto` (default) follows Windows and VS Code - when they ask for reduced motion, the animations are not shown;
`on` shows them even then, which a remote desktop or VDI usually needs, since Windows animations are off there;
`off` shows none. A view already open takes the change when it is opened again.

### Connecting

Configure `vertex.systems` in VS Code settings. `authType` defaults to `basic`: use
your SAP user and password. VERTEX asks for the password once and keeps it in the
OS credential store through VS Code SecretStorage, never in settings. A refused
password is discarded; the next operation asks again. Basic also works on remote
extension hosts. **VERTEX: Forget Credentials** clears the active system's stored
credentials.

**SAP Systems** (the server icon in the VERTEX panel's title) lists the configured systems. Per row: make it active, switch SNC or password logon, switch it off, **Log in** (the password is kept in the OS credential store), **Test** and **Delete**. Above the table: **Import from SAP Logon and Eclipse**, **Edit in settings.json** and the connection log.

In **SAP Systems**, the **SNC** checkbox switches a system between SNC single sign-on and password authentication.
Turning SNC off keeps its connection details in settings; turning it back on
requires `snc.partnerName` and an RFC address (`rfc.ashost`/`rfc.sysnr` or `rfc.mshost`/`rfc.sysid`). The checkbox changes only
that system's `authType`, without deleting or re-importing it. Basic authentication
asks for a password on the next request.

The universal VSIX carries prebuilt RFC bindings for Windows x64 and macOS on
Apple silicon. SNC requires local VS Code, Secure Login Client, and the SAP NW
RFC library installed on your computer. On Windows, VERTEX looks for
`sapnwrfc.dll` in `SAPNWRFC_HOME`, Windows System32, SAP GUI and `PATH`. On macOS,
put the SDK's `lib` directory on `DYLD_LIBRARY_PATH` before starting VS Code.
Your SAP account needs RFC authorization for `SADT_REST_RFC_ENDPOINT`.

Over RFC, hover and navigation send the whole source of the open object to SAP, and `SADT_REST_RFC_ENDPOINT` can dump (`XML_FORMAT_ERROR`) on a large one. `vertex.rfc.maxAnalysedLines` (default `0`, no limit) sets the longest source sent; an object whose source once made SAP dump is not sent again until the window is reloaded. For such a source, hover reports that it was not sent, and double-click and F12 find the name with abaplint inside that source - a name declared in another object is reached only through the static and instance calls VERTEX resolves itself.

The direct SNC connection builds on [fr0ster-forks' auth-broker PR #1](https://github.com/ysichov/VERTEX/pull/1): VERTEX sends ADT requests over RFC through `sap-rfc-lite` and `SADT_REST_RFC_ENDPOINT`. This path does not use SAP ADT for VS Code. The universal VSIX includes Windows x64 and macOS Apple silicon bindings, searches for an installed `sapnwrfc.dll` on Windows, and imports SNC/RFC settings from SAP Logon. The SAP RFC library itself stays outside the VSIX. A separate SDK installation may be unnecessary when a compatible library is already present, but that library is still required at runtime.

```json
"vertex.systems": [
  {
    "name": "<display name>",
    "url": "https://<ADT address>:<ICM port>",
    "client": "<client>",
    "user": "<ABAP user>",
    "authType": "snc",
    "snc": { "partnerName": "p:CN=SID, O=ACME", "qop": "9" },
    "rfc": { "ashost": "<application server>", "sysnr": "00" }
  }
]
```

**Several clients of one system.** List them in `clients` next to the default `client`: `"client": "600", "clients": ["600", "610"]`, or add one with **+** in the SAP Systems table. Choose the client in the VERTEX panel beside the system; each client keeps its own password, and a VERTEX window names its client in its tab (`VERTEX A4H 200`).

For SNC, `user` identifies the ABAP user the debugger targets; no password is
prompted for. Secure Login Client supplies the logon. `snc.partnerName` and
an RFC address are required; the RFC address is never derived from `url`. It is an application
server - `rfc.ashost` and `rfc.sysnr` - or, as for a SAP Logon group entry, a message server: `rfc.mshost`,
`rfc.sysid`, `rfc.group` (default `PUBLIC`) and, when its port is not `sapms<SID>`, `rfc.msserv` (e.g. `"3600"`).
Optional SNC settings are `qop` (`"1"`, `"2"`, `"3"`, `"8"`, `"9"`), `library`
(the SNC library path, discovered when omitted), and `myName` (the local SNC
name). `rfc.saprouter` is optional. `url` remains required for identity and WebGUI.

SNC can be refused before connecting:

- "SNC needs the local VS Code on Windows or macOS; this window runs on a remote host (‹remoteName›)."
- "SNC runs on Windows x64 and macOS on Apple silicon only."
- "This VERTEX package has no SNC support" if the RFC binding is missing.

If the SAP library or binding cannot load, VERTEX names the missing component
and includes the load failure.

Running a program under the debugger opens WebGUI. ADT breakpoints do not catch
a SAP GUI (SAP Logon) session. For SNC systems too, browser logon for WebGUI is
SAP's (SSO certificate/SPNego or password), independent of SNC.

The Eclipse plugin inherits its connection from the ABAP project. There is no
project to inherit from here, so the systems are a list and one of them is
active. They live in VS Code's own settings file: **Ctrl+Shift+P →
Preferences: Open User Settings (JSON)**, and the entries below go into it.
Workspace settings (`.vscode/settings.json`) work too and override the user's.

A first install opens **Get started with VERTEX** (VS Code's Get Started page; later Help > Get Started): import the systems, test them, choose the assistant, add the VERTEX MCP server - each step with its button. The quickest way is **VERTEX: Import SAP Systems** (also a button in **SAP Systems** and a link under `vertex.systems` in Settings); it offers only systems not yet configured. It takes each
system's host and instance from SAP Logon or an Eclipse ADT project (so SAP Logon is optional on macOS), and the client and user from the ADT workspace. Recent workspaces from Eclipse installations, including macOS `.app` bundles, are offered when they still contain ADT projects or logon settings; an old remembered workspace is not offered separately. Another folder can be chosen. On macOS, SAP GUI for Java connections are read automatically from `~/Library/Preferences/SAP/SAPGUILandscape.xml` (also `SAPUILandscape.xml` and `SAPUILandscapeGlobal.xml`). Choose **No Eclipse workspace** to import from SAP GUI alone; client and user are then requested. A connection without `systemid` is accepted when its name is an exact three-character SAP system ID, such as `E19`. It then
looks for ADT on the usual ports - 443NN and 80NN for the instance, then 44300, 8000, 50001, 50000, 443, 80, 8443,
8080 - offering only addresses that answer. **VERTEX: Test SAP Systems** then logs on to each configured system and
says what is wrong, if anything; for basic, the password it asks for is kept in the OS credential store, never in settings. **VERTEX: Remove SAP Systems** lets you select entries to delete from `vertex.systems`; it switches to a remaining system if the active one was removed. The original SAP Logon or ADT entries stay available for a later import. The import also checks where the debugger can open WebGUI (`/sap/bc/gui/sap/its/webgui`): on the system's `url` it needs nothing; served on another address that answered - say `url` on HTTP 8000, WebGUI on HTTPS 44300 - or behind a redirect to a host this computer resolves, it writes that as `webgui`; found nowhere, it says so, and `webgui` is set by hand.
By hand, the entries look like this; the HTTP(S) port is in SMICM > Goto > Services.

```json
"vertex.systems": [
  {
    "name": "DEV",
    "url": "https://host.example.com:44300",
    "client": "100",
    "user": "DEVELOPER"
  }
],
"vertex.active": "DEV"
```

The `url` is the ICM port, not the one SAP GUI connects to.
`allowInsecureCertificate` accepts a certificate that cannot be verified, which
development systems often have; it is off by default on purpose.

### Systems with SNC single sign-on

A system that logs on with SNC single sign-on - SAP Logon's *Activate Secure Network
Communication* without *SNC logon with user/password* - has no password VERTEX could use over HTTP.
**VERTEX: Import SAP Systems** reads a SAP Logon entry's SNC name, protection level and RFC address into VERTEX's own SNC connection: the application server and instance of a direct entry, the message server, system ID and logon group of a group entry. It finds the ADT HTTP address; the client and user come from the selected Eclipse workspace or are asked.
When an SNC connection fails, its message names the address it used, and the VERTEX output (**Open connection log**
in **SAP Systems**) records each connection. `vertex.rfcTrace` `1`-`3` has the SAP NW RFC SDK write its own trace,
`dev_rfc*.log`, into `vertex.rfcTraceFolder` (by default `vertex-rfc-trace` in the system temporary folder) from the
next connection; **Open RFC trace folder** opens it.

Code reviews are saved where `vertex.review.storage` says: `table` (default) - SAP's
`ZAVE_REVIEW`, shared with AVE; `file` - one JSON file per request; `both` - the table is read
first and every save writes both. A system without VERTEX's ABAP keeps reviews in files whatever
the setting says. `vertex.review.folder` is required when reviews use file storage; it contains one
`<system>/<request>.json` per request. Run **VERTEX: Choose Review Folder** to select a directory,
or enter its path in Settings. Relative paths use the first workspace folder.

```json
"vertex.review.storage": "file",
"vertex.review.folder": "C:/reviews"
```

## Commands

**VERTEX: Open Panel** (or the VERTEX icon in the Activity Bar) opens the chat. With **SAP** enabled, **SAP Tools** on the second header row opens the tools window. Choose an object type and a name, then a function - Object Navigator, Data (SelecTor), UML, Metrics, Calls and Logic diagrams, Diff, Versions and the review of a transport.

For a UI5 application, select **UI5 / BSP**, enter its BSP name and open **Object Navigator**. The tree shows the UI5 ID from `manifest.json` and the BSP files; expand folders and click a text file to read it beside the tree. The editor is a read-only snapshot. Name search uses the BSP name, not the UI5 ID.

To find text, check one or more files or folders in the BSP tree, enter the value in **Search selected files**, and choose **Search**. A checked folder includes its subfolders; check the application root to search all its files. Results show the path, line and matching text; click a result to open the file at that line. Binary resources are skipped, inaccessible files are reported, and the result stops at 1,000 matching lines.

Expand an OData V2 data source to inspect local Gateway registration, its registered DPC and MPC classes and their superclasses. CDS data sources explicitly declared in the MPC's SADL model appear as read-only links. A service on a remote backend, a RAP binding, or a CDS used indirectly by ABAP may require further analysis.

Expand **UI5 references (static scan)** under a service to find literal entity-set names in the application's JS, TS, XML and JSON. Each result opens its file at the matching line; a CDS is shown when the entity-set name matches a SADL structure. Results are static text matches, not proof of a runtime request or of which model a file uses. The scan is limited to 200 files and 500 hits and reports skipped files or truncation; dynamic paths and generated preload files are not analysed.

Every command and window: [Commands and the VERTEX DevTools window](https://github.com/ysichov/VERTEX/blob/main/vscode/docs/commands.md).

In **VERTEX DevTools**, choose **Search ABAP Source** in the object-type dropdown. Enter a package or package mask and the text to find. Select a hit to open its source line or view the physical include in Tools. This mode requires the VERTEX source search resource on the SAP system.

## Clickable ABAP source

The old SAP GUI was great because every meaningful name was something that could be clicked.
VERTEX applies that idea to the editable `vertex-sap` source document rather than replacing the
editor with a read-only code viewer. The aim is that ABAP names become hoverable and clickable as
their context becomes known.

Currently supported:

- Hover a local variable or conventional class attribute to see its `TYPE` or `LIKE` declaration.
  Lookup prefers the current method, then its parameters, and finally the class sections. The
  popup shows the compact declaration result without unrelated call-site text.
- Hover a method to see only its parameter sections, with one parameter per line. This applies to
  multiline and chained `METHODS:` declarations as well as local methods; a supported static
  `CLASS=>method` call is resolved after its target class has been read.
- Press **F12**, double-click, or run **VERTEX: Go to (by context)** on `METHOD` / `METHODS` to
  switch between a method declaration and implementation in the same class document. The same
  action follows an unqualified local call such as `build_layout( )`, and follows a supported
  variable to its declaration.
- A name declared in another object - `abap_bool` from the type pool, an interface constant,
  another class's attribute - shows its declaration in the hover, and double-click or Go to
  opens it there: a class or a program as its VERTEX tab, any other kind read-only.
- Hover a data element such as `versno` to see its domain, type and length.
- Hover, double-click and Go to work inside a read-only view too.
- Interfaces open as editable VERTEX tabs, like programs and classes; creating one is not offered.
- Double-click the class in `NEW zcl_foo( )` to open its constructor.
- Select lines and choose **VERTEX: Blame Selection** in the context menu. Gutter strips mark the
  changes, and the default summary shows the author and date once per consecutive version block. Hover the marked
  source text for details or to compare versions. Use **VERTEX: Blame: Summary / Full** in the context menu
  to show details beside every line or return to the summary.
- The Outline view lists a class's sections and methods, or a program's events, forms, modules and
  local classes; a click goes to the implementation. Ctrl+Shift+O, the breadcrumbs and sticky
  scroll use the same list.
- Double-click `IF` or `CASE` to jump to `ENDIF` / `ENDCASE` and back; Ctrl+click or F12 walks
  through `ELSEIF`, `ELSE` and `WHEN`.
- A static call such as `ZCL_FOO=>bar( )` opens the target class at the implementation of `bar`.
  An instance call such as `mo_splitter->set_row_sash( )` does the same when `mo_splitter` has a
  visible `TYPE REF TO` declaration. `CALL FUNCTION 'Z_FOO'` opens the function module source,
  including systems that expose it through an alternate `FUGR/*` ADT reference.
- **VERTEX: Back** (`Alt+Left`) returns along the locations opened by VERTEX. On a variable
  declaration, repeating Go to also returns to the previous VERTEX location.

Interface method calls navigate to the implementation reported by SAP, including calls on references inferred from factory results. The target can be an interface-qualified `METHOD interface~method`. If SAP supplies no implementation, VERTEX does not substitute the interface declaration.

Navigation is provided only for source read through VERTEX and therefore does not depend on an
ADT project being open. If SAP ABAP Development Tools is available, its own editor navigation and
context-menu commands remain available too.

### Source view versus editable source

Every object does not have the same action set. The object type determines the available VERTEX
functions: transports focus on Versions and review; classes and programs can offer source,
metrics, flow/scheme and diff; packages offer their package-level views. This keeps unavailable
or meaningless actions out of the toolbar.

**There is no View source function.** The source is the editor: choosing an object to read opens its
VERTEX tab (ask the chat to open it, as below), and the structure of that tab - a class's
sections and methods, a program's forms, events and local classes - is VS Code's **Outline**, Ctrl+Shift+O and
the breadcrumbs, with a click to go to the line. In a class, choose `IMPLEMENTATION`, `ENDCLASS (definition)`
or `ENDCLASS (implementation)` to jump to that line. These entries also work in a standalone ABAP file.
In standalone ABAP files, F12, Ctrl+click, and double-click use the same class and block targets as the SAP editor.
Go to Implementation, Go to Type Definition and Find All References can resolve targets in available local sources.
In Tools an object starts on its first function: UML for a
class, Metrics for a program. The Parts list at the left of Tools stays for the functions that follow one
part: the Logic and Calls diagrams. Metrics and UML draw the whole object and have none.

The chat context follows the active function. UML sends the diagram's object, nodes, method names and relationships instead — not
a method signature — so it can be analysed directly. Ask the chat explicitly to *open* or *edit*
an object — for example, *Open ZCL_FOO please* — to open a normal, editable VS Code tab instead.
Changes made there are still sent to SAP only through **VERTEX: Review & Activate** or **VERTEX: Save & Activate**.

## Value Origin

In VS Code the analysis is reached through **VERTEX Smart Debugger**: a breakpoint's *Analyze flow path* is
Forward Usage Analysis from that point - to the next checked point the flow meets, else to the end - for the value
chosen in Variables, and its *Where used* is Backward Usage
Analysis. Neither has an editor menu or palette entry of its own. What follows describes the analysis itself.


Without a value chosen in Variables, Analyze flow path offers FLOW with Full scope; Formula, Expression and BSE are disabled until a value is chosen.

**Find the cause of a wrong value in SAP.** Choose the value, click *Analyze flow path* and press **Find cause in SAP** in the **More** menu. The VERTEX chat leads through it, without a model: start the program with a case that comes out right, stop it in the block the chat names and press **Right run is stopped**; then do the same with the wrong case and press **Find the cause**. The search steps along the path, goes into the call whose result differs and stops at the statement that makes the difference. The chat explains how it came there; each `#` number opens that step in **VERTEX Smart Debugger**, which shows the search as a recording. Answer **The cause**, or **Expected, go on** for a difference that is as it should be, such as another order number. Afterwards you can step back through the recording and go on in the debugger, which is still open. The search changes variables back and runs calls a second time, so what they write to the database is written twice.

VERTEX takes **GUI<->ABAP Script** when it sees the debugger, and **SAP GUI DIAG** otherwise, for systems where GUI scripting is switched off; the chat names the way it took. Setting up both: [Smart Debugger through SAP GUI](#record-in-sap-gui-without-the-chat).

The same works in SAP alone: press **Copy path for Smart Debugger**. In SAP GUI run the case with the right result, stop in the block that calculates the value, start [Smart Debugger](https://github.com/ysichov/Smart-Debugger#search-along-a-path) and press **Path: right run**; then do the same with the wrong case and **Path: find cause**. Function modules are not part of the path yet; VERTEX names what is missing.

Both Value Origin windows expose **Analysis log** directly above the flow. **Copy log** copies the engine, source loading and parsing times, source closure, definitions, dependency edges, traversal, warnings, and Formula/Expression diagnostics. The log is accessible without enabling the technical sections.

Choose a value in Variables of **VERTEX Smart Debugger** and click *Analyze flow path* on a breakpoint
(Forward Usage Analysis, formerly *Analyze Variable Value Origin*). It answers how that value is computed, down from the breakpoint across calls, without running
the program: the sources are read through standard ADT and parsed with the bundled abaplint, customer code (`Z*`, `Y*`, `/namespace/`)
is followed, and standard ABAP objects stay analysis boundaries.
With no value chosen it draws the flow forward from the breakpoint - the routine from there on and every customer routine it calls - without a slice of a value.

The result has a **Type**. *FLOW* is what the program does - its statements grouped by class and
method, nested by blocks and their branches, with a node on each call edge naming what that call
passes (`lv_scenario -> IV_SCENARIO`); it narrows from *Full* to *BSE*, which is what the
analysis found and the path that led to it. *Formula* is how the value was computed: `a = b + c`
at the top, and the definitions of `b` and `c` as its branches. *Tree* and *Diagram* are two
views of whichever Type is chosen; **Depth**, a number field that stops at the deepest level the flow has, decides how far the tree opens - along the call
stack in FLOW, along the derivation in Formula - and one button beside it, which offers *Collapse all* and then *Expand all*, says whether the levels shown are open, whatever
the depth. Breakpoints in the editor stop the flow where a run would stop: VERTEX names the breakpoint reached and asks whether to stop the analysis there, continue to the next breakpoint or ignore the breakpoints.

*Where used* (Backward Usage Analysis) goes the other way: from the routine up into its callers, found by SAP's where-used, following the value - the variable under the cursor, or else the routine's parameters and attributes - through each caller and further up. Standard SAP code is not followed. Breakpoints stop the walk one level of callers at a time. The tab must be saved.

**Run Select.** **VERTEX: Run Select** (editor context menu) runs the SELECT at the cursor read only through ADT's data preview and shows the rows beside the code. Values only the running program supplies are dropped from the WHERE, and the dropped parts are listed. A SELECT on one table, view or CDS entity opens in SelecTor with its conditions as selection lines; a SELECT with joins opens in SelecTor's Join when the dictionary supports it.

With the VERTEX SQL pilot installed on the SAP system, use **Run Select** on a `WITH … SELECT` statement to show up to 100 rows beside the code. The pilot supports `T002` and CTEs, requires display authorization for `T002`, and expects SQL literals in place of ABAP host variables.

**Expression** is a third Type beside FLOW and Formula: the derivation written out as one formula,
by substitution alone. Each definition stands where its value is read; a step that adds or takes
off a share of the value before it (`a = a + a * p`) is written as that value times one plus (minus)
the share, so the formula grows by a factor per step, not by a copy of everything before it. A value
that every statement of a step reads stays a named step. Type conversions (`CONV decfloat34( ... )`)
are left out of Formula and Expression alike. Under the formula, each value that comes from a table
is a link to the statement that reads it, written by its own name (`WEIGHT_KG`; the class shows on
the pointer, and only two values of one name carry the class), with the `SELECT` cut to the field
that concerns it, the table and the conditions. When the order of the steps is data, as in a loop
over a configured pipeline, **Load selected configuration** reads `ZLOG_PIPELINE` for the chosen
scenario: the steps then stand in the order the pipeline runs them, and a step the pipeline lacks is
named above the tree as not run. Without it the definitions stay side by side - their order is not
in the code.

The debugger's *Analyze flow path* draws Flow, Formula and Expression with the same code: only
where the rows come from differs. The assistant is given what is on screen - the flow, the formula
or the expression, within the depth set - labelled as analysis, not a run.

What it does not claim: a concrete database-dependent iteration order, a runtime value, or which
branch a dispatch takes. Those stay explicit boundaries, and the analysis log below the tree
says what was read and where it stopped.

## VERTEX chat

In VS Code chat, each newly attached screenshot is recognized independently by the selected Vision-capable model, without conversation history, workspace context or tools. Jev identifies screenshot topics by the recognized scene and retains visual evidence and the latest answer when assessing follow-ups. Jev and the answering model receive its factual description; conversation context retains only a file reference and description. You can send a screenshot without text: the assistant identifies the visible problem or asks a specific clarifying question. While a request is processing, paste a screenshot and press Enter to add its recognized description at the next model step; the existing recognition animation runs separately without replacing the main task. If the active request cannot accept it yet or is finishing, the attachment is restored in the input for the next message. Recognition is a separate model request with its own usage accounting. **New conversation** clears the chat context.

Remote API model catalogs are saved locally after the first load and reused when switching providers or restarting VS Code. Rebuild a catalog explicitly in LLM Providers to discover changes. Model selections apply immediately to the saved catalog. Each API credential has its own catalog; local servers keep a live list of loaded models.

The **VERTEX** panel in the Activity Bar has a free-prompt chat. The panel's title holds
three icons: **SAP Systems**, **LLM Providers**, and the gear for every VERTEX
setting. The top line holds the **SAP system** list. The question
box, the provider and model lists and **New conversation** stay at the bottom of the panel; the
answers scroll above them, questions and answers in different colours. Each question shows its local
time; questions from earlier dates also show the date. Asking for a VERTEX
function — *open table SFLIGHT*, *show the diff of ZCL_FOO* — opens a **VERTEX DevTools** window on
it. To begin with a package or program, name it in the first request, for example *open package
Z_BILLING* or *open program Z_INVOICE*. A single match opens in Object Navigator; if a plain
name has no exact match, VERTEX tries a prefix and then a contained-name search. An explicit
wildcard is used as written.

With an ABAP source active - a local `.abap` file, or a source another extension opened (SAP's ADT
extension, ABAP remote filesystem) - the chat receives its current editor text, including unsaved
edits (up to 24,000 characters). It can explain that source without a configured SAP system;
with no SAP system in VERTEX, UML, Metrics, Logic and Calls in the editor's **VERTEX DevTools** menu analyse
another extension's source from its text, as they do a local file;
SAP search, changes, tests and debugger actions require a system.
Set `vertex.ai.logPath` to keep a JSONL log of each conversation; `vertex.ai.log.questions`, `.answers`, `.tools` and `.request` choose what is kept. Historical tool transcripts in logged follow-up requests can include SAP and local source; other logged source remains subject to the usual source sanitization. **Session Logs** (the scroll icon in the panel's title) shows sessions, prompts, steps and token usage by day, with filters. Each conversation is logged with the place it was held in — the local folder, or the SAP system and client. Session Logs shows every conversation and offers those places above the table, each with its number of conversations: pick one to read a single project or system, or **All folders and systems** to return to the full list. Each conversation also shows its place under its question, so a mixed list stays readable. The choice appears only when the log folder holds more than one place; conversations recorded before VERTEX kept this are listed under **Without context** and show no place. A request that failed is shown in the error colour, so a failed step is visible without opening the conversation. **Context ≈tok** shows the prepared request size before sending, estimated as characters / 4; hover for the exact character count. It includes instructions, history, prompt, tools and answer schema, but excludes provider-added wrappers, binary image data and later tool steps. Older logs without this measurement show a dash. **New in** and **Cache read** are cumulative token usage across model calls, not context sizes. **Duration** shows the time from each question to its last recorded assistant response in minutes and seconds, excluding pauses before later questions. **Continue** reopens a conversation in the chat, and selected conversations can be deleted. **Continue** also restores unanswered questions and saved screenshots after a failed or quota-limited request; missing screenshot files are reported. The chat shows the current topic by default. In **Show conversation**, choose a topic to use that topic’s history for the next requests and the context estimate. Choose **All topics** to use the full history. The Flow view of the same conversation follows the selected topic and shows the context recorded for its requests. SAP object names in answers are clickable: known destinations open directly, while other identifiers are resolved by exact SAP search; multiple object types offer a choice. Bare object-name navigation uses no LLM and retains the current topic. The left chat panel also has **Conversations · Continue a chat** below the project selector: expand it, choose a day, week, month, year, custom range or all dates with the same period selector and arrows as Session Logs, search saved conversations, and select one to restore it. The list opens on today by default. It offers only the conversations held where the chat is working now — the selected folder, or the active SAP system — so continuing a chat never reaches into another project or system; Session Logs is where every conversation is listed. Conversations recorded before VERTEX kept the place are not offered here; continuing one from Session Logs gives the whole conversation the place it is continued in. **Refresh** reloads the list from the configured log folder. Conversation details are rendered when expanded; closed entries keep the report compact. The Conversation column prioritizes prompt text; Model is compact, with the full provider and model available on hover. Drag a column’s right header edge: a guide follows the pointer and the width is applied on release; neighbouring columns retain their widths. Click a conversation row to read it across the full Logs & Cost window; **Logs | Flow** switches between request details and the conversation graph; **Back** returns to the filtered list at the same scroll position. **Refresh** reloads that conversation while keeping its Logs or Flow view. **Continue** and **Tag topics (Jev)** remain available beside Back. Long conversations show 30 questions per page; **Previous / Next** changes the page, and sorting applies to the whole conversation. Scroll horizontally to see columns outside a narrow panel. Expand a question to see its section names. Its full record is fetched only when you open an inner section such as **Model answer**, **Steps** or **Request and context**; closed steps are not rendered. In SAP mode, entering an object name alone searches SAP and opens a unique match without a model request; screenshots from earlier messages do not change this. A screenshot attached to the current message keeps it as a question for the model. In VS Code, SAP debug steps recorded by VERTEX Smart Debugger are saved automatically as they arrive, with recorded values and source snapshots. They appear in **SAP & Transpiler Logs** without requiring **Save session**; closing the debugger does not discard saved steps.

**Topics** in **Logs & Cost** collects the saved conversations about one subject, however long ago they were held. A topic can span folders and SAP systems; each conversation shows its own. Press **Group topics (Jev)** to group everything, or first choose a folder or system to group only its conversations. VERTEX first says how much text goes to which model. The selected chat model then reads each conversation once and says what it was about, and Jev links those topics to each other. Stop the pass at any time; the next one goes on from there and reads only new questions.

- Open a topic to see its conversations by date. **Open** shows the conversation in Logs.
- **Glossary**: a topic's line shows how many terms it has; open the topic, then **Glossary**, which lists its classes, methods, programs, transactions, tables, files, settings and other terms by group, with a short note on each. A linked name opens the object or file. The search finds topics by these names too.
- **Glossary of all topics**, above the topics, is the same for all conversations: each term once, with its other spellings and the notes of every conversation that named it. Each grouping adds to it; the groups come from your own conversations. **Rename…** and **Merge…** correct a group. **Move…** gives a term another group or none, or separates a spelling that means something else.
- **Rename…** and **Merge…** correct a topic. **Move…** gives one conversation another topic, or none. Later passes keep your corrections.
- Conversations that name no subject, or that Jev could not place, are under **Without a topic**.

Topics need question logging (`vertex.ai.log.questions`). They are kept in `memory/topics.json` in the log folder; the logs are not changed, and chat requests do not use the topics.

**Context protection.** VERTEX masks credential fields such as `I_APIKEY`, `PASSWORD`, `ACCESS_TOKEN`, `LV_TOKEN`, `LV_AUTH`, `ACCESS_KEY`, `JWT` and `AUTHORIZATION`, plus explicit Bearer/Basic credentials, JSON Web Tokens and private-key blocks, before AI context and tool responses are sent and before conversation logs or SAP recordings are written. A marker retains type, value length, empty status and an opaque identity so equal values can still be compared. Known copies of a detected value in the same context are masked too; arbitrary random strings are not classified as secrets. Code that builds a credential - a header written as an expression such as `Authorization:'Bearer '+key`, a scheme word alone, an empty value - stays readable, so a review sees it.

Additional field names and case-insensitive `*` patterns can be configured per project in VS Code settings:

```json
"vertex.ai.context.secretFields": ["Z_PRIVATE_*", "I_MY_CREDENTIAL"]
```

Live debugger values and SAP source are unchanged. Existing SAP recordings are protected when loaded, but existing files are not rewritten automatically. The filter does not inspect screenshots or other binary content, and cannot intercept an external agent's own filesystem tools.

A Git review sent from the Git changes view to the main chat starts its own **Git review** topic. The review begins without earlier chat history, and follow-up questions routed to that topic use its review history. If Jev is unavailable, subsequent messages stay in the review topic until routing becomes available or another review starts.

**ASK AI** in Assistant changes opens AI Review in the main chat with the selected block, file or all changes. An **AI Review** box above the chat input shows the reviewed object and its files and blocks. The selected review prompt appears in the input. Edit or replace it, then press Send; nothing is sent before that. Each question and answer appears in the chat as a step marked **[AI Review · …]**. Follow-up questions in the input stay in the same review. **Review settings** in the box has the same review types as Git review (choosing one loads its prompt), **Requirements for this review** (non-empty requirements are included automatically), **Copy prompt** and **Prompts…** for the prompt files. The settings collapse when a request starts. Expand them to make changes; entered settings are preserved. The review has its own conversation and log identity: it excludes the main chat history and has no tools, so it does not apply or edit files. **Check again** refreshes the snapshot and starts a new review. **×** closes the review, the next question goes to the chat again, and your earlier chat draft is restored. **Discuss in chat** under a review answer closes the review and attaches that result and its reviewed snapshot to the next chat question. Expand **Attached review result** to inspect it, or remove it with the attachment’s × button. The file tree of Assistant changes starts at the selected project root; ASK Jev results appear above the diff. In a Jev result, **Test in Jev chat** beside **Rerun** opens its request in the Jev panel for editing. If the result contains several requests, select the prompt first.

Local ABAP programs and classes also have VERTEX navigation in the editor: Outline,
Go to Definition for local method and class calls, and Back. The **VERTEX DevTools** context
menu opens UML for classes, metrics, Logic and Calls diagrams from local source using the
bundled ABAP parser. **Forward Usage Analysis** and **Backward Usage Analysis** run on local
workspace files and include unsaved editor text. Backward usage locates callers by textual
call matching within the workspace, so check ambiguous calls. Diagram links return to local
source lines. Diff/version history, SAP where-used, tests, ATC, debugger and activation
require a configured SAP system.

**VERTEX: Path to This Line** (editor context menu) shows the conditions under which the line at the cursor runs inside its METHOD or FORM: enclosing branches, earlier branches that must be false or must not leave, and CHECKs, written as in the code. **Value sources** shows where each variable in those conditions gets its value. In the Diagram, the **Reachability** toggle lights up the same path. No SAP system is needed.

ABAP blocks fold in the editor by their structure, not by indentation, so unformatted code folds as well as formatted: IF, CASE, LOOP, DO, WHILE, SELECT loops, TRY, METHOD, FORM, FUNCTION, MODULE, CLASS and INTERFACE from the opening statement to the line before the closing one, and each ELSEIF, ELSE, WHEN, CATCH and CLEANUP up to the next branch. A condition written over several lines stays visible when its block is folded.

For a folder of local ABAP files, choose **VERTEX DevTools: Analyze Local ABAP Package**
from its Explorer context menu. UML includes its classes and interfaces; Metrics summarizes
all recognized `.abap` objects in that folder and subfolders. Source links open files from
the selected tree. If the same object name appears in more than one subfolder, select the
specific package folder. For navigation from a single file, its own folder is searched first.
If the folder is shown in a custom Explorer view, run **VERTEX DevTools: Analyze Local ABAP Package**
from the Command Palette and select the folder in the dialog.
In the main **VERTEX DevTools** window, choose **Local Folder** from the object type list
to pick a folder directly. The selected folder stays visible beside a **Browse...** button;
switch between UML diagram, Metrics and Problems in the function list.
All views show analysis progress, the object count and elapsed time. Switching views reuses parsed local source until a file changes.
In **Metrics → Table** for a program or class, clear **Include** beside a routine or method group to omit it from subtotals, totals, Map and City. Select a metric under **Sort by** to order rows and method groups by its value. Use the arrow to reverse the order.

In package Metrics, **Expand all / Collapse all** above Objects opens or closes every object's unit table.
In **Metrics → Table** for a local folder or SAP package, objects are listed by name. Clear an object's checkbox to exclude it from the totals and the Map. Check it again to restore it. All objects start checked.
Package Metrics includes classes, interfaces and programs. **Map** sizes each object by the selected metric and subdivides it into methods, forms and events. Double-click a unit or press Enter to open its source; click the object header to open its unit table. A program's forms and events, including those in its INCLUDEs, count toward its program. Indicators without fixed risk thresholds use one relative colour scale for all visible units in the package. The Objects filter of Map and City can hide classes, programs, interfaces or individual objects without rerunning analysis. The map heading shows the sum of the selected indicator for visible objects, such as total LOC.

**Metrics → City** shows the same units as towers in 3D: the base follows LOC, the height and colour follow the selected indicator, so a short but tangled method stands out as a narrow tall tower. Drag to rotate, Shift+drag or right-drag to move, turn the wheel to zoom; **Fit** restores the starting view. **⤢** gives the view the whole VERTEX window; **⤡** or Esc returns. An object's name is written on its platform, a unit's name on its tower and the indicator's value on the roof; a name that does not fit appears when you zoom in or hover over the tower. Double-click a tower to open its source, or a platform in a package to open its unit table. For MI a taller tower is worse; Volume, Effort and Time use a logarithmic height.
**Problems** lists the potential problems of a local folder that show only across routines:

- a database access, a remote call or a COMMIT/ROLLBACK in a loop, also when it is several calls below the loop;
- a COMMIT/ROLLBACK in a routine that another object calls;
- a CATCH that does nothing or only writes the log;
- an exception raised in a CATCH without PREVIOUS.

Choose **Problems** in the function list. Each group says how to fix the problem and when the code is fine as it is. Open a finding to see the statements that lead to it; click a place to open its line. Filter by problem, severity and confidence: **Certain** means that every call on the way has one known target and nothing before the statement can skip it, **Possible** that a branch, an early exit or a call with several possible targets is on the way. An empty CATCH is not listed when a comment in it says why or it has the pragma `##NO_HANDLER`. **What was checked**, at the end, names what was not read: test classes, SAP's own code and calls with no known target. The analysis uses no AI and needs no SAP system; packages in a SAP system are not covered.

Click a method in UML to open its source, whether the object is in SAP or a local ABAP folder.
The source opens beside UML while focus stays on the diagram.
Metrics method links also open source beside the table and keep focus on Metrics.
UML shows interface method implementations in their implementing classes.
The FLOW and Value Origin diagrams can render large graphs with more than 500 edges.

The chat also runs the two checks the editor has: *run the tests for ZCL_FOO* runs ABAP Unit on
the object and answers with how many test methods passed, how many failed and why, and *run ATC
on ZCL_FOO* answers with the variant and the findings by priority. Both need no open tab, both
show the same run in the Test Explorer and the Problems view, and both are refused while that
object's tab holds unsaved edits — the run needs the active SAP source. Where-used and the
keyword documentation stay editor commands, Shift+F12 and F1 in a source tab: SAP answers them
for a position in the source, not for a name, so the chat says which key does it instead.

### Providers

| Provider | What is paid for | What has to be installed |
|---|---|---|
| **Claude subscription (Claude Code)** | Your Claude subscription | The Claude Code extension, signed in |
| **ChatGPT subscription (Codex)** | Your ChatGPT subscription | The Codex (OpenAI) extension, signed in |
| **Google Antigravity (CLI)** | Your Google account and Antigravity plan | Antigravity CLI with ACP support, signed in |
| **GitHub Copilot (VS Code)** | Your Copilot access | The Copilot extension, signed in |
| **EPAM CodeMie (CodeMie CLI)** | Your CodeMie project | Claude Code and the CodeMie CLI (`npm install -g @codemieai/code`), with a profile made by `codemie setup` |
| **Anthropic API (key)** | Tokens, billed to the API key | Nothing — only the key |
| **OpenAI, Mistral, Gemini, Groq, Cerebras, OpenRouter, NVIDIA, Vercel AI Gateway APIs** | Usage billed by the selected provider | That provider's API key |
| **LM Studio (local server)** | Free; runs on your computer | [LM Studio](https://lmstudio.ai) with a downloaded model and **Developer → Start Server** on (`http://localhost:1234/v1`) |
| **Ollama (local server)** | Free; runs on your computer | [Ollama](https://ollama.com) running with a pulled model, e.g. `ollama pull qwen2.5-coder` (`http://localhost:11434/v1`) |

A provider offers in chat only the models ticked in **LLM Providers**. A model the provider adds to its catalog later appears in the table marked **new** and stays off until you tick it; the VERTEX panel says how many new models are waiting and links to LLM Providers. A ticked model the catalog no longer lists stays in the table marked **not in catalog** and is not offered; if it is the chosen model, the panel says so and asks for another one. The catalog is read again each time the VERTEX panel opens.

To use **Antigravity**, install the [Antigravity CLI](https://antigravity.google/docs/cli/acp/) and sign in with `agy acp --login`. Select **Antigravity** immediately after **ChatGPT** in the VERTEX provider picker. VERTEX loads the models offered by the signed-in CLI and gives it the SAP or folder tools selected for the request. For a portable installation, set `vertex.ai.antigravityPath` to the full executable path.

LM Studio and Ollama start switched off in **VERTEX: LLM Providers**; switch one on there to offer it in the provider picker. When LM Studio or Ollama is picked, VERTEX says at once whether it is installed, whether its server answers and how many models it has; when it is not installed, **Download** opens its site. A local server on another address or port is set in `vertex.ai.lmstudioUrl` or `vertex.ai.ollamaUrl`.
VERTEX does not load local models: start one in LM Studio (`lms load <model>`) or Ollama (`ollama run <model>`). The panel offers only running models; choose one that supports tool calls for SAP and folder work.

A subscription is used through its installed client. VERTEX runs the Claude Code
or Codex CLI from its VS Code extension or a native installation. Copilot models
come from VS Code's Language Model API. For EPAM CodeMie, VERTEX runs
`codemie-claude` - found on PATH, in npm's global folder or in nvm's - which signs
in with the CodeMie profile; the model list is the profile's (`codemie models
list`), and **CodeMie default** is the model chosen in `codemie setup`. **Profile**
in LLM Providers picks one of the CodeMie profiles (`codemie setup` makes one per
project or account), shown when there are two or more; **Active in CodeMie** follows `codemie profile switch`, and so does a chosen profile CodeMie no longer has. The
choice is kept in `vertex.ai.codemieProfile`. While EPAM CodeMie is the chosen
provider, the provider list in the VERTEX panel shows
CodeMie's indigo-to-magenta gradient in light and dark themes, as does EPAM CodeMie's row in LLM Providers;
a high-contrast theme keeps its own colours.
With `vertex.ai.showCodemieCost` on (off by default), the token line under each
CodeMie answer ends with its cost (`≈ $0.0022`). It is Claude Code's estimate
from the model's list price, not what CodeMie charges; the budget and spending
are on the CodeMie site, under Profile → Your personal spending. VERTEX never reads the clients' login
tokens. Each API provider can keep several named keys in VS Code SecretStorage.

Open **LLM Providers → API providers → MF0.AI** and save a key with **Add or replace key**. Enable a text model from the bundled catalog, select **In use**, then **Save**. In chat, choose that model and ask a question. When the model requests a VERTEX tool, VERTEX runs it through the usual tool checks and sends back its result. VERTEX waits for each generation and records usage and cost returned by MF0.AI.
Choose the active name manually in **LLM Providers**; VERTEX uses that key for
model loading and requests. Existing single keys appear as `DEFAULT`. API
requests go directly to the selected provider.

The panel shows the provider's short name. Changing the provider there
switches at once and clears the chosen model (`vertex.ai.provider`, `vertex.ai.model`).

#### Decision models: TypeSafe Jev, Gemini and OpenCode

Choose **Auto (Jev)** in the chat, then right-click it (or press Shift+F10 while it is focused) to choose an enabled decision model, for example **Gemini → Gemini Decision 2** or **TypeSafe → jev-preview**. The **Auto (Jev)** button shows the selected model. Hover over it to see the provider. This selection is saved independently of the chat model and is used for topic routing, Tag topics, ASK Jev and block sorting. Add the corresponding key in LLM Providers and enable the model there first. LLM Providers marks decision models with **◇**. Select **Jev Decisions** beside the Auto (Jev) model at the bottom of the chat or run **VERTEX: Open Jev** to open the **VERTEX Jev** editor tab. Choose a decision model at the top of the form, then enter context and questions. Switching back to the chat keeps your draft while the tab is open. Unavailable decision providers appear disabled with a reason. Expand **Previous Jev requests** above the form, choose a period, select a type in **All Jev types**, or search the saved requests. Select a result to restore it for editing before you select **Run Jev**. Gemini Decision 1 uses Google's native Decisions API. Gemini cost is shown only when the API reports it; no list-price estimate is added. Free quota depends on the Google project.

Each model row in **LLM Providers** has two rate cells you fill in by hand from that tier's own conditions: **In tok/min** (input tokens per minute) and **Calls/min** (requests per minute). Providers state different ones - Gemini's free tier refuses a decision with "limit: 50000 input tokens per minute", while a provider that counts calls needs the second cell - so fill in whichever your tier publishes, or both. VERTEX keeps requests for that model inside them and waits instead of exceeding them, so the model finishes the work rather than failing on a rate limit. One orchestrator tool selection costs roughly 26000 input tokens, so a 50000 token budget allows about two per minute. Each model counts its own minute, and nothing crosses between models or providers. An empty cell means that limit is not enforced. While VERTEX waits, the chat says so and for how long. The counters see only what VERTEX itself spends - another window or tool on the same key spends the same quota unseen, and tiers may also cap requests per day.

#### TypeSafe Jev API

TypeSafe Jev is a decision model, not a chat. Add a TypeSafe API key in LLM Providers, then select **Jev Decisions** at the bottom of the chat to open the Jev tab and choose a decision model. The form opens with a context, questions (Yes / No, Choose an option, Rate on a scale) and **Run Jev**. Answers come with confidence and probabilities. Only the entered context and questions are sent. Jev is also used by **ASK Jev** in reviews and **Sort blocks with Jev** in Git review.

#### OpenCode Console

OpenCode Console takes a named OpenCode API key in LLM Providers; its catalog can be filtered by provider, availability and free models.

### Which models are offered

Open **VERTEX: LLM Providers** from the VERTEX panel's sparkle icon. **Check models** sends one short paid request to each model of a provider and switches off the ones that fail, with the reason; **Stop** keeps the results so far, and **Hide unavailable** hides failed models. **Save** applies the choices to the chat.
Vercel AI Gateway and OpenRouter list their models by provider, with capability icons (tools, JSON, reasoning, image input, web search, context size) and input/output prices per million tokens; click a column heading to sort. In the chat, **ⓘ** beside a model shows its details.

**LLM Providers** shows every provider with its own checkbox, **In use** switch,
and a fold button for its model list. Each provider can be expanded or collapsed
independently. **Clear all / Select all** switches that provider's model checks
in one click; after clearing, tick the models you want before saving. Only the
ticked models appear in the model lists; with no model
chosen, the first enabled model is used. A provider switched off
keeps its model selections. To work without AI, clear all provider checkboxes in **LLM Providers**, including the one marked **In use**, and click **Save**. The chat hides provider, model and effort controls. In **SAP** mode you can still enter an object name or wildcard pattern. A function group opens in Object Navigator with its modules and includes. A search with no matches ends without contacting a model. Review pages hide **ASK AI** and keep the prompt buttons. Save refuses an enabled provider with no model ticked, and resets a chosen
model that is no longer offered. The choice is kept in `vertex.ai.modelConfig`.
If a provider has no model entries, the panel explains that instead of showing a blank table.
The chat hides model-only controls while its catalog loads or has no models; sending is not blocked by the picker state, and the provider reports any request error.

- **Claude subscription** lists Claude versions by full id (`claude-opus-5`, `claude-sonnet-4-6`,
  ...). Claude Code reports no list of its own, so this list is VERTEX's, in `assistant.js`
  (`CLAUDE_VERSIONS`), and is updated when a new model comes out. The newest of each family is
  ticked by default. **Check and add** takes any other id and keeps it only after Claude Code has
  answered one short request with it.
- **ChatGPT subscription** lists the catalog Codex reports. A model named in
  `~/.codex/config.toml` is offered too, because VERTEX runs Codex without that file.
- **API providers** list models returned by their `/models` endpoint. Add or
  replace named keys in that provider's section, then select the active key.
  VERTEX does not rotate keys automatically. Models without chat and tool
  calling support may appear in a provider's catalog; leave those unticked.

### Several systems

The chat can publish an OData V2 or V4 service binding (`publish_sap_service_binding`), as the Publish button of
ADT's binding editor does; VS Code asks you to confirm first, and the answer is SAP's own message. SAP refuses it in a
customizing client. The tool works on the system and client active in VERTEX, also when the chat's SAP tools come from
an MCP server, since none of them publishes.

The chat can also read table contents itself: its `run_sap_select` tool runs one SELECT through the same ADT data preview as Run Select, read only, and returns the rows (100 by default, at most 1,000) - for customizing, texts and repository tables.

With **MCP: VERTEX** selected, ask the chat to find a BSP by its Fiori screen title or technical name. `sap_bsp_search` lists matching applications and descriptions; for example, `Manage Risks` finds `GRC_RM_RISK`. The chat can then list its folders with `sap_bsp_list`, read `manifest.json`, i18n bundles, views and controllers with `sap_bsp_read`, and locate a label or key with `sap_bsp_find_text`. These read from the selected SAP system through ADT.

The panel's chat can reach every system in `vertex.systems`. Name one in the question — *copy
ZCL_FOO from E19 to QAS* — and the SAP tools run against it; without a name they use the system
chosen in the panel. A copy is a read in one system and a change in the other: it goes into the
target system's tab, unsaved, and nothing is written until you save it there. A new object has
no tab yet: it opens as a draft in the **Code Change** reviewer, with the target system in its
title.

A **VERTEX DevTools** window keeps the system that was active when it opened, and its tab is named
after it — *VERTEX E19*. Everything started from the window works against that system; choosing
another system in the panel affects only windows opened later. The window has no chat of its own:
the chat is the one in the VERTEX panel. **ASK AI** inside a review — on a block, an object or a
developer's or reviewer's blocks — opens that panel with the selection on the chip above the input;
you write the question and send it yourself.

**Enter** sends a question and **Ctrl+Enter** inserts a new line. The question box grows with
what you type or paste and then scrolls; **⤢** in its corner expands it to most of the panel, and
**⤡** shrinks it back.

Ask in any language, for example *show ZCL_TR_TEXT_DATA*, *explain this method*
or *add a check for an empty table here*. The chat searches and reads SAP
source itself and opens the object in an editable tab on the right. Follow-up
requests about "this code" use the active SAP editor tab as context. The chat
never writes to SAP on its own: a change it makes goes into the object's tab, unsaved, and you
save it with **VERTEX: Save & Activate** or **VERTEX: Review & Activate** - or undo it with Ctrl+Z. If the tab
already holds edits that SAP does not have, the chat's change is refused rather than written over
them: save or undo yours first.

## Code reviewer

While a review builds, **Elapsed** includes preparation and saving. **Time left** estimates the remaining parts after the first part finishes. Saving time is excluded from the estimate.

Choose **Clipboard** (default) or **File** beside **Prompts…**, then click **AI prompt diff** or **AI prompt full**. **File** opens **Save As** for the generated UTF-8 text. The prompt template stays unchanged.

For a transport review, open **VERTEX DevTools → Transport Request → Review**, then an object, class or **Expand all**. **Standard diff / VERTEX diff** switches line alignment without rebuilding the review or changing decisions. VERTEX diff is selected initially and keeps repeated statements in order when displaying a commented ABAP block, highlighting the added `*` markers. The same switch is available in developer and reviewer views. It uses the saved diff; source lines omitted by its original comparison cannot be recovered by this view.

**ASK Jev** beside ASK AI (when the selected decision model is set up) sends the linked request in `<requirements>` and the changed code in `<code>`, marking removed lines with `-` and added lines with `+`. It asks two yes/no questions: whether the code implements a requirement and whether the code has syntax errors. A whole review keeps assessing changed files separately, with those same two questions for each file. Markdown (`.md`) files are excluded from ASK Jev and Jev block sorting; they remain available in the review and to ASK AI. Jev reports its assessment; it never approves, declines or applies anything.

Edit SAP source in a VERTEX editor tab, then choose **VERTEX: Review & Activate** in the
editor title or context menu (or ask the chat to save your edits). The
**Code Change** panel shows the edits against the current SAP source, cut into
blocks with context lines:

- **Approve** / **Decline** each block, or approve all;
- **ASK AI** on a block puts it on a chip above the chat's input - *Review · object · block 2*; ASK AI
  on another block of the same review adds it, and **ASK AI** beside Approve All takes every block.
  Type your question and press Enter: the chat shows the question, and the blocks - each with its
  method, line and surrounding lines - go to the model with it. Enter with nothing typed asks what the
  change does and whether it has a real problem. Answers about the blocks have no headings and name at most
  three real problems; ask for detail to get more. The chip's × asks without the blocks;
- **VERTEX: Save & Activate** writes only the approved blocks. SAP locks the object,
  checks syntax, saves, activates and verifies the active source. If the active
  or inactive source changed since it was read, nothing is overwritten.

Ctrl+S saves the local copy only, never SAP.

## Development status

### Review instructions and conversations

In Versions' Assistant, choose a review profile above the conversation. Expand
**Review instructions** to edit it. **Save profile** updates the profile with that
name; enter a new name to create another. The current text is sent with each
request, including unsaved edits. Built-in profiles cover general review,
SQL/performance, security and tests.

Follow-up requests include previous messages and their object/version context.
Profiles and the conversation are kept in the webview's local storage when
available. **New conversation**, or sending `new conversation`, clears the
conversation while keeping profiles. This clears messages, not the current view.
Tool outputs are not archived in the conversation; the assistant can reread sources.

The tested integrations are GitHub Copilot in VS Code, Claude Code, and Codex in VS Code.
Claude web, ChatGPT web, Claude Desktop, and other MCP clients are not supported or tested yet.
The remote HTTP host is experimental and documented for future development only.

## Where MCP comes in

| Who | Uses MCP | Setup |
|---|---|---|
| The SelecTor, Versions and Metrics windows, used by hand | No: they read SAP directly over ADT | — |
| The **Assistant** panels in SelecTor and Versions | Yes, internally | None: for each request the extension hands Claude Code or Codex the window's own MCP address, `/selector` or `/versions` |
| Supported assistants | Yes | GitHub Copilot in VS Code, Claude Code, and Codex in VS Code |
| The debugger | Yes: `/chat` for the VERTEX chat, `/debug` for Claude Code and Codex | None for the chat; one command for the others — [Debug with an assistant](#debug-with-an-assistant) |
| Other chats and MCP clients | Not supported/tested yet | Claude web, ChatGPT web, Claude Desktop, and other clients are development work |

MCP is how Claude Code and Codex are given tools in both cases. The difference is
who connects them: the extension, for one request, or you, once.

## Choose the chat's SAP tools

On Windows, choose **GUI<->ABAP Script** in the SAP tools dropdown in VERTEX chat to work in open SAP GUI sessions. It operates any screen or transaction, runs and records reports and controls the ABAP debugger. Setup: [Quick start: an AI agent in SAP GUI](#quick-start-an-ai-agent-in-sap-gui).

The **MCP** list in the VERTEX panel, beside the SAP system and client, picks
where the VERTEX chat's SAP tools come from:

- **VERTEX** (default) - VERTEX's own tools.
- **ARC-1** - the [ARC-1](https://github.com/arc-mcp/arc-1) SAP ADT MCP server. Name the package when you ask for new objects; without one the chat asks before using `$TMP`.
- **mcp-abap-adt** - fr0ster's [mcp-abap-adt](https://github.com/fr0ster/mcp-abap-adt) server.
- **vibing-steampunk** - oisee's [vibing-steampunk](https://github.com/oisee/vibing-steampunk) (`vsp`),
  started in its hyperfocused mode: one `SAP` tool instead of many.
- **SAP ADT** - the ADT MCP Server of SAP's own
  [ABAP Development Tools for VS Code](https://marketplace.visualstudio.com/items?itemName=SAPSE.adt-vscode).

The **⚙** beside the list opens **VERTEX: MCP Servers** at the picked server. There you can:

- clear the tick before a server to switch it off: it leaves the MCP list and is not started. The server in use
  cannot be switched off; pick another one first;
- open a server with **▸** and clear the ticks of single tools, or use **Select all** and **Clear all** for the tools
  the filter shows. A tool switched off is neither offered to the chat nor run. A server that was never started
  lists its tools after **Read tools**;
- press **⚙** on a server's row for its settings: its write access (ARC-1, mcp-abap-adt, vibing-steampunk and its
  path), the path of GUI<->ABAP Script, or SAP's `adt.mcpServer` settings for SAP ADT.

**Save** applies the ticks at once, also to a running server; Claude Code and Codex see the change from the next
question. With VERTEX picked, the **⚙** beside the list opens the chat's settings, and with VERTEX Orchestrator its Jev model.

With an MCP server picked, its tools replace VERTEX's SAP read and write
tools in the chat; the debugger and ABAP transpiler tools stay VERTEX's.

Picking a server opens a window that first asks what the server may change in
SAP; every choice is read-only by default, so pressing **Start** without a change
keeps it read-only. The server then starts in the same window with an install
scene. The choices are kept in the settings below and can be changed there later.
A server left picked starts again in the background when VS Code starts; if it
fails, an error message says why.
A started server keeps running until VS Code closes: switching to another server
and back, or enabling its toolset from the orchestrator, does not start it again.
The servers need nothing installed except [Node.js](https://nodejs.org): `npx`
downloads the pinned package on its first start (this can take a few minutes)
and takes it from npm's cache afterwards. While a package is downloaded the window shows gears dropping into a container; a server that is already installed is shown as an orbiter on the runway with the server's name on its hull, revving its engines. When the server is up, the container closes or the orbiter takes off, with a check, before the result. Without Node.js the window says so and
offers **Get Node.js**; a server that fails to start shows its error, and the
chat does not fall back to other tools.

vibing-steampunk is a single executable, not an npm package: download `vsp` for
your platform from [its releases](https://github.com/oisee/vibing-steampunk/releases),
then set `vertex.chat.vspPath` to the file's full path, or name it `vsp` (`vsp.exe` on Windows) and put its folder on PATH. VERTEX does
not download it; when it is not found, the window says where to get it. Servers run
in an empty folder of VERTEX's own, so a `.env` or `.vsp.json` you keep for the
`vsp` command line is not read; the connection comes from VERTEX.

The server works on the active SAP system with its url, user, client and the
password VERTEX keeps in the OS credential store; nothing is entered again.
mcp-abap-adt reads its connection only from a file, so VERTEX writes a temporary
`.env` in its own storage while that server runs and deletes it when it stops.
Systems that log on with SNC have no password to hand over and cannot use these
servers.

SAP ADT is different: SAP's extension runs that server itself and logs on with its
own systems (destinations), so VERTEX hands over no system or password and asks for
no write access - SAP's settings decide. To use it:

1. Install ABAP Development Tools for VS Code and log on to a system there.
2. Set `adt.mcpServer.enabled` to `true`; SAP's extension starts the server at
   `http://localhost:2236/mcp` (`adt.mcpServer.port`) and keeps its token in
   `adt.mcpServer.token`, which VERTEX reads.
3. Allow the system in `adt.mcpServer.accessRestrictions` (`destinations`, for
   example `MYSYS_*` or `*`); packages that may be changed go in
   `packages-objectChanges`. Without this SAP refuses every tool call.
4. For changes to existing sources (for example the fields of a new table), turn on
   `adt.mcpServer.enableEditFileToolForABAPObjects`; without it SAP ADT can create
   objects but not write their source.

The **⚙** on SAP ADT's row in **VERTEX: MCP Servers** opens these settings. After a
change to them SAP's extension restarts its server and logs off: log on to the
system there again.

The chat then works on the systems logged on in SAP's extension, which may differ
from the system active in VERTEX; SAP's tools name their system in `destination`.
If nothing answers, the start window says what to switch on.

### Toolsets: extra tools on demand

The MCP list replaces VERTEX's SAP tools with one server's. Toolsets add a few
tools of another server only when a task needs them: the chat gets one small
`enable_toolset` tool listing the sets, and the model enables a set when it sees
a matching task - for example a RAP service to generate. The set's tools join from
the next step (in Claude Code and Codex from the next question) and stay for the
session; questions that need none do not carry their descriptions.

The default set **SAP RAP** takes from the SAP ADT server its RAP generators (table,
CDS view, behavior definition, service definition and binding in one go), the
service-binding tools (publish, OData details), object actions, activation and the
transport-request tools - about a fifth of that server's tool descriptions. It needs
the SAP ADT server set up as above and works on SAP's extension's systems; the model
is told to name the system it changes. Sets are defined in `vertex.chat.toolsets`:
the server from `vertex.chat.mcpServers`, a short description for the model, tool
names (`*` and `?` allowed) and a note. A failed start of a set's server is reported
to the model and the user, not skipped.

Outside **VERTEX Orchestrator**, only toolsets marked `always` are offered (by default SAP RAP).

**Global VERTEX workflow and MCP orchestration are separate.** For code changes, the shared workflow runs lint/automatic checks, then asks Jev to compare the performed edit with the complete changed diff before showing human review. This is independent of the MCP toolset. It does not assess readiness of the whole task, require a later build/Apply, or run a completion decision for ordinary question–answer exchanges and builds without edits. Enable the shared decision model and key in **LLM Providers**; the existing Jev gear chooses it. **Change verification with Jev** and its separately accounted usage appear in the log. A positive Jev opinion cannot override failed host checks.

If Jev finds an incorrect or unverifiable edit, the executor gets one recovery attempt with actual errors and original constraints. Automatic-check repair uses that same budget. If the repeat remains unsuccessful, the explanation and continuation question appear in the chat. Reply **continue** there, or select another model and then continue; the conversation and working copy remain available. Jev details use the normal decision table, including confidence and probabilities when recorded.

Open **Steps (chronological)** in a logged prompt to see events in recorded order. Each row has its time and actor: **LLM**, **Tools**, **Checks**, **Jev**, **VERTEX orchestrator** or **MCP orchestrator**. Calls and results have separate positions. Recovery states are preserved without repeating an entire Jev verdict. The same reader applies to historical logs; missing internal CLI events are not reconstructed.

**MCP tool orchestration** is the **VERTEX Orchestrator** choice in the MCP list. It selects tools; it is not the global multimodel workflow described above.

Choose **VERTEX Orchestrator** in the MCP list. A single Jev request selects the functions
needed for the task. Its catalog contains short descriptions,
actions and schema sizes rather than full parameter schemas. VERTEX and ARC-1 provide the SAP repository tools;
with **SAP** unticked the orchestrator uses only the SAP GUI servers and the tools of the selected folder.
On Windows, **GUI<->ABAP Script** gives it SAP GUI navigation, input, report recording and the debugger.
Entries marked `"sapGui": true` join it, and one request can use several SAP GUI servers.
Report recording through `sap_run_report` opens its own window.
To approve SAP GUI requests before they run, turn on `vertex.chat.sapGuiPlan` (off by default). VERTEX then shows the action plan first. Choose **Continue** or **Stop** under the plan. It stays visible above the result.
SQL SELECT and code reading remain the read-only baseline. Raw server-wide guides are hidden from the executor.
If a selected function is not enough, the model can look through the ones Jev left out with
`orchestrator_find_tool` and call one with `orchestrator_use_tool` in the same answer. The permissions of the
request do not change: a read-only task still cannot write or run anything. Servers that were not
started for the request, and SAP GUI functions, are not in that list.

The model receives the whole task and all selected functions; the task is not split into parts. Explicit Jev exclusions are
respected; `maybe` retains a plausible fallback.

A task has no limit on the number of actions. It stops when the model stands still: it repeats
calls it already made, keeps getting an answer it already has, or replies five times without a usable
tool call. Three tool failures in a row stop it too. A stopped task still answers: what was done, what is not finished and why it stopped. Repeated
successful reads reuse actual results in the same system and question. Failures are not cached, and writes
invalidate previous results. Authorization is fixed by the initial Jev decision: inspection-only
tasks cannot run new ATC/Unit/syntax checks or write data. Existing host access and review rules apply.

The gear beside the MCP list, or **VERTEX: Configure Orchestrator Jev Model**, selects the shared
Jev decision model used by Auto (Jev) and review assessments. Enable that model and its key in
**LLM Providers** first. Jev decides which configured MCP servers the task needs before any are started.
Requests covered by VERTEX's built-in tools can run without an external MCP. A missing decision model
or invalid decision stops before execution.

In **Session Logs**, the conversation shows the function selection with decisions and probabilities. Detailed inputs require question logging.

Local commands and post-review builds return output up to 8 KB in full. Larger output is saved permanently under `<VERTEX log folder>/command-output/<ID>/output.log`; the conversation log retains a clickable file reference, exit status and a compact preview. With no configured log folder, VERTEX uses its application log storage, or `~/.vertex/ai-logs` when that is unavailable. These files are not automatically deleted. The agent can read saved output in pages using `Read`; the entire file is not automatically sent to the model. **Output → VERTEX Build** also shows live command output. A file-save error is reported explicitly. Active local commands finish before the chat request closes; a premature CLI answer is revisited with the actual results.

### MCP Servers window

The ⓘ button beside the MCP list opens **VERTEX: MCP Servers**: every server with
its description, version, toolsets and a table of its tools - the toolset each is
in and whether it may change SAP. Versions and tool lists are those kept from each
server's last start in VERTEX, so nothing has to run to show them; **Read tools**
starts a server once to read them. Each time this window opens, VERTEX asks npm whether
a newer ARC-1 or mcp-abap-adt is out; if so, **Update** appears on the row of each
server that can be updated. Nothing is installed until you press it: the newer version is
written to `vertex.chat.mcpVersions`, the server starts on it and its tool list is
kept. SAP ADT updates with SAP's extension and vibing-steampunk with its own
executable; for them the window shows the version the server reports.

Settings:

- `vertex.chat.arc1Access` - what ARC-1 may do: `read-only` (default),
  `write-tmp` (writes and activation in `$TMP`) or `write` (everything: any
  package, transports, table preview, free SQL and Git writes).
- `vertex.chat.abapAdtAccess` - what mcp-abap-adt may change: `read-only`
  (default; runs `@mcp-abap-adt/core-ro`, which has no write tools) or `write`
  (runs `@mcp-abap-adt/core`, which creates, changes and activates objects).
- `vertex.chat.vspAccess` - what vibing-steampunk may change: `read-only`
  (default; every write refused) or `write` (create, change, delete, activate and
  transports).
- `vertex.chat.vspPath` - the `vsp` executable: `vsp` on PATH (default) or its
  full path.
- `vertex.chat.mcpServers` - the servers in the list: name, command, arguments
  and environment, with `${sapUrl}`, `${sapUser}`, `${sapPassword}`,
  `${sapClient}` and the other placeholders filled from the active system. Add an
  entry to put another MCP server into the list. For a server that drives SAP GUI,
  `${sapLogonName}` in `env` is the active system's entry in SAP Logon; the server
  does not start when SAP Logon has no matching entry.
- `vertex.chat.mcpServer` - the server picked in the panel.
- `vertex.chat.toolsets` - the sets the chat may enable on demand: name, server,
  description, tool patterns, a note, and `always` to offer it with every choice
  (default: SAP RAP, always; the mcp-abap-adt sets, ARC-1 and vibing-steampunk for
  the orchestrator).
- `vertex.chat.mcpConfig` - the servers and tools switched off in **VERTEX: MCP
  Servers**.
- `vertex.chat.mcpVersions` - package versions that replace the ones in
  `vertex.chat.mcpServers`, written by **Update**.
- A server's `description` in `vertex.chat.mcpServers` is what the orchestrator's
  catalog and the MCP Servers window say about it.

### Run one MCP tool yourself

A tool does not have to go through the chat. In the VERTEX DevTools window pick
**MCP** as the object type: the name field lists the servers of
`vertex.chat.mcpServers`, and the function picker lists the chosen server's
tools, grouped by the toolsets it belongs to. The page that opens builds a form
from the tool's own schema - its parameter names as the server writes them, the
required ones first, lists where the schema gives a choice, a checkbox for an
on/off option and the defaults filled in. **?** beside the tool name shows what
the server says the tool does, and each parameter carries its own description.

**Run** sends the call and shows what came back by the shape of the answer: a
list of rows as a table, SQL and fenced code with their language, an image as an
image, other JSON as its structure, and anything else as the server's own text.
An answer that carries its rows under a key - `rows` beside `columns`, `totalRows`
and the statement that ran, as a query answers - is the same table, in the column
order the answer states, with those counts above it. **Table | Raw** switches
between that view and the server's own text, so what a view made of the answer can
always be checked against what arrived. Nothing here is specific to one server, so
any tool of any configured server can be run this way.

A server offers its tools here only once VERTEX has read them - after it has been
used in the chat, or after **Read tools** in the MCP Servers window.

### Quick start: an AI agent in SAP GUI

On Windows, with SAP GUI for Windows installed. Once:

1. Download [`sap-gui-mcp.exe`](https://github.com/ysichov/SAP-GUI-MCP/raw/main/sap-gui-mcp.exe) from [SAP-GUI-MCP](https://github.com/ysichov/SAP-GUI-MCP) (64-bit Windows, .NET Framework 4.8).
2. To record reports or control the debugger, [save the script `Z_SMART_DEBUGGER_MCP`](https://github.com/ysichov/Smart-Debugger#set-up) in the SAP system. If it is saved there under another name, set that name in `vertex.chat.sapGuiMcpScript`.
3. Allow SAP GUI Scripting on both sides: the profile parameter `sapgui/user_scripting` = `TRUE` in the SAP system, and **Enable scripting** in the SAP GUI options. Log on in SAP GUI.
4. Choose a provider and model in **LLM Providers**, then choose **GUI<->ABAP Script** in the SAP tools dropdown. The gear next to it opens `vertex.chat.sapGuiMcpPath`: set it to the full path of `sap-gui-mcp.exe`.

Then ask for what you need, for example: "Open SU01 and show the parameters of user DEMO", or have a report checked as described below. With several systems open, name the system and client.

On macOS, with SAP GUI for Java (tested with 8.10). Nothing needs to be downloaded: VERTEX brings its own server for SAP GUI for Java. Once:

1. Save the script `Z_SMART_DEBUGGER_MCP` in the SAP system, as in step 2 above.
2. Allow scripting in the SAP system (`sapgui/user_scripting` = `TRUE`) and under **SAP GUI Preferences → Accessibility & Scripting → Scripting**. Log on in SAP GUI.
3. Choose a provider and model in **LLM Providers**, then choose **GUI<->ABAP Script** in the SAP tools dropdown.

At its first SAP GUI call VERTEX starts a small bridge inside the running SAP GUI with SAP GUI's own Java, as **Scripts → Scripting → Play** would; no dialog appears. It listens only on this computer, with a token readable by your user alone, and stays until SAP GUI quits. If it cannot be started, the error names a script file to play once from **Scripts → Scripting**.

Where GUI scripting is switched off (Windows), the **SAP GUI DIAG** server can still control the ABAP debugger. Once:

1. Save `Z_SMART_DEBUGGER_DIAG` from [Smart Debugger](https://github.com/ysichov/Smart-Debugger) in the SAP system, or, without installing its classes, paste `z_smd_diag_standalone.prog.abap` into the debugger's **Script** tab and save it under that name.
2. In SAP Logon, copy the system's entry and put `/H/127.0.0.1/S/3296` at the start of its SAProuter string (`3296` is `vertex.chat.sapGuiDiagPort`). Log on through this entry. VERTEX starts its DIAG router on this computer when **SAP GUI DIAG** is chosen in the SAP tools dropdown and keeps it running while VS Code is open; the router relays SAP GUI's connection and listens on 127.0.0.1 only.
3. Start the program in the debugger, open **New Tool → Special Tools → Script Wrapper**, **Load** `Z_SMART_DEBUGGER_DIAG`.
4. Choose **SAP GUI DIAG** in the SAP tools dropdown and ask, for example: "Step through and tell me where lv_total changes".

It steps with F5, F6 and F7, records a block with F8, a block line by line without values with F8_STEPS, and calls only with flow, continues with FAST and runs to a line. Breakpoints by line, reports and screens are not available on this server.

It also finds the cause of a wrong value along its path (`smd_path`), see [Value Origin](#value-origin) for **Copy path for Smart Debugger**. Stop the case with the right result, paste the copied path into the chat and ask to record the right run; then stop the wrong case and ask to search. **Find cause in SAP** does it without a model. The search runs calls a second time, so what they write to the database is written twice. SAP GUI asks once for each file the script reads or writes in `%TEMP%\vertex-diag`.

### Record in SAP GUI without the chat

No provider or model is needed. In **VERTEX Smart Debugger**, open **Calls** and turn on **SAP GUI recording**.

1. Choose the way to SAP GUI, then **Find debugger**. With several debuggers, choose one in the list.
   - **GUI Scripting**: set up **GUI<->ABAP Script** as above, without choosing a provider, and stop the program in the ABAP debugger of SAP GUI. The recording loads `Z_SMART_DEBUGGER_MCP` there itself; close any other script first. When the program shows a list, the recording leaves it with Back by itself; a screen with input fields or a dialog waits for you. After the program ends, close the debugger window before the next run. It needs the current `Z_SMART_DEBUGGER_MCP` (with a **Profile** button) and, on Windows, the current `sap-gui-mcp.exe`.
   - **DIAG** (Windows): for systems where GUI scripting is switched off. Follow steps 1-3 of **SAP GUI DIAG** above. **Find debugger** starts the DIAG router if needed.
2. Choose **Calls** (calls only) or **Lines** (every line, no values) and press **Trial run**. It records without values and without a profile, to the end of the program or the next breakpoint.
3. The list shows each class, function group and program that ran, with its methods or includes under it; customer code is checked, SAP standard is not (turn on **SAP standard** to list it). Uncheck what should not be recorded; a method of a global class and a function module can be left out one by one. Click a name to go to its first step and read its code. With **Static** the list is built from the analyzed flow path, by class and program only. To leave code out before any run, clear its box in the static **Analysis → Methods** tree: a class row has one box, a method row has one for its class and one for the method, and an event row has one for the event with everything it calls. The **Event handlers** branch has one box for all its handlers. The profile then gets `skip` and `skip_events` entries. After changing the program, analyze it again before recording, because events are found by their lines.
4. Set **Depth**, **Table rows** (tables with more rows are not read; 0 reads none, empty reads all) and **Step over RFC** if needed. To read only some values, choose one in **Variables** and press **Values from BSE**; **All values** reads everything again.
5. The profile below the list can be edited by hand; **Rebuild from the list** drops those edits. **Save…** and **Open…** keep it in a file. Every Smart Debugger script loads that file: the interactive one by its **Profile** button, the MCP one from its request field, the DIAG one by `PROFILE <file>`. A recording opened from **SAP & Transpiler Logs** has **SAP GUI recording** too, to build the profile from that run and save it; recording is done from the debugger's window.
6. Press **Record**. VERTEX sets the profile and records blocks with values until a breakpoint, the last statement of an event block, the end of the program or **Stop**. When the program ended, the recording opens in this window; otherwise **Open recording** opens it, and **Record** goes on from where it stopped. Recorded blocks can contain business data: with **DIAG** SAP GUI writes them to `%TEMP%\vertex-diag`, with **GUI Scripting** the server keeps them in its `recordings` folder (`%LOCALAPPDATA%\SAP-GUI-MCP` on Windows). The DIAG router keeps running when VS Code closes, so SAP GUI stays logged on, and ends after 30 minutes without a SAP GUI connection; after an update that changes it, VERTEX replaces it, and asks first when SAP GUI is logged on through it. Turn on `vertex.chat.sapGuiDiagRestart` to have it replaced without asking.

### Check a report in SAP GUI

1. Choose **GUI<->ABAP Script** and leave at least one SAP GUI window of the system free.
2. Ask for the report and what to check, for example: "Run all scenarios of ZMY_REPORT and find out why the totals differ".
3. The chat opens the report from SE38 in its own window, reads the selection screen, fills it and runs the report once for each case. Ask for breakpoints by line if recording should start later than the first statement.
4. The answer cites the recorded steps. Click a citation, or open the run in **SAP & Transpiler Logs**, to replay it in VERTEX Smart Debugger.

The report really runs, including its database changes. With the updated SAP-GUI-MCP server, each recorded block renews the 130-second progress timeout. VERTEX waits up to one hour per report call. Check the recording for incomplete data before drawing conclusions. Code is read through ADT when the SAP system is configured in VERTEX under its system ID; otherwise Smart Debugger supplies it. A report without a selection screen cannot be recorded this way. When the report writes a list, the recording leaves it with Back so the program can finish; the list is part of the answer. Recordings are kept in `%LOCALAPPDATA%\SAP-GUI-MCP\runs` on Windows and `~/Library/Application Support/SAP-GUI-MCP/runs` on macOS, and can contain business data and source code.

To continue a program you have already stopped in the ABAP debugger, ask the chat to use it. If several debuggers are open, choose by system, client or window title. Each recorded F8 block also appears in **SAP & Transpiler Logs**.

## Review transports with Copilot, Claude Code or Codex

VERTEX serves two read-only MCP tools. `sap_transport_changes` lists what a
transport request changed; `sap_transport_diff` gives the changes of one object,
cut into review blocks, with saved verdicts and comments when available.
They read `ZAVE_REVIEW` through standard ADT data preview; without a saved review
or the table, they build an unsaved review from ADT version history. VERTEX's
ABAP classes and custom review resource are not required. The tools cannot save
reviews or approve blocks; ADT failures are reported as errors, not as a clean transport.

The same tools come from two servers. Which one depends on where the assistant
runs:

| Assistant | Server | Setup |
|---|---|---|
| Copilot in this VS Code | this extension | none |
| Claude Code or Codex, with VS Code open | this extension | one command, below |
| Claude Code or Codex with VS Code closed | [`mcp/server.js`](https://github.com/ysichov/VERTEX/blob/main/mcp/README.md) | Development/standalone mode; not part of the tested VS Code workflow |

The **Assistant** panels in SelecTor and Versions need neither: the extension
starts Claude Code or Codex for them itself.

### The server in this extension

It starts with VS Code, on `127.0.0.1` at the port `vertex.mcp.port` (default
`37777`), and answers only requests that carry its token, which VS Code keeps in
SecretStorage. It reads the SAP system chosen with **VERTEX: Switch System**, so a
VS Code window with VERTEX has to stay open while an assistant uses it.

- **Copilot** (VS Code 1.101 or newer): nothing to do. In Copilot Chat's Agent
  mode, the tools picker lists the server as **VERTEX SAP**.
- **Claude Code**: in Settings, search `vertex.mcp.port` and click **Add the VERTEX MCP server to Claude Code or Codex**,
  choose **Claude Code**, and run the copied command in a terminal. If `vertex`
  is registered already, run `claude mcp remove vertex --scope user` first.
  `claude mcp list` shows it; start a new conversation.
- **Codex**: the same command, choose **Codex**, and paste the copied section into
  `~/.codex/config.toml` (`%USERPROFILE%\.codex\config.toml` on Windows),
  replacing an existing `[mcp_servers.vertex]` rather than adding a second one.
  Restart the Codex extension and start a new conversation. The section carries
  the token, so keep that file out of version control. It uses Codex's
  [HTTP MCP configuration](https://developers.openai.com/codex/mcp/).

A window reload changes nothing about a registration. After changing
`vertex.mcp.port`, reload VS Code and copy the address again. Two VERTEX windows
at once need two ports: a port that is already taken is reported, rather than
the assistant silently reaching another window's SAP system. Port `0` takes a
temporary port, and then the address has to be copied again after every reload.

Then ask, for example: **Review transport DEVK900123 using the VERTEX SAP tools.**

## Debug with an assistant

An assistant can run the ABAP debugger by itself: set breakpoints with conditions SAP evaluates, start the program in WebGUI, read what the program held where it stopped, and end with a verdict that names the line and the values that prove it. You describe the problem; you do not step through the code. **VERTEX Smart Debugger** shows the same session on screen, and records a run for replay.

Setup, how a run is caught, breakpoints, dumps and the tools: [Debug with an assistant](https://github.com/ysichov/VERTEX/blob/main/vscode/docs/debugging.md). While the debugger stands at a step, hover a variable in that source to see its value.

With every question the VERTEX chat is given what the open VERTEX Smart Debugger window holds, as one text: the trace of the run - a stop per line with its statement, a value only where it changed - the formula, the values it shows red, the analysis and the source. For an AI chat outside VERTEX, **⋯ → Copy context** in VERTEX Smart Debugger puts the same text on the clipboard; paste it with your question. A value under a credential's name, such as a password or a token, is masked in it.

## Set up SelecTor or Versions with a sentence

**Assistant** in SelecTor's bar opens a chat. It uses the provider and model chosen in the VERTEX
panel; write what to show, for example *SFLIGHT for carrier AA, joined with SCARR*.

The assistant reads only the table's layout — fields, keys, texts, the tables the dictionary
offers to join — and no row of any table. It answers with the state SelecTor is to be put in;
the extension checks it against the dictionary, and the window fills in the selection panel, the
join and the pivot and runs the query as if it had been clicked. A plan naming something the
table does not have is shown as an error and changes nothing.

Versions has the same **Assistant**: *the last change of CALCULATE in ZCL_MY_CLASS*, *the
review of DEVK900123, the CALCULATE part*, *describe the method GET*. It reads what the window
can show — parts, versions, the change a version made, whole sources, and a saved review with its
blocks and verdicts — so it describes and reviews code, and it moves the window to what it talks
about the way the clicks would. That source goes to the model you chose, as it does with the MCP
review tools; SelecTor's assistant never sees a table row.

### Examples

A request can be written in any language; the answer comes back in the language of the
request.

SelecTor:

- *SFLIGHT for carrier AA, joined with SCARR*
- *keep only the key fields and the airline name*
- *SBOOK joined with SCARR: smokers per airline as a pivot*
- *sum of prices by airline and plane type in SFLIGHT for 2026*
- *SFLIGHT from 01.01.2026 to 31.03.2026, without carrier LH*

Versions:

- *the last change of CALCULATE in ZCL_MY_CLASS*
- *versions of program Z_ANY_PROG*
- *what does transport DEVK900123 change?*
- *the review of DEVK900123, the CALCULATE part*
- *describe the method GET*, with its review open
- *review the change of ZCL_MY_CLASS=>CALCULATE: risks and open questions*

A subscription provider needs the Claude Code or Codex extension installed in this VS Code:
VERTEX starts the copy that comes with it, with your login, in an empty folder, with no other MCP
server and no shell. See [Providers](#providers).

## What it writes

Everything reads, with one exception: saving a code review - and approving, declining and
commenting in it - writes the review to `ZAVE_REVIEW` through this repository's
`ZCL_VX_ADT_RES_STORE`, or to a file, as `vertex.review.storage` says.

## Acknowledgements

The experimental client BSE parser uses [abaplint](https://github.com/abaplint/abaplint) by Lars Hvam and contributors (MIT). `@abaplint/core` is bundled in the VSIX; no separate installation or lint extension is required. Its licence is included in `licenses/abaplint-MIT.txt`.


The VS Code extension talks to SAP ADT through
[abap-adt-api](https://github.com/marcellourbani/abap-adt-api) by Marcello Urbani (MIT): reading
and writing source, activation, the debugger, ABAP Unit, ATC, where-used, keyword documentation. It travels inside the VSIX with its
licence, as do the other npm packages it depends on (MIT, Apache-2.0, BSD-3-Clause), each in its
own folder. The Eclipse plugin does not use it: it works through the platform and ADT only.

The **SAP GUI DIAG** server uses code of [SAP UI MCP](https://github.com/DidroAI/sap-ui-mcp) (`sap-ui-automation`) by Didro (MIT): its decoder of SAP GUI's DIAG traffic and the local relay that reads it. VERTEX added the part that sends commands to the debugger. The files and their licence travel inside the VSIX in `vendor/sap-ui-automation-diag`.

The direct SNC transport uses fr0ster's [@mcp-abap-adt/connection](https://github.com/fr0ster/mcp-abap-connection), [auth broker](https://github.com/fr0ster/mcp-abap-adt-auth-broker) and `sap-rfc-lite`, integrated into VERTEX through [PR #1](https://github.com/ysichov/VERTEX/pull/1). [Enrico Andreoli's adt-rfc-bridge](https://github.com/enricoandreoli/adt-rfc-bridge) independently documents ADT over `SADT_REST_RFC_ENDPOINT` and pointed us to the possibility of finding `sapnwrfc.dll` in an existing SAP GUI installation. VERTEX does not include its Python bridge. We have not established whether either implementation drew from the other.

## Release notes

What changed in each version: [history.md](https://github.com/ysichov/VERTEX/blob/main/history.md).

## Licence

MIT. See [the project](https://github.com/ysichov/VERTEX).

## Smart Debugger call diagram

Before running ABAP, open **Analysis** and press **Analyze object** to analyze the whole open report, class or function module. To start from one line instead, open **Breakpoints** and choose **Analyze flow path** beside it. Open **Flow** and choose **Static**. Switch between **Calls** for the diagram, **Constellations** for classes and methods, and **Board** for chips. In Constellations or Board, use **Open source** to jump to the selected call site. In **Calls**, press **▶** to replay the diagram from the start, or use the arrows and slider to inspect individual calls. Static analysis includes possible branches and expands each routine once. Choose **History** to follow a recording. Open **Analysis** for the code tree, logic and formulas. There, **Classes** lists the reports, classes and function modules the path reaches, and **Methods** their events, forms, methods and function modules. The INCLUDEs of a report are read with it. Methods registered with `SET HANDLER` stand in their own branch, **Event handlers**. Function modules are green, forms purple, programs and their events orange, classes and methods blue. A module called with `DESTINATION` has the destination after its name. To see only part of an analyzed object, clear the boxes of the other classes and methods there: **Flow** and **Flame** leave them out with everything only they call, and so does an SAP GUI recording. The boxes are there when an SAP GUI recording can be made from the window. The views say how many calls or steps are switched off; tick the boxes to bring them back.

In a recorded run, select **Flow → Constellations** and press **Play**. The top Play button follows debugger steps and launches pulses as calls occur. The Play button inside Constellations or Board uses the selected calls per second. Pause shows the current call as a static preview. Each sphere represents a class, function group (FG) or program (PROG). Cyan marks functions, purple marks forms and pink marks screen modules. PAI and PBO identify the screen phase when recorded. A membrane appears only when a visible method is private. Green public methods then sit above it, blue private methods below and amber protected methods on the equator. Without a membrane, methods use the whole sphere. Internal calls and recursive loops stay inside it. Grey dots have unknown visibility and use both hemispheres. Board shows the same dots beside method names. Visibility uses recorded declarations first. VS Code checks trusted workspace class files and then the connected SAP system for missing definitions. Current sources may differ from the recording. Labels show where they do not cover each other. Hover for the others and for full names, drag to rotate, scroll to zoom and double-click to focus. Open **Flow → Board** to find the estimated main method (**CORE**). **R1** contains direct callers and callees, **R2** is two calls away, and so on. Each class shows the shortest call distance of its methods. The grid fills from the centre outward, so nearby levels can share a row. A dash marks disconnected classes. Click a chip to filter connections. If no method calls at least two distinct routines, **D** shows stack depth instead. The initial Constellations view shows stack depth from top to bottom. Within each level, classes appear from left to right in order of first call. Each class stays at its shallowest observed level. A class moves to the bottom right if several classes call it and it makes no calls to other classes. A repeated call returns to the same class. Rotate Constellations to see interaction groups in depth. Hover over a sphere or method dot to see lines of code (LOC). Dot size reflects method length, including blank lines and comments. Sphere size reflects the sum for distinct displayed routines with known lengths. The tooltip indicates partial coverage or unavailable LOC. Constellations is drawn in 2D. With the setting below switched on, it is drawn with WebGL where the window offers it: click a routine and **Stack** opens at its first step. Double-click a sphere to fly up to it, and double-click it again to go inside at the first step of the class; click it once to filter its calls. In the 2D drawing a click on a routine filters its calls. With WebGL, a sphere that is large enough shows its routines as plates with their source, up to 48 at a time, and orange marks the current call; custom classes are turquoise and SAP classes blue. In the 2D drawing, warm colours indicate custom classes and cool colours indicate SAP classes. Light Board shows custom classes in blue, SAP standard in green and classes with BSE matches in red. A red stripe marks each matching method. Enable **SAP standard** to include the latter. During playback or rotation, the counter shows frames per second and the longest frame interval in the last sample.

Drawing Constellations on the graphics card is off by default, because it is slow on weak machines. Turn on `vertex.debug.view3d` in VS Code settings and open Smart Debugger again.

Choose **Flow → Stack** to read the run as a stack of cards with the source of its routines. The running routine is the front card. Its callers stand behind it, up to four levels, and each shows the line of its call. The current line is marked. In **History**, the recording's slider and step buttons at the top move the view: a call puts the called routine in front and a return takes it away, also in another class. In **Static**, the slider of the static calls does the same, and a card shows the analyzed statements only. In a recording with values, a panel beside the card lists the variables of its level of the stack: SY-SUBRC, SY-TABIX and SY-INDEX first, then the variable changed last, marked, and the others. Click a caller to open it in its place with its own variables, as recorded at its last stop before the call; the routines it called wait below it. **Variables** in the toolbar hides the panels and gives their room to the code. Click a structure to open its fields, and again to close them; click the row count of a table for its rows and any other variable for its history, both below the stack, where they follow the steps (**not at this step** means the rows are from another one). The history lists value, step, routine and line of every change; click a row there to go to that step. Scroll over the panel for more variables. **Show** above Variables applies here too: **SYST** adds the system fields as one structure, **Initials** the empty variables. In **Variables**, click the row count of a table to open it as a table below the list. Click a line to go to its next recorded step. What a called routine changed in the variables of its caller appears after the return. The next step or **Reset** returns to the running routine. To arrange the stack yourself, drag any card by its heading: it stays where you let it go, also while you step on and after its routine has ended. Drag it back to the front place to return it to the stack. Scroll to move the code. Select text on the front card to copy it. **Zoom** or Ctrl+scroll changes the size of the text. **Overview** shows the whole stack from its side. The view follows the colours of the theme.

To walk through the history of a source, right-click in a SAP tab and choose **Version Stack**. The versions stand in a stack, each with its difference to the one before. Double-click a line to search the stack for the version it came in with. **Skip identical** and **Skip TOCs** thin the stack, **Only diff** hides the unchanged code.

To read code this way without a recording, right-click in an ABAP editor and choose **Open as Stack**. The class or program opens in its own tab, with the routine under the cursor in front. **Versions** opens the Version Stack of the method in front, or of the whole source.

- Double-click or Ctrl+click a name to follow it, also into another class or SAP standard. Each jump puts a card in front of the earlier ones; **←** and **→** walk the trail, and a click on any card opens it. The others stay in view: the earlier ones above it, the later ones below. The cross closes the first or the last card. A name that cannot be resolved is reported in the toolbar.
- Click a name, then **Where used**, to list its uses: own code first, then SAP standard. Click a use to go there.
- **Routines** lists all routines of the source with a filter. **Overview** shows the whole trail from its side.
- Double-click a line number to open that line in the editor. The stack itself is read-only.

A local `.abap` file is followed only within the local files; open the object from SAP to reach SAP standard.

Switch from **Constellations** to **Board** to see groups as chips with one row per routine. Rows group public, protected, private and unknown methods in that order. Within each group, methods follow first appearance. The number on each row counts recorded entries. A pulse goes straight between chips, stays inside a chip for internal calls, and flashes in place for recursion. Drag to pan, scroll to zoom or choose **Focus** to enlarge the receiving method. Both views share the current call and filters.

Use **Play** to animate direct method calls in recording order at a chosen rate. This animation skips gaps and does not measure elapsed runtime. Click a sphere or method, open **Groups** or choose **Custom ↔ SAP** to filter. Use **Go to step** to inspect the displayed call in debugger replay. **Reset** clears filters and restores the view.

Open **Flame** beside **Flow** to see the entire recording grouped by stack path. Wider bars cover more recorded steps, including nested calls. Read from caller to callee down the chart. Horizontal order groups branches by size. Click a bar to zoom, **Back** to move up one level, **Reset** for the full tree, or **First step** to replay the first visit. **SAP standard** controls which frames appear. Width always counts raw steps, even when replay combines SAP stops.

Use **Source** beside the debugger tabs to hide the code pane and give the active view the full width. Click **Source** again to restore the code.

Use **SAP standard** beside **Source** to include standard SAP code throughout the debugger. It starts off: a recording then has no steps in standard code, and its player counts only the steps in your own. Switched on, standard routines are shown like your own. In **SAP & Transpiler Logs**, open a recording to replay it in the same tab. Use **←** to return to the list. A recording the agent makes with Smart Debugger over MCP (SAP GUI scripting or SAP GUI DIAG) shows the code Smart Debugger read in the debugged session while recording. Code the recording lacks is read through ADT as you open it: from the system it was made on, or from the selected system when the recording does not name one. Only your own code is read then; the missing code of SAP standard is read when you switch **SAP standard** on. The line above the tabs then says **missing code read from** that system. This is the code of today: recorded lines are kept, and where the two do not agree, or ADT cannot read an include, VERTEX says so and shows only what was recorded. The recording's file is not changed. To replay a run recorded by Smart Debugger in SAP GUI, choose **Import file** for a file made with **Save ACE JSON**, or press **Copy JSON** in SAP GUI and then **Paste JSON** here. The run joins the list; open it to use the player and **Watch**. Source code is read from the SAP system named in the JSON. When you open a recording with missing lines, VERTEX tries that system again. New imports made with **Without SAP** stay offline. If some statements differ but the recorded positions still align, the recorded statements are kept and the rest is filled in from SAP. If the read fails or the lines cannot be aligned, only recorded lines are shown. During replay, **SY-SUBRC**, **SY-TABIX** and **SY-INDEX** are shown above the tabs when recorded: a SUBRC of 0 is green, any other red. **Show → SYST** lists all recorded system fields. **Coverage** beside **Source** colours every statement the whole recording stopped at. **Find in code** above the source (Ctrl+F) finds text in the code shown: Enter goes to the next match, Shift+Enter to the previous one. Right-click a line and choose **Go to step** to move the replay to the step that ran it. When the statement ran more than once, as in a loop, a list of its steps opens, with SY-TABIX and SY-INDEX when recorded; click one to go there.

For a call graph from SAP GUI, use the Smart Debugger MCP tool `flow`. It saves stack changes in blocks of up to 10,000 executed steps. Open the saved recording and select **Flow → Calls**. The Mermaid diagram grows as replay reaches each call and highlights the current stack. Use **Next recorded step** to advance by one position, or click a routine to jump to its next recorded entry. Choose **Top-down** or **Left-right** to orient the graph. Use the magnifier, zoom slider or **Fit** to inspect it. **Depth: calls** hides calls deeper than the selected recorded level.
