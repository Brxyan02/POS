---
description: Verify, review security, then commit and push the current branch
agent: build
subagent: false
---

Ship the current work. Current branch: !`git branch --show-current`

Status: !`git status --short`

Follow these steps in order and stop at the first failure, reporting it:

1. If the branch is `main` or `master`, create a branch first. Choose the prefix and name from the change (`feat/<context>-<topic>`, `fix/...`, `chore/...`, `docs/...`).
2. Run `pnpm check` and `pnpm audit`. If anything fails, fix it and rerun. Do not skip or weaken a check.
3. Launch the `security-reviewer` subagent on the diff. Fix any critical or high finding before continuing.
4. Confirm no `.env*` file, key or dump is staged.
5. Split the changes into logical commits. Each message is a Conventional Commit header, 72 characters at most, that says what changed and never mentions vulnerabilities, exploits or secrets.
6. `git push -u origin <branch>`. If a hook rejects the commit or the push, fix the cause and retry. Never use `--no-verify`.
7. Report the branch, the commits and the remote URL.

Extra instructions: $ARGUMENTS
