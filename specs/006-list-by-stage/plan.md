# Implementation Plan: List shipments by stage (HU-06)

**Branch**: `006-list-by-stage` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)
**Release branch**: `release/v0.9.0-list-by-stage` | **Contract**: [`contracts/hu06-list-by-stage.md`](../../contracts/hu06-list-by-stage.md)

## Summary

Operator-only, read-only paged list of the shipments whose current stage is the requested one, newest first, 20 per
page with `offset`/`nextOffset` (HU-07 convention). One parameterized query on the `shipments.stage` projection with the
existing index `shipments_stage_created_at_idx (stage, created_at DESC)`. No migration, no gateway change. A new MFE
view reachable from the operator's dashboard.

## Technical Context

- **hubx-api**: Go 1.27.4, stdlib `net/http` `ServeMux`, `database/sql` + pgx (approved), gomock (`go tool mockgen`).
- **hubx-gw**: unchanged. The generic `/api/*` proxy already forwards `GET /api/shipments`; story 011's limits apply.
- **hubx-mfe**: React + TypeScript strict + Vite, Vitest + Testing Library.
- **hubx-bender**: Cucumber 13.3 + Playwright 1.65 + tsx; `make test-integration` (pass 1 `not @empty-db`, pass 2
  `@empty-db` after `TRUNCATE updates, shipments`).
- **Storage**: PostgreSQL, `shipments` from `0001_baseline_schema.sql` (`stage` CHECK on the six names, `created_at`,
  index line 33). **No migration** (`hubx-api/migrations/` holds only `0001`).
- **New dependencies**: none (Go or npm).

## Constitution Check

| Principle | How the plan complies |
|---|---|
| I Ledger | Read-only; reads the `shipments.stage` projection, never the ledger, writes nothing (FR-010). |
| II Gateway | MFE calls `/api/shipments` on the gateway only; API keeps its own JWT validation (`RequireAuth`) and shared secret. |
| III Stack | stdlib + existing driver; no new dependency. |
| IV Modular | Domain `internal/shipment` (`stage_list.go`, `stage_list_repository.go`, `stage_list_postgres.go`, no `net/http`); handler `internal/handlers/shipment/stage_list_handler.go` with `RegisterStageList`; `test/` and generated `mocks/`; constructor injection returning interfaces; sentinel errors mapped in the handler; slog JSON. |
| V Test-first | QA red first (feature verbatim + one `@e2e` literal copy of "Filter by stage"); unit TDD in `test/` with gomock. |
| VI Security | Role from validated JWT (403 before any query, no data in refusal); `stage` checked against the closed list and bound as a parameter; fixed page size and bounded offset; gateway limits unchanged. |
| VII Language | English everywhere; glossary terms (shipment, stage). |

## Design

### API (backend-go)

- Domain `hubx-api/internal/shipment/stage_list.go`:
  - `StageLister` interface: `List(ctx, principal Principal, stage string, offset int) (StagePage, error)`;
    constructor `NewStageLister(repo StageListRepository) StageLister`.
  - `StagePage{Stage Stage; Shipments []StageShipment; NextOffset *int; Message *string}`;
    `StageShipment{Code, Stage, Origin, Destination, Flight, WeightKg string-literal, CreatedAt time.Time}`.
  - `JourneyStages()` (or an exported ordered slice) with the six stages in journey order, reused for `validStages`.
  - Order of checks: role != operator -> `ErrNoPermission` (reuse HU-07's sentinel); stage not in the six exact names
    -> new `ErrUnknownStage`; offset out of `[0, MaxOffset]` -> `ErrInvalidOffset` (reuse). Ask the repository for
    `PageSize+1` rows to compute `nextOffset`; empty page -> `Message = "There are no shipments in that stage"`.
- Repository `hubx-api/internal/shipment/stage_list_repository.go` (`//go:generate` mockgen) and
  `stage_list_postgres.go`: `SELECT code, stage, origin, destination, flight, weight_kg::text, created_at FROM shipments
  WHERE stage = $1 ORDER BY created_at DESC, code DESC LIMIT $2 OFFSET $3`.
- Handler `hubx-api/internal/handlers/shipment/stage_list_handler.go`: `RegisterStageList(mux, requireAuth, lister,
  principals)` mounting `GET /shipments` (coexists with `POST /shipments`); parse `offset` like HU-07 (digits only,
  invalid -> -1 so the role is checked first); map `ErrNoPermission` 403, `ErrUnknownStage` 400 with `validStages`,
  `ErrInvalidOffset` 400, others 500 with slog. JSON per contract (`weightKg` number, `createdAt` RFC 3339 micro UTC).
- Wiring in `hubx-api/cmd/api/main.go`.

### MFE (frontend-react)

- `src/services/stageListService.ts` (+ test): `GET /api/shipments?stage=<encoded>&offset=<n>` through the existing
  HTTP client; typed responses and errors (403, 400 `INVALID_STAGE` with `validStages`, 401).
- `src/features/stage-list/` (`ShipmentsByStage.tsx`, container, test) and `src/pages/ShipmentsByStage.tsx`; route
  `/shipments/by-stage` in `App.tsx`; operator-only dashboard link "Shipments by stage" (HU-09 pattern).
- View: a `region` named "Shipments by stage" with a labelled stage selector ("Stage", the six stages) and a "Show
  shipments" button; a table (code, stage, origin, destination, flight, weight, created) newest first; a "Next 20"
  button while `nextOffset` is not null; the API's message for an empty group; the API's messages for 403/400 (with the
  valid stages). Interface text in English.

### Acceptance tests (qa-seguridad)

- `hubx-bender/features/HU06_list-by-stage.feature`: the six backlog scenarios verbatim; one `@e2e` scenario that is
  a literal copy of "Filter by stage"; "Stage without shipments" tagged `@empty-db` (spec clarification).
- Data rules (staging and shared DB): no seed codes; assertions only on shipments the scenario creates (they are the
  most recently created, so they head the list) or on a baseline read from a real endpoint; never absolute counts.
  "Continuing past the last shipment": continue from the stage's real end (page until `nextOffset` is null, or offset =
  the `Created` total read from HU-09's count), never a constant.
- Step reuse: "an operator has signed in"/"a <role> has signed in" (common), `no shipment exists in the stage "..."`
  (HU-09: move to `common.steps.ts` if needed), "they see an empty list" (HU-07: move to `common.steps.ts` and make it
  dispatch per story, as `they are told that no shipment exists with that code` does). No duplicate step text.
- The two Givens that create 45 shipments get their own Cucumber timeout (HU-07 #44, HU-09 #53 precedent). The 45
  creations use one operator sign-in and one token, and must stay within story 011's limits wherever the suite runs
  (the integration run raises them; do not weaken the gateway).

## Risks

- Staging smoke with 45 + 45 creations against the deployed gateway's limits (120 requests/min per user, 10
  sign-ins/min per email) unless the staging limits were raised (story 011 Pending in `memory.md`). Mitigation for QA:
  the 45-shipment fixture signs in once and creates the 45 with that one token (not one sign-in per shipment, as
  `prepareShipment` does); the residual risk is flagged to the human in `pr.md`.
- A stable tie-break is needed because several shipments can share `created_at` (same transaction instant).

## Deployment validation

Skipped by human decision for this story; staging is deployed and smoke-tested automatically when the PR is merged.
