---
name: self-healing-loop
description: "Detect operational friction, emit isolated worker report proposals, and promote them into git-backed rules and skills."
disable-model-invocation: true
---

# Self-Healing Promotion Loop

This skill teaches worker agents how to capture runtime friction, write structured proposal reports, and promote changes into version-controlled rules and skills.

```mermaid
flowchart TD
    A["Encounter Error or Human Correction"] --> B["Identify Root Cause"]
    B --> C{"Determine Asset Type"}
    C -->|"Constraint or Invariant"| D["Target: rules/*.md"]
    C -->|"Operational Procedure"| E["Target: skills/*/SKILL.md"]
    D --> F["Run mise report"]
    E --> F
    F --> G["JSON Envelope in .state/reports/<worker-id>/"]
    G --> H["sous Reviews with Operator"]
    H -->|"Approved"| I["Run mise promote --id"]
    I --> J["Write Asset + Archive Report + Optional PR"]
```

## Guidelines for Self-Healing

### 1. Recognize When to Propose
Emit a self-healing proposal when:
- A command fails due to undocumented dependencies or environment differences.
- The human operator corrects agent behavior two or more times on the same topic.
- A library update changes an API signature or behavioral invariant.

### 2. Choose Rule vs. Skill
- **Rule (`rules/<name>.md`)**: Use when establishing workspace-wide boundaries, coding conventions, or invariants that every agent must obey.
- **Skill (`skills/<name>/SKILL.md`)**: Use when documenting a multi-step procedure, tool usage pattern, or workflow.

### 3. Draft the Proposal Report
Execute the report command using `node bin/mise.mjs report`:
```bash
node bin/mise.mjs report \
  --worker self-healer \
  --domain EXP \
  --kind rule \
  --title "Guard currency rounding precision" \
  --target "rules/currency-rounding.md" \
  --content "# Currency Rounding Guard\n\nAlways round currency values to two decimal places using integer cents before persisting." \
  --why "Observed floating point cent drift during multi-party split bill calculations."
```

### 4. Promotion and Verification
During the interactive session:
1. `sous` detects the report during station preparation.
2. `sous` presents the proposal to the human operator.
3. Upon approval, execute:
   ```bash
   node bin/mise.mjs promote --id <proposal-id>
   ```
4. Verify that the report moved to `.state/archive/<worker-id>/<report-id>.json`.
