Feature: Report an incident
  As the ground partner responsible for a shipment,
  I want to report an incident that occurred while the shipment is in my care,
  so that the problem is on record.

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

  @e2e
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
