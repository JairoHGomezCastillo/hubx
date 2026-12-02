# Tasks: List shipments by stage (HU-06)

**Input**: `specs/006-list-by-stage/spec.md`, `plan.md`, `contracts/hu06-list-by-stage.md`

**Tests**: mandatory (constitution V). The QA `red` batch MUST be accepted before any implementation task starts.

**Format**: `[ID] [P?] [Story?] [Agent] Description with file path`. Only hubx-lead marks `- [x]`, citing the evidence.

## Phase 1: Setup

- [x] T001 [LEAD] Confirm no migration is needed: `hubx-api/migrations/` holds only `0001_baseline_schema.sql`
  (`shipments.stage` CHECK on the six names, `created_at`, index `shipments_stage_created_at_idx`) — evidence:
  `git ls-files hubx-api/migrations` lists `0001_baseline_schema.sql` and `embed.go` only; CHECK line 24, index line 33

## Phase 2: Foundational - QA red (BLOCKING)

- [ ] T002 [QA] Write `hubx-bender/features/HU06_list-by-stage.feature` with the HU-06 Gherkin copied verbatim from
  `backlog/backlog.md` (six scenarios, Outline with `ground partner` and `customer`), plus exactly one `@e2e` scenario
  that is a literal copy of "Filter by stage"; tag "Stage without shipments" `@empty-db`
- [ ] T003 [QA] Write `hubx-bender/features/steps/HU06_list-by-stage.steps.ts`; move to `common.steps.ts` any sentence
  another story already defines ("they see an empty list" from HU-07, `no shipment exists in the stage "..."` from
  HU-09) without breaking HU-07/HU-09; 45-shipment Givens with their own timeout, one sign-in, one token; no seed
  codes, no absolute counts; `@e2e` When/Then only through the browser (`getByRole`/`getByLabel`, scoped to the
  "Shipments by stage" region)
- [ ] T004 [QA] Run the suite red (`make test-integration`) and record in `specs/006-list-by-stage/qa-report.md` the
  literal output proving every HU-06 failure is the missing route or view, with no undefined or ambiguous step and no
  other story regressing; add the OWASP API Top 10 checklist (API1, API3, API4, API5, API8 relevant)

## Phase 3: User Story 1 - List a stage, newest first, 20 at a time (P1)

- [ ] T005 [P] [US1] [API] Unit tests first in `hubx-api/internal/shipment/test/stage_list_test.go` (gomock
  `StageListRepository`): only operator; `PageSize+1` request and `nextOffset`; empty page message; repository error
  propagated; all six stages accepted
- [ ] T006 [US1] [API] `hubx-api/internal/shipment/stage_list.go`, `stage_list_repository.go` (`//go:generate`),
  `stage_list_postgres.go` (parameterized query, `ORDER BY created_at DESC, code DESC`); `go -C hubx-api generate ./...`
- [ ] T007 [P] [US1] [API] Handler tests first in `hubx-api/internal/handlers/shipment/test/stage_list_handler_test.go`
  (mocked `StageLister`): 200 body per contract, `weightKg` number, `createdAt` format, `nextOffset`, `message`
- [ ] T008 [US1] [API] `hubx-api/internal/handlers/shipment/stage_list_handler.go` with `RegisterStageList` on
  `GET /shipments`; wire in `hubx-api/cmd/api/main.go`
- [ ] T009 [P] [US1] [MFE] Tests first: `hubx-mfe/src/services/stageListService.test.ts` and
  `hubx-mfe/src/features/stage-list/ShipmentsByStage.test.tsx` (stage selector, table newest first, "Next 20",
  empty message)
- [ ] T010 [US1] [MFE] `stageListService.ts`, `features/stage-list/*`, `pages/ShipmentsByStage.tsx`, route
  `/shipments/by-stage` in `App.tsx`, operator-only dashboard link "Shipments by stage"

## Phase 4: User Story 2 - Unknown stage and roles without permission (P2)

- [ ] T011 [P] [US2] [API] Tests and implementation: role checked before stage and offset; `ErrUnknownStage` -> 400
  `INVALID_STAGE` with `validStages` (six, journey order); 403 `FORBIDDEN` "You do not have permission to see that
  list" with no data; bad offset 400 `INVALID_REQUEST`
- [ ] T012 [P] [US2] [MFE] Show the API's messages for 403 and 400 (with the valid stages) and no table

## Phase 5: Verify and close

- [ ] T013 [QA] Verify: `make test-integration` green (both passes, HU-06 `@e2e` included), `go -C hubx-api test ./...`,
  `go -C hubx-gw test ./...`, `npm --prefix hubx-mfe run test`, `gosec ./...` (both modules), `govulncheck`; OWASP
  table with evidence in `qa-report.md`
- [ ] T014 [LEAD] `speckit.analyze`; record deviations here and in `pr.md`
- [ ] T015 [LEAD] Backlog status, `memory.md` (decisions, lessons, Pending), README (HU-06 and the stale story 011
  line), `docs/diagramas` if routes changed; `pr.md`; push the story branch and open the PR to
  `release/v0.9.0-list-by-stage`

## Not in scope

- [OPS] Deploy validation (lead step 6d): skipped by human decision. No CI, compose or Makefile change is planned.
- [GW] No gateway change.
