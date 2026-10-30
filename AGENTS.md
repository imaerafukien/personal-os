# Personal OS Workspace Rules

This workspace defines the personal operating system for cross-domain engineering, operations, and self-healing governance.

## High-Level Architecture: The Kitchen Model

The system structures autonomous work like a professional kitchen. Preparation happens before execution. The Chief of Staff coordinates work, while specialized workers execute tasks in isolation.

```mermaid
flowchart TD
    User(["Operator"]) --> Mise["mise Station Engine\nbin/mise.mjs"]
    Mise --> Sync["Asset Syncer\nSHA-256 to ~/.gemini/config/"]
    Mise --> State[("Station State\n.state/station.json\n.state/briefing.md")]
    State --> Sous["sous Chief of Staff\nagents/sous.md\nInteractive Session"]
    Sous --> ProCoder["pro-coder Worker\nagents/pro-coder.md\nTier: pro"]
    Sous --> FlashScanner["flash-scanner Worker\nagents/flash-scanner.md\nTier: flash"]
    Sous --> SelfHealer["self-healer Worker\nagents/self-healer.md\nTier: flash"]
    ProCoder --> Reports[".state/reports/*"]
    FlashScanner --> Reports
    SelfHealer --> Reports
    Reports --> Sous
    Sous -- "Approved" --> Promote["mise promote\nBranch + PR + Archive"]
    Promote --> GitRemote[("GitHub + Linear AGE")]
```

### 1. Station Preparation (`mise`)
The `mise` engine runs before interactive sessions. It synchronizes rules, agents, and skills to `~/.gemini/config/`. It queries local Git repositories, GitHub pull requests, Linear issues, and pending worker reports. It generates a consolidated station briefing in `.state/briefing.md`.

### 2. Chief of Staff (`sous`)
The `sous` agent conducts the interactive session. It reads the station briefing and live Linear issues. It never performs heavy implementation inline. Instead, it delegates tasks to background workers and reviews self-healing proposals with the operator.

### 3. Background Workers
Workers execute long tasks in the background without blocking the operator:
- `pro-coder`: Pinned to the `pro` model tier for deep implementation, architectural design, and strategic writing.
- `flash-scanner`: Pinned to the `flash` model tier for fast repository triage, receipt scanning, and backlog hygiene.
- `self-healer`: Pinned to the `flash` model tier for failure audits and rule proposals.

### 4. Self-Healing Promotion Loop
Workers record proposals in isolated files. The operator and `sous` review these proposals. Approved proposals promote into git-tracked rules and skills via automated pull requests.

---

## Operational Domains

Work routes across four distinct domains.

| Domain ID | Name | Linear Project | GitHub Repository | Default Tier | Focus |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `EXP` | Expense Tracker | `P-AGE-1` | `imaerafukien/expense-tracker` | `pro` | Receipt OCR, ledgers, split calculations |
| `GAME` | Game Dev | `P-AGE-2` | Personal game repo | `pro` | Gameplay systems, graphics, engine code |
| `JOB` | Career | `P-AGE-3` | Career workspace | `pro` | Resume updates, portfolio, applications |
| `BIZ` | Business | `P-AGE-4` | Business workspace | `pro` | Commercial models, roadmaps, validation |

---

## Linear and GitHub Governance

### 1. Linear Team
All issues live in Linear team `AGE` (`agentic-akaera`). Agents query and mutate tickets using the `linear_linear` MCP server tools:
- `list_issues`
- `list_projects`
- `save_issue`
- `save_comment`

### 2. Git Branch Convention
Branches must link directly to Linear tickets. Use the following naming format:
`marvenpmanzano/age-<ticket_number>-<slug>`

Example:
`marvenpmanzano/age-6-mobile-pwa-voice`

### 3. Isolated Worker State
Workers must never edit shared state files concurrently. Every worker writes its output to an isolated report file:
`.state/reports/<worker-id>/<report-id>.json`

Only `mise promote` converts these reports into committed rules or skills.
