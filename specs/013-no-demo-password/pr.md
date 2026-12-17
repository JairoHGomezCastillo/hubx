## Story
Security fix 013 "The demo password is not in the repository" (Source: user description, continuation of S012, no HU).
Spec: `specs/013-no-demo-password/`. Base branch: `hotfix/v0.10.1-demo-credentials`; PR #64 (hotfix -> `main`) picks it
up after merge.

Human requirement (2026-12-16): the demo password must not appear anywhere in the repository. The value used in
production is a human decision and is out of scope.

### What changes
- **Local stack** (devops):
  - `scripts/env.sh` generates a random `DEMO_PASSWORD` in `.env`. An older `.env` gets the line appended; no other
    key is changed (`ENV_FILE` overrides the path).
  - The new `scripts/demo-password.sh` runs after migrations in `make up`, `scripts/test-integration.sh` and
    `scripts/review-story.sh`. It sets the five demo users' `password_hash` in the **local** database with
    `crypt(value, gen_salt('bf', 12))` (pgcrypto). The value reaches psql on stdin as a `\bind` parameter, never on a
    command line or in output. The script fails unless exactly 5 rows change. Generated values are letters and digits
    only.
  - `test-integration.sh` and `review-story.sh` export `BENDER_DEMO_PASSWORD` from `.env`.
  - New `make demo-sign-in` signs in as `operator@hubx.co` through the gateway with the `.env` value and prints only
    the HTTP status.
  - `deploy.yml` is unchanged: staging and production keep the `DEMO_PASSWORD` environment secret.
- **hubx-bender** (qa-seguridad): `DEMO_PASSWORD` comes only from `BENDER_DEMO_PASSWORD`, with no default. If it is
  unset, the run fails with an error naming the variable, without printing a value. The check runs when the module
  loads, so the whole run fails, not only the sign-in steps. `WRONG_PASSWORD` is still derived from it.
- **hubx-mfe** (frontend-react): `SignIn.test.tsx` no longer names a value. It asserts that no credential-like text is
  rendered and that every "password" mention is the field label.
- **Docs** (hubx-lead): `README.md`, `docs/setup.md`, `memory.md`, `contracts/*` and historical specs (`001`, `002`,
  `009`, `012`) say `<demo password>` or "the demo password" and point to `.env` (local) or the secret (deployed). The
  historical specs were edited for this purpose only (dated note in `memory.md`).

### Scope addition: Go 1.27.5 (human request, 2026-12-17)
CI `govulncheck` failed in the `api` and `gw` jobs on every PR. The cause was standard library vulnerabilities
GO-2026-7037, 7038, 7049, 7051 and 7052 in go1.27.4 (`net/http`, `net/http/internal/http2`, `encoding/json`), fixed in
go1.27.5. S013 did not cause them; the human asked to fix them in this hotfix.
- backend-go: `go 1.27.5` in `hubx-api/go.mod` and `hubx-gw/go.mod`. `go mod tidy` changed nothing else (no `go.sum`
  change, no dependency change).
- devops: `go.work` at `go 1.27.5`; `hubx-api/Dockerfile` and `hubx-gw/Dockerfile` use `golang:1.27.5-alpine` (tag only,
  as before). The workflows use `setup-go` with `go-version-file: go.work`, so no workflow changed.
- hubx-lead: `README.md`, `docs/setup.md` and `memory.md` say Go 1.27.5.

Evidence:
- `go -C hubx-api test -count=1 ./...` and `go -C hubx-gw test -count=1 ./...` (backend-go): all packages ok;
  `mod tidy` no changes; both `build ./...` ok. `go version` was denied to backend-go. The local toolchain switched to
  1.27.5 by itself: with go.work still at 1.27.4, the build failed "requires go >= 1.27.5".
- `govulncheck -C hubx-api ./...` (qa-seguridad): "No vulnerabilities found", scanned "the go1.27.5 standard library".
  One module-level finding, GO-2026-5932 (`golang.org/x/crypto/openpgp`, unmaintained), is not called by the code
  and is not one of the five.
- `govulncheck -C hubx-gw ./...` (qa-seguridad): "No vulnerabilities found."
- `docker build` of both Dockerfiles (devops) pulled `golang:1.27.5-alpine` and succeeded.
- `make test-integration` after the change (qa-seguridad): pass 1 "106 scenarios (106 passed) / 677 steps (677
  passed)", pass 2 "3 scenarios (3 passed) / 19 steps (19 passed)". The exit code was not captured literally; the
  tool reported no error. The binaries came from cached layers of the 1.27.5 images that devops built just before.

### Exceptions (documented once, in `memory.md`, without the value)
- `hubx-api/migrations/0001_baseline_schema.sql` keeps the value in a comment. 0001 is applied in every environment,
  and `internal/migrate` rejects an edited file (`ErrChecksumMismatch`), so editing it would break staging and
  production.
- Git history is not rewritten (no force-push), and GitHub keeps the edit history of earlier PR descriptions. Both
  still contain the value. In git history this includes the title of commit ad7b094 (S012, already on the hotfix
  branch).

## Human steps (local)
1. Run `make up`. It appends a random `DEMO_PASSWORD` to your `.env` if missing (other keys kept) and re-hashes the
   local demo users from it. Each `make up` sets them again from `.env`.
2. Run `make demo-sign-in` and expect `200`. The local value is `DEMO_PASSWORD` in `.env`. The old value no longer
   works locally after step 1.
3. Running hubx-bender by hand (outside `make test-integration`) needs `BENDER_DEMO_PASSWORD` set to that value.

## Deployed demo password wording
Neutral wording, human decision 2026-12-17. `deploy/README.md` (devops) and `memory.md` (hubx-lead) now say only that
staging and production use the value of the `DEMO_PASSWORD` environment secret (the same in both, because staging is
reset from production). They describe how to change it: set the secret on both environments and run the Neon pgcrypto
UPDATE before deploying.

## Evidence
- **Literal search** (run by qa-seguridad on the final tree). The pattern does not contain the value; the root commit
  has none of these files:
  ```
  git diff --stat=200 -i -G '<pattern>' 8d7ea59
   hubx-api/migrations/0001_baseline_schema.sql | 86 +++++
   1 file changed, 86 insertions(+)
  ```
- **make test-integration** (run by qa-seguridad on HEAD with the bender change, `.env` with `DEMO_PASSWORD`):
  ```
  demo password set for the 5 local demo users
  106 scenarios (106 passed)
  677 steps (677 passed)
  -- @empty-db pass
  3 scenarios (3 passed)
  19 steps (19 passed)
  [exited with code 0]
  ```
  An integration run from a completely fresh `.env` was not done locally. CI runs `make test-integration` on a clean
  checkout, which is that case.
- **make up / demo-sign-in** (run by devops on the human's `.env`, which had no `DEMO_PASSWORD`): "added DEMO_PASSWORD to
  .env", "healthy", "demo password set for the 5 local demo users"; `make demo-sign-in` -> `200`; then `make down`.
- **env.sh on a fresh file** (devops): `make env ENV_FILE=/tmp/s013-fresh.env` -> "created /tmp/s013-fresh.env with
  random local secrets"; a second run appended nothing.
- **Unit tests** (run by hubx-lead, 2026-12-16):
  - `npm --prefix hubx-mfe run test`: "Test Files 23 passed (23), Tests 180 passed (180)".
  - `go -C hubx-api test ./...`: every test package `ok` (cached; no Go change).
  - `go -C hubx-gw test ./...`: every test package `ok`.
- **frontend-react:** `npm --prefix hubx-mfe run lint` 0 errors (6 warnings already present); `run build` OK.
- **gosec / govulncheck:** govulncheck clean on go1.27.5 (see the scope addition). gosec not run: no Go source change.
  CI runs both.
- **speckit.analyze:** not run as a command. The lead checked spec, plan and tasks against the diff. Deviation: bender
  fails at module load, not per step (still a clear error naming the variable).
- **qa-report.md:** not written; there are no backlog scenarios. The verify evidence is above.
- **Deploy validation:** skipped by human decision; devops did not deploy. Staging is deployed and smoke-tested with
  the `DEMO_PASSWORD` secret when the hotfix flow runs.

## Commands denied to the agents (reported, not worked around)
- **qa-seguridad:** `grep -rn ... hubx-bender`, `git -C <repo> grep ...`, `cd hubx-bender && rg ...`, `ls
  hubx-bender/features/steps`. The plain allowed forms worked on the second round.
- **devops:**
  - `cd <repo> && ls -la scripts/ && ...` (first round).
  - Write to `/tmp/s013-old.env`, so the scratch test of appending to an old `.env` was not run. The human's real
    `.env` covered that path through `make up`.
- **frontend-react:** `git grep -n -E ... -- hubx-mfe` (all quoting and pipe variants). The lead ran the search.
- **hubx-lead:** `git grep`, `tail`, and multi-line commit messages; `make agents-zones` was not attempted (CI runs
  it). Each commit touches only its role's paths.

## Checklist
- [x] Every scenario has a test: no backlog scenarios. The existing suites are green, bender fails without the
  variable, and the MFE test asserts no password is shown.
- [x] No secrets, no cross-service imports, MFE only via /api. The value is only in migration 0001 (immutable) and git
  history.
- [x] Only my own paths changed: one commit per agent, `[agent:<role>]`.
- [x] Backlog status: not applicable (no backlog story). `memory.md` records it.

<details><summary>git diff --stat (origin/hotfix/v0.10.1-demo-credentials...HEAD, before this file)</summary>

```
 Makefile                                    | 11 ++++--
 README.md                                   | 16 +++++----
 contracts/auth-sign-in.md                   |  9 +++--
 contracts/hu06-list-by-stage.md             |  2 +-
 contracts/hu07-view-assigned.md             |  2 +-
 contracts/hu08-report-incident.md           |  2 +-
 contracts/hu09-stage-counts.md              |  4 +--
 contracts/shipments-create.md               |  2 +-
 deploy/README.md                            |  8 +++--
 docs/setup.md                               | 12 +++----
 hubx-bender/features/steps/common.steps.ts  | 16 +++++++--
 hubx-mfe/src/pages/SignIn.test.tsx          |  8 +++--
 memory.md                                   | 20 +++++++----
 scripts/demo-password.sh                    | 42 +++++++++++++++++++++++
 scripts/demo-sign-in.sh                     | 20 +++++++++++
 scripts/env.sh                              | 22 +++++++++---
 scripts/review-story.sh                     |  8 +++--
 scripts/test-integration.sh                 |  5 +++
 specs/001-sign-in/contracts/auth-sign-in.md | 16 ++++-----
 specs/001-sign-in/data-model.md             | 16 ++++-----
 specs/001-sign-in/plan.md                   | 12 +++----
 specs/001-sign-in/quickstart.md             | 32 ++++++++---------
 specs/001-sign-in/research.md               | 10 +++---
 specs/001-sign-in/spec.md                   |  2 +-
 specs/002-create-shipment/quickstart.md     |  2 +-
 specs/009-view-count-by-stage/quickstart.md |  6 ++--
 specs/012-demo-credentials/plan.md          |  4 +--
 specs/012-demo-credentials/pr.md            | 12 +++----
 specs/012-demo-credentials/tasks.md         |  2 +-
 specs/013-no-demo-password/plan.md          | 35 +++++++++++++++++++
 specs/013-no-demo-password/spec.md          | 53 +++++++++++++++++++++++++++++
 specs/013-no-demo-password/tasks.md         | 30 ++++++++++++++++
 32 files changed, 338 insertions(+), 103 deletions(-)
```
</details>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
