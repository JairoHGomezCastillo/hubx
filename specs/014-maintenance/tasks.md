# Tasks: Maintenance (formatting and cryptography library upgrade)

**Spec**: [spec.md](spec.md) | **Branch**: `014-maintenance`

Marked `- [x]` only by hubx-lead, citing the subagent evidence. No plan.md: no contract, data model or design change.

## hubx-api / hubx-gw

- [x] T001 [API] `go -C hubx-api fmt ./...` and `go -C hubx-gw fmt ./...`; formatting-only diffs in the three flagged
  test files. Evidence: commit 7762293 (backend-go). First run listed exactly the three files; second run printed
  nothing. Whitespace only, except one `gomock.Cond(func...)` call re-wrapped over 3 lines with no token change.
- [x] T002 [API] `golang.org/x/crypto` v0.58.0 -> v0.62.0 in hubx-api; only what x/crypto requires; report every
  `go.mod`/`go.sum` change. Check hubx-gw. Evidence: commit 7762293 (backend-go). `go -C hubx-api get
  golang.org/x/crypto@v0.62.0` (allowed) -> crypto v0.62.0; indirect x/mod v0.43.0, x/sync v0.25.0, x/text v0.45.0,
  x/tools v0.53.0. `mod tidy` changed nothing more. `go.work.sum` was rewritten by the tooling (backend-go zone). hubx-gw
  has no x/crypto, and its go.mod and go.sum are unchanged.
- [x] T003 [API] `go test` and `go build` in both modules; `go generate` leaves the mocks unchanged. Evidence: backend-go
  ran test `-count=1`, build and generate in both modules: all ok and no `mocks/` change. The lead reran
  `go test -count=1` in both modules: every test package `ok`.

## Verify

- [x] T004 [QA] `govulncheck -C hubx-api ./...` (no module-level finding), `govulncheck -C hubx-gw ./...`, `gosec`,
  `make test-integration`. Evidence (qa-seguridad): both "No vulnerabilities found." (verbose: x/crypto@v0.62.0,
  go1.27.5); gosec api `Issues : 0`, gw `Issues : 0`; integration 106/106 scenarios and 677/677 steps, then 3/3 and
  19/19.

## Lead

- [x] T005 `memory.md`, `pr.md`, push, PR to `hotfix/v0.10.2-maintenance`.
