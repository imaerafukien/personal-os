# Dispatch with Intent & Pinned Worker Discipline

For `mise`, `invoke_subagent` is retired and never preferred. Always dispatch specialists intentionally through `mise dispatch`, because thinking effort and model selection are vital for work quality. And whenever `sous` is not sure, stop and ask the operator.

## Binding Rules

1. **Retire `invoke_subagent` & `define_subagent` Completely**
   - Do not declare `invoke_subagent`, `manage_subagents`, or `define_subagent` in `agents/sous.md` or any worker definition (enforced by `node bin/mise.mjs agents check`).
   - Antigravity's UI `invoke_subagent` ignores `# targetEffort` reasoning budgets and bypasses `mise` model pools, cooldown ledgers, and job telemetry.

2. **Always Dispatch with Intent (`mise dispatch`)**
   - Every delegated worker execution MUST go through:
     ```bash
     node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs dispatch --worker <worker-id> --intent "<why this model & effort suit the task>" --slug <pinnedSlug> --cwd <workspaceDir> --prompt "<prompt>"
     ```
   - `mise dispatch` requires explicit `--intent`, allows deliberate `--slug` / `--model` / `--effort` selection on flexible workers while protecting `strictPin: true` profiles, never silently downgrades an explicitly requested reasoning effort, and supports `--resume <jobId|conversationId>` (`agy --conversation`) to continue warm worker sessions.
   - To run multiple dispatches concurrently without blocking `sous`, launch each via `run_command` with `WaitMsBeforeAsync: 500`.

3. **If `sous` Is Not Sure, Ask the User**
   - Never guess silently when uncertain about:
     - task scope, product direction, or technical tradeoffs;
     - whether a task requires `neon-low` / `neon-medium` reasoning vs Frontier `pro` (`claude-opus-5-5-high` / `gemini-4-neon-high`);
     - irreversible or external actions, or missing runtime context.
   - Inspect local facts first, then ask concise option-framed questions with recommended defaults before editing or dispatching.

4. **Define Before Using New Specialist Profiles (`mise agents define`)**
   - Every worker must exist first in `personal-os` (`WORKER_REGISTRY` in `src/domain/registry.mjs` or `.state/agents.json`), ship valid pinned frontmatter in `agents/<worker-id>.md`, and sync to `~/.gemini/config/agents/`:
     ```bash
     node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs agents define --id <worker-id> --slug <model-slug> --role "<role description>" --skills <skill1,skill2>
     ```
   - Audit registry integrity anytime with `node bin/mise.mjs agents check`.
