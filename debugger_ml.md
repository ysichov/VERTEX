# Debugger and ML: handoff

State of 2027-01-01, for continuing in a new session. Goal: find the cause of a wrong value with as few debugger steps and
model tokens as possible, and without a large model wherever rules can do the work. The recording profile is static today; it
has to become dynamic: each finding decides what is recorded next. Roles: **Smart-Debugger steps and records, SAP-GUI-MCP
passes commands and keeps recordings, VERTEX analyses and shows.**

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

## Who decides

Rules -> a large model or the user, only where the rules are stuck -> a new plan -> a recording, until the cause is found or a
limit of runs is reached. All of them answer with the same `smd-plan/1`, so the debugger does not care who wrote it.

- **Rules**: where to go in, what to skip, the order of the suspects.
- **Large model**, where it is allowed: suspects with nearly equal scores, a slice that breaks off (dynamic call, field-symbol,
  database), a run that narrowed nothing, a deviation that may be intended. It gets the complaint, 3-5 suspects, the values that
  lead to them and the executed lines. A verdict without a step and a value from the recording is not accepted.
- **User**, where no model is allowed: one yes/no question about a value.
- Every such case is worth keeping with its outcome: these are the confirmed cases the weights need.

A network that picks F5/F6/F7 at every step, and reinforcement learning, were considered and not taken: no labelled sessions are
at hand, and a rule can be explained. Worth keeping from that idea: the signs (statement type, `SY-SUBRC`, value became empty, own
or standard code) and programs with a planted bug run in the transpiler as a source of labelled cases.

## Complaints as the user sees them (draft)

The form replaces a model at the entrance: the kind of complaint sets the strategy.

| Complaint | Ask for | Way through the run |
|---|---|---|
| Wrong value | where it shows, expected value | back from the value to where it went wrong |
| Empty instead of filled | the same | was it filled before: look for what cleared it; if not, a read without a result |
| Missing or extra rows | key of one such row | follow that row |
| Dump | nothing, ST22 has it | back from the dump line to the bad value |
| Unexpected message | message number | back from `MESSAGE` to the condition that led there |
| Nothing happened, not saved | what should have happened | find the expected call and the branch that left it out |
| Slow | the data used | runtime profile; a separate task |

What there is to compare with matters more than the kind: a good and a bad case (strongest, no expected value needed), an earlier
version that worked, a known expected value, or only "something is wrong". A bug that comes and goes needs one full recording.

## Stepping back: verified 2027-01-01

Tried in a live system on the demo `ZVERTEX_DEBUG_LAB`, with a temporary debugger script that is deleted again. The case: the fuel
modifier, which adds to an amount and appends to a log inside an object.

| | Amount | Log rows |
|---|---|---|
| Before the call | 8370.648 | 1 |
| First pass | 9118.166... | 2 |
| Jump only, second pass | 9932.440..., surcharge added twice | 3 |
| Values restored, jump, third pass | 9118.166..., the same as the first | 2 |

- Jump: `cl_tpda_script_debugger_ctrl->jump_to_statement`, also out of a loop to the start of the method. By key it is Shift+F12
  ("Goto statement"); Ctrl+F12 opened the Script tab. A jump alone restores no values.
- Fields: `cl_tpda_script_data_descr=>change_value`, a structure field by field; decimals kept their precision.
- Tables: `free`, `append_line`, `delete_line` of `cl_tpda_script_tabledescr`, which raise `cx_tpda_sys_*`, not `cx_tpda_scr_*`.
  Five rows came back the same; large tables were not timed.
- A table in a private attribute (`LO_LOG->MT_LOG`) can be changed too.
- **Not possible so far**: setting a reference back to its earlier object. `change_value` with the instance name is rejected with
  "Type invalid". Only this way was tried.
- Not tried: the jump over DIAG, a jump from a called method back into its caller, static attributes.
- Cannot be undone: database changes, COMMIT, RFC, messages sent. Jump and change need their own authorizations.

Smart-Debugger uses none of these methods yet. Until now it only reads; changing values in a running program should be a setting,
off by default, with every change noted in the recording (proposed, not decided).

## Measured: rules against a model (2027-01-01)

Bench: `bench/` in the `debugger_tests` repository, 88 planted faults, no SAP; its README has the tables and the limits.

- **Rules with a right run** (both runs walked along the static path of the value): 88 of 88, 20 stops of 100 steps on average. The
  rules and the path were improved on these same cases.
- **The right run matters more than who searches.** On 16 sampled cases rules found 15, Haiku with the path of both runs 14, with the
  whole trace of the wrong run alone 10, with the path of the wrong run alone 7. Without a right run an arithmetic match can
  support a wrong cause: a discount before or after VAT gives the same total.
- **The path alone is not enough for a model** without a right run; it is a saving once there is one.
- **Gap in Value origin, closed**: the condition of an early exit (`IF ... RETURN`) was not in the path, which cost 8 of the 88. Still
  open: a value set before the exit and set again after it, where only the later statement is followed.
- A transpiler recording does not tell one object from another, so a call that returned the wrong object shows no difference.

**Other documents as the good case** (second bench, 121 faults that spoil some of 26 orders):

- The first different value is useless: 0 of 121. What works is comparing the course: branches, table rows and deciding values that
  only wrong documents have. The place is among the first 3 suspects in 73 cases with one wrong document, in 81 with all of them.
- Several wrong documents say more than one: the rules then name the shared property, such as "wrong when express is set".
- Rules and model together did best: of 15 cases Haiku alone found 10, with a similar right document 10 (two of its wrong answers
  called proven), with the suspects of the rules 12 and 13. A small sample.
- Second gap in Value origin, closed: a table filled by `APPEND` was not followed. Still open: `INSERT ... INTO TABLE`, `COLLECT`, `MODIFY`.

**The search in a live debugger** (2027-01-01, `ZVERTEX_DEBUG_LAB`, a temporary debugger script, deleted again): it steps along the
path, compares with the good run, restores, jumps back, goes in and stops at the cause by itself.

| | Steps | Compared | Jumps back | Stopped at |
|---|---|---|---|---|
| Good run `CLEAN`, recorded along the path | 126 | 80 | - | - |
| `PIPELINE` | 14 | 8 | 2 | the `SELECT` in `GET_PIPELINE`: VAT before discount |
| `MULTI`, two known differences told to be expected | 24 | 17 | 2 | the condition before the rounding of the fuel rate |

- The statements of the path, worked out by VERTEX from the source, are the lines the SAP debugger stops at.
- Before a call the script keeps all locals and the attributes of the objects they refer to, one level deep. In `MULTI` it noticed and
  restored the log inside the log object without being told of it.
- The values of the good run went from one debugger session to the other through the shared buffer.
- Stop after the last statement of the path. When the program ends, SAP closes the debugger and the report with it.
- The scenario name was left out of the comparison by hand. The same shipment in both runs; other documents need the comparison of the
  course, which was not tried live.

**Ported** (2027-01-01): Smart-Debugger has `ZCL_SMD_PATH_SEARCH` and the button `Path`; VERTEX copies the path from Value origin. Path and values
of the right run are kept in a file, every stop is recorded, and the search explains itself by rules, with the step of each
sentence. Both agent scripts have it (`PATH_RECORD`, `PATH_SEARCH`, `PATH_NEXT`) and both servers as the tool `smd_path`;
**Find cause in SAP** in VERTEX Smart Debugger leads it in the chat without a model. `todo.md` of Smart-Debugger, "Autopilot",
lists what is left.

Not measured yet: larger programs, other complaints than a wrong value, the cost of keeping large tables before a call.

## Next, in this order (proposed)

1. **Compare two recordings**, a good and a bad case, and find the first difference that matters (`zcl_smd_trace_diff` in `todo.md`
   of Smart-Debugger). No model needed. Hard parts: matching loop passes, leaving out expected differences (document numbers,
   dates, GUIDs).
2. **Step back and go deeper in the same run.** Step over a call and keep what it may change; if the result is suspicious,
   restore, jump back and go in. Mark the second pass in the recording. If not everything can be restored, still jump and say what
   was not restored; another result than in the first pass is itself a hint at state. A new run only where a repeat does harm.
   Shown to work live on a demo; the open part is large tables and objects behind objects.
3. **Shallow first, then deep, over several runs.** For places already left behind. Record the top level, find the suspected
   call, write a plan (`deep` for that call, `skip` for the rest), repeat. Today the plan goes through the clipboard only, and the
   scripts for the agent do not read it. The map and the plan should use the same addresses.
4. **Start recording on a value.** Run without recording until a variable meets a condition. For loops, where one address serves
   every pass.
5. **Ranking the suspects** (`todo.md` of Smart-Debugger, "Autopilot"): weighted rules in plain ABAP first, then logistic
   regression over the same signs once dozens of confirmed cases exist. A small local model only turns a complaint into the
   symptom form and retells the report; it never picks the cause.
6. **Only the executed lines** for the large model. Today the context of VERTEX Smart Debugger holds the whole source of every
   include the run stopped in (`debugContext` in `visual-debug.html`). In saved recordings the lines with a stop were 10-15% of the
   source of one larger report and about half of the small demo, counting only the first line of a statement. Flow recordings
   hold calls only and cannot be used for this. A line without a stop is not proof that it did not run. Not measured on a model.

## Open questions for the user

- Where does the analysis of a recording live: origin of a value, calls and comparison of two runs are planned in SAP-GUI-MCP,
  but VERTEX has part of them. SAP-GUI-MCP has to work without VERTEX. Proposed for the comparison: Smart-Debugger in ABAP, so that
  it works where neither MCP nor external models are allowed, and VERTEX only shows the result.
- Where do the confirmed cases for the ML step come from, and who marks "this was the cause"?

Main risk: a repeated run has to give the same data. After a COMMIT or with random values it does not. Stepping back within one run
avoids most repeats, not those.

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
