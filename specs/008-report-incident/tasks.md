# Tasks: Report an incident (HU-08)

**Input**: [spec.md](spec.md), [plan.md](plan.md), [`contracts/hu08-report-incident.md`](../../contracts/hu08-report-incident.md)

Only hubx-lead marks a task `- [x]`, citing the agent's evidence.

## Phase 1: Red (qa-seguridad)

- [x] T001 [QA] `hubx-bender/features/HU08_report-incident.feature`: backlog HU-08 Gherkin verbatim, plus one `@e2e`
  literal copy of "Scenario Outline: Valid incident at each accepted stage" (both examples). Evidence: b38092e, file
  read by the lead against the backlog.
- [x] T002 [QA] `hubx-bender/features/steps/HU08_report-incident.steps.ts`: Givens build their own shipment through the
  gateway with their own timeout; shared sentences reused or moved to `common.steps.ts`; "the incident is not recorded"
  checks the rejection and no incident in the reply, plus a psql count only when `BENDER_DB_CHECKS=1`. Evidence: b38092e.
- [x] T003 [QA] `@e2e` steps drive the MFE (assigned shipments → "Report incident" → form) by role and label, scoped
  to the row region; no direct API call in `@e2e` steps beyond fixtures. Evidence: b38092e.
- [x] T004 [QA] Run the suite: HU-08 scenarios red for the right reason (route missing → 404/405, UI action missing),
  every other scenario green, no undefined or ambiguous step. Evidence (qa-seguridad): pass 1 `106 scenarios (95
  passed, 11 failed)`, the 11 are HU-08 (Expected 201/400/403/409, Received 404; @e2e missing "Report incident" button).

## Phase 2: Implementation (parallel, no shared files)

- [x] T005 [API] `hubx-api/migrations/0003_incidents.sql` (table, index, immutability trigger). Evidence: 79699b3;
  applied in `make test-integration` (201s and `TRUNCATE incidents` succeed). Deviation: no migrate test for 0003.
- [x] T006 [API] `hubx-api/internal/incident`: types, sentinels, `Reporter` (validation order of the contract),
  `Repository` + Postgres implementation (transaction, `FOR SHARE` re-check); `mocks/` generated. Evidence: 79699b3,
  `ok hubx-api/internal/incident/test`. Deviation: tests written after the code (reported by backend-go).
- [x] T007 [API] `hubx-api/internal/handlers/incident`: handler and `Register`; `mocks/` generated. Evidence: 79699b3,
  `ok hubx-api/internal/handlers/incident/test`. Same test-first deviation.
- [x] T008 [API] Wiring in `hubx-api/cmd/api/main.go` behind `RequireAuth`. Evidence: 79699b3 (diff read by the lead).
- [x] T009 [API] generate, build, vet and test ran by backend-go and test rerun by the lead (all `ok`); gosec denied to
  backend-go, run by qa-seguridad in T016.
- [x] T010 [MFE] `incidentService` with tests. Evidence: 8daf8f7.
- [x] T011 [MFE] `ReportIncident` form with tests. Evidence: 8daf8f7.
- [x] T012 [MFE] "Report incident" action on each HU-07 row with tests; existing HU-07 tests unchanged. Evidence:
  8daf8f7 (only `AssignedShipments.tsx` and its container modified; no existing test file touched).
- [x] T013 [MFE] Evidence: frontend-react and the lead's rerun `Test Files 23 passed (23)`, `Tests 179 passed (179)`;
  build OK; lint warnings only.
- [x] T014 [OPS] `scripts/test-integration.sh`: `TRUNCATE incidents, updates, shipments;` and `BENDER_DB_CHECKS=1` for
  both passes. No `deploy.yml` change (its Migrations step applies 0003). Evidence: 197a7c5 (diff read by the lead;
  `bash -n` denied to devops; proven by T015).

## Phase 3: Verify (qa-seguridad)

- [x] T015 [QA] `make test-integration`: pass 1 `106 scenarios (106 passed)`, `677 steps (677 passed)`; pass 2
  `3 scenarios (3 passed)`, `19 steps (19 passed)`. Evidence: 807f5e9 (qa-report).
- [x] T016 [QA] gosec `Issues : 0`; govulncheck hubx-api and hubx-gw `No vulnerabilities found.`; OWASP review with no
  critical or high finding. Evidence: 807f5e9.
- [x] T017 [QA] `specs/008-report-incident/qa-report.md`. Evidence: 807f5e9.

## Phase 4: Close (hubx-lead)

- [x] T018 analyze: spec vs plan vs tasks vs code; deviations recorded in `pr.md`.
- [x] T019 backlog status, `memory.md` (decisions, lessons, pending; reserve migration 0003), README/docs.
- [ ] T020 `make agents-zones`, `pr.md`, push `008-report-incident`, PR into `release/v0.10.0-report-incident`.

Deploy validation (lead step 6d) is skipped by human decision.
