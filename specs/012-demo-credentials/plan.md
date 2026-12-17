# Implementation Plan: Demo credentials are public

**Branch**: `012-demo-credentials` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)
**Base**: `hotfix/v0.10.1-demo-credentials` | **Kind**: security fix (user description, no HU)

## Summary

The demo password `<demo password>` is public and works in production. Production gets a new password for the five demo
users, set by the human in the Neon SQL editor (pgcrypto `crypt`/`gen_salt('bf', 12)`) and stored as the GitHub
environment secret `DEMO_PASSWORD` (staging and production, same value, because staging is reset from production). The
repository stops depending on the published value outside local development:

| Area | Owner | Change |
|---|---|---|
| `hubx-bender/features/steps/common.steps.ts` and every step/support file | qa-seguridad | `DEMO_PASSWORD = process.env.BENDER_DEMO_PASSWORD ?? '<demo password>'` defined once, imported everywhere; wrong-password scenarios use a value that can never be the real one |
| `.github/workflows/deploy.yml` | devops | Smoke step gets `BENDER_DEMO_PASSWORD: ${{ secrets.DEMO_PASSWORD }}`; an earlier check fails with `::error::` naming `DEMO_PASSWORD` when empty, never printing it |
| `deploy/README.md` | devops | One-time `gh secret set DEMO_PASSWORD --env staging|production` (stdin), and the Neon pgcrypto rotation procedure |
| `hubx-mfe/src/pages/SignIn.tsx` + test | frontend-react | No password shown; demo emails may stay; no build-time flag |
| `hubx-api` (test only) | backend-go | Unit test proving Go's bcrypt (`golang.org/x/crypto/bcrypt`) accepts a pgcrypto `$2a$` hash |
| `README.md`, `docs/setup.md`, `memory.md`, `specs/012-*` | hubx-lead | Local-only password, burned in git history, human step order |

No migration (0001 is applied and never edited; FR-005). No API, gateway or contract change: the sign-in contract is
unchanged; only the password value in the deployed databases changes.

## Decisions

- **Secret only in GitHub environments** (constitution: no secrets in the repo; `AGENTS.md` section 6). The value is
  typed only in Neon and in `gh secret set` from stdin.
- **pgcrypto in Neon** rather than a hash generated on a laptop and pasted: the plaintext never leaves the SQL editor and
  no hash of the new password is written to any file. `gen_salt('bf', 12)` keeps cost 12 as migration 0001.
  pgcrypto's `bf` produces `$2a$` hashes, the same prefix as migration 0001's hashes that Go's bcrypt already accepts in
  HU-01; backend-go adds a unit test with a real pgcrypto hash of a test-only value.
- **Same image everywhere** (constitution 1.5.0, build once): the MFE drops the password text instead of gating it by a
  build flag.
- **Fail early in CD**: an empty `DEMO_PASSWORD` would make every sign-in step fail with a misleading 401; the workflow
  stops before the smoke with an error naming the secret.
- **Deploy validation skipped** (human decision); the human deploys this branch to staging in step (c) of the order.

## Test strategy

- qa-seguridad: `make test-integration` with the default (local) password; wrong-password scenarios use a constant
  derived so it never equals `DEMO_PASSWORD`.
- frontend-react: `npm --prefix hubx-mfe run test` (SignIn.test.tsx asserts no password text), lint and build.
- backend-go: `go -C hubx-api test ./...` including the pgcrypto compatibility test.
- devops: workflow syntax check (actionlint if available).
- hubx-lead: `make agents-zones` (run by CI on the PR if the lead's guard denies it).

## Human steps (order matters)

1. Set `DEMO_PASSWORD` on `staging` and `production` (same value).
2. Change the production password in the Neon SQL editor (pgcrypto).
3. Deploy this branch to staging (Actions -> deploy -> staging, ref `012-demo-credentials` or the hotfix branch); the
   reset from parent brings the new hash.
4. Merge the hotfix into `main`; release.yml tags v0.10.1 and promotes to production (`@smoke` signs in with the secret).
