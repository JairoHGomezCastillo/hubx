# Tasks: Demo credentials are public

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Branch**: `012-demo-credentials`

Marked `- [x]` only by hubx-lead, citing the subagent evidence.

## hubx-bender

- [ ] T001 [QA] Define `DEMO_PASSWORD` once in `features/steps/common.steps.ts` from `BENDER_DEMO_PASSWORD`, default
  `Hubx-Demo-2026`; remove HU-01's own constant; HU-03, HU-05, HU-07, HU-08 and every other step/support file import it.
- [ ] T002 [QA] Wrong-password scenarios use a value that can never equal `DEMO_PASSWORD`.
- [ ] T003 [QA] `make test-integration` green with the default password (verify).

## CI / deploy

- [ ] T004 [OPS] `deploy.yml`: Smoke gets `BENDER_DEMO_PASSWORD` from the environment secret `DEMO_PASSWORD`; empty secret
  fails early with `::error::` naming it, never printing the value.
- [ ] T005 [OPS] `deploy/README.md`: `gh secret set DEMO_PASSWORD --env staging|production` (stdin, same value) and the
  Neon pgcrypto procedure to change the production password.

## hubx-mfe

- [ ] T006 [MFE] `SignIn.tsx` shows no password; `SignIn.test.tsx` asserts it.

## hubx-api

- [ ] T007 [API] Unit test: Go's bcrypt accepts a pgcrypto `$2a$` hash (test-only value).

## Lead

- [ ] T008 README, `docs/setup.md`, `memory.md`: local-only password, `DEMO_PASSWORD` in deployed environments, burned in
  git history, human step order.
- [ ] T009 `pr.md`, push, PR to `hotfix/v0.10.1-demo-credentials` if it exists.
