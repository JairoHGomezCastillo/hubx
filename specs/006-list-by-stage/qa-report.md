# QA report: HU-06 List shipments by stage

Branch: `006-list-by-stage` | Phase: `verify` (2026-12-02) | Status: ok, no open findings. The red-phase record follows the verify section.

## Verify evidence (2026-12-02, API ee8adf6, MFE b2edf60)

| Command | Date | Literal result |
|---|---|---|
| `make test-integration`, pass 1 (`cucumber-js --tags not @empty-db`) | 2026-12-02 | `1 hook (1 passed)` / `95 scenarios (95 passed)` / `599 steps (599 passed)` |
| `make test-integration`, pass 2 (`cucumber-js --tags @empty-db`) | 2026-12-02 | `1 hook (1 passed)` / `3 scenarios (3 passed)` / `19 steps (19 passed)` |
| `go -C hubx-api test ./...` | 2026-12-02 | every package `ok` (shipment, handlers/shipment, ledger, evidence, auth, config, migrate, health), none FAIL; results `(cached)` |
| `go -C hubx-gw test ./...` | 2026-12-02 | `ok hubx-gw/internal/config/test`, `middleware/test`, `proxy/test`, `ratelimit/test`, `server/test` (not cached) |
| `npm --prefix hubx-mfe run test` | 2026-12-02 | not run by QA (not an allowed command); lead reported `Test Files 20 passed (20)`, `Tests 154 passed (154)` |
| `gosec ./hubx-api/... ./hubx-gw/...` | 2026-12-02 | `Files : 89`, `Lines : 8692`, `Nosec : 2`, `Issues : 0` |
| `govulncheck -C hubx-api ./...` | 2026-12-02 | `No vulnerabilities found.` plus the note "1 vulnerability in modules you require, but your code doesn't appear to call these vulnerabilities" (not reachable; module not identified, `-show verbose` was not run) |
| `govulncheck -C hubx-gw ./...` | 2026-12-02 | `No vulnerabilities found.` |

Notes: `gosec -quiet` printed nothing, so the summary comes from the non-quiet run. `Nosec : 2` are pre-existing
annotations; I did not check whether they belong to HU-06 files. Cached API unit results are keyed by content, so they
correspond to the current sources.

### Gherkin coverage (verify)

| Scenario | Feature line | Level | Result |
|---|---|---|---|
| Filter by stage | 6 | API | pass |
| Filter by stage (`@e2e`) | 14 | browser | pass |
| More shipments than fit in one group | 21 | API | pass |
| Stage without shipments (`@empty-db`, pass 2) | 29 | API | pass |
| Continuing past the last shipment | 36 | API | pass |
| Stage that does not exist | 42 | API | pass |
| Role without permission to list shipments (x2) | 55, 56 | API | pass |

Regression: pass 1 covers `health.feature` and every earlier story (API and `@e2e`): 95/95 passed. No scenario was
edited in verify.

### Contract check by reading the code

- Validation order, `stage_list.go:60-79`: role (`ErrNoPermission`) -> stage exact and case-sensitive
  (`ErrUnknownStage`) -> offset 0..`MaxOffset` (`ErrInvalidOffset`). `stage_list_handler.go:54-59` returns 401 before
  any of them; `:78-97` maps them to 403 `FORBIDDEN`, 400 `INVALID_STAGE` (with `validStages`, six, journey order),
  400 `INVALID_REQUEST`. Each refusal body is built without a `shipments` field.
- Parameterized query, `stage_list_postgres.go:19-25`: `WHERE stage = $1 ... LIMIT $2 OFFSET $3`, args passed to
  `QueryContext`, no string concatenation. Order `created_at DESC, code DESC` (deterministic ties).
- Page size: the domain asks the repository for `PageSize+1` and trims to `PageSize` (`stage_list.go:81-91`); the
  20-item assertion is the scenario at line 21.
- Offset parsing (`stage_list_handler.go:66-74`): non-digit or overflow becomes -1, rejected as 400 after the role and
  stage checks.
- Response items expose only `code, stage, origin, destination, flight, weightKg, createdAt`
  (`stage_list_handler.go:20-28`): no customer or ledger data.

## OWASP API Security Top 10 (2023), verify result

| Category | Test or evidence | Result |
|---|---|---|
| API1 Broken object level authorization | Operator lists any shipment by rule; ground partner and customer get 403 (feature lines 55, 56 pass); refusal has no `shipments` (handler `:78-97`) | pass |
| API2 Broken authentication | Route wrapped in `requireAuth` (`stage_list_handler.go:51`); handler rejects an empty principal with 401 (`:55-59`). No HU-06 scenario sends a missing or expired token and I did not call the route without a token | verified by reading only, not by an executed test |
| API3 Excessive data exposure | Fixed response struct with seven fields (`:20-28`); refusals carry only `error`, `message` (and `validStages`) | pass |
| API4 Unrestricted resource consumption | Page 20 asserted by scenario line 21; offset capped at `MaxOffset` (`stage_list.go:77`); gateway rate limit from story 011 (its scenarios pass in the suite). The value of `MaxOffset` was not read | pass (constant not read) |
| API5 Broken function level authorization | Role checked first (`stage_list.go:61-63`); 403 scenarios pass | pass |
| API6 Sensitive business flows | Read-only route | not applicable |
| API7 SSRF | No outbound request | not applicable |
| API8 Security misconfiguration | No stack trace in `INVALID_STAGE`; unexpected errors give a generic 500 and are logged with `slog` (`:95-96`); `gosec` `Issues : 0`; `govulncheck` clean (see unreachable-module note) | pass |
| API9 Improper inventory management | One new route, documented in `contracts/hu06-list-by-stage.md`; gateway unchanged | not applicable |
| API10 Unsafe consumption of APIs | No third-party API | not applicable |

Boundaries: `stage_list_handler.go` imports only `hubx-api/internal/shipment`; I did not run an import audit across
the MFE or the gateway, and `tasks.md` records no gateway change. The `@e2e` scenario drives the browser through the
MFE (it passed). Ledger tamper test: not applicable, HU-06 is read-only and writes no update.

## Findings

None. Two observations, neither a finding: the unreachable module vulnerability reported by
`govulncheck -C hubx-api` (owner `backend-go`, low; identify it with `-show verbose` before release) and the API2 gap
above (no executed 401 test on this route, low; owner `qa-seguridad` only if the lead wants a backlog scenario, none
added here).

# Red phase record

## Red evidence

Command: `make test-integration` (stack rebuilt from the branch; `GET /api/shipments` has no handler yet).

Pass 1 (`cucumber-js --tags not @empty-db`), literal summary:

```
1 hook (1 passed)
95 scenarios (88 passed, 7 failed)
599 steps (587 passed, 5 skipped, 7 failed)
```

Pass 2 (`cucumber-js --tags @empty-db`, after `TRUNCATE shipments, updates`): 3 scenarios, 1 failed. Its HU-06 failure
(`Stage without shipments`) is the same missing route; the other two are HU-09's `@empty-db` scenarios and pass. No
step is reported `Undefined` or `Ambiguous` in either pass. Every failing scenario is an HU-06 one; the 88 passing
scenarios in pass 1 include every earlier story (API and `@e2e`), HU-07 and HU-09 included after moving two shared steps.

Failure reasons (all HU-06):

| # | Scenario (feature line) | Kind | Failing step | Literal reason |
|---|---|---|---|---|
| 1 | Filter by stage (6) | API | `Then they see only the shipments in that stage` | `Expected: 200 / Received: 405` (route missing) |
| 2 | Filter by stage, `@e2e` (14) | browser | `When the operator asks to see the shipments in the stage "In flight"` | `operator dashboard link "Shipments by stage" (missing MFE view)`, `Expected: visible ... element(s) not found` |
| 3 | More shipments than fit in one group (21) | API | `Then they see the 20 most recent` | `Expected: 200 / Received: 405` |
| 4 | Stage without shipments (29, pass 2) | API | `Then they see an empty list` | `Expected: 200 / Received: 405` |
| 5 | Continuing past the last shipment (36) | API | `Then they see an empty list` | `Expected: 200 / Received: 405` |
| 6 | Stage that does not exist (42) | API | `Then they are told that this stage does not exist` | `Expected: 400 / Received: 405` |
| 7 | Role without permission, ground partner (55) | API | `Then they are told they do not have permission to see that list` | `Expected: 403 / Received: 405` |
| 8 | Role without permission, customer (56) | API | same | `Expected: 403 / Received: 405` |

The fixtures (Givens) of every scenario ran to completion before the failing step: 45 shipments created through the
gateway with one operator token, the "different stages" fixture with one operator token, and the real end of the stage
read from `GET /api/shipments/stage-counts`. So the failures are not fixture or step errors.

## Gherkin coverage

| Scenario | Feature line | Level | Result (red) |
|---|---|---|---|
| Filter by stage | 6 | API | fail: 405 |
| Filter by stage (`@e2e`, literal copy) | 14 | browser | fail: link missing |
| More shipments than fit in one group | 21 | API | fail: 405 |
| Stage without shipments (`@empty-db`) | 29 | API | fail: 405 |
| Continuing past the last shipment | 36 | API | fail: 405 |
| Stage that does not exist | 42 | API | fail: 405 |
| Role without permission to list shipments (x2) | 55, 56 | API | fail: 405 |

## Design notes for the tests

- Staging-safe: no `HBX-SEED-*` codes, no absolute counts of the table, no direct DB writes. Assertions use the
  shipments each scenario creates (newest, so they head a creation-desc list) or a value read from a real endpoint
  (`stage-counts` for the end of the stage in "Continuing past the last shipment").
- One operator sign-in per fixture (45 `POST /api/shipments` with one token; the "different stages" fixture advances
  shipments to In flight, At destination airport and Assigned to partner with the same token). The 45-shipment Givens
  have a 300 s Cucumber timeout, the "different stages" Given 180 s. Gateway limits are not weakened.
- Shared steps moved to `common.steps.ts`: `they see an empty list` (dispatches on the response URL, HU-06 and HU-07)
  and `no shipment exists in the stage "..."` (HU-06 and HU-09).
- `@e2e` expectations for `frontend-react`: operator dashboard link "Shipments by stage"; region "Shipments by stage"
  with a combobox "Stage", button "Show shipments", table with columns Code, Stage, Origin, Destination, Flight,
  Weight, Created (newest first), button "Next 20" when more exist. Located by role and label only.

## OWASP API Security Top 10 (2023) checklist

| Category | Relevance | Test or evidence planned | Result |
|---|---|---|---|
| API1 Broken object level authorization | Relevant: operator sees any shipment by rule; no object filter | Roles `ground partner` and `customer` get 403 on the list (scenario outline); a refusal has no `shipments` | pending-verify |
| API2 Broken authentication | Covered by HU-01 and the gateway | 401 without or with an expired token on the route | pending-verify (no HU-06 scenario; check manually in verify) |
| API3 Broken object property level authorization (excessive data exposure) | Relevant | Items expose only code, stage, origin, destination, flight, weightKg, createdAt (no customer); 403/400 carry no `shipments` | pending-verify |
| API4 Unrestricted resource consumption | Relevant | Page size fixed at 20 (`more shipments` scenario asserts exactly 20); offset bounded 0..100000 (400 `INVALID_REQUEST`); gateway 120 req/min | pending-verify |
| API5 Broken function level authorization | Relevant | 403 `FORBIDDEN` for ground partner and customer, role checked before `stage` and `offset` | pending-verify |
| API6 Unrestricted access to sensitive business flows | Not applicable: read-only, no business flow | - | n/a |
| API7 Server side request forgery | Not applicable: no outbound request | - | n/a |
| API8 Security misconfiguration | Relevant | Unknown stage 400 `INVALID_STAGE` lists `validStages`; no stack traces; gateway headers and CORS from story 011; `gosec`, `govulncheck` | pending-verify |
| API9 Improper inventory management | Not applicable: one new documented route (`contracts/hu06-list-by-stage.md`) | - | n/a |
| API10 Unsafe consumption of APIs | Not applicable: no third-party API consumed | - | n/a |

Also pending in verify: parameterized query for `stage` and `offset` (read `stage_list_postgres.go`), `gosec ./...`,
`govulncheck -C hubx-api ./...` and `-C hubx-gw ./...`, boundaries review (no imports between services, MFE only
through `/api`), full green `make test-integration` including the HU-06 `@e2e`.
