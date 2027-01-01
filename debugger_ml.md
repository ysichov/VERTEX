# Debugger and ML: handoff

State of 2027-01-01, for continuing in a new session. Goal: find the cause of a wrong value with as few debugger steps and
model tokens as possible. Roles: **Smart-Debugger steps and records, SAP-GUI-MCP passes commands and keeps recordings, VERTEX
analyses and shows.**

## Done

- **Code map in VERTEX** (`vscode/sap-structure.js`, `vscode/sap-program.js`): a large class, report with INCLUDEs or function
  group reaches the model as a map; then it reads single methods. Callers are computed by the abaplint parser, no regular
  expressions. Changes go back by method (`edits`). Claude Haiku on the bench: ordinary class questions take half the input
  tokens of the whole source, callers 18,000 against 470,000. Details: top entry of `dev_history.md`.
- **Staged orchestration removed.** It aborted 16 of 20 tasks that the plain loop solved. A run now stops on lack of progress,
  not after 34 rounds.
- **Schema-guided reasoning (SGR)** was measured and not adopted; bench in `probe/sgr/`.
- **ACE parser**: programs are read in place, keywords found by binary search. Expanding a 91-method class of a 16,000-statement
  report: 69 s before, 1.1 s after, same result. Empty class sections are left out of the tree.

## Next, in this order

1. **Only the executed lines.** With a recorded run, send the model the lines of a method that ran, not the whole method. The
   lines are in the recording already (`Next.md`). No static tool can give this. Measure it on the bench against reading the
   method in full.
2. **Shallow first, then deep.** Record the top level without entering calls; find the step where the value went wrong and the
   suspected call; send a plan (`smd-plan/1`: `deep` for that call, `skip` for the rest); repeat. Today the plan goes through
   the clipboard only, and the scripts for the agent do not read it. The map and the plan should use the same addresses.
3. **Start recording on a value.** Run without recording until a variable meets a condition. For loops, where one address
   serves every pass.
4. **Ranking the suspects** (the ML part; `todo.md` of Smart-Debugger, "Autopilot"): weighted rules in plain ABAP first, then
   logistic regression over the same signs once dozens of confirmed cases exist. A small local model only turns a complaint
   into the symptom form and retells the report; it never picks the cause.

## Open questions for the user

- Where does the analysis of a recording live: origin of a value, calls and comparison of two runs are planned in SAP-GUI-MCP,
  but VERTEX has part of them. SAP-GUI-MCP has to work without VERTEX.
- Where do the confirmed cases for the ML step come from, and who marks "this was the cause"?

Main risk: a repeated run has to give the same data. After a COMMIT or with random values it does not.

## How to check a change

Unit tests do not catch a slowdown, and timing does not catch a wrong result. Do both:

- compare the output with the previous version on a large real program;
- measure the time at that size, best at N and 2N: four times the time means a copy or a linear search in a loop.

ATC does not replace this: SAP's check for copied nested tables misses `READ TABLE ... INTO` a structure that holds one.

## Not verified

- The program map in VS Code itself, and reading or changing such a program in a live SAP system.
- ACE: `expand_class` shows class sections without their attributes when a program has more than ten local classes. Older than
  the changes above, not fixed.

## Working rules that are easy to miss

- No regular expressions over ABAP text. Nothing uninvited: propose first.
- The user commits. Repository text is in English, without real system names. Chat is in Russian.
- Customer code is not used for benches. Ask before writing to SAP.
