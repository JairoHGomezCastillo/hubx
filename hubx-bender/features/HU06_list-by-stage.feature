Feature: List shipments by stage
  As an operator,
  I want to see the shipments that are in a given stage,
  so that I can quickly find the ones that need attention.

  Scenario: Filter by stage
    Given shipments exist in different stages
    And an operator has signed in
    When the operator asks to see the shipments in the stage "In flight"
    Then they see only the shipments in that stage
    And they see them from the most recently created to the oldest

  @e2e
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

  @empty-db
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
