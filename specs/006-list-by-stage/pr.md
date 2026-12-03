## Story
HU-06 List shipments by stage. Spec: `specs/006-list-by-stage/`. Contract: `contracts/hu06-list-by-stage.md`.

Release branch: `release/v0.9.0-list-by-stage` (cut from `main` at `e74b295`, v0.8.0, confirmed by the human).

Operators pick one of the six stages and see its shipments, the most recently created first, 20 at a time with
`offset`/`nextOffset` (`GET /api/shipments?stage=...&offset=N`). An unknown stage gets back the six valid ones; ground
partners and customers are refused with no data. Read-only, no migration, no gateway change. MFE: operator-only
dashboard link "Shipments by stage" -> `/shipments/by-stage`.

## Deployment validation
Deploy validation skipped by human decision ("en local skipea el flujo de devops"); staging is deployed and
smoke-tested automatically when this PR is merged into the release branch. No `deploy.md`.

## Evidence
- `make test-integration`, run by qa-seguridad (verify) and rerun by hubx-lead, same result, exit 0:
  - pass 1 (`--tags not @empty-db`): `95 scenarios (95 passed)`, `599 steps (599 passed)`
  - pass 2 (`--tags @empty-db`, after `TRUNCATE updates, shipments`): `3 scenarios (3 passed)`, `19 steps (19 passed)`
  - red phase (qa-seguridad, before implementation): pass 1 `95 scenarios (88 passed, 7 failed)`, pass 2
    `3 scenarios (2 passed, 1 failed)`; all 8 failures HU-06 (`Received: 405` on the missing route, or the missing
    "Shipments by stage" link in the `@e2e`), none undefined or ambiguous.
- `go -C hubx-api test ./...` (backend-go, qa-seguridad, rerun by hubx-lead): every test package `ok`, no `FAIL`.
- `go -C hubx-gw test ./...` (qa-seguridad, rerun by hubx-lead): `ok` for config, middleware, proxy, ratelimit, server.
- `npm --prefix hubx-mfe run test` (frontend-react, rerun by hubx-lead): `Test Files  20 passed (20)`,
  `Tests  154 passed (154)` (134 existing + 20 new). `run build`: `✓ built in 100ms`. `run lint`: 4 pre-existing
  warnings, none in HU-06 files.
- `gosec ./hubx-api/... ./hubx-gw/...` (qa-seguridad): `Files : 89`, `Lines : 8692`, `Nosec : 2`, `Issues : 0`.
- `govulncheck -C hubx-api ./...` (qa-seguridad): `No vulnerabilities found.` (also "1 vulnerability in modules you
  require, but your code doesn't appear to call"); `govulncheck -C hubx-gw ./...`: `No vulnerabilities found.`
- `make agents-zones` (devops; denied to hubx-lead): `agent zones ok (origin/release/v0.9.0-list-by-stage..HEAD)`.
- speckit.analyze: six non-blocking deviations, listed in `tasks.md` ("Analyze"): MFE "Next 20" appends the next group;
  Created column shows the date only; header "Weight (kg)"; `createdAt` always six fractional digits; backend red was a
  compile failure; `make agents-zones` run by devops.
- qa-report.md: `specs/006-list-by-stage/qa-report.md` (two low findings, no critical/high/medium).

## For the human to confirm
Lead decisions taken from existing conventions; the backlog does not fix them:
1. Per shipment: code, stage, origin, destination, flight, weight, creation date; the customer is not shown (as HU-07).
2. Messages from the backlog wording: "There are no shipments in that stage", "This stage does not exist", "You do not
   have permission to see that list". The no-shipments message accompanies every empty page, also past the last one
   (HU-07 convention).
3. Stage names are exact and case-sensitive (as HU-03); `validStages` is the six names in journey order (as HU-09).
4. Continuation reuses HU-07's `offset`/`nextOffset` and its offset bounds and message.
5. "Stage without shipments" runs only in the `@empty-db` pass (lead decision from HU-09 practice); deployed smokes
   never run it.
6. MFE "Next 20" appends the next group under the rows already shown.

## Risks
- Staging smoke: two scenarios create 45 shipments each through the gateway (one operator sign-in and one token per
  fixture, 300 s timeout). If `hubx-gw-stg` still runs the production limits (120/min per user), the smoke may hit
  429; `memory.md` Pending asks to confirm `RATELIMIT_*` was raised there by hand (story 011).
- Low (qa-report): 1 uncalled vulnerability in a required hubx-api module; no HU-06 scenario sends a missing or expired
  token (401 verified by code reading; HU-01 "Expired session" covers the gateway behaviour).

## Also in this PR
- README: the stale line saying story 011 (gateway hardening) is not released now says it shipped in v0.8.0; release
  list updated.
- `docs/diagramas/04-flujos-aplicacion.md`: HU-06 route added.
- `hubx-gw/go.mod` tidied by backend-go (`65e3ce4`): `go.uber.org/mock v0.6.0` moved from `// indirect` to the direct
  require block, no version change, `go.sum` unchanged; pre-existing since v0.8.0 (story 011), not HU-06.
  `go -C hubx-gw build ./...` clean, `go -C hubx-gw test ./...` all `ok` (backend-go, rerun by hubx-lead).
- `backlog/backlog.md` HU-06 status; `memory.md` decisions, lessons and Pending (story 011's stale pending item reduced
  to the open staging-limits check).

## Checklist
- [x] Every backlog scenario has a test (six scenarios verbatim + one `@e2e` literal copy of "Filter by stage")
- [x] No secrets, no cross-service imports, MFE only via /api
- [x] Only my own paths changed (one commit per agent delivery, each inside its zone)
- [x] Backlog status updated for this story only

<details><summary>git diff --stat (release...story branch, before the closing commit)</summary>

```
 backlog/backlog.md                                 |   2 +-
 contracts/hu06-list-by-stage.md                    | 108 +++++++
 hubx-api/cmd/api/main.go                           |   5 +
 .../shipment/mocks/stage_list_handler_mock.go      |  57 ++++
 .../handlers/shipment/stage_list_handler.go        | 120 ++++++++
 .../shipment/test/stage_list_handler_test.go       | 171 +++++++++++
 .../shipment/mocks/stage_list_repository_mock.go   |  57 ++++
 hubx-api/internal/shipment/stage_list.go           |  99 +++++++
 hubx-api/internal/shipment/stage_list_postgres.go  |  45 +++
 .../internal/shipment/stage_list_repository.go     |  12 +
 hubx-api/internal/shipment/test/stage_list_test.go | 197 +++++++++++++
 hubx-bender/features/HU06_list-by-stage.feature    |  56 ++++
 .../features/steps/HU06_list-by-stage.steps.ts     | 326 +++++++++++++++++++++
 .../features/steps/HU07_view-assigned.steps.ts     |   8 +-
 .../features/steps/HU09_stage-counts.steps.ts      |   9 +-
 hubx-bender/features/steps/common.steps.ts         |  23 ++
 hubx-mfe/src/App.tsx                               |   9 +
 .../features/stage-list/ShipmentsByStage.test.tsx  | 185 ++++++++++++
 .../src/features/stage-list/ShipmentsByStage.tsx   | 168 +++++++++++
 .../stage-list/ShipmentsByStageContainer.tsx       |  14 +
 hubx-mfe/src/pages/Dashboard.test.tsx              |  22 ++
 hubx-mfe/src/pages/Dashboard.tsx                   |  10 +
 hubx-mfe/src/pages/ShipmentsByStage.tsx            |  23 ++
 hubx-mfe/src/services/stageListService.test.ts     | 155 ++++++++++
 hubx-mfe/src/services/stageListService.ts          |  95 ++++++
 specs/006-list-by-stage/plan.md                    |  94 ++++++
 specs/006-list-by-stage/qa-report.md               | 157 ++++++++++
 specs/006-list-by-stage/spec.md                    | 178 +++++++++++
 specs/006-list-by-stage/tasks.md                   |  66 +++++
 29 files changed, 2455 insertions(+), 16 deletions(-)
```
The closing commit adds `specs/006-list-by-stage/pr.md` and edits `README.md`, `memory.md`,
`docs/diagramas/04-flujos-aplicacion.md`, `backlog/backlog.md` and `tasks.md` (lead zone).
</details>

## Agent zones
`make agents-zones BASE=origin/release/v0.9.0-list-by-stage`, run by devops after the closing commit (the command is
denied to hubx-lead): `agent zones ok (origin/release/v0.9.0-list-by-stage..HEAD)`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
