# Feature Specification: List shipments by stage

**Feature Branch**: `006-list-by-stage`

**Release branch**: `release/v0.9.0-list-by-stage` (created from `main` at `e74b295`, v0.8.0, confirmed by the human)

**Created**: 2026-12-02

**Status**: Clarified

**Input**: Backlog HU-06 (List shipments by stage)

Source: backlog HU-06

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the shipments in a stage, newest first, 20 at a time (Priority: P1)

As an operator, I want to see the shipments that are in a given stage, so that I can quickly find the ones that need
attention.

**Why this priority**: it is the whole story. Today an operator only reaches a shipment whose code they already know;
this list tells them which shipments are waiting in each stage of the journey.

**Independent Test**: with shipments in several stages, an operator who asks for one stage sees only the shipments in
that stage, the most recently created first, 20 at a time, and can continue with the next group until none are left.
A stage that holds no shipment gives an empty list and a message.

**Acceptance Scenarios** (backlog HU-06, verbatim):

```gherkin
  Scenario: Filter by stage
    Given shipments exist in different stages
    And an operator has signed in
    When the operator asks to see the shipments in the stage "In flight"
    Then they see only the shipments in that stage
    And they see them from the most recently created to the oldest

  Scenario: More shipments than fit in one group
    Given 45 shipments exist in the stage "Created"
    And an operator has signed in
    When the operator asks to see the shipments in that stage
    Then they see the 20 most recent
    And they can continue with the next 20 until they have seen all 45

  Scenario: Stage without shipments
    Given no shipment exists in the stage "Delivered"
    And an operator has signed in
    When the operator asks to see the shipments in that stage
    Then they see an empty list
    And they are told that there are no shipments in that stage

  Scenario: Continuing past the last shipment
    Given 45 shipments exist in the stage "Created"
    And an operator has signed in
    When the operator asks to continue after having seen all 45
    Then they see an empty list
```

---

### User Story 2 - Only valid stages, only operators (Priority: P2)

As HUBX, I want to refuse a stage that does not exist, showing the valid ones, and to keep the list for operators only,
so that the operator corrects the request and no other participant learns about shipments that are not theirs.

**Why this priority**: it protects the privacy rule (cross-cutting rules 4 and 6) and guides an operator who mistypes
a stage.

**Independent Test**: an operator who asks for the stage "Flying" is told that this stage does not exist and is shown
the six valid stages; a ground partner and a customer are told they do not have permission to see that list.

**Acceptance Scenarios** (backlog HU-06, verbatim):

```gherkin
  Scenario: Stage that does not exist
    Given an operator has signed in
    When the operator asks to see the shipments in the stage "Flying"
    Then they are told that this stage does not exist
    And they are shown the valid stages

  Scenario Outline: Role without permission to list shipments
    Given a <role> has signed in
    When the <role> tries to see the shipments of a stage
    Then they are told they do not have permission to see that list

    Examples:
      | role           |
      | ground partner |
      | customer       |
```

The browser scenario (`@e2e`, constitution V) is a literal copy of "Filter by stage", driven through the web
application.

---

### Edge Cases

- Every one of the six stages can be asked for, including Created (backlog glossary; the backlog scenario uses it).
- A stage is named exactly as in the backlog glossary; any other name is a stage that does not exist.
- Shipments created at the same instant keep a stable relative order between requests.
- Continuing past the last shipment gives an empty group (backlog scenario), not an error.
- A shipment that moves to another stage between two requests may appear in neither group or in both; the list is a
  view of the moment of each request (same as HU-07 and HU-09).
- Session older than one hour: the operator is asked to sign in again and the list is not shown (cross-cutting rule 1).
- A refused request (unknown stage, role without permission) shows no shipment.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A signed-in operator MUST be able to see the shipments whose current stage is the stage they ask for.
- **FR-002**: The list MUST contain only shipments in the requested stage.
- **FR-003**: The most recently created shipment MUST appear first (cross-cutting rule 5, backlog HU-06); ties keep a
  stable order.
- **FR-004**: The list MUST be shown 20 shipments at a time, with a way to continue with the next group until every
  shipment in the stage has been seen; continuing past the last shipment gives an empty group.
- **FR-005**: For each shipment the operator MUST see its code, its current stage, its origin, its destination, its
  flight, its weight and the date it was created (see Clarifications).
- **FR-006**: When the group is empty, HUBX MUST show an empty list and tell the operator that there are no shipments
  in that stage (see Clarifications).
- **FR-007**: When the operator asks for a stage that does not exist, HUBX MUST tell them that this stage does not
  exist and show them the six valid stages in journey order, and MUST show no shipment.
- **FR-008**: A ground partner or a customer who asks for the list MUST be told they do not have permission to see that
  list, and MUST receive no shipment (cross-cutting rule 6).
- **FR-009**: A session older than one hour MUST be rejected and the operator asked to sign in again (cross-cutting
  rule 1).
- **FR-010**: Seeing the list MUST NOT record any update or change any shipment (read-only).
- **FR-011**: Interface text is in English.

### Key Entities

- **Shipment** (backlog glossary): code, origin, destination, flight, weight, current stage, creation date.
- **Stage** (backlog glossary): one of the six stages, in journey order.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In the backlog scenarios, an operator sees exactly the shipments of the requested stage, newest first, in
  100% of the runs, whatever other shipments HUBX already holds.
- **SC-002**: No ground partner or customer ever receives a shipment through this list.
- **SC-003**: An operator reaches the list of any stage from the web application right after signing in, without typing
  any shipment code, and can page through every shipment of that stage.

## Clarifications

### Session 2026-12-02

Resolved by the lead by reusing the backlog wording and the conventions already in force (HU-03, HU-07, HU-09), without
new business rules; recorded so the human can confirm or contest each one in the PR.

- Q: How does the operator continue with the next 20? → A: the same way as HU-07, the only other paged list: each group
  says where the next one starts, and there is no next group after the last shipment (FR-004).
- Q: What does the operator see for each shipment? → A: HU-07's data for a shipment (code, stage, origin, destination,
  flight, weight) plus the creation date, which is what this list is ordered by (FR-005). The customer is not shown,
  as in HU-07; the story does not ask for it. **To confirm by the human.**
- Q: Which stages are valid and how are they shown? → A: the six stages of the backlog glossary, with exactly those
  names, in journey order, the same list HU-09 shows (FR-007). A stage name with different capital letters is a stage
  that does not exist, as in HU-03, where stages are also given by their exact name.
- Q: What exactly is the operator told? → A: the backlog sentences, as HU-07 and HU-09 did: "There are no shipments in
  that stage", "This stage does not exist", "You do not have permission to see that list". As in HU-07, the
  no-shipments message accompanies every empty group, including continuing past the last shipment. **To confirm by the
  human.**
- Q: How can "no shipment exists in the stage Delivered" hold where HUBX already holds shipments (the shared test
  database and staging, reset from production before each deployment)? → A: that scenario runs in the existing
  `@empty-db` pass of the integration run, on a database emptied of shipments, as HU-09's empty scenarios do (human
  decision for HU-09, option A); deployed smoke tests never run it. Every other scenario asserts only on the shipments
  it creates, never on absolute totals. **Decision made by the lead from existing practice; to confirm by the human.**

## Assumptions

- HU-06 only reads the stage that HU-02 and HU-03 keep for each shipment; it records nothing.
- **Deployment validation is skipped at the human's explicit request** for this story ("en local skipea el flujo de
  devops"). Staging is deployed and smoke-tested automatically when the PR is merged into the release branch.
- Story 011's gateway limits stay as they are (120 requests per minute per user, 10 sign-ins per minute per email);
  the integration run already raises them for the test gateway.
