# Feature Specification: Demo credentials are public

Source: user description

**Feature branch**: `012-demo-credentials` | **Created**: 2026-12-09 | **Status**: In review
**Kind**: security fix; it is not in the backlog and has no HU number.
**Base branch**: `hotfix/v0.10.1-demo-credentials` (created by the human from `main`)

## Why

A secret scanner flagged the public repository: the password shared by the five demo users is written in clear text in
the repository (the first schema migration, the acceptance tests, contracts, specs, docs and the README), and the
sign-in page shows it to every visitor. The same password works in production, and staging inherits production's
users on every deployment. Anyone can therefore sign in to production as the operator, a ground partner or a customer.

## User stories

### US1 - Production demo accounts are not open to everyone (P1)
As the HUBX owner, I want the demo accounts of the deployed environments to use a password that is not published
anywhere, so that a visitor cannot act as an operator, a ground partner or a customer in production.

### US2 - The sign-in page reveals no password (P1)
As the HUBX owner, I want the sign-in page to show no password, so that the page itself does not hand out access.

### US3 - Acceptance tests keep running everywhere (P1)
As the HUBX team, I want the acceptance tests to take the demo password from their environment, so that they keep
working locally with the local password and on the deployed environments with the private one.

## Acceptance scenarios

Derived from the user description. They are NOT backlog text.

```gherkin
Scenario: The sign-in page reveals no password
  When a visitor opens the sign-in page
  Then no password is shown on the page

Scenario: The tests use the password of their environment
  Given the demo password of the environment is provided to the tests
  When the acceptance tests sign in as a demo user
  Then they use that password and not the published one

Scenario: A deployment without the private password stops early
  Given the deployed environment has no demo password configured
  When a deployment reaches its smoke tests
  Then it stops with a message naming the missing setting, without printing any secret

Scenario: A wrong password can never be the real one
  When a test signs in with a wrong password
  Then the wrong password differs from any value the demo password could take
```

## Functional requirements

- **FR-001** The acceptance tests read the demo password from one setting of their environment, defined in one place;
  without it they use the local development password.
- **FR-002** Deployed environments (staging and production) provide the private demo password to their smoke tests; a
  missing value stops the deployment with a clear message that names the setting and never prints its value.
- **FR-003** The sign-in page shows no password. It may still list the demo emails, which reveal no secret.
- **FR-004** The application image stays the same for every environment (no per-environment build).
- **FR-005** The local development password stays as it is; the applied first migration is never edited.
- **FR-006** The production password is changed by the human directly in the production database; its value is never
  written in a file, a commit, a log or a chat.
- **FR-007** The documentation states that the published password is the local one only, that it is burned (it stays in
  the git history) and the exact order of the human steps.

## Success criteria

- **SC-001** Signing in to production with the published password fails after the human steps.
- **SC-002** All existing acceptance scenarios still pass locally with the default password.
- **SC-003** No file of the repository contains the private password.

## Known limitations

- The published password remains in the git history forever; it must be treated as burned.
- Between the human's password change and the merge of this fix, deployments of other branches run tests that do not
  read the private password and fail their sign-in steps.

## Clarifications

### Human decisions (2026-12-09, option 1)

- Production gets a different password for the demo users; the human changes it in the production database and stores
  it as a deployment secret; nobody puts it in the repo or a chat.
- Local development keeps the published password.
- Deploy validation is skipped (human decision); staging is validated by the human's own deployment in the step order.
