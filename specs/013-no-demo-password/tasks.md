# Tasks: The demo password is not in the repository

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Branch**: `013-no-demo-password`

Marked `- [x]` only by hubx-lead, citing the subagent evidence.

## Local stack

- [ ] T001 [OPS] `scripts/env.sh` generates a random `DEMO_PASSWORD`; appends it to an existing `.env` that lacks it.
- [ ] T002 [OPS] After migrations (`make up`, `make test-integration`, `review-story.sh`) set the five demo users'
  `password_hash` in the local database from `.env` with pgcrypto, value never on a visible command line.
- [ ] T003 [OPS] `test-integration.sh` and `review-story.sh` export `BENDER_DEMO_PASSWORD` from `.env`; `deploy/README.md`
  without the literal.

## hubx-bender

- [ ] T004 [QA] `common.steps.ts`: `DEMO_PASSWORD` only from `BENDER_DEMO_PASSWORD`, no default, clear error naming the
  variable when unset, no value printed.
- [ ] T005 [QA] Verify: literal only in migration 0001; `make test-integration` green from a fresh `.env` and from an
  `.env` without `DEMO_PASSWORD`.

## hubx-mfe

- [ ] T006 [MFE] `SignIn.test.tsx` without the literal; asserts no password is rendered.

## Lead

- [ ] T007 README, `docs/`, `contracts/`, `specs/`, `memory.md`: every occurrence replaced by a reference; exception
  documented once in `memory.md`.
- [ ] T008 `pr.md`, push, PR to `hotfix/v0.10.1-demo-credentials`.
