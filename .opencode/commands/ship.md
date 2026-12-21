---
description: Verify, review security, commit, push and open an auto-merging pull request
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
7. If `gh auth status` succeeds, open a pull request against `main` unless one is already open (`gh pr create --base main --fill`), then run `gh pr merge --auto --merge`. GitHub merges it only after the `verify` check passes. Never use `--admin`. If `gh` is missing or not signed in, print the pull request URL for manual creation instead.
8. Report the branch, the commits and the pull request URL, and whether auto-merge is enabled.

Extra instructions: $ARGUMENTS
