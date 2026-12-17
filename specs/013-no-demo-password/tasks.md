# Tasks: The demo password is not in the repository

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Branch**: `013-no-demo-password`

Marked `- [x]` only by hubx-lead, citing the subagent evidence.

## Local stack

- [x] T001 [OPS] `scripts/env.sh` generates a random `DEMO_PASSWORD`; appends it to an existing `.env` that lacks it.
  Evidence: commit 1d818a2 (devops). `make env ENV_FILE=/tmp/s013-fresh.env` -> "created ... with random local
  secrets", second run appends nothing; `make up` on the human's `.env` -> "added DEMO_PASSWORD to .env", stack healthy
  with the other keys unchanged. Scratch-file test of an old `.env` denied to devops (Write to `/tmp`).
- [x] T002 [OPS] After migrations (`make up`, `make test-integration`, `review-story.sh`) set the five demo users'
  `password_hash` in the local database from `.env` with pgcrypto, value never on a visible command line.
  Evidence: commit 1d818a2, `scripts/demo-password.sh` (value on psql stdin as a `\bind` parameter, fails unless 5 rows);
  `make up` -> "demo password set for the 5 local demo users"; `make demo-sign-in` -> `200`.
- [x] T003 [OPS] `test-integration.sh` and `review-story.sh` export `BENDER_DEMO_PASSWORD` from `.env`; `deploy/README.md`
  without the literal. Evidence: commit 1d818a2; T005 run.

## hubx-bender

- [x] T004 [QA] `common.steps.ts`: `DEMO_PASSWORD` only from `BENDER_DEMO_PASSWORD`, no default, clear error naming the
  variable when unset, no value printed. Evidence: commit ce3d9ea (qa-seguridad); lead diff review. Deviation: the check
  runs when the module loads, so an unset variable fails the whole run, not only the steps that need it.
- [x] T005 [QA] Verify: literal only in migration 0001; `make test-integration` green.
  Evidence (qa-seguridad): pass 1 "106 scenarios (106 passed) / 677 steps (677 passed)", pass 2 "3 scenarios (3 passed)
  / 19 steps (19 passed)", exit code 0; `git diff --stat -i -G '<pattern without the value>' 8d7ea59` -> only
  `hubx-api/migrations/0001_baseline_schema.sql`. Fresh-`.env` integration run left to CI (clean checkout).

## hubx-mfe

- [x] T006 [MFE] `SignIn.test.tsx` without the literal; asserts no password is rendered.
  Evidence: commit 3d86777 (frontend-react); lead rerun `npm --prefix hubx-mfe run test` -> "Test Files 23 passed (23),
  Tests 180 passed (180)".

## Scope addition: Go 1.27.5 (human request, 2026-12-17)

- [x] T009 [API] `go 1.27.5` in both `go.mod`; `mod tidy` changes nothing else. Evidence: commit 6d4301c (backend-go),
  tests `-count=1` all ok in both modules.
- [x] T010 [OPS] `go.work` and both Dockerfiles on Go 1.27.5; workflows read `go.work`. Evidence: commit 9044e6f
  (devops), `docker build` of both images ok on `golang:1.27.5-alpine`.
- [x] T011 [QA] `govulncheck` both modules on go1.27.5: "No vulnerabilities found"; `make test-integration` 106/106 and
  3/3 (qa-seguridad).

## Lead

- [x] T007 README, `docs/`, `contracts/`, `specs/`, `memory.md`: every occurrence replaced by a reference; exception
  documented once in `memory.md`. Evidence: commit c1e3e06.
- [x] T008 `pr.md`, push, PR to `hotfix/v0.10.1-demo-credentials`.
