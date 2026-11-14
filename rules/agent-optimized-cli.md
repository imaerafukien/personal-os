# Agent-Optimized & Declarative CLI Governance

All workspace tooling and `mise` interfaces must be designed **agent-first** and **declarative** so autonomous agents operate deterministically with minimal context waste and zero manual source surgery.

## 1. CLI Subcommands Over Manual Edits
- Never require operators or agents to hand-edit `.state/*.json`, `agents/*.md`, or JS registries (`src/domain/registry.mjs`) for recurring operational changes (model swaps, fallback chains, cooldowns, pipeline state, domain profiles).
- Expose deterministic, single-purpose CLI subcommands (e.g., `mise models add`, `mise models chain`, `mise models cooldown`) backed by pure, tested engine functions.

## 2. Deterministic Validation & Actionable Errors (Tooltips)
- Validate all inputs upfront before mutating state: reject unknown flags, invalid effort levels, nonexistent model slugs (unless explicitly marked `--allow-unlisted` / future registration), or conflicting options with non-zero exit codes.
- Every validation error and `--help` output must act as an inline tooltip for agents: state **why** validation failed, list the **allowed values**, and include a **copy-ready example command** showing valid usage.

## 3. Context-Optimized Agent Output
- Optimize CLI stdout/stderr for LLM context budgets: print compact summary tables, canonical identifiers, and explicit next-step commands rather than raw multi-megabyte blobs.
- Support predictable dry-run (`--dry-run`) and machine-readable or crisp status inspection before applying state or syncing to `~/.gemini/config/`.

## 4. Declarative Policy Separation
- Keep runtime policies (extensible model catalogs, priority fallback chains, role overrides, cooldown ledgers, domain configs) in declarative JSON state under `.state/`, while keeping resolver engines pure and model-agnostic across future generations (e.g., Gemini 5+).