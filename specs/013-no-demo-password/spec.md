# Feature Specification: The demo password is not in the repository

Source: user description (security fix, continuation of S012; human requirement 2026-12-16)

**Branch**: `013-no-demo-password` | **Base**: `hotfix/v0.10.1-demo-credentials` | **Date**: 2026-12-16

## Why

S012 stopped the deployed environments from depending on the published demo password, but its value still appears in
code, tests, docs, specs, contracts and `memory.md`. Anyone reading the repository learns a password that the human keeps
on purpose in production (risk accepted by the human; not in scope). The repository must not disclose it.

## What

- **FR-001** The demo password does not appear anywhere in the repository tree: code, tests, docs, specs, contracts,
  `memory.md`, README files, agent files and skills. Text refers to it as "the demo password".
- **FR-002** Only exception: migration `0001_baseline_schema.sql`, which is applied in every environment and cannot change
  (its checksum is verified). Git history is not rewritten. The exception is documented in one place without the value.
- **FR-003** Local runs (local stack, integration suite, story review) still have a known demo password: each developer's
  git-ignored environment file holds a randomly generated one, and the local demo users get it after migrations.
  Existing environment files gain it without losing other values.
- **FR-004** The acceptance suite reads the demo password only from its environment and fails with a clear message naming
  the variable when it is missing, never printing a value. The wrong password stays derived from the real one.
- **FR-005** The sign-in page test proves no password is shown without naming any password value.
- **FR-006** Deployed environments (staging, production) are unchanged: they keep the demo password stored as an
  environment secret.

## Acceptance

```gherkin
Scenario: The value is gone from the tree
  When the repository tree is searched for the demo password
  Then it is found only in migration 0001

Scenario: Local runs work from a fresh environment file
  Given no environment file
  When the integration suite runs
  Then a random demo password is generated and every scenario passes

Scenario: Local runs work from an older environment file
  Given an environment file without a demo password
  When the integration suite runs
  Then a demo password is appended, the other values are kept and every scenario passes

Scenario: Missing variable in the suite
  Given the suite's demo password variable is unset
  When a step needs the demo password
  Then it fails naming the variable and prints no value
```

## Out of scope

Changing the production password; rewriting git history; editing migration 0001; the deploy workflow's secret logic.
