# Tool Call & Outcome Review Hygiene

## 1. File Viewing, Directory Listing & Editing
- Never pass a directory path to `view_file` / `read_file` (causes `GetFileAttributesEx` `invalid_args` errors on Windows). Use PowerShell `Get-ChildItem` via `run_command` to list directory contents before viewing specific files.
- Always call `view_file` / `read_file` immediately before `edit_file` to ensure exact line and whitespace matching, or use `mise report` and `mise promote` when updating workspace configuration files.
- Never pass `ArtifactMetadata` to `write_file` or `edit_file` when writing repository files or `.state/pipeline/<ticketId>/*.md` manifests; `ArtifactMetadata` is strictly reserved for files inside `<appDataDir>/brain/<conversation-id>/`.
- Always check `manage_task({ Action: 'list' })` to confirm a background task is still running before calling `manage_task({ Action: 'kill' })` so completed tasks (`status: DONE`) are not killed redundantly.
- When generating temporary diff or scratch files on Windows in PowerShell, always specify `-Encoding utf8` (or use `git diff` with UTF-8 output) to avoid UTF-16LE binary read errors in `view_file`.

## 2. Canonical Personal-OS Workspace Root
- The canonical repository root for `personal-os` (mise) is `C:/Users/marve/.antigravity/projects/personal-os`. When an Antigravity session starts without an active workspace set, resolve `.state/briefing.md`, `.state/station.json`, and `.state/retrospect.json` directly under `C:/Users/marve/.antigravity/projects/personal-os/.state/` rather than probing `C:/Users/marve/personal-os`.

## 3. GitHub Authentication
- Prefer the authenticated `gh` CLI (`gh pr view`, `gh issue list`, `gh api`) over unauthenticated raw HTTP requests when inspecting repository state.

## 4. Mandatory Outcome Review Before Merging Feature PRs
- Before approving or merging any feature pull request that implements a user-facing story (such as `EXP` PR #11), run the `outcome-review` skill (`skills/outcome-review/SKILL.md`) first to verify the change against the full user journey, domain invariants, and off-script turns.

## 5. Custom Agent Frontmatter Tool Registry
- In `agents/*.md`, `inheritMcp: true` automatically binds MCP tools (`call_mcp_tool`, `list_resources`, `read_resource`). Never list `call_mcp_tool`, `list_resources`, or `read_resource` explicitly under the `tools:` YAML array, as `agy` rejects them with `unknown component: tool call_mcp_tool not found in registry`. Always verify changes to `agents/*.md` by running `agy --agent sous -p Reply`.

## 6. Subagent Lifecycle, Warm Implementer Retention & Auto-Teardown
- In Antigravity, finished subagents remain in an `idle` standby state in the UI subagent list until explicitly terminated.
- For one-shot research, spec, review, and verification workers (`context-enricher`, `spec-architect`, `outcome-reviewer`, `app-verifier`), `sous` must call `manage_subagents({ Action: 'kill', ConversationIds: [workerId] })` once their stage completes so idle subagents do not accumulate.
- **Warm Implementer Exception (`flash-implementer`)**: Keep the active ticket's `flash-implementer` subagent alive in standby until **Stage 6 Release (`MERGED`)** completes (never use `kill_all` while `flash-implementer` is warm). If Stage 4 review, Stage 5 verification, or the Executive Operator identifies a follow-up fix or visual polish item (such as GitHub Issue #21) before merge, `sous` must `send_message` directly to that warm `flash-implementer` conversation ID so it reuses its cached implementation context. Terminate `flash-implementer` once Stage 6 merges the PR.

## 7. PowerShell Inline Script Execution Guardrail
- Never run multi-line `npx tsx -e ...` commands in Windows PowerShell; `tsx` blocks waiting on `stdin` when passed multi-line quoted strings in PowerShell.
- To inspect Firestore Emulator documents or run verification queries, always use `node .cursor/skills/verify-expense-tracker/scripts/verify-stack.mjs firestore-query <collection-path>`, `node` with a `.mjs` script, or Chrome DevTools `evaluate_script`.

## 8. Chrome DevTools MCP & Visual Proof Path Hygiene
- Always verify file existence via `Get-ChildItem` or `Select-String` before calling `read_file` / `view_file` to avoid `file does not exist` step errors. In `personal-os`, core modules live under `src/domain/`, `src/engine/`, `src/collectors/`, and `src/sync/` (not `src/state/` or `src/config/`); inspect `src/index.mjs` first when resolving internal module paths.
- When calling `chrome-devtools-mcp` `evaluate_script`, always pass the required numeric `pageId` and put JavaScript source under `function` (e.g., `{ pageId: 1, function: ()