# Feature Specification: Report an incident

**Feature Branch**: `008-report-incident`

**Release branch**: `release/v0.10.0-report-incident` (created from `main` at `cfc637c`, v0.9.0, by the human)

**Created**: 2026-12-06

**Status**: Clarified

**Input**: Backlog HU-08 (Report an incident)

Source: backlog HU-08

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Put a problem on record while the shipment is in my care (Priority: P1)

As the ground partner responsible for a shipment, I want to report an incident that occurred while the shipment is in
my care, so that the problem is on record.

**Why this priority**: it is the whole value of the story. Today a partner who finds a problem during the delivery has
no way to leave it in HUBX; the problem lives only in phone calls.

**Independent Test**: a ground partner assigned to a shipment in Assigned to partner or Out for delivery reports an
incident with a valid description; the incident is recorded with its author and its date and the shipment keeps its
stage. Descriptions that are empty or longer than 500 characters are rejected, and a delivered shipment rejects
incidents.

**Acceptance Scenarios** (backlog HU-08, verbatim):

```gherkin
  Scenario Outline: Valid incident at each accepted stage
    Given a shipment is in the stage "<stage>" and assigned to a ground partner
    And that partner has signed in
    When the partner reports the incident "<description>"
    Then the incident is recorded with its author and its date
    And the shipment keeps its stage

    Examples:
      | stage               | description                                           |
      | Assigned to partner | The cargo was not ready to be picked up at the airport |
      | Out for delivery    | The recipient was not at the address                  |

  Scenario: Description at the maximum length
    Given a shipment is out for delivery and assigned to a ground partner
    And that partner has signed in
    When the partner reports an incident with a description of exactly 500 characters
    Then the incident is recorded

  Scenario: Description too long
    Given a shipment is out for delivery and assigned to a ground partner
    And that partner has signed in
    When the partner tries to report an incident with a description of 501 characters
    Then they are told that the description cannot exceed 500 characters
    And the incident is not recorded

  Scenario: Empty description
    Given a shipment is out for delivery and assigned to a ground partner
    And that partner has signed in
    When the partner tries to report an incident without a description
    Then they are asked to describe the problem
    And the incident is not recorded

  Scenario: Shipment already delivered
    Given a shipment is in the stage "Delivered" and assigned to a ground partner
    And that partner has signed in
    When the partner tries to report an incident on that shipment
    Then they are told that incidents are not accepted on delivered shipments
    And the incident is not recorded
```

---

### User Story 2 - Only the responsible partner reports incidents (Priority: P2)

As HUBX, I want only the ground partner responsible for a shipment to report incidents on it, so that every incident on
record comes from the party who had the shipment in their care.

**Why this priority**: without it anyone could put problems on record against shipments they never handled.

**Independent Test**: another ground partner, an operator and a customer who try to report an incident on a shipment
out for delivery are told that only the ground partner responsible for the shipment can report incidents, and nothing
is recorded.

**Acceptance Scenarios** (backlog HU-08, verbatim):

```gherkin
  Scenario Outline: Someone other than the responsible partner
    Given a shipment is out for delivery and assigned to a ground partner
    And <who tries> has signed in
    When <who tries> tries to report an incident on that shipment
    Then they are told that only the ground partner responsible for the shipment can report incidents
    And the incident is not recorded

    Examples:
      | who tries                                              |
      | a ground partner to whom the shipment was not assigned |
      | an operator                                            |
      | a customer                                             |
```

---

### Edge Cases

- Incidents are accepted only in Assigned to partner and Out for delivery (backlog HU-08, decision O3). A shipment in
  Created, In flight or At destination airport has no responsible ground partner yet: the caller is told that only the
  ground partner responsible for the shipment can report incidents (Clarification Q2).
- A code that matches no shipment, or a shipment the caller cannot see: the same answer as above, so the reply never
  reveals whether the shipment exists (cross-cutting rule 4, Clarification Q2).
- A non-responsible caller on a delivered shipment gets the responsibility answer, not the delivered one (order of the
  checks, Clarification Q2).
- A description with surrounding whitespace is trimmed before counting; one made only of whitespace is empty; accented
  letters count as one character each (Clarification Q3).
- Session older than one hour: the partner is asked to sign in again and nothing is recorded (cross-cutting rule 1).
- The shipment is delivered while the partner is writing the incident: the incident is judged against the stage at the
  moment it is recorded.
- Several incidents on the same shipment are allowed; the backlog sets no limit.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The ground partner assigned to a shipment MUST be able to report an incident with a description while the
  shipment is in Assigned to partner or Out for delivery.
- **FR-002**: The incident MUST be stored with its author (the signed-in partner, taken from the session) and its date.
- **FR-003**: Reporting an incident MUST NOT change the shipment's stage and MUST NOT record an update.
- **FR-004**: The description is required; a missing or empty description MUST be rejected and the partner asked to
  describe the problem.
- **FR-005**: The description MUST allow up to 500 characters; a longer one MUST be rejected with the message that it
  cannot exceed 500 characters.
- **FR-006**: An incident on a Delivered shipment MUST be rejected with the message that incidents are not accepted on
  delivered shipments.
- **FR-007**: Anyone other than the ground partner assigned to the shipment (another ground partner, an operator, a
  customer) MUST be told that only the ground partner responsible for the shipment can report incidents.
- **FR-008**: A rejected request MUST record nothing.
- **FR-009**: A recorded incident MUST never be modified or deleted. It is a separate record, not part of the
  traceability chain: it has no fingerprint, it is not counted by the integrity check (HU-05) and it is not in the
  evidence (HU-10) (Clarification Q1).
- **FR-010**: A session older than one hour MUST be rejected (cross-cutting rule 1).
- **FR-011**: Nobody can read incidents in this story (HU-11, reserve story). After a successful report the partner
  sees the recorded incident: shipment code, description, author (identity, name, role), recorded date and the
  shipment's current stage (Clarification Q4).
- **FR-012**: Interface text is in English, with the messages of Clarification Q5.
- **FR-013**: The description is trimmed, counted in characters (not bytes) and stored trimmed (Clarification Q3).
- **FR-014**: A ground partner reaches "Report incident" from each shipment in their assigned shipments (Clarification
  Q6).

### Key Entities

- **Incident** (new): shipment, author (ground partner), date, description. It is not an update and does not move the
  shipment along its stages.
- **Shipment** and **Update** (backlog glossary): read only, to know the stage and the assigned partner.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In the backlog scenarios, the assigned partner records an incident in Assigned to partner and Out for
  delivery, and the shipment's stage is unchanged in 100% of the runs.
- **SC-002**: No other participant can put an incident on record against a shipment.
- **SC-003**: A ground partner reports an incident from the web application, starting from their assigned shipments,
  without typing the shipment code.

## Clarifications

### Session 2026-12-06

Human decisions (answers to the lead's questions Q1 to Q6).

- Q1: Where do incidents live relative to the traceability chain? → A: a separate record that can only grow. An
  incident is never modified or deleted, has no fingerprint, is not chained and is not an update; the shipment keeps its
  stage. Incidents are not part of the integrity check (HU-05) nor of the traceability evidence (HU-10).
- Q2: What is told to a caller who is not the responsible partner, for a shipment without a partner yet, or for a code
  that matches no shipment? → A: one single answer, "only the ground partner responsible for the shipment can report
  incidents", for any caller who is not the assigned partner (operator, customer, another partner), for shipments in
  Created, In flight or At destination airport, and for unknown codes (cross-cutting rule 4). Order of the checks:
  session, responsibility, delivered shipment, description.
- Q3: How are the 500 characters counted? → A: surrounding whitespace is removed first, then characters are counted
  (not bytes; "Rápido" is 6). A description made only of whitespace is empty. The trimmed text is what is stored. The web
  application counts the same way.
- Q4: What does the partner see, and can anyone read incidents? → A: nobody can read incidents in this story (HU-11 stays
  in reserve). After reporting, the partner sees the recorded incident: shipment code, description, author (identity,
  name, role), the date HUBX recorded it, and the shipment's current stage. "The incident is not recorded" is shown by
  the rejection with no incident in the reply; tests on the local environment may also confirm it against the stored
  data, never in a deployed environment.
- Q5: Exact messages? → A: "Only the ground partner responsible for the shipment can report incidents", "Describe the
  problem", "The description cannot exceed 500 characters", "Incidents are not accepted on delivered shipments", and
  "Incident recorded" on success.
- Q6: Where does the partner report it? → A: a "Report incident" action on each shipment of their assigned shipments
  (HU-07). The browser scenario is a literal copy of "Valid incident at each accepted stage".

## Assumptions

- The release branch was created from `main` at `cfc637c` (v0.9.0) by the human.
- **Deployment validation is skipped at the human's explicit request** ("en local skipea el flujo de devops"). Staging
  is deployed and smoke-tested automatically when the PR is merged into the release branch.
