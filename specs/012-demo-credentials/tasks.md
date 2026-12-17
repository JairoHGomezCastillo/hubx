# Tasks: Demo credentials are public

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Branch**: `012-demo-credentials`

Marked `- [x]` only by hubx-lead, citing the subagent evidence.

## hubx-bender

- [x] T001 [QA] Define `DEMO_PASSWORD` once in `features/steps/common.steps.ts` from `BENDER_DEMO_PASSWORD`, default
  `<demo password>`; remove HU-01's own constant; HU-03, HU-05, HU-07, HU-08 and every other step/support file import it.
  Evidence: commit 2ce1c56 (qa-seguridad); lead diff review: the literal is only in `common.steps.ts`, `||` also covers
  an empty variable, HU-01 imports it, no password is logged.
- [x] T002 [QA] Wrong-password scenarios use a value that can never equal `DEMO_PASSWORD`.
  Evidence: commit 2ce1c56, `WRONG_PASSWORD = ${DEMO_PASSWORD}-not-the-password`, used in HU-01 (wrong password, unknown
  email) and S011 (`signInAttempt`).
- [x] T003 [QA] `make test-integration` green with the default password (verify).
  Evidence: qa-seguridad, one run on 2ce1c56 (BENDER_DEMO_PASSWORD unset): "106 scenarios (106 passed) / 677 steps (677
  passed)" and `@empty-db` "3 scenarios (3 passed) / 19 steps (19 passed)", exit code 0. HU-01 "Expired session" passed;
  the earlier 404 and timeouts came from the overloaded, sleeping host.

## CI / deploy

- [x] T004 [OPS] `deploy.yml`: Smoke gets `BENDER_DEMO_PASSWORD` from the environment secret `DEMO_PASSWORD`; empty secret
  fails early with `::error::` naming it, never printing the value.
  Evidence: commit 9d99c72 (devops); lead diff review. `actionlint` denied to devops: syntax not validated by a tool.
- [x] T005 [OPS] `deploy/README.md`: `gh secret set DEMO_PASSWORD --env staging|production` (stdin, same value) and the
  Neon pgcrypto procedure to change the production password.
  Evidence: commit 9d99c72, section "Change the demo users password (production)".

## hubx-mfe

- [x] T006 [MFE] `SignIn.tsx` shows no password; `SignIn.test.tsx` asserts it.
  Evidence: commit 6d0077f (frontend-react): red "1 failed | 179 passed (180)", green "180 passed (180)"; lead rerun
  2026-12-09 `npm --prefix hubx-mfe run test`: "Test Files 23 passed (23), Tests 180 passed (180)".

## hubx-api

- [x] T007 [API] Go's bcrypt accepts a pgcrypto `$2a$` hash (test-only value).
  Evidence (reviewer, outside the repo, 2026-12-09): a disposable `postgres:17.7-alpine` produced
  `crypt('pgcrypto-compat-test', gen_salt('bf', 12))` with prefix `$2a$12$`; `golang.org/x/crypto/bcrypt` at the
  `hubx-api/go.mod` version (v0.58.0) accepted the right password and rejected a wrong one. No unit test added:
  backend-go was denied every way to reach PostgreSQL (`docker`, `psql`, `make up`) and did not fabricate a hash.

## Lead

- [x] T008 README, `docs/setup.md`, `memory.md`: local-only password, `DEMO_PASSWORD` in deployed environments, burned in
  git history, human step order. Evidence: commit ad7b094.
- [x] T009 `pr.md`, push, PR to `hotfix/v0.10.1-demo-credentials` (created by the human from `main`).
