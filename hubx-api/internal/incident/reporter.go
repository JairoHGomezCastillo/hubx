package incident

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"hubx-api/internal/shipment"
)

//go:generate go tool mockgen -source=reporter.go -destination=mocks/reporter_mock.go -package=mocks

// Reporter validates and records an incident for the signed-in ground partner.
type Reporter interface {
	Report(ctx context.Context, principal shipment.Principal, code string, in Input) (Incident, error)
}

// ShipmentLookup resolves a shipment by its public code. FindByCode returns
// (nil, nil) for an unknown code; shipment.PostgresRepository satisfies it.
type ShipmentLookup interface {
	FindByCode(ctx context.Context, code string) (*shipment.Shipment, error)
}

// Repository stores an incident. Record re-checks the partner and the stage
// under a row lock and returns ErrNotResponsible or ErrShipmentDelivered.
type Repository interface {
	Record(ctx context.Context, in NewIncident) (Incident, error)
}

type reporter struct {
	shipments ShipmentLookup
	repo      Repository
}

// NewReporter returns a Reporter with explicitly injected dependencies.
func NewReporter(shipments ShipmentLookup, repo Repository) Reporter {
	return &reporter{shipments: shipments, repo: repo}
}

// Report applies the contract validation order: responsibility, delivered,
// then the body. Nothing is written when any check fails.
func (r *reporter) Report(ctx context.Context, principal shipment.Principal, code string, in Input) (Incident, error) {
	if principal.Role != shipment.RoleGroundPartner {
		return Incident{}, ErrNotResponsible
	}
	current, err := r.shipments.FindByCode(ctx, code)
	if err != nil {
		return Incident{}, fmt.Errorf("find shipment: %w", err)
	}
	if current == nil || current.AssignedPartnerID == nil || *current.AssignedPartnerID != principal.UserID {
		return Incident{}, ErrNotResponsible
	}
	if current.Stage == shipment.StageDelivered {
		return Incident{}, ErrShipmentDelivered
	}
	if !acceptsIncidents(current.Stage) {
		return Incident{}, ErrNotResponsible
	}

	if in.BodyInvalid {
		return Incident{}, ErrInvalidRequest
	}
	if in.Description == nil {
		return Incident{}, ErrDescriptionRequired
	}
	description := strings.TrimSpace(*in.Description)
	if description == "" {
		return Incident{}, ErrDescriptionRequired
	}
	if utf8.RuneCountInString(description) > MaxDescriptionLength {
		return Incident{}, ErrDescriptionTooLong
	}
	if strings.ContainsRune(description, 0) {
		return Incident{}, ErrInvalidRequest
	}

	stored, err := r.repo.Record(ctx, NewIncident{
		ShipmentID:  current.ID,
		AuthorID:    principal.UserID,
		Description: description,
	})
	if err != nil {
		return Incident{}, err
	}
	stored.ShipmentCode = current.Code
	return stored, nil
}

func acceptsIncidents(stage shipment.Stage) bool {
	return stage == shipment.StageAssignedToPartner || stage == shipment.StageOutForDelivery
}
