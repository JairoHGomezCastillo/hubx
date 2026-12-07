# Tasks: Report an incident (HU-08)

**Input**: [spec.md](spec.md), [plan.md](plan.md), [`contracts/hu08-report-incident.md`](../../contracts/hu08-report-incident.md)

Only hubx-lead marks a task `- [x]`, citing the agent's evidence.

## Phase 1: Red (qa-seguridad)

- [ ] T001 [QA] `hubx-bender/features/HU08_report-incident.feature`: backlog HU-08 Gherkin verbatim, plus one `@e2e`
  literal copy of "Scenario Outline: Valid incident at each accepted stage" (both examples).
- [ ] T002 [QA] `hubx-bender/features/steps/HU08_report-incident.steps.ts`: Givens build their own shipment through the
  gateway with their own timeout; shared sentences reused or moved to `common.steps.ts`; "the incident is not recorded"
  checks the rejection and no incident in the reply, plus a psql count only when `BENDER_DB_CHECKS=1`.
- [ ] T003 [QA] `@e2e` steps drive the MFE (assigned shipments → "Report incident" → form) by role and label, scoped
  to the row region; no direct API call in `@e2e` steps beyond fixtures.
- [ ] T004 [QA] Run the suite: HU-08 scenarios red for the right reason (route missing → 404/405, UI action missing),
  every other scenario green, no undefined or ambiguous step.

## Phase 2: Implementation (parallel, no shared files)

- [ ] T005 [API] `hubx-api/migrations/0003_incidents.sql` (table, index, immutability trigger) and a migrate test that
  it loads after 0001.
- [ ] T006 [API] `hubx-api/internal/incident`: types, sentinels, `Reporter` (validation order of the contract),
  `Repository` + Postgres implementation (transaction, `FOR SHARE` re-check); `test/` written first; `mocks/` generated.
- [ ] T007 [API] `hubx-api/internal/handlers/incident`: handler and `Register`; `test/` first; `mocks/` generated.
- [ ] T008 [API] Wiring in `hubx-api/cmd/api/main.go` behind `RequireAuth`.
- [ ] T009 [API] `go -C hubx-api generate ./...`, `go -C hubx-api test ./...`, `go -C hubx-api vet ./...`, `gosec`.
- [ ] T010 [MFE] `incidentService` with tests (path `/api/shipments/{code}/incidents`, error mapping).
- [ ] T011 [MFE] `ReportIncident` form with tests (trimmed code-point counter, messages, success view, text rendering).
- [ ] T012 [MFE] "Report incident" action on each HU-07 row with tests; existing HU-07 tests unchanged.
- [ ] T013 [MFE] `npm --prefix hubx-mfe run test`, `lint`, `build`.
- [ ] T014 [OPS] `scripts/test-integration.sh`: `TRUNCATE incidents, updates, shipments;` and `BENDER_DB_CHECKS=1` for
  both passes. No `deploy.yml` change (its Migrations step applies 0003).

## Phase 3: Verify (qa-seguridad)

- [ ] T015 [QA] `make test-integration`: all scenarios green (both passes), HU-08 API and `@e2e`.
- [ ] T016 [QA] `gosec` and `govulncheck` on hubx-api and hubx-gw; OWASP API Top 10 review.
- [ ] T017 [QA] `specs/008-report-incident/qa-report.md` with literal evidence.

## Phase 4: Close (hubx-lead)

- [ ] T018 analyze: spec vs plan vs tasks vs code; deviations recorded in `pr.md`.
- [ ] T019 backlog status, `memory.md` (decisions, lessons, pending; reserve migration 0003), README/docs.
- [ ] T020 `make agents-zones`, `pr.md`, push `008-report-incident`, PR into `release/v0.10.0-report-incident`.

Deploy validation (lead step 6d) is skipped by human decision.
