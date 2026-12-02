# QA report: HU-06 List shipments by stage

Branch: `006-list-by-stage` | Phase: `red` (2026-12-02) | Status: red for the right reason; verify pending.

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

## Findings

None yet (red phase).
