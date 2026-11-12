# Tool Call & Outcome Review Hygiene

## 1. File Viewing, Directory Listing & Editing
- Never pass a directory path to `view_file` / `read_file` (causes `GetFileAttributesEx` `invalid_args` errors on Windows). Use PowerShell `Get-ChildItem` via `run_command` to list directory contents before viewing specific files.
- Always call `view_file` / `read_file` immediately before `edit_file` to ensure exact line and whitespace matching, or use `mise report` and `mise promote` when updating workspace configuration files.
- When generating temporary diff or scratch files on Windows in PowerShell, always specify `-Encoding utf8` (or use `git diff` with UTF-8 output) to avoid UTF-16LE binary read errors in `view_file`.

## 2. Canonical Personal-OS Workspace Root
- The canonical repository root for `personal-os` (mise) is `C:/Users/marve/.antigravity/projects/personal-os`. When an Antigravity session starts without an active workspace set, resolve `.state/briefing.md`, `.state/station.json`, and `.state/retrospect.json` directly under `C:/Users/marve/.antigravity/projects/personal-os/.state/` rather than probing `C:/Users/marve/personal-os`.

## 3. GitHub Authentication
- Prefer the authenticated `gh` CLI (`gh pr view`, `gh issue list`, `gh api`) over unauthenticated raw HTTP requests when inspecting repository state.

## 4. Mandatory Outcome Review Before Merging Feature PRs
- Before approving or merging any feature pull request that implements a user-facing story (such as `EXP` PR #11), run the `outcome-review` skill (`skills/outcome-review/SKILL.md`) first to verify the change against the full user journey, domain invariants, and off-script turns.

## 5. Custom Agent Frontmatter Tool Registry
- In `agents/*.md`, `inheritMcp: true` automatically binds MCP tools (`call_mcp_tool`, `list_resources`, `read_resource`). Never list `call_mcp_tool`, `list_resources`, or `read_resource` explicitly under the `tools:` YAML array, as `agy` rejects them with `unknown component: tool call_mcp_tool not found in registry`. Always verify changes to `agents/*.md` by running `agy --agent sous -p Reply`.

## 6. Subagent Lifecycle & Auto-Teardown
- In Antigravity, finished subagents remain in an `idle` standby state in the UI subagent list until explicitly terminated.
- Whenever a one-shot stage worker completes its task and returns its artifact, `sous` must immediately call `manage_subagents({ Action: 'kill', ConversationIds: [workerId] })` (or `kill_all` when all active stage workers are done) so idle subagents never accumulate.
