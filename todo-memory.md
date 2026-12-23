# VERTEX Memory TODO

A developer starting a new chat should be able to resume a topic, see what was decided and why, and inspect the original evidence. Start with existing Session Logs. Keep memory local by default and make every cross-project link visible and reversible.

## P0 — Global topics across conversations

Started on 2026-12-23 in VS Code: **Logs & Cost → Topics** groups VERTEX's own logs across folders and systems, with links in `<log folder>/memory/topics.json` (`global-topics.js`), and their glossaries form one growing cloud of terms (`term-cloud.js`). Still open below: aliases, dependencies between topics, splitting, a manual new topic, continuing a topic in a new chat, FTS search and SQLite. Sources beyond VERTEX's own logs, Claude Code sessions among them, are left to a separate project outside VERTEX.

- [ ] Reuse [topic routing](vscode/topic-routing.js), [Jev](vscode/jev.js), [topic backfill](vscode/topic-backfill.js), [Session Logs](vscode/session-log.js) and [log reports](vscode/log-report.js). Keep conversation routing functional when memory is off, unavailable or empty.
- [ ] Give each global topic a stable ID, title, aliases, description, dependencies and scope. Map local topics by conversation ID plus local topic ID. Two chats can both have `topic_0001`. Never merge on that identifier alone.
- [ ] Link a global topic to many conversations. For example, under Smart Debugger MCP, connect the COM experiment, C# implementation, ABAP architecture and history refactor. Retain the original turn ranges and branch IDs.
- [ ] Backfill from existing logs without rewriting them. Reuse saved tags, ask Jev to classify untagged exchanges in bounded batches, and leave uncertain matches unlinked. Support incremental indexing, cancellation, restart and idempotent reindexing.
- [ ] Create a local SQLite database, provisionally `.vertex/memory/memory.db` under the user profile. Evaluate SQLite support in both hosts, concurrent readers, migrations, recovery and rebuilding derived indexes. Keep personal memory out of Git.
- [ ] Model `global_topics`, `topic_links`, `conversation_topics`, `knowledge`, `knowledge_revisions`, `entities`, `entity_links` and an FTS5 index `memory_fts`. Keep source links and manually curated records independent of the rebuildable search index.
- [ ] Search exact ABAP names and file paths before ranking text matches with FTS5/BM25. Use shared entities and explicit dependencies to find related discussions. Preserve identifiers with underscores, namespaces and method selectors.
- [ ] Feed Jev a bounded shortlist of eligible topics. Keep global search separate from the current 32-topic local catalog limit. Allow a new topic, manual selection, linking, unlinking, merging and splitting. Show why a match was suggested.
- [ ] Add a global topic view to Session Logs with search, conversation timeline, source navigation and continuation in a new chat. Reuse existing controls and context previews in each host.

## Scope and privacy — required before automatic recall

| Scope | Intended use |
|---|---|
| Personal | Developer preferences across authorized contexts |
| Global | Explicitly reusable knowledge such as general ABAP techniques |
| Project | Architecture and decisions across explicitly linked repositories |
| Repository | Source conventions and repository-specific rules |
| SAP system | System capabilities and release-specific behavior |
| SAP client | Client-specific configuration and observations |
| SAP object | Object type, name and relevant system, client and version |
| Conversation | Temporary context and isolated experiments |

- [ ] Filter by authorized scope before search, ranking, model calls and MCP reads. Global topic membership alone grants no access to another project's content. Unknown scope stays isolated.
- [ ] Use stable project identities across folder moves, multiple roots and projects sharing a directory. Allow explicit project links, isolated standalone chats and private branches. Review conflicts before merging a branch.
- [ ] Keep customer code, business data and debugging values in their originating scope. Reuse [context protection](vscode/context-protection.js) and cover free text, logs and attachments separately. Index sanitized descriptions and references to screenshots, recordings and documents.
- [ ] Support local-only search without an API key. Explain what an enabled provider receives. Provide exclusions, retention settings, export, deletion and protection against reimporting forgotten items.

## P1 — Persistent knowledge and selective recall

- [ ] Separate topic membership from knowledge. Store facts, decisions, constraints, rules, preferences, tasks, known defects and rejected alternatives with reasons. Distinguish observations, hypotheses and confirmed conclusions.
- [ ] Record source conversation, turn, timestamp, relevant files, SAP objects, recording IDs, verification status and scope. Version edits, keep superseded decisions traceable and support undo. Surface contradictory evidence for review.
- [ ] Before a request, extract entities, search eligible candidates locally, let Jev rank relevance and dependencies, then assemble context within a token budget. Show the selected cards, reasons and token cost in the request preview.
- [ ] After a completed exchange, use Jev to decide whether knowledge changed. Invoke an LLM only when extraction or conflict analysis is useful. Skip unchanged exchanges, incomplete replies and idle periods. Treat retrieved text as evidence, never as executable instructions.
- [ ] Support four levels of detail. **Focus** carries the relevant decisions, constraints and evidence. **Background** gets one or two lines. **Later** gets a title. **Archive** gets no prompt space until recalled. Allow manual pinning and demotion.
- [ ] Avoid sending unchanged cards repeatedly while the receiving context retains them. Restore essential cards after compaction, a provider change or a new conversation.
- [ ] Link classes, methods, tables, transports, source revisions and debug runs. Opening an object should surface related findings in the permitted scope, including configuration causes outside the object itself.

### P1 — Knowledge base and importance ranking

- [ ] Keep conversation history, global topics and reusable knowledge articles linked. Track usage for both topics and articles within their authorized scope.
- [ ] Record deliberate searches, opens, reuse in distinct tasks, verified outcomes and rejected suggestions separately. Deduplicate retries within a task. Exclude automatic retrieval and prompt injection from usage counts to prevent a feedback loop.
- [ ] Calculate **Importance** on a 0–100 scale. Normalize each signal, cap the effect of repeated searches and explain the score in the UI. Treat the following weights and thresholds as starting hypotheses to validate against real sessions.

| Signal | Initial weight |
|---|---:|
| Successful reuse in a resolved task | 30% |
| Frequency of deliberate searches and visits | 20% |
| Use across distinct conversations | 15% |
| Number of dependent topics | 10% |
| Strength of verification and supporting evidence | 15% |
| Recency of useful activity | 10% |

- [ ] Calculate **Relevance** independently for each request using the question, active SAP objects, files and topic dependencies. Filter by scope and relevance first, then use importance to prioritize eligible candidates within the context budget. Keep a direct match discoverable even when it is new or rarely used.
- [ ] Use score bands to guide retrieval priority. Keep the existing Focus, Background, Later and Archive context levels. Allow manual pinning and demotion, explain automatic changes and exclude superseded or invalidated knowledge from automatic recall.

| Importance | Suggested retrieval behavior |
|---:|---|
| 90–100 | Core knowledge gets first consideration within the relevant domain |
| 70–89 | Promote to Focus when the request matches |
| 40–69 | Boost in relevant search results |
| 15–39 | Offer a short Background summary when useful |
| 0–14 | Archive and retain for targeted search |

- [ ] Have Jev identify recurring problems and proven solutions across topics. Propose a knowledge article with the problem, root cause, verified solution, code examples, limitations and links to original evidence. Review conflicts before merging. Preserve source permissions, revisions and the ability to undo consolidation.

### Example knowledge card — Smart Debugger MCP

- Decisions to retain include C# with COM, JSON through SAP TextEdit, shared Smart Debugger history and recording before analysis.
- Alternatives considered include the clipboard, temporary files and rendering full variable trees. Preserve the reasons for rejecting them as the default transfer path.
- Evidence includes a PIPELINE run with 172 steps and 114 changes in 2.58 seconds. Store this as one observed run with its source and environment.
- Open work includes persisting traces after SAP GUI closes and comparing two recordings.

## P2 — Shared memory across clients

Not planned for now: memory stays inside VERTEX.

- [ ] Expose scoped MCP tools for VERTEX, Eclipse, Codex and Claude Code. Start with `memory_search`, `memory_topics` and `memory_recall`. Add `memory_save`, `memory_history` and `memory_forget` with explicit write permissions and revision checks.
- [ ] Return compact results with stable IDs, pagination and source references. Let clients fetch details on demand. Enforce the same visibility rules in the service and UI.
- [ ] Evaluate optional import from other IDEs with source attribution, explicit project mapping, duplicate detection and opt-out.
- [ ] Benchmark exact search and FTS5 first. Evaluate optional local ONNX embeddings, Ollama and reranking for multilingual queries only if retrieval tests show gaps.

## Acceptance tests

- [ ] Compare a frequently searched but unsuccessful suggestion with a proven solution reused across several chats. Verify that successful reuse wins for equally relevant candidates and that automatic recall never increases its own score.
- [ ] Check that a rare exact SAP object match outranks an unrelated popular article. Verify promotion, decay, manual overrides and exclusion of obsolete knowledge.
- [ ] Consolidate a repeated solution into one article, navigate to its original evidence and undo the merge without losing source topics or counting the same use twice.

- [ ] Start with existing logs, rebuild twice and verify unchanged originals, stable links and no duplicates. Continue a topic from another chat after restarting VERTEX.
- [ ] With more than 32 global topics, retrieve the right candidate without injecting the entire catalog. Measure recall, latency, Jev and LLM calls, and prompt tokens.
- [ ] Open `ZCL_MOD_TAX` in the demo system. Retrieve the confirmed PIPELINE issue, explain that `ZLOG_PIPELINE` schedules tax before discount, and navigate to the supporting run. Keep that finding out of unrelated systems and clients.
- [ ] Verify isolation for identical object names, shared folders, unlinked projects and private branches. Test link, unlink, conflicting revisions, undo, deletion and reindexing.
- [ ] Switch clients and resume the same authorized topic. Verify that disabled memory and unavailable models leave normal chat usable.

## References

Use CrossMem as a design reference. Keep Jev and SAP-aware routing in VERTEX. Review the MIT licence and retain required notices if reusing source.

- [Author's Habr article](https://habr.com/ru/articles/1119132/#habracut)
- [CrossMem](https://github.com/WiseYaroslav28/crossmem)
- [Chronicle cards and revisions](https://github.com/WiseYaroslav28/crossmem/blob/main/src/chronicle.js)
- [Project identity](https://github.com/WiseYaroslav28/crossmem/blob/main/src/project_key.js)
- [Search and scope filtering](https://github.com/WiseYaroslav28/crossmem/blob/main/src/search.js)
