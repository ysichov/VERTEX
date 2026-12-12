# Next

What is not done yet, in the order it is likely to be picked up. The work that landed is in
[history.md](history.md); how it was built, stage by stage, is in [dev_history.md](dev_history.md).

- Source for SAP GUI MCP replay. Resolve each recorded program or include to its matching ADT source and line coordinates. Cache source once per object and version. If ADT is unreachable, lacks read access, or cannot supply the recorded version and line mapping, transfer source separately through Smart Debugger MCP. Store it alongside the recording once per include and version so replay can open offline. Keep trace positions and values available when some sources cannot be obtained.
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
- Blame.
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
  - The two commit dialogs in `vscode/code-review.js` (near the combined review and near the per-file review) are
    copies that have drifted: one drives the progress indicator and `aria-busy`, the other does not. One dialog, used
    by both.
  - `upper`, `pad`, `ok` and `fail` are written twice, in `vscode/selector.js` and `vscode/versions.js`. A shared
    module also has to join the file lists Eclipse copies: `eclipse/prepare.js` and `AssistantBridge.FILES`.
  - The largest modules mix the page's HTML, CSS and script with message handling and logic: `code-workbench.js`,
    `chat.js`, `sidebar.js`, `extension.js`, `log-flow.js`, `code-review.js`. The audit's order: `sidebar.js`,
    `code-review.js`, `local-run.js`.
  - Three tests named by the audit fail in the full run along with the rest of the 159 that failed before its fixes:
    `ai-review.test.js` (no `providers` in the state), `anthropic-context.test.js` (no `read_sap_object` tool),
    `assistant.test.js` (`tooling` where `null` is expected).
  - `ZCL_VX_ADT_RES_SRC_SCAN` reads TRDIR once per page now; it passed the ALC syntax check but has not run on SAP,
    and the database time of a page was not measured before or after.
  - A recorded local run still serialises every changed variable at every step: a loop that grows a table writes the
    whole table each time (20,000 iterations took about two minutes). Changes of a table could be recorded as rows.
