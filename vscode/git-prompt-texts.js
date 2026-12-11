"use strict";

const BUILT_IN = Object.freeze({
  "git-review": `Find bugs in this code change. Assume there is at least one defect and look for it before concluding there is none.

For every changed block, check in this order:
1. Edge cases of the new logic: empty, initial, maximum length, boundary values, missing optional parts, unexpected characters.
2. Patterns, regular expressions, offsets and lengths: trace them by hand on at least two concrete inputs, including one at the limit (for example a name of full length with no padding).
3. Conditions: inverted or missing branches, wrong operator, a check that can never be true or is always true, wrong order of checks.
4. Data flow: a variable read before it is set, a value from a previous loop pass leaking into the next, a result checked with the wrong status field.
5. Termination and responsiveness (mandatory): hangs, infinite loops, cyclic traversal or recursion, unbounded retries/polling, waits that never complete, deadlocks and work that blocks the UI/event loop. For every loop, recursion or retry, verify progress and a reachable exit on every branch (including continue and error paths); check empty/missing data, repeated states and cyclic input. For intentional long-running work or external waits, verify effective cancellation or a timeout.
6. Callers: existing behaviour that this change breaks for code that is not shown.

For each defect give: file and block, the concrete input that triggers it, what happens and what should happen, and a minimal fix. Name only defects you can show with such an input; mark anything weaker as "suspect". If after this you find nothing, say which checks you ran on which inputs. No style remarks, no summary of what the change does.`,
  "git-business": "Check this code change against the business requirements below. For each requirement say whether the change implements it fully, partly or not at all, and name the files and blocks that show it. Then list behaviour the change adds that no requirement asks for. Judge only from the supplied blocks: when a requirement depends on code that is not shown, say so instead of assuming. Answer as a short list, one item per requirement, in plain business language.",
  "git-docs": "Generate concise technical documentation of this code change in English. Base it only on the supplied blocks: before lines are removed, after lines are added, context lines are unchanged. Organize it by file or component, keep new files apart from modified ones, and for each describe its purpose, the new or changed behaviour, inputs, conditions and results. Do not document unchanged code, do not invent intent, and do not include review remarks. Structure: Title, Purpose, Changed components (new and modified), one section per component.",
  "git-tests": "Write a test plan for this code change: what a tester should check by hand to confirm it works and that nothing around it broke. Group the checks by feature; for each give the steps, the expected result and why the change makes it worth checking. Include edge cases and error paths the blocks touch, and the existing behaviour most likely to regress. Base it only on the supplied blocks; do not invent features.",
  "git-release": "Write release notes for this code change for its users, not its developers: what they can now do, what works differently, and what they need to do, if anything. Use short bullet points in plain language, grouped as New, Changed and Fixed, leaving out empty groups. Leave out internal refactoring, tests and build changes unless users notice them. Do not invent features or claim fixes the blocks do not show."
});

module.exports = { BUILT_IN };
