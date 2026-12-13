@AGENTS.md

# Claude Code: how to work here

`AGENTS.md` above holds the rules. **`docs/development.md` holds the process; read it first.** It covers the loop (brainstorm → research → advisor → spec → plan → build → review → verify → advisor → commit) and when each design skill runs.

The short version:

- **Advisor:** call it before substantive work and again before saying done.
- **Design skills:**
  - `frontend-design` and `design-taste-frontend` set the direction;
  - Impeccable (hooks on, `critique` daily, `audit` before PRs, `document` when tokens change) checks it;
  - Emil skills cover gestures and motion.
- **Verify** in the browser at 390x844 and 1440x900 with real pointer input and reduced motion. Run `npm run check` and `npm test`.
- **Commits** go in the user's identity only, with no Claude co-author lines. Never push unless asked.

Impeccable launcher on Windows:

```
& "C:/Users/omkar/.claude/plugins/cache/impeccable/impeccable/4.13.1/skills/impeccable/scripts/impeccable.cmd" <verb>
```

## Git

- Branch `frontend` (local, from `dev`). Task branches `fe/<task>` off it. PRs go into `dev`, never `main`.
- Never commit anything under `reference/`, nor any Amaha or RACF file, logo or copy.

## Browser

- The dev server may already be running on :3123 (`.claude/launch.json` at the repo root attaches to it).
- Signed-in source-site screens need the user to sign in themselves. Never enter credentials.
