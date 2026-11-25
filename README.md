# Personal OS (`mise` + `sous`)

A git-backed personal Chief of Staff and station preparation engine integrated with Linear, GitHub, and Antigravity.

```mermaid
flowchart TD
    User(["Developer / Operator"]) --> MiseCLI["mise CLI\nbin/mise.mjs"]
    MiseCLI --> AssetSync["Asset Syncer\nSHA-256 to ~/.gemini/config/"]
    MiseCLI --> Collectors["State Collectors\nGit + GitHub + Linear + Reports"]
    Collectors --> Snapshot["Snapshot Engine\n.state/station.json & briefing.md"]
    Snapshot --> Sous["sous Chief of Staff\nInteractive Antigravity Session"]
    Sous --> NeonWorker["neon-high-implementer Worker (pro)\nDeep Features & OS Upgrades"]
    Sous --> FlashWorker["flash-scanner Worker (flash)\nFast Triage & Backlog Hygiene"]
    Sous --> HealWorker["self-healer Worker (flash)\nFailure Audits & Rule Proposals"]
    NeonWorker --> Reports[".state/reports/<worker-id>/*.json"]
    FlashWorker --> Reports
    HealWorker --> Reports
    Reports --> Sous
    Sous -- "Approved" --> Promoter["mise promote\nWrite Asset + Archive + Optional PR"]
```

## User Journey

1. **Station Preparation**: The developer runs `mise` at the start of a work session. The CLI synchronizes workspace rules, agents, and skills to `~/.gemini/config/`, inspects git status across all domain checkouts, pulls open Linear issues, and produces `.state/briefing.md`.
2. **Interactive Orchestration**: Antigravity launches the `sous` Chief of Staff agent. The agent reviews the briefing, presents pending work, queries live Linear tickets, and triages priorities.
3. **Delegated Execution**: The `sous` agent dispatches complex coding and OS upgrades to `neon-high-implementer`, narrow specs and rapid prototyping to `hydrogen-high-implementer` / `flash-implementer`, repository triage to `flash-scanner`, and failure analysis to `self-healer`. Workers run in the background.
4. **Self-Healing Evolution**: When workers detect friction or recurring bugs, they write isolated proposals. The operator reviews pending proposals with `sous` and runs `mise promote` to write the rule or skill and archive the report.

---

## Domains

The system manages four operational domains through a frozen registry:

| Domain | Identifier | Linear Project | GitHub Repository | Primary Focus |
| :--- | :--- | :--- | :--- | :--- |
| Expense Tracker | `EXP` | `P-AGE-1` | `imaerafukien/expense-tracker` | Personal finance, receipt OCR, budget tracking |
| Game Development | `GAME` | `P-AGE-2` | Game engine repository | Mechanics, procedural systems, graphics |
| Career | `JOB` | `P-AGE-3` | Career workspace | Resume tuning, portfolio, job applications |
| Business | `BIZ` | `P-AGE-4` | Business workspace | Commercial strategy, roadmaps, validation |

Linear team `AGE` (`agentic-akaera`) tracks all domain issues.

---

## Command Reference

### `mise`
Runs full station preparation:
1. Synchronizes rules, agents, and skills to `~/.gemini/config/`.
2. Gathers Git, GitHub, Linear, and report statuses.
3. Writes `.state/station.json` and `.state/briefing.md`.
4. Launches the interactive `sous` agent.

```bash
node bin/mise.mjs
```

### `mise --status`
Performs a deterministic station inspection without launching Antigravity:
```bash
node bin/mise.mjs --status
```

### `mise sync`
Synchronizes local rules, agents, and skills to `~/.gemini/config/` using SHA-256 hash comparison and atomic renames:
```bash
node bin/mise.mjs sync
```

### `mise report`
Submits an isolated worker report or self-healing proposal:
```bash
node bin/mise.mjs report \
  --worker <worker-id> \
  --domain <EXP|GAME|JOB|BIZ> \
  --kind <rule|skill> \
  --title "<Title>" \
  --target "<relative-path>" \
  --content "<Content>" \
  --why "<Rationale>"
```

### `mise promote`
Promotes an approved worker proposal into a git-tracked file and archives the report:
```bash
node bin/mise.mjs promote --id <proposal-id>
```

---

## Directory Structure

```
personal-os/
├── AGENTS.md                  # Workspace rules and kitchen architecture definition
├── README.md                  # System overview, journey, and command reference
├── bin/
│   └── mise.mjs               # Command-line executable
├── agents/
│   ├── sous.md                    # Chief of Staff interactive agent
│   ├── neon-high-implementer.md   # Deep engineering worker (gemini-4-neon-high)
│   ├── hydrogen-high-implementer.md # Narrow spec & discovery worker (gemini-4-hydrogen-high)
│   ├── flash-scanner.md           # Rapid triage and scanning worker (flash tier)
│   └── self-healer.md             # Self-healing and failure audit worker (flash tier)
├── rules/
│   └── personal-os-governance.md # Governance standards synced to ~/.gemini/config/
├── skills/
│   ├── mise-station/          # Station prep and sync skill
│   ├── linear-github-flow/    # Ticket-to-PR lifecycle skill
│   └── self-healing-loop/     # Worker proposal and promotion skill
├── src/
│   ├── domain/                # Frozen domain registry
│   ├── sync/                  # Idempotent asset syncer and promoter
│   ├── collectors/            # Git, GitHub, Linear, and report collectors
│   └── engine/                # Pure snapshot reducer and briefing renderer
└── .state/
    ├── station.json           # Cached station snapshot
    ├── briefing.md            # Generated session briefing
    ├── linear-cache.json      # Cached Linear issues
    ├── reports/               # Isolated worker proposals
    └── archive/               # Promoted and archived reports
```
