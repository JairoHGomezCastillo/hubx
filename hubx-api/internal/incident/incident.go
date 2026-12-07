// Package incident defines the HU-08 domain: a ground partner reports a problem
// on a shipment it is responsible for. An incident is not an update: it has no
// fingerprint, never enters the ledger chain and never changes the shipment.
// The package never imports net/http.
package incident

import (
	"errors"
	"time"
)

var (
	// ErrNotResponsible is returned when the caller is not the ground partner
	// assigned to the shipment, or the shipment is not in an accepted stage.
	// It is identical for unknown shipments so the reply never reveals them.
	ErrNotResponsible = errors.New("only the ground partner responsible for the shipment can report incidents")

	// ErrShipmentDelivered is returned when the shipment is already Delivered.
	ErrShipmentDelivered = errors.New("incidents are not accepted on delivered shipments")

	// ErrDescriptionRequired is returned for a missing, null or blank description.
	ErrDescriptionRequired = errors.New("the description is required")

	// ErrDescriptionTooLong is returned for more than MaxDescriptionLength characters.
	ErrDescriptionTooLong = errors.New("the description exceeds the maximum length")

	// ErrInvalidRequest is returned for an undecodable body or a description PostgreSQL cannot store.
	ErrInvalidRequest = errors.New("the incident data is invalid")
)

// MaxDescriptionLength is the largest accepted description, in Unicode characters.
const MaxDescriptionLength = 500

// Input is the request data of a report. Description is nil when the field is
// missing or null. BodyInvalid marks a body the transport could not decode; it
// is reported only after the responsibility and delivered checks pass.
type Input struct {
	Description *string
	BodyInvalid bool
}

// Author is the signed-in ground partner that reported the incident.
type Author struct {
	ID   string
	Name string
	Role string
}

// Incident is a stored incident. Description is the trimmed text and Stage is
// the shipment's stage when the incident was stored (unchanged by it).
type Incident struct {
	ShipmentCode string
	Description  string
	Author       Author
	ReportedAt   time.Time
	Stage        string
}

// NewIncident is what the repository stores. AuthorID is both the author and
// the partner the repository re-checks against the shipment under lock.
type NewIncident struct {
	ShipmentID  string
	AuthorID    string
	Description string
}
