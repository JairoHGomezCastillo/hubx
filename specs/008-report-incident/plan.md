# Implementation Plan: Report an incident

**Branch**: `008-report-incident` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md) | **Contract**:
[`contracts/hu08-report-incident.md`](../../contracts/hu08-report-incident.md)

**Release branch**: `release/v0.10.0-report-incident`

## Summary

The assigned ground partner reports an incident (trimmed description of 1-500 characters) on a shipment in Assigned to
partner or Out for delivery through `POST /api/shipments/{code}/incidents`. The incident is stored in a new append-only
`incidents` table (migration `0003_incidents.sql`), outside the ledger of updates; the stage does not change. The MFE adds
a "Report incident" action to each row of the HU-07 assigned shipments list.

## Technical Context

- hubx-api: Go (go.work toolchain 1.27.4), stdlib `net/http`, pgx v5 through `database/sql`, gomock. No new dependency.
- hubx-gw: no change (flat 401 is the default for this route; perimeter and limits unchanged).
- hubx-mfe: React + TypeScript strict + Vite, Vitest. No new dependency.
- hubx-bender: Cucumber + Playwright. No new dependency.
- Storage: PostgreSQL, new migration `0003_incidents.sql` (0002 stays reserved for `0002_seed_ledger`; the runner applies
  versions in order and does not need them contiguous).

## Constitution Check

| Principle | How this plan complies |
|---|---|
| I. Immutable ledger | Incidents are not updates: they do not enter the chain, carry no fingerprint and are not read through `LedgerRepository` (human decision Q1). The `incidents` table rejects UPDATE/DELETE with a trigger, like `updates`. HU-05 and HU-10 are untouched. |
| II. Gateway | The MFE calls `/api/shipments/{code}/incidents` through the gateway; the API validates the JWT and the shared secret itself. No gateway change. |
| III. Stack | No new dependency. Migration in plain SQL with the existing runner. |
| IV. Modular design | New domain package `internal/incident` (no `net/http`) with `Reporter` service, repository interface and Postgres implementation, sentinel errors; handlers in `internal/handlers/incident` with `Register(mux, ...)`; `test/` and generated `mocks/` in both. Constructor injection, wiring in `cmd/api/main.go`. |
| V. Test-first | qa-seguridad writes `HU08_report-incident.feature` (backlog Gherkin verbatim + one `@e2e` literal copy of "Valid incident at each accepted stage") and its steps in red before any code. Go and MFE unit tests are written first by their agents. |
| VI. Security | Parameterized queries; role and object-level checks from the JWT; one 403 for unknown and foreign shipments; body and description bounded; gosec and govulncheck clean. |
| VII. Language | Code, messages and artifacts in English, with the glossary terms. |

## Design

### Domain `internal/incident`

- `Reporter.Report(ctx, principal, code, input) (Incident, error)`; `input` carries the raw description and a flag
  for a body that could not be decoded, so body errors are reported after responsibility (contract validation order).
- Order: role is `ground partner` else `ErrNotResponsible` → shipment by code (nil → `ErrNotResponsible`) → assigned
  partner equals `principal.UserID` else `ErrNotResponsible` → stage `Delivered` → `ErrShipmentDelivered` → stage not in
  {Assigned to partner, Out for delivery} → `ErrNotResponsible` → body invalid → `ErrInvalidRequest` → trim, empty →
  `ErrDescriptionRequired`, `utf8.RuneCountInString > 500` → `ErrDescriptionTooLong`, contains U+0000 →
  `ErrInvalidRequest` → `Repository.Record`.
- `Repository.Record(ctx, NewIncident{ShipmentID, AuthorID, Description})` runs one transaction: `SELECT stage,
  assigned_partner_id FROM shipments WHERE id = $1 FOR SHARE`, re-checks partner and stage (returns the same sentinels),
  `INSERT ... RETURNING reported_at`, reads the author's name and role, commits. Returns the stored incident with the
  stage read under the lock.
- The package declares its own small interfaces for what it reads (shipment by code); the existing
  `shipment.ShipmentRepository` Postgres implementation satisfies the lookup. `reported_at` is truncated to microseconds
  when rendered (PostgreSQL precision).

### Handler `internal/handlers/incident`

- `Register(mux, requireAuth, reporter, principalSource)` mounts `POST /shipments/{code}/incidents` behind
  `RequireAuth` (flat 401). `http.MaxBytesReader` 16 KiB; `json.Decoder` into `struct{ Description *string }`.
- Sentinels map to the contract table; unknown errors log with `slog` and answer 500 `INTERNAL_SERVER_ERROR`.

### Migration `hubx-api/migrations/0003_incidents.sql`

As in the contract: table, index, `incidents_are_immutable()` function and `incidents_immutable` trigger.

### MFE

- `services/incidentService.ts`: `reportIncident(code, description)` through the existing HTTP client (`/api`).
- `features/incidents/ReportIncident.tsx` (+ container): a form with a "Description" textarea, an "n/500" counter that
  counts trimmed code points (`[...text.trim()].length`), a "Report incident" submit; shows the API message on error and,
  on success, "Incident recorded" with author name and date; the description is rendered as text.
- `features/assigned-shipments/AssignedShipments.tsx`: each row gets a "Report incident" button opening the form for
  that shipment (scoped to the row's region for `@e2e` locators). Existing HU-07 tests stay; new ones are added.

### hubx-bender

- `features/HU08_report-incident.feature`: the backlog scenarios verbatim, plus one `@e2e` that is the literal copy of
  "Scenario Outline: Valid incident at each accepted stage" (both examples) driven through the MFE.
- Givens create their own shipment through the gateway (create → In flight → At destination airport → assign → Out for
  delivery → Delivered as needed), with their own Cucumber timeout; no seed codes, no absolute counts.
- Shared sentences ("the shipment keeps its stage", "<who> has signed in", "a ground partner to whom the shipment was
  not assigned") are reused from `common.steps.ts` or moved there; never duplicated.
- "The incident is not recorded": always checks the rejection status and that the reply holds no incident; on the
  local stack only, also counts the shipment's `incidents` rows through psql (like `features/support/tamper.ts`),
  enabled by `BENDER_DB_CHECKS=1`, which only `scripts/test-integration.sh` sets. Deployed smoke never sets it (human
  decision Q4; lead interpretation of "tag them": a guarded capability instead of a tag, so staging still runs every
  rejection scenario).

### devops

- `scripts/test-integration.sh`: `TRUNCATE incidents, updates, shipments;` (the new foreign key would make the current
  statement fail) and export `BENDER_DB_CHECKS=1` for both Cucumber passes. No change to `deploy.yml`: its "Migrations"
  step already applies `0003` on staging and production.
- Deploy validation (lead step 6d) is skipped by human decision; staging deploys and smoke-tests on merge.

## Test strategy

| Level | Owner | What |
|---|---|---|
| Domain unit (`internal/incident/test`) | backend-go | every branch of the validation order, trimming, 500/501 code points with multibyte text, whitespace-only, U+0000, repository errors; gomock |
| Repository (`internal/incident/test`) | backend-go | transaction, lock re-check and insert through a mocked DB interface, same pattern as `internal/ledger` (`ledger.NewDB` + `mocks/postgres_mock.go`) |
| Handler unit (`internal/handlers/incident/test`) | backend-go | status/body per sentinel, body limit, malformed JSON after responsibility, 201 body |
| Migration (`internal/migrate/test`) | backend-go | `0003` loads and sorts after `0001` |
| MFE unit (Vitest) | frontend-react | counter, validation messages, success view, row action in HU-07 list, service call path |
| Acceptance (Cucumber) | qa-seguridad | every backlog scenario through the gateway + `@e2e` in the browser, `make test-integration` |
| Security | qa-seguridad | gosec, govulncheck (both services), OWASP API Top 10 review in `qa-report.md` |

## Project structure (new or changed)

```text
contracts/hu08-report-incident.md                       (lead)
hubx-api/migrations/0003_incidents.sql                  (backend-go)
hubx-api/internal/incident/{incident,errors,reporter,repository,postgres}.go, test/, mocks/   (backend-go)
hubx-api/internal/handlers/incident/{handler,register}.go, test/, mocks/                    (backend-go)
hubx-api/cmd/api/main.go                                (backend-go, wiring)
hubx-mfe/src/services/incidentService(.test).ts         (frontend-react)
hubx-mfe/src/features/incidents/*                       (frontend-react)
hubx-mfe/src/features/assigned-shipments/*              (frontend-react)
hubx-bender/features/HU08_report-incident.feature, steps/HU08_report-incident.steps.ts, steps/common.steps.ts, support/*  (qa-seguridad)
scripts/test-integration.sh                             (devops)
```
