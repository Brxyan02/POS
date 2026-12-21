# AGENTS.md — POS

Baratazo: point of sale for a single-branch electronics shop. Portfolio project, built spec-first with DDD. The business is defined in `docs/spec/`; start with `00-alcance.md` and `glosario.md`, then the spec of the context you touch. Names in code follow the glossary (Spanish). Money is integer céntimos, timezone America/Lima.

## Stack

TypeScript (strict) on Node 24, PostgreSQL, pnpm. Tests with Vitest. Use the `postgres-patterns` and `api-design` skills for SQL and REST work.

## Commands

- `pnpm check` runs typecheck, lint, tests and secret scan. Run it before saying any task is done.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm secrets`, `pnpm audit`.
- Database (Docker, port 5440): `pnpm env:init` once creates `.env` with a random local password; `pnpm db:up`, `pnpm db:down`, `pnpm db:migrate`, `pnpm db:rollback`. Tests need the database up and use the separate `pos_test` database.
- Migrations are numbered SQL pairs in `migrations/` (`NNN_name.up.sql` and `NNN_name.down.sql`). Never edit a migration that is already merged; add a new one.
- Data access is plain SQL through `pg` inside `infraestructura/`. Use `conTransaccion` for any operation that changes more than one row.

## Adding a context

Routes live in `src/<context>/infraestructura/` and are exported from `src/<context>/index.ts` as `registrarRutas<Context>(app, { pool, autenticar })`, wired with one call in `src/app.ts`. Use `exigirAdmin` from `identidad` for admin routes. Integration tests use `tests/ayudas/app.ts` and go in `tests/integracion/<context>.test.ts`. Parallel work sets `TEST_DB_NAME=pos_test_<context>` to get its own database.

## Method

1. Spec first: every feature has a file in `docs/spec/` with acceptance criteria before code exists.
2. Domain first: one folder per bounded context in `src/` (`identidad`, `catalogo`, `inventario`, `clientes`, `descuentos`, `caja`, `ventas`, `auditoria`, `reportes`). `Venta` is the aggregate root of `ventas`. Each context has `dominio/`, `aplicacion/` and `infraestructura/`; `dominio/` never imports infrastructure.
3. A context never imports another context's internals. Cross-context use goes through its `index.ts`.
4. Tests come before implementation. A task is finished only when `pnpm check` passes and, for UI, the flow was exercised in the browser with Playwright.

## Code rules (enforced by the linter, not optional)

- No comments of any kind. Rename or extract until the code explains itself. Only `eslint-` and `@ts-` directives are tolerated, and `@ts-` is itself banned by lint.
- No `any`, no `console`, no `eval`.
- Validate every external input at the boundary. SQL always parameterized.

## Secrets and sensitive data

- Never read, print, edit or commit `.env*` files (only `.env.example`, with empty values).
- Never put credentials, tokens or real customer data in code, tests, fixtures or logs.
- Commit messages must not describe vulnerabilities, exploits or security details. Say what changed, not why it was dangerous.

## Git workflow

- `main` is protected by hooks: never commit or push to it. Merge through a pull request.
- Small change: work on the current non-main branch.
- Large change (a new bounded context, a schema migration, a cross-cutting refactor): first `git switch -c feat/<context>-<topic>`.
- Branch prefixes: `feat/`, `fix/`, `chore/`, `docs/`. Commits follow Conventional Commits, header up to 72 characters.
- Never use `--no-verify`, never force push, never reset away work without asking.
- `/ship` is the only path to commit and push: it verifies, reviews security, commits, pushes the current branch and opens a pull request that auto-merges once CI passes. Start each new branch from an updated `origin/main`.
