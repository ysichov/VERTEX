# Next

What is not done yet, in the order it is likely to be picked up. The work that landed is in
[history.md](history.md); how it was built, stage by stage, is in [dev_history.md](dev_history.md).

- Recording through GUI scripting from VERTEX Smart Debugger, without AI: built and covered by tests 2026-12-30; recording with a profile to the end of the program run against SAP GUI for Windows from a script. Not yet: the panel in VS Code (**Flow → Calls → SAP GUI recording → GUI Scripting**), Trial run, SAP GUI for Java. Smart-Debugger: `HISTORY_TRUNCATED` is set by any message of the state, such as the profile text, though nothing was cut.
- Recording through SAP GUI DIAG from VERTEX Smart Debugger, without AI (stage 1 built and covered by tests 2026-12-20, not yet run against SAP GUI; the list in Calls is a checkbox tree of classes and their method includes from a trial run). For a system with ADT but no SAP GUI Scripting, where AI is not allowed. Stage 1: `Z_SMART_DEBUGGER_DIAG` gains `F8_STEPS` (every line, no values); the SAP GUI DIAG server passes `FLOW` and `F8_STEPS` and gains `smd_profile` (`PROFILE <file>` / `PROFILE OFF`); `mcp-external.js` shares its recording bookkeeping between the chat and calls made without a model; a pure profile builder (marks on Calls nodes, BSE variables, depth, skip_rfc -> Smart Debugger profile JSON); `extension.js` drives discover, profile, a trial run (FLOW or F8_STEPS) and the full recording (F8 until a breakpoint, `event_end`, the end or an error), with Stop, and opens the result; `visual-debug.html` gets a "DIAG recording" mode in Calls for Static and History: record/skip marks on the graph, "to profile" from Value Origin, depth, skip_rfc, editable JSON, save/open profile file, trial run, record, progress, Stop. Stage 2: Smart Debugger sends the class sections (CU/CO/CI, CCDEF, CCIMP) once per class, so Static and BSE can be built from a recording without ADT. Not planned without a separate request: the `smd-plan/1` plan, starting the program in SAP GUI automatically. The recording itself through SAP GUI is checked by the user.
- The last statement of a debugged run (Smart-Debugger repository): checked on E19 with F8 past the end of ZVERTEX_DEBUG_LAB - the window stays on the last step with its message, and closing it ends the session. Every root that asks the debugger (`run_script`, stack, breakpoint and return-guard methods) now returns at once after the end, and the variable-tree buttons redraw from the recording; that build is not loaded in SAP yet. Not checked: F5 past the end, Backup, Save ACE JSON / Save TXT after the end.
- Events left out of a recording in the interactive Smart Debugger (Smart-Debugger repository): `Z_SMART_DEBUGGER` refuses a profile with `skip_events`; only the DIAG and MCP scripts pass over events. Its recording loop (`f5` in `ZCL_SMD_DEBUGGER_BASE`) has to run the event's own statements with F6 and leave what they call, as `ZCL_SMD_AGENT_ENGINE->advance` does; then rebuild the standalone and `_ATC` files. Not needed for a BAdI method, which has no events.
- Calls of an inherited method in the static analysis: `create( )` in a subclass is not followed to the superclass that implements it, so the method is missing from Analysis, or counted in "Not drawn". Event handlers already go up the superclasses (`parentOf` in `vscode/call-graph.js`); do the same for ordinary calls. The lookup is cheap, but more classes may be read and the tree grows: time a real report before and after.
- GUI<->ABAP Script on macOS: grids, trees, `flow` and breakpoints by line are ported but not checked on SAP GUI for Java; the bridge depends on SAP GUI internals and is tested with 8.10 rev 10 only. Transaction tools of Hochfrequenz/sapgui.mcp (SE16, ST22, SM37, a batch script) are not ported; if wanted, port them into both servers.
- Source for SAP GUI MCP replay. A whole report run reads its sources through ADT, or takes them along from Smart Debugger when the system is not configured. Open: single F8 blocks still show only the lines around the stop; an include ADT cannot read is reported but not requested from Smart Debugger; the source version is not recorded or compared, and nothing is cached between runs.
- Authorization on the ABAP side. The table resource lets any authenticated user read any
  transparent table; `S_TABU_DIS` / `S_TABU_NAM` are not checked anywhere yet. `SE16N` resolves
  both through `VIEW_AUTHORITY_CHECK`, and a refusal has to be a real 403 rather than an empty
  result.
- Paging and a refresh button for the grid. Sorting a column sorts the rows that were read, which
  is what the SAP GUI grid does too; the row limit is still a constant in the page and the
  resource has no offset, so a large table stops at the first hundred rows.
- Conversion exits and F4. Values arrive as stored, so an `ALPHA`-padded key reads as padded.
- Filters on a joined table. The selection panel knows the base table's columns; the join's own
  are filterable by the resource already, and wait for the panel to learn their names.
- `ORDER BY` for the join, and editing an ON condition rather than taking what the dictionary
  proposes.
- The character-level highlight inside a changed line, and the pass that pairs a deletion with the
  insertion it belongs to. Both exist in AVE already, in the ABAP and in its browser port; see
  stage 12 of `dev_history.md` for why neither was copied wholesale.
- Blame Selection and Version Stack in Eclipse: they are in VS Code only.
- `C_ALLOW_SELF_REVIEW` in the review resource is on for testing and has to come out: AVE refuses
  to let a developer approve their own block, and so should this.
- Optimistic locking is one-sided. A write is refused when the review moved under the page, which
  is right, but AVE's own save still overwrites without looking.
- The metrics of a whole package, which needs the same treatment the transport just got.
- The DDIC side of a review. `TABD`, `DOMD` and `DTED` have no line diff, and their page in AVE is
  a field table kept as ready-made html; VERTEX says so rather than rendering it.
- The join as a graph in SelecTor, drawn as the page's own svg. The candidates already carry their
  direction and their parent, and the joined tables their ON condition, so the nodes and the edges
  are in the join resource's answer already and only the drawing is missing. Not mermaid, which
  ships here for Flow and Metrics: a node has to be clickable to take its table into the join, and
  a rendered picture is not. The view stays egocentric, the join so far in the middle and one step
  of candidates around it, because `DD08L` offers dozens of them around a table like `BKPF`.
- The rest of the 2026-12 external audit (VS Code and the source scan; the Eclipse Java code and SAP-side profiling
  were not part of it):
  - The largest modules mix the page's HTML, CSS and script with message handling and logic: `code-workbench.js`,
    `chat.js`, `sidebar.js`, `extension.js`, `log-flow.js`, `code-review.js`. The audit's order: `sidebar.js`,
    `code-review.js`, `local-run.js`. The sidebar's page renderer is now in `sidebar-page.js`;
    `sidebar.js` retains host state, commands and message handlers. Styles and browser script are now generated by
    `sidebar-style.js` and `sidebar-script.js`; the user verified the packaged sidebar in VS Code.
    Review diff/ASK AI logic now lives in `code-review-model.js` and its renderer in `code-review-page.js`;
    `code-review.js` keeps the existing API and webview delivery. Review-page CSS and browser scripts remain together.
    The next host module in the audit order is `local-run.js`.
  - Three tests named by the audit fail in the full run along with the rest of the 159 that failed before its fixes:
    `ai-review.test.js` (no `providers` in the state), `anthropic-context.test.js` (no `read_sap_object` tool),
    `assistant.test.js` (`tooling` where `null` is expected).
  - `ZCL_VX_ADT_RES_SRC_SCAN` reads TRDIR once per page now; it passed the ALC syntax check but has not run on SAP,
    and the database time of a page was not measured before or after.
  - A recorded local run still serialises every changed variable at every step: a loop that grows a table writes the
    whole table each time (20,000 iterations took about two minutes). Changes of a table could be recorded as rows.
- Hand-over between orchestrator stages (`runPlanned` in `vscode/orchestrator-plan.js`, `staged` mode
  only). A later stage gets the reports of the stages in its `depends_on`: `answer` may hold 10,000
  characters, but only the first 2,000 are passed on and the rest is cut without a notice; `evidence`
  is up to 6 strings of up to 1,600 characters each; `remaining` is what was left undone.
