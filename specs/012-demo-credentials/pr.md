## Story
Security fix 012 "Demo credentials are public" (Source: user description, no HU). Spec: `specs/012-demo-credentials/`
Base branch: `hotfix/v0.10.1-demo-credentials` (created by the human from `main`). Merging the hotfix into `main` tags
v0.10.1 and promotes it to production.

A secret scanner (GitGuardian) flagged the repository. The demo password `<demo password>` is in clear text in the
public repo, the sign-in page showed it to every visitor, and it works in production. Staging inherits production's
users on every deploy. Human decision (2026-12-09, option 1): production gets a private password for the demo users,
set in Neon and stored as the GitHub environment secret `DEMO_PASSWORD`. Local development keeps `<demo password>`
(migration 0001 is applied and never edited).

### What changes
- **hubx-bender** (qa-seguridad): `DEMO_PASSWORD` is defined once, in `common.steps.ts`, from `BENDER_DEMO_PASSWORD`.
  The local default is used when the variable is unset or empty. HU-01 drops its own hard-coded copy. Wrong-password
  steps (HU-01, S011) use `WRONG_PASSWORD`, which is derived from `DEMO_PASSWORD` so it can never equal it. Nothing
  logs either value.
- **deploy.yml** (devops):
  - The new step "Check the demo password secret" runs before any reset, migration or deploy. It fails with
    `::error::secret DEMO_PASSWORD is not set in environment <env> ...` and never prints the value.
  - The Smoke step gets `BENDER_DEMO_PASSWORD: ${{ secrets.DEMO_PASSWORD }}`.
  - `deploy-staging.yml` and `release.yml` already call deploy.yml with `secrets: inherit`.
- **deploy/README.md** (devops): `gh secret set DEMO_PASSWORD --env staging|production` (stdin), and a new section,
  "Change the demo users password (production)".
- **hubx-mfe** (frontend-react): the sign-in page shows no password. The demo emails stay because they reveal no
  secret. The image is still built once for every environment; there is no build flag.
- **Docs** (hubx-lead): `README.md`, `docs/setup.md` and `memory.md` now say that `<demo password>` is the local
  password only and that deployed environments use `DEMO_PASSWORD`. Historical specs, contracts and quickstarts keep
  the literal as a local example and are not rewritten; a dated note in `memory.md` records this.

### The old password is burned
`<demo password>` stays in git history forever and must be treated as burned. It is valid only in local development
(`make up`, `make test-integration`). Never reuse it, or anything derived from it, in a deployed environment.

## Human steps, in this order
1. **(a) Set the secret on both environments, with the same value.** Staging is reset from production, so its users
   carry the production hash. From your own terminal, the value is read from stdin; do not use `--body`:
   `gh secret set DEMO_PASSWORD --env staging` and `gh secret set DEMO_PASSWORD --env production`.
2. **(b) Change the production password in Neon.** Open project `hubx`, branch `main`, SQL Editor (details in
   `deploy/README.md`). The new value is typed only here and in step (a), never in a file or a chat. Use an ASCII-only
   value.
   ```sql
   CREATE EXTENSION IF NOT EXISTS pgcrypto;
   UPDATE users SET password_hash = crypt('<new password>', gen_salt('bf', 12))
   WHERE email IN ('operator@hubx.co','rapido@hubx.co','express@hubx.co','ana@hubx.co','andina@hubx.co');
   -- expect UPDATE 5; check SELECT email, left(password_hash, 7) ... shows $2a$12$; delete the query history entry
   ```
3. **(c) Deploy this branch to staging.** Run Actions, deploy, `staging`, with ref `012-demo-credentials` or
   `hotfix/v0.10.1-demo-credentials`. The reset from production brings the new hash, and the full smoke signs in with
   the secret. A hotfix is not deployed to staging automatically before it is merged, so this step is the end-to-end
   proof before production.
4. **(d) Merge the hotfix into `main`.** release.yml tags v0.10.1 and promotes the images to production, where
   `@smoke` signs in with the secret. After that, signing in to production with `<demo password>` must fail.

Between (b) and (d), deploys of any branch without this fix fail their sign-in steps, because their tests still use the
old password. Open release branches get the fix through release.yml's sync PR after (d).

## Evidence
- **make test-integration** (run by qa-seguridad, one run on `2ce1c56`, `BENDER_DEMO_PASSWORD` unset):
  ```
  1 hook (1 passed)
  106 scenarios (106 passed)
  677 steps (677 passed)
  -- @empty-db pass
  1 hook (1 passed)
  3 scenarios (3 passed)
  19 steps (19 passed)
  [exited with code 0]
  ```
  Two earlier runs timed out (148 and 89 minutes) while the host was sleeping and overloaded (load average 62). One of
  them also reported HU-01 "Expired session" as 404 instead of 401. That did not reproduce on a healthy host: the
  scenario passed in this run.
- **Unit tests** (run by hubx-lead, 2026-12-09):
  - `npm --prefix hubx-mfe run test`: "Test Files 23 passed (23), Tests 180 passed (180)".
  - `go -C hubx-api test ./...`: every test package `ok`. Results were cached because this fix changes no Go code.
  - `go -C hubx-gw test ./...`: every test package `ok`.
- **frontend-react:**
  - The new test "should not render any password value" was red first ("1 failed | 179 passed (180)", quoting
    "Password: <demo password>"), then green.
  - `npm --prefix hubx-mfe run lint`: 0 errors and 6 warnings, all of them already on `main`.
  - `npm --prefix hubx-mfe run build`: OK.
- **pgcrypto and Go's bcrypt (T007):** the reviewer checked compatibility outside the repo. A disposable
  `postgres:17.7-alpine` produced `crypt('pgcrypto-compat-test', gen_salt('bf', 12))` with prefix `$2a$12$`.
  `golang.org/x/crypto/bcrypt` v0.58.0, the version in `hubx-api/go.mod`, accepted the right password and rejected a
  wrong one. No unit test was added: backend-go could not reach any PostgreSQL (see the denied commands below) and did
  not fabricate a hash.
- **gosec / govulncheck:** not run, because this fix changes no Go code. CI runs both.
- **speckit.analyze:** not run as a separate command. The lead checked spec, plan and tasks against the diff by hand
  and found two deviations:
  - The demo emails stay on the sign-in page (FR-003 allows it).
  - T007 rests on the reviewer's evidence, not on a repo test.
- **qa-report.md:** not written. This fix has no backlog scenarios. QA's verify evidence is the run above.
- **Deploy validation:** skipped by human decision; devops did not deploy. Staging is validated by the human in step (c)
  above, before the merge.

## Commands denied to the agents (reported, not worked around)
- **backend-go:** `docker ps --format ...`, `docker compose ps`, `psql --version`, `make up`, `ls ...`. It had no way to
  produce a pgcrypto hash.
- **devops:** `actionlint .github/workflows/deploy.yml`, so the workflow syntax was not checked by a tool. CI and the
  step (c) run will catch errors.
- **frontend-react:** `npm --prefix <absolute path> run test`. The relative form worked.
- **qa-seguridad:** `make -C <repo> test-integration`. Plain `make test-integration` worked.
- **hubx-lead:**
  - `make agents-zones`: CI runs it on PRs into `release/*`. Each commit here touches only its role's paths (see the
    commit list and the diff stat).
  - Also `ls`, `grep`, `cat`, `git -C ...`, and `git commit` messages that contain a `;`.

## Checklist
- [x] Every scenario has a test: no backlog scenarios. Existing suites are green. The MFE test asserts that no password
  is shown.
- [x] No secrets, no cross-service imports, MFE only via /api. The private value exists only in Neon and in GitHub
  environment secrets.
- [x] Only my own paths changed: one commit per agent, `[agent:<role>]`.
- [x] Backlog status: not applicable, because this is not a backlog story. `memory.md` records it.

<details><summary>git diff --stat (origin/hotfix/v0.10.1-demo-credentials...HEAD, before this file)</summary>

```
 .github/workflows/deploy.yml                       | 11 ++-
 README.md                                          |  8 +-
 deploy/README.md                                   | 46 ++++++++++++
 docs/setup.md                                      | 12 ++-
 hubx-bender/features/steps/HU01_sign_in.steps.ts   |  9 +--
 .../features/steps/S011_gateway-hardening.steps.ts |  4 +-
 hubx-bender/features/steps/common.steps.ts         |  7 +-
 hubx-mfe/src/pages/SignIn.test.tsx                 | 21 +++++-
 hubx-mfe/src/pages/SignIn.tsx                      |  1 -
 memory.md                                          | 17 ++++-
 specs/012-demo-credentials/plan.md                 | 54 ++++++++++++++
 specs/012-demo-credentials/spec.md                 | 86 ++++++++++++++++++++++
 specs/012-demo-credentials/tasks.md                | 33 +++++++++
 13 files changed, 290 insertions(+), 19 deletions(-)
```
</details>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
