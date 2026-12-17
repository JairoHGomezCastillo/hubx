# Feature Specification: Maintenance (formatting and cryptography library upgrade)

Source: user description (maintenance fix, human request 2026-12-17; no HU)

**Branch**: `014-maintenance` | **Base**: `hotfix/v0.10.2-maintenance` | **Date**: 2026-12-17

## Why

- Three Go test files are not in the canonical Go format, so the format check flags them.
- The vulnerability scan of hubx-api reports a module-level advisory (GO-2026-5932, the unmaintained OpenPGP package)
  in the version of the cryptography library the service depends on. The code does not call the affected package, but
  the advisory stays open until the dependency is upgraded. The same library hashes the demo users' passwords, so
  sign-in must keep working.

## What

- **FR-001** Every Go file in hubx-api and hubx-gw is in canonical format. Formatting-only changes, no logic change.
- **FR-002** hubx-api uses the latest release of the already-approved cryptography library (v0.62.0). Only the
  dependencies that the library itself requires change. No new dependency is approved or added.
- **FR-003** hubx-gw is checked for the same library and upgraded only if it depends on it.
- **FR-004** After the change: unit tests and builds pass in both services, the vulnerability scan of hubx-api shows no
  module-level finding, the static security scan has no new finding, the full acceptance suite (including sign-in)
  passes, and the generated mocks do not change.

## Acceptance

```gherkin
Scenario: Canonical format
  When the Go format check runs on hubx-api and hubx-gw
  Then it lists no file

Scenario: Advisory closed
  When the vulnerability scan runs on hubx-api
  Then it reports no vulnerability and no module-level finding

Scenario: Sign-in still works
  When the integration suite runs
  Then every scenario passes, including sign-in
```

## Out of scope

Other dependency upgrades not required by the library; Go toolchain changes; deploy validation (skipped by human
decision).
