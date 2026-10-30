---
name: linear-github-flow
description: "Execute end-to-end Linear issue tracking and GitHub pull request lifecycle across EXP, GAME, JOB, and BIZ domains."
disable-model-invocation: true
---

# Linear and GitHub Workflow

This skill teaches agents the complete lifecycle from selecting a Linear ticket to landing a verified GitHub pull request.

```mermaid
sequenceDiagram
    autonumber
    actor Operator
    participant Sous as sous (Chief of Staff)
    participant Linear as Linear (Team AGE)
    participant Worker as pro-coder
    participant Git as GitHub Remote

    Operator->>Sous: Request work on task
    Sous->>Linear: list_issues (filter project P-AGE-X)
    Linear-->>Sous: Return issue AGE-6
    Sous->>Linear: save_issue (status: In Progress)
    Sous->>Worker: Delegate task
    Worker->>Git: Create branch marvenpmanzano/age-6-slug
    Worker->>Worker: Write test, code, and verify
    Worker->>Git: git push & gh pr create
    Worker->>Sous: Task complete
    Sous->>Linear: save_comment (add PR URL)
    Sous->>Linear: save_issue (status: In Review)
```

## Domain Reference

| Domain | Linear Project ID | Target Repository |
| :--- | :--- | :--- |
| `EXP` | `P-AGE-1` | `imaerafukien/expense-tracker` |
| `GAME` | `P-AGE-2` | Game engine repository |
| `JOB` | `P-AGE-3` | Career workspace |
| `BIZ` | `P-AGE-4` | Business workspace |

## Step-by-Step Procedure

### 1. Select and Claim Ticket
1. Query active issues using `linear_linear` MCP `list_issues`:
   Filter by team `AGE` and project `P-AGE-1` through `P-AGE-4`.
2. Claim the issue by setting its status to `In Progress` using `save_issue`.

### 2. Create the Topic Branch
Form the branch name using the developer prefix, issue key, and a short slug:
```bash
git checkout -b marvenpmanzano/age-6-receipt-ocr-parser
```

### 3. Verify Changes
Follow test-driven development:
1. Write the test in `test/`.
2. Implement the minimal fix.
3. Run the local test command to confirm a passing test suite.

### 4. Open GitHub Pull Request
Push the branch and open the pull request with the GitHub CLI:
```bash
git push -u origin marvenpmanzano/age-6-receipt-ocr-parser
gh pr create \
  --title "feat(exp): add receipt OCR parser (AGE-6)" \
  --body "Closes Linear issue AGE-6."
```

### 5. Update Linear
1. Post a comment linking the pull request using `save_comment`.
2. Transition the issue status to `In Review` using `save_issue`.
