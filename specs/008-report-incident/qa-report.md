# QA report: HU-08 Report an incident

Branch: `008-report-incident` | Phase: `verify` (2026-12-06) | Status: ok, no open critical/high findings. Four low observations below.

Verified commits: red `b38092e` (qa-seguridad), API `79699b3` (backend-go), MFE `8daf8f7` (frontend-react), script `197a7c5` (devops). Contract: `contracts/hu08-report-incident.md`.

## Verify evidence (2026-12-06)

All commands were run by qa-seguridad in this session.

| Command | Literal result |
|---|---|
| `make test-integration`, pass 1 (`cucumber-js --tags not @empty-db`, `BENDER_DB_CHECKS=1`) | `1 hook (1 passed)` / `106 scenarios (106 passed)` / `677 steps (677 passed)` / `1m 57.080s` |
| `make test-integration`, pass 2 (`cucumber-js --tags @empty-db`, after `TRUNCATE TABLE`) | `1 hook (1 passed)` / `3 scenarios (3 passed)` / `19 steps (19 passed)` / `0m 1.833s` |
| Truncate step printed by the script | `Truncating incidents, updates and shipments tables...` then `TRUNCATE TABLE` |
| `gosec ./hubx-api/... ./hubx-gw/...` | `Files : 96`, `Lines : 9559`, `Nosec : 2`, `Issues : 0` (HU-06 had `Files : 89`, `Lines : 8692`, `Nosec : 2`, `Issues : 0`; the two `#nosec` count is unchanged, so HU-08 added none) |
| `govulncheck -C hubx-api ./...` | `No vulnerabilities found.` / `Your code is affected by 0 vulnerabilities.` / `This scan also found 0 vulnerabilities in packages you import and 1 vulnerability in modules you require, but your code doesn't appear to call these vulnerabilities.` |
| `govulncheck -C hubx-gw ./...` | `No vulnerabilities found.` |
| `go -C hubx-api test ./internal/incident/... ./internal/handlers/incident/... -v -count=1` | `ok hubx-api/internal/incident/test 0.475s`, `ok hubx-api/internal/handlers/incident/test 0.486s`, no FAIL (uncached) |
| `gofmt -l hubx-api/internal/incident hubx-api/internal/handlers/incident hubx-api/cmd/api` | DENIED: `[agent-guard:qa-seguridad] shell denied for 'gofmt -l ...' by .kiro/agents/qa-seguridad.json`. Formatting is not verified. |
| `npm --prefix hubx-mfe run test`, `go -C hubx-gw test`, full `go -C hubx-api test ./...` | not run in this phase (outside the commands requested). Not verified here; the gateway has no HU-08 change per `contracts/hu08-report-incident.md:8-9`. |

Migration log: the `make test-integration` output shows `Container hubx-it-migrate-1 Started` then `Exited` and the API started after it, but the migrate container's own log lines (including any `0003` line) were not printed in the captured output, because the script only prints compose logs on failure. "0003_incidents applied" is therefore inferred, not read: the incident scenarios returned 201 and `TRUNCATE incidents` succeeded in the script, which requires the table to exist (`TRUNCATE TABLE` printed).

### BENDER_DB_CHECKS path

`scripts/test-integration.sh:55` and `:69` export `BENDER_DB_CHECKS=1` in both passes. The step `the incident is not recorded` (`hubx-bender/features/steps/HU08_report-incident.steps.ts:296-313`) calls `countIncidents` when `dbChecksEnabled()` is true; `hubx-bender/features/support/incidents-db.ts:15-63` runs `docker compose -p hubx-it exec -T postgres psql ... SELECT count(*) FROM incidents WHERE shipment_id = (SELECT id FROM shipments WHERE code = :'code')`, rejects on non-zero exit or non-numeric output, and the step expects `0`. Every scenario that uses the step passed in pass 1 (106/106), so the count ran and returned 0 (a spawn or psql failure would have rejected and failed the step). The run does not print the count itself: this is proven by the code path plus the passing result, not by a logged value. The shipment code is validated against `^HBX-[0-9A-F]{8}$` and passed as a psql variable (no SQL interpolation).

## Gherkin coverage (verify)

Feature lines refer to `hubx-bender/features/HU08_report-incident.feature`.

| Scenario | Feature line | Level | Result |
|---|---|---|---|
| Valid incident at each accepted stage (x2: Assigned to partner, Out for delivery) | 6 | API | pass |
| Description at the maximum length (500 accented characters, 500+ bytes more than characters) | 18 | API | pass |
| Description too long (501 characters) | 24 | API + DB count 0 | pass |
| Empty description (no field) | 31 | API + DB count 0 | pass |
| Shipment already delivered | 38 | API + DB count 0 | pass |
| Someone other than the responsible partner (x3: other partner, operator, customer) | 45 | API + DB count 0 | pass |
| Valid incident at each accepted stage (x2) | 58 | `@e2e` browser | pass |

Regression: pass 1 covers `health.feature` and every earlier story (API and `@e2e`): 106/106. Pass 2 (`@empty-db`): 3/3. No step or locator defect was found in verify, so no file under `hubx-bender` was changed.

## Security

### gosec and govulncheck

See the table above. `Issues : 0` over 96 files; the new packages `internal/incident`, `internal/handlers/incident` and their mocks were in the scan (gosec log lists `Checking file: .../internal/incident/postgres.go`, `reporter.go`, `incident.go`, `.../handlers/incident/handler.go`).

The HU-06 low observation is still there: `govulncheck -C hubx-api` still reports "1 vulnerability in modules you require, but your code doesn't appear to call these vulnerabilities". HU-08 added no module (no `go.mod` change was part of the delivered commits; I did not diff `go.mod`, so this is "not verified" beyond the identical count). The module was not identified (`-show verbose` not run).

### OWASP API Security Top 10 (2023): `POST /api/shipments/{code}/incidents`

| Category | Test or evidence | Result |
|---|---|---|
| API1 Broken object level authorization | Author is always the JWT `sub` (`handler.go:50`, `reporter.go:80`); no author or partner field in the body (`handler.go:70-72`). Responsibility is checked against `AssignedPartnerID == principal.UserID` (`reporter.go:51`) and re-checked under `FOR SHARE` (`postgres.go:97-105`). Scenario line 45 (other partner) passes with DB count 0. | pass |
| API2 Broken authentication | Route wrapped in `requireAuth` (`handler.go:67`) and the handler answers 401 for an empty principal (`handler.go:90-94`, unit test `TestReport_NoPrincipalIs401WithoutCallingTheDomain` passes: empty role, error, empty user). No HU-08 scenario sends a missing or expired token and I did not call the route without a token. | verified by reading and unit test only, no executed gateway 401 test |
| API3 Excessive data exposure (object property level) | Fixed response struct, six fields (`handler.go:80-87`); refusals carry only `error` and `message`; `the incident is not recorded` asserts no `shipmentCode`, `description`, `author` or `reportedAt` in a rejection. Unknown shipment, no partner and foreign partner all give the same 403 (`reporter.go:51-53`), so existence is not revealed. | pass |
| API4 Unrestricted resource consumption | Body bounded by `MaxBytesReader` at 16 KiB (`handler.go:22,99`, unit test `oversized_body` passes); description capped at 500 code points (`reporter.go:71`, scenarios lines 18 and 24 pass); gateway rate limit unchanged (its story-011 scenarios pass in the 106). The 16 KiB limit is not exercised through the gateway (unit test only). | pass |
| API5 Broken function level authorization | Role other than `ground partner` rejected before any lookup (`reporter.go:44-46`; unit tests `operator_is_rejected_before_any_lookup`, `customer_...`; scenario lines 45 operator and customer pass). | pass |
| API6 Unrestricted access to sensitive business flows | Write route is gated by role plus responsibility plus stage; flooding one shipment with incidents is bounded only by the gateway rate limit (120/min per user), there is no per-shipment cap (not required by the contract). | pass with note (observation 4) |
| API7 SSRF | No outbound request. | not applicable |
| API8 Security misconfiguration | Unexpected errors give a generic 500 and are logged with `slog` (`handler.go:110-112`); the unit test `unknown_error` shows the raw error only in the log line, not in the response; `gosec` `Issues : 0`; `govulncheck` clean apart from the unreachable-module note. Parameterized SQL only: `$1..$3` for lock, insert and author (`postgres.go:16-21`), and the unit test asserts the description is not in the query text (`postgres_test.go:62-65`). Migration `0003_incidents.sql` not read line by line by me (checks and trigger from the contract not independently verified; see observation 3). | pass (migration content not read) |
| API9 Improper inventory management | One new route documented in `contracts/hu08-report-incident.md`; gateway unchanged. | not applicable |
| API10 Unsafe consumption of APIs | No third-party API. | not applicable |

Boundaries: `handlers/incident/handler.go` imports only `hubx-api/internal/handlers/auth`, `hubx-api/internal/incident` and `hubx-api/internal/shipment` (same module); the domain `incident` package imports `shipment` and has no `net/http` (`reporter.go:3-10`). The `@e2e` scenario drives the browser by role and label (`getByRole('region')`, `getByRole('textbox', { name: 'Description' })`, `getByRole('button', ...)`) and calls no API (`steps.ts:165-184`, `:231-239`); fixtures for it go through `/api` on the gateway. I did not run an import audit of the MFE or gateway. Ledger tamper test: not applicable, an incident is not an update and has no fingerprint (contract `Storage`); the existing HU-04/HU-05 tamper scenario still passed in pass 1 (`Tampered update 2 of HBX-19DF3D6C to stage "Out for delivery"` printed).

## Unit-test coverage review (backend-go declared tests were written after the code)

Read: `hubx-api/internal/incident/test/*` and `hubx-api/internal/handlers/incident/test/*` (I read `postgres_test.go` lines 1-80 and the verbose test names for all; I did not read every assertion body). The verbose run listed these relevant cases, all passing:

| Contract rule | Test (name from `-v` output) | Covered |
|---|---|---|
| Role not `ground partner` rejected before any lookup | `TestReport_Responsibility/operator_is_rejected_before_any_lookup`, `customer_...` | yes |
| Unknown code, no partner, other partner (any stage incl. Delivered) all NOT_RESPONSIBLE | `unknown_code`, `no_assigned_partner`, `another_partner_assigned`, `another_partner_assigned_and_delivered_still_403` | yes |
| Own shipment Delivered -> SHIPMENT_DELIVERED | `own_shipment_delivered` | yes |
| Order: responsibility and Delivered before body errors | `delivered_wins_over_an_invalid_body`, `not_responsible_wins_over_an_invalid_body` | yes |
| Malformed JSON from a non-responsible caller -> 403 (handler to domain flag) | `TestReport_MalformedBodyFromNonResponsibleCallerIs403`, `TestReport_BodyProblemsReachTheDomainAsAFlag` (malformed, empty body, non-string, null, missing, oversized) | yes |
| Whitespace-only, empty, missing -> DESCRIPTION_REQUIRED | `empty`, `missing_description`, `whitespace_only` | yes |
| 500 / 501 multibyte characters counted as code points | `500_multibyte_characters_are_accepted`, `501_multibyte_characters_are_too_long`, `500_characters_plus_surrounding_spaces_are_accepted`, `trimmed_text_is_stored` | yes |
| U+0000 -> INVALID_REQUEST | `U+0000_is_invalid` | yes |
| Stage outside Assigned/Out for delivery | `stage_outside_the_accepted_ones` | yes |
| `FOR SHARE` re-check under lock (delivered or reassigned meanwhile, no partner, stage not accepted, vanished) | `TestRecord_RecheckUnderLock/*`, `TestRecord_Errors/shipment_vanished` (lock query asserted to contain `FROM shipments` and `FOR SHARE`, `postgres_test.go:39-41`) | yes, against a mocked `Tx` |
| Transaction error paths (begin, lock, insert, author read, commit) | `TestRecord_Errors/*` | yes |
| Lookup failure not masked as 403; repository failure -> 500 | `lookup_failure_is_not_masked_as_403`, `repository_failure`, `unknown_error` | yes |
| 401 for missing principal; only POST mounted behind `requireAuth` | `TestReport_NoPrincipalIs401WithoutCallingTheDomain`, `TestRegister_OnlyPostIsMountedBehindRequireAuth` | yes |

Verdict on the review: adequate for the contract's validation order and error mapping; the specific cases the lead asked about (malformed JSON from a non-responsible caller -> 403, 500/501 multibyte, whitespace-only, U+0000, `FOR SHARE` re-check) each have a named passing test. Limits: (a) the lock and re-check are verified through mocks only; no test runs two real transactions, so the actual `FOR SHARE` blocking against a concurrent `Delivered` update is not exercised (the integration suite has no race scenario either); (b) the constitution V deviation (tests after code) cannot be undone from the tests: they pass, and they were reviewed against the contract rather than against the code, but TDD order was not followed; (c) `gofmt` could not be run by me (denied).

## Findings

None critical, high or medium. Observations (low):

| # | Severity | Owner | Status | Description |
|---|---|---|---|---|
| 1 | low | backend-go | open | `govulncheck -C hubx-api` still reports 1 vulnerability in a required module, not called by the code (same as HU-06; module never identified). |
| 2 | low | backend-go (process) | open | Constitution V deviation: unit tests written after the code (self-reported). `gofmt -l` not verified by QA (denied to my role); ask the lead or backend-go to confirm formatting. |
| 3 | low | qa-seguridad / lead | open | No executed test for 401 (missing or expired token) on this route, no race test for `FOR SHARE` against a concurrent Delivered update, and the migration `0003_incidents.sql` body (CHECK and immutability trigger from the contract) was not read or tampered with by me. The positive case (a row exists after a 201) is not asserted in the database; only count 0 on rejections is. |
| 4 | low | lead | open | No per-shipment cap on the number of incidents; only the gateway rate limit applies (OWASP API6). Contract does not require a cap; recorded for a future story. |

## Verdict

ok: HU-08 passes. Every API scenario and the `@e2e` outline are green (106/106 in pass 1, 3/3 in pass 2), the DB-backed `the incident is not recorded` check ran locally, `gosec` reports 0 issues, `govulncheck` shows no reachable vulnerability on either service, and the OWASP review has no open critical or high finding. Not verified and stated as such: `gofmt`, the migrate log line with `0003`, the migration body, MFE unit tests, and a gateway 401 test.
