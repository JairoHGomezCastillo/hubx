## Story
HU-08 Report an incident. Spec: `specs/008-report-incident/`

Release branch: `release/v0.10.0-report-incident` (created from `main` at `cfc637c`, v0.9.0, by the human)

Contract: [`contracts/hu08-report-incident.md`](../../contracts/hu08-report-incident.md). The ground partner assigned to a
shipment in Assigned to partner or Out for delivery reports an incident (`POST /api/shipments/{code}/incidents`) from a
"Report incident" action on each row of their assigned shipments (HU-07). Human decisions Q1-Q6 are recorded in
`spec.md` Clarifications.

**Migration `0003_incidents.sql`** (new table `incidents`, append-only with an immutability trigger, foreign keys to
`shipments` and `users`). It is applied on staging and production by `deploy.yml` (step "Migrations",
`go -C hubx-api run ./cmd/migrate`) before the services are deployed, and locally by the `migrate` compose service.
`0002` stays reserved for `0002_seed_ledger`; the runner applies any unapplied version in order, so the gap is safe.
Incidents are not updates: no fingerprint, no chain, the stage is unchanged, and they are not part of HU-05 integrity
or HU-10 evidence.

**Deploy validation skipped by human decision** ("en local skipea el flujo de devops"). Staging is deployed and
smoke-tested automatically when this PR is merged into the release branch (the staging smoke excludes nothing new:
the HU-08 scenarios run there and skip only the local psql check, which needs `BENDER_DB_CHECKS=1`).

## Evidence
- make test-integration (run by qa-seguridad, verify, after 79699b3):
  - pass 1 (`not @empty-db`, `BENDER_DB_CHECKS=1`): `106 scenarios (106 passed)`, `677 steps (677 passed)`, `1m 57.080s`
  - pass 2 (`@empty-db`), after `Truncating incidents, updates and shipments tables...` / `TRUNCATE TABLE`:
    `3 scenarios (3 passed)`, `19 steps (19 passed)`
  - red phase before the implementation (qa-seguridad, b38092e): `106 scenarios (95 passed, 11 failed)`, the 11 being
    HU-08 (Expected 201/400/403/409, Received 404; `@e2e` without the "Report incident" button).
- go test (backend-go, rerun by hubx-lead): `go -C hubx-api test ./...` all packages `ok`, including
  `ok hubx-api/internal/incident/test` and `ok hubx-api/internal/handlers/incident/test`. hubx-gw unchanged.
- npm test (frontend-react, rerun by hubx-lead): `Test Files 23 passed (23)`, `Tests 179 passed (179)`; `npm --prefix
  hubx-mfe run build` OK; lint: warnings only (two new `only-export-components` in `ReportIncident.tsx`).
- gosec (qa-seguridad): `gosec ./hubx-api/... ./hubx-gw/...` → `Files : 96`, `Lines : 9559`, `Nosec : 2`, `Issues : 0`
- govulncheck (qa-seguridad): hubx-api `No vulnerabilities found.` (plus the pre-existing note of 1 vulnerability in a
  required module the code does not call, unchanged since HU-06); hubx-gw `No vulnerabilities found.`
- make agents-zones (run by devops after the closing commit 8c7ef76; denied to hubx-lead):
  `make agents-zones BASE=origin/release/v0.10.0-report-incident` → `agent zones ok
  (origin/release/v0.10.0-report-incident..HEAD)`
- speckit.analyze (hubx-lead, manual pass of spec, plan, tasks and code): deviations
  1. **Constitution V (test-first): backend-go reported that it wrote the production code before its unit tests**; the
     tests pass and qa-seguridad judged their coverage of the validation order adequate, but no red run exists for them.
     Recorded instead of rewriting history; human to accept or ask for a rework.
  2. No migrate test for `0003` (plan said "a migrate test"); 0003 is proven by the integration run.
  3. `gofmt -l` on the new Go packages was not run: denied by the guards of backend-go, qa-seguridad and hubx-lead.
     backend-go fixed the formatting it knew of by hand. CI's checks are the next gate.
  4. "Tag them so they never run in a deployed smoke" (human Q4) was implemented as an environment flag,
     `BENDER_DB_CHECKS=1`, exported only by `scripts/test-integration.sh`, so staging still runs every rejection scenario
     through the gateway and only the psql count is local. Human to confirm this reading.
  5. The MFE form opens below the assigned shipments table, not inside the row (plan said "opening the form for that
     shipment"); the row keeps its stage text, as the `@e2e` checks.
  6. `bash -n` (devops) and `make agents-zones` (hubx-lead) were denied to the roles that tried them; devops ran the
     zones check instead (see above).
- qa-report.md: `specs/008-report-incident/qa-report.md` (4 low findings, none critical or high: govulncheck note
  unchanged; test-first deviation and gofmt unverified; no 401 scenario on the route, mocked-only `FOR SHARE` race, no
  DB assertion after a 201; no per-shipment cap on incidents beyond 120/min)

## Delegation and who ran what
| Step | Agent | Commit |
|---|---|---|
| specify, clarify, plan, tasks, contract | hubx-lead | 9ced38f, ffe5ff4 |
| `scripts/test-integration.sh` (TRUNCATE incidents, `BENDER_DB_CHECKS=1`) | devops | 197a7c5 |
| red: feature + steps + local DB helper | qa-seguridad | b38092e |
| MFE "Report incident" | frontend-react | 8daf8f7 |
| API, domain, migration 0003 | backend-go | 79699b3 |
| verify: suite, gosec, govulncheck, OWASP, qa-report | qa-seguridad | 807f5e9 |
| close: backlog, memory, README, docs/diagramas, tasks, pr.md | hubx-lead | closing commit |

Denied (not worked around): `bash -n scripts/test-integration.sh` (devops); `gofmt -l ...` (backend-go, qa-seguridad,
hubx-lead); `gosec`, `govulncheck` (backend-go; qa-seguridad ran them); `make agents-zones` and `node
scripts/check-agent-zones.mjs` (hubx-lead).

## Checklist
- [x] Every backlog scenario has a test (feature verbatim + one `@e2e` literal copy of "Valid incident at each accepted stage")
- [x] No secrets, no cross-service imports, MFE only via /api
- [x] Only my own paths changed (git diff --stat attached; one commit per delivery within its zone)
- [x] Backlog status updated for this story only (plus HU-06 reconciled to Released v0.9.0, step 1 of the lead)

<details><summary>git diff --stat</summary>

```
 backlog/backlog.md                                 |   4 +-
 contracts/hu08-report-incident.md                  | 128 +++++++++
 hubx-api/cmd/api/main.go                           |   8 +
 hubx-api/internal/handlers/incident/handler.go     | 163 +++++++++++
 .../handlers/incident/mocks/handler_mock.go        |  98 +++++++
 .../handlers/incident/test/handler_test.go         | 220 +++++++++++++++
 hubx-api/internal/incident/incident.go             |  65 +++++
 hubx-api/internal/incident/mocks/postgres_mock.go  | 171 +++++++++++
 hubx-api/internal/incident/mocks/reporter_mock.go  | 136 +++++++++
 hubx-api/internal/incident/postgres.go             | 134 +++++++++
 hubx-api/internal/incident/reporter.go             |  92 ++++++
 hubx-api/internal/incident/test/postgres_test.go   | 213 ++++++++++++++
 hubx-api/internal/incident/test/reporter_test.go   | 248 ++++++++++++++++
 hubx-api/migrations/0003_incidents.sql             |  26 ++
 hubx-bender/features/HU08_report-incident.feature  |  69 +++++
 .../features/steps/HU03_record-update.steps.ts     |   5 +-
 .../features/steps/HU08_report-incident.steps.ts   | 313 +++++++++++++++++++++
 hubx-bender/features/steps/common.steps.ts         |  39 ++-
 hubx-bender/features/support/incidents-db.ts       |  64 +++++
 .../assigned-shipments/AssignedShipments.tsx       |  33 ++-
 .../AssignedShipmentsContainer.tsx                 |  13 +-
 .../AssignedShipmentsIncident.test.tsx             |  88 ++++++
 .../src/features/incidents/ReportIncident.test.tsx | 174 ++++++++++++
 hubx-mfe/src/features/incidents/ReportIncident.tsx | 141 ++++++++++
 .../features/incidents/ReportIncidentContainer.tsx |  23 ++
 hubx-mfe/src/services/incidentService.test.ts      |  96 +++++++
 hubx-mfe/src/services/incidentService.ts           |  57 ++++
 scripts/test-integration.sh                        |  12 +-
 specs/008-report-incident/plan.md                  | 120 ++++++++
 specs/008-report-incident/qa-report.md             | 105 +++++++
 specs/008-report-incident/spec.md                  | 198 +++++++++++++
 specs/008-report-incident/tasks.md                 |  47 ++++
 32 files changed, 3287 insertions(+), 16 deletions(-)
```
Before the closing commit (README.md, docs/diagramas, memory.md, backlog.md, tasks.md and this pr.md are added there).
</details>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
