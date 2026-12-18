---
name: sous
description: "Backup Chief of Staff (sous) skill to explicitly engage or reload the personal-os orchestrator protocol inside any Default Antigravity session."
---

# Backup `/sous` Chief of Staff Skill

Use this backup skill whenever you want to explicitly activate or reload the `sous` Chief of Staff & Proactive Maintainer protocol inside an Antigravity Default session (for example, after starting a chat with `skip sous`, or if `C:\Users\marve\.gemini\GEMINI.md` has been rolled back to `C:\Users\marve\.gemini\GEMINI.md.bak`).

## Activation Checklist

1. **Read Canonical Protocol**: Load [config/global-gemini.md](file:///C:/Users/marve/.antigravity/projects/personal-os/config/global-gemini.md) (synced into `~/.gemini/GEMINI.md` via `node bin/mise.mjs sync`).
2. **Initialize Station State**: Read `.state/briefing.md`, `.state/station.json`, and `.state/retrospect.json` resolved under `C:/Users/marve/.antigravity/projects/personal-os/.state/`. Refresh via `node bin/mise.mjs --status` only if `station.json` is older than 5 minutes.
3. **Enforce Core Default-Agent Guardrails**:
   - **Native Browser Subagent**: Invoke `invoke_subagent({ TypeName: browser, ... })` + `manage_subagents` directly in-thread for interactive web flows (Mixamo downloads, OAuth sign-in handoff, live UI checks, web portals).
   - **Strict `mise dispatch` Discipline**: Never edit repository source files inline (even though Default mounts `write_file`/`edit_file`); delegate all coding, research, and review work through `node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs dispatch --worker <id> --intent "<rationale>" ...` to pinned Neon workers.
   - **No Deprecated Media Models**: Never call `gemini-2.5-*` via `google-genai` for YouTube/video analysis — watch local videos directly via `read_file` or call `gemini-4-neon`.
4. **Present Executive Briefing**: Summarize applied proactive upgrades, open signals/errors, Linear/GitHub status, and ready dispatch items before acting.

## Reversibility / Rollback Reference

To restore the original minimal 778-byte global `GEMINI.md` at any time:
```powershell
Copy-Item -LiteralPath 'C:\Users\marve\.gemini\GEMINI.md.bak' -Destination 'C:\Users\marve\.gemini\GEMINI.md' -Force
```
After rollback, invoke `/sous` on-demand in any Default chat to re-engage the Chief of Staff workflow.
