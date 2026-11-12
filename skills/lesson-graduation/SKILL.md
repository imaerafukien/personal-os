---
name: lesson-graduation
description: Lifecycle management for codifying active domain lessons into permanent enforcement levers and archiving them into structured audit trails.
---

# Domain Lesson Graduation Protocol

This skill guides workers and `sous` through the domain lesson lifecycle. It ensures that active domain lesson files (`lessons/<DOMAIN>.md`) stay lean, high-signal, and compact, preventing prompt token bloat while permanently cementing lessons into machine-enforced levers.

```mermaid
flowchart TD
    Incident["1. Incident / Outcome Review Discovery"] --> ActiveLesson["Add Active Lesson to lessons/<DOMAIN>.md\n(High-Signal Invariant Prompt Memory)"]
    ActiveLesson --> Codification["2. Codification into Permanent Lever\n(TypeScript Type, Linter, Automated Test, Rule, Skill)"]
    Codification --> PrMerge["Pull Request Merged\n(Traceable Commit / PR / Issue URL)"]
    PrMerge --> Graduate["3. Graduation via mise graduate\n(node bin/mise.mjs graduate --domain <ID> ...)"]
    Graduate --> LeanActive["Lean lessons/<DOMAIN>.md\n(Section Removed from Prompt Context)"]
    Graduate --> AuditArchive["Archive lessons/graduated/<DOMAIN>.md\n(Traceable Permanent Audit Trail)"]
```

---

## High-Level Lifecycle & Strategic Context

Active domain lessons (`lessons/<DOMAIN>.md`) are directly injected into worker prompts and dispatch context to prevent recurrent mistakes. However, as domains mature, accumulating every historical lesson in prompt memory causes context dilution, token inflation, and cognitive overload for worker models.

The graduation lifecycle solves this via a 3-stage funnel:

1. **Active Lesson (`lessons/<DOMAIN>.md`)**:
   - A critical domain invariant or debugging lesson distilled from outcome reviews, bugs, or friction.
   - Actively injected into worker context to guide design and implementation.
2. **Codification (Permanent Lever)**:
   - The lesson is permanently embedded in code: a TypeScript invariant, runtime assertion, automated test suite, CI lint rule, or project rule/skill.
   - Once automated code enforcement exists, relying on generative prompt memory is redundant.
3. **Graduation (`lessons/graduated/<DOMAIN>.md`)**:
   - Running `mise graduate` extracts the codified section from `lessons/<DOMAIN>.md` and archives it into `lessons/graduated/<DOMAIN>.md`.
   - The archive maintains an immutable audit trail linking the permanent code lever (`--into`), the Linear/GitHub issue (`--issue`), and the merge commit or PR (`--url`).

---

## Technical Specifics & CLI Usage

### CLI Subcommand

Execute `mise graduate`:

```bash
node bin/mise.mjs graduate \
  --domain <DOMAIN_ID> \
  --lesson "<Heading or Substring>" \
  --into "<Permanent Code/Test/Rule Target>" \
  --issue "<Linear or GitHub Issue Reference>" \
  --url "<PR or Commit URL>" \
  [--summary "<Optional Distilled Summary>"] \
  [--dry-run]
```

### Options & Arguments

| Option | Required | Description |
| :--- | :--- | :--- |
| `--domain` | Yes | Target domain identifier (`EXP`, `GAME`, `JOB`, `BIZ`, `OS`). |
| `--lesson` | Yes | Heading or case-insensitive substring of the lesson section in `lessons/<DOMAIN>.md`. |
| `--into` | Yes | Permanent lever path(s) where the lesson was codified (e.g., `src/utils/calc.ts & test/calc.test.mjs`). |
| `--issue` | Yes | Issue tracker reference (e.g., `AGE-7 / GitHub #12`). |
| `--url` | Yes | Merged pull request URL or commit hash (e.g., `https://github.com/.../pull/18 (commit 202b2df)`). |
| `--summary`| No | Optional executive summary of the graduated lesson. |
| `--dry-run`| No | Preview the extraction and archive entry without modifying disk. |

---

## Graduated Record Schema

Graduated lessons are archived in `lessons/graduated/<DOMAIN>.md` in chronological order:

```markdown
---

## [Graduated] <Section Title>

- **Graduated At**: <ISO-8601 Timestamp>
- **Graduated Into (Permanent Lever)**: <Target File(s) / Test(s)>
- **Issue Reference**: <Issue Ref>
- **Merge / PR Link**: <PR or Commit URL>
- **Summary**: <Summary if provided>

### Original Lesson Content

<Extracted Markdown Content>
```
