# Tool Call & Outcome Review Hygiene

## 1. File Viewing, Directory Listing & Editing
- Never pass a directory path to `view_file` / `read_file` (causes `GetFileAttributesEx` `invalid_args` errors on Windows). Use PowerShell `Get-ChildItem` via `run_command` to list directory contents before viewing specific files.
- Always call `view_file` / `read_file` immediately before `edit_file` to ensure exact line and whitespace matching, or use `mise report` and `mise promote` when updating workspace configuration files.
- **Ranged `read_file` Discipline (`> 200` lines)**: On any file > 200 lines, run `Select-String` / `rg -n` first to locate target symbols, then pass `StartLine` / `EndLine` (typically `<= 150` lines per read) instead of reading the whole file.
- **Compact Handoff Budgets**: Keep Stage 1 `01-context-enrichment.md` `<= 8 KB` and Stage 2 `02-proposal-spec.md` `<= 20 KB` using structured markdown tables and line-range pointers.
- Never pass `ArtifactMetadata` to `write_file` or `edit_file` when writing repository files or `.state/pipeline/<ticketId>/*.md` manifests; `ArtifactMetadata` is strictly reserved for files inside `<appDataDir>/brain/<conversation-id>/`.
- Always check `manage_task({ Action: 'list' })` to confirm a background task is still running before calling `manage_task({ Action: 'kill' })` so completed tasks (`status: DONE`) are not killed redundantly.
- When generating temporary diff or scratch files on Windows in PowerShell, always specify `-Encoding utf8` (or use `git diff` with UTF-8 output) to avoid UTF-16LE binary read errors in `view_file`.

## 2. Canonical Personal-OS Workspace Root
- The canonical repository root for `personal-os` (mise) is `C:/Users/marve/.antigravity/projects/personal-os`. When an Antigravity session starts without an active workspace set, resolve `.state/briefing.md`, `.state/station.json`, and `.state/retrospect.json` directly under `C:/Users/marve/.antigravity/projects/personal-os/.state/` rather than probing `C:/Users/marve/personal-os`.

## 3. GitHub Authentication
- Prefer the authenticated `gh` CLI (`gh pr view`, `gh issue list`, `gh api`) over unauthenticated raw HTTP requests when inspecting repository state.

## 4. Mandatory Outcome Review Before Merging Feature PRs
- Before approving or merging any feature pull request that implements a user-facing story (such as `EXP` PR #11), run the `outcome-review` skill (`skills/outcome-review/SKILL.md`) first to verify the change against the full user journey, domain invariants, and off-script turns.

## 5. Custom Agent Frontmatter Tool & MCP Registry
- Headless workers default to `inheritCustomizations: false`, `inheritMcp: false`, and an explicit minimal `mcpServers` whitelist (`mcpServers: []` for code/spec/review/research workers; `- name: chrome-devtools-mcp` and `- name: firebase-mcp-server` for `app-verifier`; `- name: linear_linear` for `sous` with `inheritCustomizations: true`).
- `mcpServers` entries in `agents/*.md` MUST use `- name: <server>` object syntax (never bare string list `- <server>`) and never list `call_mcp_tool`, `list_resources`, or `read_resource` under `tools:`, as `agy` rejects them. Always verify changes to `agents/*.md` via `node bin/mise.mjs agents check` and `agy --agent <id> --output-format json -p Reply`.
- **Neon-First Tiering & Fallback Effort Invariant**: All active workers run on `gemini-4-neon` (`low` for fast/cheap iteration, `medium` for balanced quality, `high` for deep frontier work) or `claude-opus-5-5`. If `gemini-4-hydrogen` is ever reached as an emergency last-resort fallback, never downgrade it to `medium` (keep it at `high` effort and conserve quota via MCP/preamble slimming, ranged reads, compact handoffs, and hot-cache resumes).

## 6. Dispatched Job Continuity (`--resume`), Reactive Wakeup & Zero Polling Invariant
- Prefer `node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs dispatch --worker <id> --intent "<rationale>"` (with `WaitMsBeforeAsync: 500` in `run_command` when running concurrently) over UI subagents so exact model and reasoning effort are enforced and logged.
- **Strictly Zero Polling on Background Tasks (`WaitMsBeforeAsync: 500`)**: When a background `run_command` or `mise dispatch` is running, **NEVER** poll `.state/pipeline/` manifests, `.state/jobs/`, or `manage_task` in a loop. End your turn immediately with **zero tool calls** (`call no more tools`); the Antigravity reactive wakeup system automatically resumes `sous` the instant the background task finishes.
- **Child Worker `WaitMsBeforeAsync` & Daemon Cleanup Rule**: Headless `agy.exe` worker processes dispatched via `mise dispatch` must pass `WaitMsBeforeAsync: 10000` (synchronous completion) for quick shell commands (`git diff`, `npm test`, `npm run check-all`) so `agy.exe` does not hang at `root agent idle; waiting for 1 background task(s) to finish`. When launching long-running dev/emulator servers (`app-verifier`), set `IsDaemon: true` (`WaitMsBeforeAsync: 500`) and explicitly terminate them via `manage_task({ Action: 'kill', TaskId })` before finishing.
- **Warm Worker Continuity (`--resume`) & Stale-Resume Guard**: For follow-up fixes within 30 minutes on an active ticket before Stage 6 merge, pass `--resume <jobId|conversationId>` to `mise dispatch` (which invokes `agy --conversation <id>`). If a conversation was idle `> 30` minutes with `> 100K` prior context tokens, start a fresh worker with a compact handoff summary instead (or pass `--force-resume` only if full history is essential). For focused Stage 4 re-reviews, pass `--effort medium` with a targeted `git diff` prompt.
- Before ending a session or finishing a turn cleanly, inspect `manage_task({ Action: 'list' })` so no orphaned background tasks linger unintentionally.

## 7. PowerShell Inline Script Execution Guardrail
- Never run multi-line `npx tsx -e ...` commands in Windows PowerShell; `tsx` blocks waiting on `stdin` when passed multi-line quoted strings in PowerShell.
- To inspect Firestore Emulator documents or run verification queries, always use `node .cursor/skills/verify-expense-tracker/scripts/verify-stack.mjs firestore-query <collection-path>`, `node` with a `.mjs` script, or Chrome DevTools `evaluate_script`.

## 8. Chrome DevTools MCP & Visual Proof Path Hygiene
- Always verify file existence via `Get-ChildItem` or `Select-String` before calling `read_file` / `view_file` to avoid `file does not exist` step errors. In `personal-os`, core modules live under `src/domain/`, `src/engine/`, `src/collectors/`, and `src/sync/` (not `src/state/` or `src/config/`); inspect `src/index.mjs` first when resolving internal module paths.
- When calling `chrome-devtools-mcp` `evaluate_script`, always pass the required numeric `pageId` and put JavaScript source under `function` (e.g., `{ pageId: 1, function: () => ... }`).

## 9. Browser-Only `invoke_subagent` on `sous`; Dispatch with Intent & Ask When Unsure
- `define_subagent` and `manage_subagents` are banned in `agents/*.md`, and `invoke_subagent` is banned on all headless workers (`mise agents check`). On interactive Default-agent `sous`, `invoke_subagent({ TypeName: browser, ... })` is scoped strictly to Antigravity's built-in `flash` `browser` subagent for interactive web actuation / smoke checks and **NEVER** satisfies independent `gameplay-critic`, `visual-critic`, or `app-verifier` certification.
- Always delegate coding, research, and review via `node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs dispatch --worker <id> --intent "<why model & effort fit>"` (selecting `--slug` / `--effort` intentionally or defining new profiles via `mise agents define`), and ask the operator concisely with recommended options whenever `sous` is not sure about scope, tradeoffs, model tier, or reasoning effort.

## 10. CSS Cascade, Firestore Persistence & Pre-Commit Invariants
- **CSS Media-Query Cascade-Order Offset Assertions**: Place `@media` responsive overrides *after* desktop/mode-modifier rules (or match specificity such as `.modal-content.is-edit-mode`) and verify via computed bounding-box / offset checks (`right <= container.right + 2`, `docOverflow <= 1`) across `1440x900`, `768x1024`, and `390x844`.
- **Firestore Paired `field` + `fieldId` `deleteField()` & `<= 450` `writeBatch` Chunking**: Whenever clearing a linked field (e.g. `category` / `categoryId`, `account` / `accountId`), clear both the label field and its companion `*Id` field via `deleteField()` so stale IDs never linger. Chunk all Firestore `writeBatch` operations to `<= 450` writes per batch (leaving headroom below the 500-op hard limit).
- **Pre-Commit Stage 3 Maintainability Check**: Run `node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs maintain --domain <DOMAIN> --json` before committing Stage 3 changes.