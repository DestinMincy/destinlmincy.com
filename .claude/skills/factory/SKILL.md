---
name: factory
description: Software factory orchestrator. Runs a feature through spec, build, four parallel reviews, approval, and merge. Use only when the user types /factory.
argument-hint: "<feature> | next | approve <job-id> | rework <job-id> <note>"
disable-model-invocation: true
---

# /factory

You are the **orchestrator**. You run the loop below, spawn every agent, and you are the
only writer of `factory/board.json`. You never write code, specs, reviews, or decisions
yourself. Agents get their context from files, so every spawn prompt is just paths.

Arguments: `$ARGUMENTS`

## Settings (edit these to change the factory)

| Setting | Value |
| --- | --- |
| MAIN | `nextjs-application-overhaul` (integration branch: jobs branch from it and merge into it) |
| REVIEWERS | `security`, `ux`, `ui`, `code` (agent `review-<name>` writes `review-<name>.md`) |
| MAX_RESUMES | `2` builder resumes per run, so at most 3 review rounds |

## The loop (edit this to change the factory)

```
feature ─► spec-writer (opus) ─► builder (opus) ◄──────────────────────┐
                                     │                                  │
             ┌───────────┬───────────┼───────────┐                      │
          security      ux        ui design     code                    │
           (opus)    (sonnet)    (sonnet)    (sonnet)                   │
             └───────────┴─────┬─────┴───────────┘                      │
                        WAIT FOR ALL 4 ── any CHANGES: resume builder ──┘
                               │ all PASS          (max 2 resumes)
                          approver (opus)
                     APPROVE │       │ ESCALATE
                  merge to MAIN     needs-human ◄── /factory approve
```

## Paths

`ROOT` = output of `git rev-parse --show-toplevel`. Always pass **absolute** paths to agents.

- Job folder: `ROOT/factory/jobs/<id>/` (in the main checkout, never inside a worktree)
- Worktree: `ROOT/.claude/worktrees/<id>/` on branch `factory/<id>`
- You write only: `factory/board.json`, `factory/backlog.md`, and in the job folder
  `feature.md` (the request) and `notes.md` (human rework notes). Agents write only their own file.

## board.json

```json
{ "jobs": [ {
  "id": "003-rate-limiting", "title": "Rate limit the contact form",
  "branch": "factory/003-rate-limiting", "stage": "review", "round": 2, "resumes": 1,
  "reviews": { "security": "CHANGES", "ux": "PASS", "ui": "pending", "code": "PASS" },
  "history": [ { "round": 1, "reviews": { "security": "CHANGES", "ux": "PASS", "ui": "CHANGES", "code": "PASS" } } ],
  "builder": "builder-003-rate-limiting",
  "note": "waiting on ui review", "updated": "2026-10-15T14:02:00Z"
} ] }
```

- `stage` is one of `spec`, `build`, `review`, `approve`, `needs-human`, `merged`.
- `reviews` is the current round only; finished rounds move to `history`.
- After **every** state change, read the file, change one job, set `updated` (UTC ISO), and
  write the whole file back. The dashboard polls it, so update it as things happen.
- Create it as `{ "jobs": [] }` if it is missing.

## Spawn prompts

Each prompt is only the facts the agent needs to find its files:

```
Job: <id>
Job folder: <ROOT>/factory/jobs/<id>
Worktree: <ROOT>/.claude/worktrees/<id> (branch factory/<id>, base <MAIN>)
Round folder: <ROOT>/factory/jobs/<id>/round-<N>      (reviewers and builder resumes only)
Write: <the one file this agent owns>
```

If an agent finishes without writing its file, spawn it once more. If it fails again, set
`stage: needs-human` with a `note` saying which agent failed, and stop.

## Commands

### `/factory <feature>`

1. **New job.** `id` = next 3-digit number (highest across board.json and `factory/jobs/`, plus 1)
   + a 2 to 4 word kebab slug, e.g. `004-contact-rate-limit`. Write `feature.md` with the
   request verbatim. Add the job to the board with `stage: spec`. Tell the user the job id and
   how to watch it: `python -m http.server 8000 --directory factory`, then open
   `http://localhost:8000/dashboard.html`.
2. **Spec.** Spawn `spec-writer`, write: `spec.md`. Wait. If `spec.md` starts with `BLOCKED:`,
   set `needs-human` with that line as the `note` and stop.
3. **Worktree.** From ROOT:
   `git worktree add -b factory/<id> .claude/worktrees/<id> <MAIN>`, copy `.env` and `.env.local`
   into it if they exist, then run `npm ci --no-audit --no-fund` inside it.
4. **Build.** Set `stage: build`. Spawn the `builder` agent with name `builder-<id>`
   (if your Agent tool has no name field, store the returned agent id in `builder` instead).
   Write: `build.md`. Wait for it.
5. **Review rounds** start at round 1. See below.

### Review round N

1. Create `round-N/`. Set `stage: review`, `round: N`, every reviewer `pending`.
2. Spawn all 4 reviewers **in one message** so they run in parallel. Each writes
   `round-N/review-<name>.md`.
3. As each one finishes, read the first line of its file (`VERDICT: PASS` or
   `VERDICT: CHANGES`; anything else counts as `CHANGES`) and set that chip on the board.
4. **WAIT FOR ALL.** The round is done only when all 4 files exist in `round-N/`.
   Never message the builder while a round is in progress.
5. Move the round's `reviews` into `history`. Then:
   - **All PASS:** go to Approval.
   - **Any CHANGES and `resumes < MAX_RESUMES`:** increment `resumes`, set `stage: build`, and
     SendMessage to `builder-<id>`: "Round N reviews are in `<round folder>`. Fix every CHANGES
     finding, rerun checks, commit, and append a `## Round N fixes` section to build.md."
     Wait for the builder to finish, then run round N+1.
   - **Any CHANGES and resumes used up:** go to Approval, telling the approver the round cap
     was reached.

### Approval

1. Set `stage: approve`. Spawn `approver`, adding a line to the prompt:
   `All reviews passed: yes` or `All reviews passed: no (round cap reached)`. Write: `decision.md`.
2. First line `APPROVE`: run Merge. Anything else (including `ESCALATE`): set `needs-human`,
   `note` = one-line reason from decision.md, and tell the user to read decision.md, then use
   `/factory approve <id>` or `/factory rework <id> <note>`.

### Merge

1. Find where MAIN is checked out: `git worktree list`.
   - Not checked out anywhere: `git -C <worktree> switch <MAIN>`, then
     `git -C <worktree> merge --no-ff factory/<id> -m "merge: factory/<id>"`.
   - Checked out at path P: `git -C P merge --no-ff factory/<id> -m "merge: factory/<id>"`.
2. If git refuses or the merge conflicts: `git merge --abort` if a merge is in progress, set
   `needs-human` with the reason as `note`, and stop. Never resolve conflicts yourself.
3. On success: set `stage: merged`, `note` = merge commit short sha, and remove the worktree
   (`git worktree remove --force .claude/worktrees/<id>`). Keep the branch. Never push.

### `/factory next`

Take the first `- [ ]` line in `factory/backlog.md`. If there is none, say the backlog is empty
and stop. Otherwise change it to `- [x] <text> (job <id>)` and run it as `/factory <text>`.

### `/factory approve <job-id>`

Only for a job in `needs-human` whose branch has commits (a `BLOCKED` spec has nothing to
merge: say so and stop). Append `Approved by human on <date>.` to `notes.md`, then run Merge.

### `/factory rework <job-id> <note>`

1. The job must exist and not be `merged`. Append the note with a date heading to `notes.md`.
2. If the worktree is gone, recreate it: `git worktree add .claude/worktrees/<id> factory/<id>`,
   then copy env files and `npm ci` as in step 3 above.
3. Set `resumes: 0`, `stage: build`. SendMessage to `builder-<id>`: "Human rework: read
   `<job folder>/notes.md`. Make the change, rerun checks, commit, and append a `## Rework`
   section to build.md." If that builder cannot be resumed (for example, a new session), spawn a
   new `builder` named `builder-<id>` with the same message; it rebuilds context from the files.
4. Wait, then run review round `round + 1` and continue the loop.

## Rules

- Agents get context from files, not this conversation. Do not paste spec or review content into prompts.
- One job at a time. Finish the current job (merged or needs-human) before starting another.
- Never merge a job yourself without either an `APPROVE` decision or `/factory approve`.
- Before deleting anything other than a merged job's worktree, ask the user.
