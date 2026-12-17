## Story
Maintenance 014 (Source: user description, no HU). Spec: `specs/014-maintenance/`.
Release branch: `hotfix/v0.10.2-maintenance` (created from `main` 708c8e6 and confirmed by the human).

### What changes (all by backend-go, commit 7762293)
- **Formatting:** `go -C hubx-api fmt ./...` and `go -C hubx-gw fmt ./...` reformatted the three test files that
  `gofmt` flagged:
  - `hubx-api/internal/handlers/incident/test/handler_test.go`
  - `hubx-api/internal/shipment/test/assigned_test.go`
  - `hubx-gw/internal/middleware/test/auth_test.go`

  The changes are whitespace only, except one `gomock.Cond(func...)` call that gofmt re-wrapped over 3 lines with no
  token change. There is no logic change.
- **Dependency:** `golang.org/x/crypto` v0.58.0 -> v0.62.0 in hubx-api closes GO-2026-5932 (`x/crypto/openpgp`,
  module-level, not called). The dependency was already approved. `go -C hubx-api get golang.org/x/crypto@v0.62.0`
  was allowed. It raised only what x/crypto requires:
  - `hubx-api/go.mod`: crypto v0.62.0 (direct). Indirect: x/mod v0.41.0 -> v0.43.0, x/sync v0.24.0 -> v0.25.0,
    x/text v0.43.0 -> v0.45.0, x/tools v0.51.0 -> v0.53.0.
  - `hubx-api/go.sum`: the old lines were replaced by the h1 and go.mod lines of those five versions.
  - `go.work.sum`: rewritten by the go tooling. Lines added for x/crypto v0.61.0/go.mod, x/net v0.63.0/v0.65.0, x/sys
    v0.50.0/v0.51.0, x/telemetry 20261116, x/term v0.49.0 and x/tools v0.52.0/go.mod. Two go-cmp v0.6.0 lines were
    removed. The file is in backend-go's zone (`**/go.work.sum`), as in the earlier x/crypto upgrade 39142dd.
  - `go -C hubx-api mod tidy`: no further change.
  - hubx-gw does not depend on x/crypto. Its `go.mod` and `go.sum` are unchanged.

## Evidence
- **Unit tests and build** (backend-go): `go -C hubx-api test -count=1 ./...` and `go -C hubx-gw test -count=1 ./...`
  were all ok, and `build ./...` in both modules printed nothing. The lead reran both test commands, and every test
  package was `ok`.
- **Mocks** (backend-go): `go -C hubx-api generate ./...` and `go -C hubx-gw generate ./...` printed nothing, and
  `git status` showed no `mocks/` change. The lead could not rerun it because `go generate` is denied to the lead.
- **Formatting** (backend-go): a second `go fmt ./...` run in both modules printed nothing.
- **govulncheck** (qa-seguridad, go1.27.5):
  - `govulncheck -C hubx-api ./...` -> "No vulnerabilities found." The verbose run lists
    `golang.org/x/crypto@v0.62.0` and shows no module-level finding.
  - `govulncheck -C hubx-gw ./...` -> "No vulnerabilities found."
- **gosec** (qa-seguridad):
  - `gosec ./hubx-api/...` -> Files 86, Lines 8599, Nosec 1, Issues 0.
  - `gosec ./hubx-gw/...` -> Files 10, Lines 960, Nosec 1, Issues 0.
  - Both Nosec annotations were there before this change.
- **make test-integration** (qa-seguridad, on 7762293). The scenarios include sign-in through the API and `@e2e`, with
  bcrypt from the new x/crypto:
  ```
  demo password set for the 5 local demo users
  106 scenarios (106 passed)
  677 steps (677 passed)
  -- @empty-db pass
  3 scenarios (3 passed)
  19 steps (19 passed)
  ```
  The exit code was not printed because `echo "EXIT=$?"` was denied. Both passes report 0 failures.
- **speckit.analyze:** not run as a command. The lead checked the spec and tasks against the diff and found no
  deviation.
- **qa-report.md:** not written. There are no backlog scenarios, and the verify evidence is above.
- **Deploy validation:** skipped by human decision (demo mode). Staging is deployed and smoke-tested automatically
  when this PR is merged.

## Commands denied to the agents (reported, not worked around)
- **backend-go:** `gofmt -l hubx-api hubx-gw`, `echo ---`, and `grep -n crypto hubx-gw/go.mod hubx-gw/go.sum`. It used
  `go fmt`, `git diff` and Read instead.
- **qa-seguridad:**
  - `cd hubx-api && gosec ./...`. It ran gosec from the root with `./hubx-api/...` and `./hubx-gw/...` instead.
  - Pipes to `tail` and `grep`.
  - `make test-integration >/dev/null 2>&1; echo "EXIT=$?"`.
- **hubx-lead:**
  - `ls`, `cat`, `find`, `cut`, `grep` and `git grep` (it used Read).
  - `git show --stat` (it used `git log -1 --stat`).
  - An inline `node -e`.
  - `go -C hubx-api generate ./...`.
  - `make agents-zones` was not attempted, and CI runs it. Each commit touches only its role's paths.

## Checklist
- [x] Every scenario has a test: no backlog scenarios. Both unit suites and the full integration suite are green.
- [x] No secrets, no cross-service imports, MFE only via /api. No new dependency: x/crypto was already approved.
- [x] Only my own paths changed: one commit per agent, `[agent:<role>]`.
- [x] Backlog status: not applicable (no backlog story). `memory.md` records it and closes the HU-06 govulncheck
  pending item.

<details><summary>git diff --stat (origin/hotfix/v0.10.2-maintenance...HEAD, before the lead's commit)</summary>

```
 go.work.sum                                        | 14 ++++++++--
 hubx-api/go.mod                                    | 10 +++----
 hubx-api/go.sum                                    | 20 +++++++-------
 .../handlers/incident/test/handler_test.go         |  4 ++-
 hubx-api/internal/shipment/test/assigned_test.go   |  6 ++--
 hubx-gw/internal/middleware/test/auth_test.go      | 32 +++++++++++-----------
 6 files changed, 49 insertions(+), 37 deletions(-)
```
</details>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
