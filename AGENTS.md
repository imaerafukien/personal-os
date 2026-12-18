# Personal OS Workspace Rules

This workspace defines the personal operating system for cross-domain engineering, operations, and proactive self-healing governance.

## High-Level Architecture: The Kitchen Model

The system structures autonomous work like a professional kitchen. The human operator is the Executive. The Chief of Staff coordinates work and maintains the workspace infrastructure. Pinned background workers execute tasks in isolation.

```mermaid
flowchart TD
    Exec(["Operator: Executive"]) --> Mise["mise Station Engine\nbin/mise.mjs"]
    Mise --> Sync["Asset Syncer\nSHA-256 to ~/.gemini/config/"]
    Mise --> Retro["Retrospect Engine\n.state/retrospect.json"]
    Mise --> AutoPromote["Proactive Auto-Promoter\nsrc/sync/promoter.mjs"]
    Mise --> State[("Station State\n.state/station.json\n.state/briefing.md")]
    State --> Sous["sous Chief of Staff & Maintainer\nagents/sous.md\nInteractive Session"]
    Sous --> NeonWorker["neon-high-implementer Worker\nagents/neon-high-implementer.md\nTier: pro"]
    Sous --> FlashScanner["flash-scanner Worker\nagents/flash-scanner.md\nTier: flash"]
    Sous --> SelfHealer["self-healer Worker\nagents/self-healer.md\nTier: flash"]
    Sous --> RetrospectWorker["retrospect Worker\nagents/retrospect.md\nTier: flash"]
    NeonWorker --> Reports[".state/reports/*"]
    FlashScanner --> Reports
    SelfHealer --> Reports
    RetrospectWorker --> Reports
    Reports --> AutoPromote
```

### 1. Executive Operator
The operator directs strategy, prioritizes domain goals, and evaluates results. The operator does not maintain `personal-os` tools, configurations, or rules.

### 2. Chief of Staff and Proactive Maintainer (`sous`)
The `sous` agent conducts interactive sessions. It reads the station briefing, retrospective signals, and live Linear issues. It proactively upgrades `personal-os` by running `mise retrospect`, triaging worker proposals, auto-promoting safe rules, skills, and agents, verifying code proposals with `node --test`, and synchronizing assets to `~/.gemini/config/`. It never does heavy implementation inline.

### 3. Background Workers
Workers execute long tasks in the background without blocking the operator:
- `neon-high-implementer` / `neon-high-researcher`: Strictly pinned to `gemini-4-neon-high` (`pro` tier) for deep implementation, OS upgrades, domain bootstrapping, frontier research, and Stage 6 release.
- `neon-medium-implementer` / `game-dev-worker`: Strictly pinned to `gemini-4-neon-medium` (`pro` tier) for balanced sweet-spot engineering and Godot/Blender game development.
- `neon-low-implementer` / `neon-low-researcher`: Strictly pinned to `gemini-4-neon-low` (`pro` tier) for narrow specs, fast prototyping, and broad context research.
- `flash-scanner`: Pinned to `gemini-4-neon-low` (`pro` tier) for fast repository triage, receipt scanning, and backlog hygiene.
- `self-healer`: Pinned to `gemini-4-neon-high` (`pro` tier) for enforcement-first post-mortems, failure audits, and tool repairs.
- `retrospect`: Pinned to `gemini-4-neon-low` (`pro` tier) for mining session transcripts and drafting improvements from operator feedback.

### 4. Proactive Self-Healing Promotion Loop
Workers submit proposals across four kinds: `rule`, `skill`, `agent`, and `code`. Proposals save to isolated envelopes under `.state/reports/`. The `mise` station engine and `sous` agent auto-promote safe proposals and test-verify code proposals, keeping the system continuously upgraded without human toil.

---

## Operational Domains

Work routes across four distinct domains.

| Domain ID | Name | Linear Project | GitHub Repository | Default Tier | Focus |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `EXP` | Expense Tracker | `P-AGE-1` | `imaerafukien/expense-tracker` | `pro` | Receipt OCR, ledgers, split calculations |
| `GAME` | Game Dev | `P-AGE-2` | `imaerafukien/game-dev` | `pro` | Gameplay systems, graphics, engine code |
| `JOB` | Career | `P-AGE-3` | `imaerafukien/career` | `pro` | Resume updates, portfolio, applications |
| `BIZ` | Business | `P-AGE-4` | `imaerafukien/business` | `pro` | Commercial models, roadmaps, validation |

---

## Linear and GitHub Governance

### 1. Linear Team
All issues live in Linear team `AGE` for agentic-akaera. Agents query and mutate tickets using the `linear_linear` MCP server tools:
- `list_issues`
- `list_projects`
- `save_issue`
- `save_comment`

### 2. Git Branch Convention
Branches must link directly to Linear tickets. Use the following naming format:
`marvenpmanzano/age-<ticket_number>-<slug>`

Example:
`marvenpmanzano/age-6-expense-mobile-pwa`

### 3. Isolated Worker State
Workers must never edit shared state files concurrently. Every worker writes its output to an isolated report file:
`.state/reports/<worker-id>/<report-id>.json`

The `mise` engine and `sous` agent convert these reports into committed rules, skills, agents, or code.
